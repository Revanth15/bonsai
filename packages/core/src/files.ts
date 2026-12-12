import { getDocumentProxy } from "unpdf";
import {
  ApiError,
  extractedTextObjectKey,
  fileObjectKey,
  type DocumentMetadata,
  type DocumentTextResponse,
  type DocumentVisibility,
} from "../../contracts/src/index";
import { checksum } from "../../contracts/src/http";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import {
  assertDocumentCountWithinQuota,
  assertFileWithinLimit,
  assertStorageWithinQuota,
} from "./entitlements";
import { toDocumentMetadata } from "./documents";
import {
  validateChangeSummary,
  validateDescription,
  validatePositiveVersion,
  validateSubject,
  validateTags,
  validateTextField,
  validateUuid,
  validateVisibility,
} from "./validation";

const BLOCKED_EXTENSIONS = new Set([
  ".exe",
  ".dll",
  ".msi",
  ".bat",
  ".cmd",
  ".com",
  ".scr",
  ".pif",
  ".dmg",
  ".pkg",
  ".app",
  ".deb",
  ".rpm",
  ".so",
  ".dylib",
]);

const EXTENSION_MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  ".json": "application/json",
  ".xml": "application/xml",
  ".yaml": "application/yaml",
  ".yml": "application/yaml",
  ".tex": "application/x-tex",
  ".rtf": "application/rtf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".doc": "application/msword",
  ".ppt": "application/vnd.ms-powerpoint",
  ".xls": "application/vnd.ms-excel",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".svg": "image/svg+xml",
  ".py": "text/x-python",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".ts": "text/typescript",
  ".tsx": "text/typescript",
  ".jsx": "text/javascript",
  ".java": "text/x-java-source",
  ".c": "text/x-c",
  ".cpp": "text/x-c++src",
  ".h": "text/x-chdr",
  ".cs": "text/plain",
  ".go": "text/x-go",
  ".rs": "text/x-rust",
  ".sql": "application/sql",
  ".css": "text/css",
  ".sh": "application/x-sh",
  ".ipynb": "application/x-ipynb+json",
};

const TEXT_MIME_PREFIXES = ["text/"];
const TEXT_MIMES = new Set([
  "application/json",
  "application/xml",
  "application/yaml",
  "application/x-tex",
  "application/sql",
  "application/x-sh",
  "application/javascript",
  "image/svg+xml",
]);

const MAX_EXTRACTED_TEXT_CHARS = 512_000; // 512K chars cap for R2 extracted text companion

export function getFileExtension(filename: string): string {
  const base = filename.trim();
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot).toLowerCase();
}

export function resolveFileMimeType(
  filename: string,
  declaredMime?: string | null,
): string {
  const ext = getFileExtension(filename);
  if (ext && BLOCKED_EXTENSIONS.has(ext)) {
    throw new ApiError(
      400,
      "UNSUPPORTED_FILE_TYPE",
      `Executable files (${ext}) cannot be uploaded to Study Drive.`,
    );
  }
  if (ext && EXTENSION_MIME_MAP[ext]) {
    return EXTENSION_MIME_MAP[ext];
  }
  const cleaned = declaredMime?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (
    cleaned &&
    cleaned !== "application/octet-stream" &&
    /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(cleaned)
  ) {
    return cleaned;
  }
  return "application/octet-stream";
}

export function isPlainTextMime(mimeType: string | null | undefined): boolean {
  if (!mimeType) return false;
  const base = mimeType.split(";")[0].trim().toLowerCase();
  if (TEXT_MIME_PREFIXES.some((prefix) => base.startsWith(prefix))) return true;
  return TEXT_MIMES.has(base);
}

export function isImageMime(mimeType: string | null | undefined): boolean {
  if (!mimeType) return false;
  const base = mimeType.split(";")[0].trim().toLowerCase();
  return (
    base === "image/png" ||
    base === "image/jpeg" ||
    base === "image/webp" ||
    base === "image/gif" ||
    base === "image/heic" ||
    base === "image/heif"
  );
}

async function inflateStream(
  data: Uint8Array,
  format: "deflate" | "deflate-raw",
): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const stream = new DecompressionStream(format);
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    const writePromise = writer
      .write(copy)
      .then(() => writer.close())
      .catch(() => undefined);
    const reader = stream.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    const maxBytes = 8 * 1024 * 1024;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          await writePromise;
          return null;
        }
        chunks.push(value);
      }
    }
    await writePromise;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } catch {
    return null;
  }
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

function readUInt16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUInt32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedData: Uint8Array;
}

/**
 * Lightweight ZIP Central Directory parser for OOXML (.docx, .pptx, .xlsx).
 */
function parseZipEntries(bytes: Uint8Array): ZipEntry[] {
  // Locate End of Central Directory signature (0x06054b50) within last 64 KiB
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return [];

  const totalEntries = readUInt16LE(bytes, eocdOffset + 10);
  const cdOffset = readUInt32LE(bytes, eocdOffset + 16);
  const decoder = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true });
  const entries: ZipEntry[] = [];

  let cursor = cdOffset;
  const maxEntries = Math.min(totalEntries, 500);
  for (let i = 0; i < maxEntries && cursor + 46 <= bytes.length; i++) {
    if (readUInt32LE(bytes, cursor) !== 0x02014b50) break;
    const method = readUInt16LE(bytes, cursor + 10);
    const compSize = readUInt32LE(bytes, cursor + 20);
    const nameLen = readUInt16LE(bytes, cursor + 28);
    const extraLen = readUInt16LE(bytes, cursor + 30);
    const commentLen = readUInt16LE(bytes, cursor + 32);
    const localHeaderOffset = readUInt32LE(bytes, cursor + 42);

    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 > bytes.length) continue;
    if (readUInt32LE(bytes, localHeaderOffset) !== 0x04034b50) continue;
    const localNameLen = readUInt16LE(bytes, localHeaderOffset + 26);
    const localExtraLen = readUInt16LE(bytes, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (compSize > 8 * 1024 * 1024 || dataEnd > bytes.length) continue;

    entries.push({
      name,
      compressionMethod: method,
      compressedData: bytes.subarray(dataStart, dataEnd),
    });
  }

  return entries;
}

async function readZipEntryText(entry: ZipEntry): Promise<string | null> {
  const decoder = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true });
  if (entry.compressionMethod === 0) {
    return decoder.decode(entry.compressedData);
  }
  if (entry.compressionMethod === 8) {
    const inflated = await inflateStream(entry.compressedData, "deflate-raw");
    return inflated ? decoder.decode(inflated) : null;
  }
  return null;
}

async function extractOoxmlText(
  bytes: Uint8Array,
  ext: string,
): Promise<string | null> {
  const entries = parseZipEntries(bytes);
  if (entries.length === 0) return null;

  const parts: string[] = [];

  if (ext === ".docx") {
    const docEntry = entries.find((e) => e.name === "word/document.xml");
    if (!docEntry) return null;
    const xml = await readZipEntryText(docEntry);
    if (!xml) return null;
    const normalized = xml
      .replace(/<w:tab\b[^>]*\/>/g, "\t")
      .replace(/<w:br\b[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<\/w:tr>/g, "\n")
      .replace(/<\/w:tc>/g, "\t")
      .replace(/<[^>]+>/g, "");
    parts.push(decodeXmlEntities(normalized));
  } else if (ext === ".pptx") {
    const slides = entries
      .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name))
      .sort((a, b) => {
        const na = Number(/slide(\d+)\.xml$/i.exec(a.name)?.[1] ?? 0);
        const nb = Number(/slide(\d+)\.xml$/i.exec(b.name)?.[1] ?? 0);
        return na - nb;
      });
    for (let i = 0; i < slides.length; i++) {
      const xml = await readZipEntryText(slides[i]);
      if (!xml) continue;
      const text = decodeXmlEntities(
        xml
          .replace(/<a:br\b[^>]*\/>/g, "\n")
          .replace(/<\/a:p>/g, "\n")
          .replace(/<[^>]+>/g, ""),
      ).trim();
      if (text) {
        parts.push(`--- Slide ${i + 1} ---\n${text}`);
      }
    }
  } else if (ext === ".xlsx") {
    const sharedEntry = entries.find((e) => e.name === "xl/sharedStrings.xml");
    if (sharedEntry) {
      const xml = await readZipEntryText(sharedEntry);
      if (xml) {
        const matches = xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g);
        const rows: string[] = [];
        for (const m of matches) {
          const cellText = decodeXmlEntities(m[1].replace(/<[^>]+>/g, "")).trim();
          if (cellText) rows.push(cellText);
        }
        if (rows.length > 0) parts.push(rows.join("\n"));
      }
    }
  }

  const combined = parts
    .join("\n\n")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return combined.length > 0
    ? combined.slice(0, MAX_EXTRACTED_TEXT_CHARS)
    : null;
}

const MAX_PDF_PAGES = 300;

interface PdfTextItemLike {
  str: string;
  transform?: number[];
  hasEOL?: boolean;
  width?: number;
  height?: number;
}

function formatPdfPageText(items: ReadonlyArray<unknown>): string {
  const lines: string[] = [];
  let currentLine = "";
  let prevY: number | null = null;
  let prevEndX: number | null = null;
  let prevFontSize = 11;

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== "object" || !("str" in rawItem)) {
      continue;
    }
    const item = rawItem as PdfTextItemLike;
    const str = typeof item.str === "string" ? item.str : "";
    const transform = Array.isArray(item.transform) ? item.transform : null;
    const x = transform && typeof transform[4] === "number" ? transform[4] : null;
    const y = transform && typeof transform[5] === "number" ? transform[5] : null;
    const fontSize =
      transform && typeof transform[0] === "number" && typeof transform[3] === "number"
        ? Math.max(Math.hypot(transform[0], transform[1] ?? 0), Math.abs(transform[3]), 6)
        : prevFontSize;

    if (prevY !== null && y !== null) {
      const dy = Math.abs(y - prevY);
      const lineThreshold = Math.max(2.5, Math.min(prevFontSize, fontSize) * 0.45);
      if (dy > lineThreshold) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        // Preserve paragraph breaks when vertical spacing is notably larger than one line
        if (dy > Math.max(prevFontSize, fontSize) * 1.8 && lines.length > 0 && lines[lines.length - 1] !== "") {
          lines.push("");
        }
        currentLine = "";
        prevEndX = null;
      }
    }

    if (str.length > 0) {
      if (
        currentLine.length > 0 &&
        !currentLine.endsWith(" ") &&
        !str.startsWith(" ")
      ) {
        // Insert a space if there is a horizontal gap between runs (e.g., table columns or word spacing)
        const gap =
          x !== null && prevEndX !== null ? x - prevEndX : 0;
        const spaceThreshold = Math.max(1.5, fontSize * 0.16);
        if (gap > spaceThreshold) {
          currentLine += gap > fontSize * 2.2 ? "  |  " : " ";
        }
      }
      currentLine += str;
    }

    if (item.hasEOL) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = "";
      prevEndX = null;
    } else if (x !== null && typeof item.width === "number") {
      prevEndX = x + item.width;
    }

    if (y !== null) {
      prevY = y;
      prevFontSize = fontSize;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Reliable serverless PDF text extraction powered by Mozilla PDF.js (`unpdf`).
 * Handles CID/Type0/TrueType subset fonts, /ToUnicode CMaps, compressed object streams,
 * and multi-page layouts. Always fails safely to null for scanned or encrypted PDFs.
 */
async function extractPdfText(bytes: Uint8Array): Promise<string | null> {
  // Quick PDF header check
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x25 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x44 ||
    bytes[3] !== 0x46
  ) {
    return null;
  }

  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  try {
    // Pass a copy so PDF.js cannot detach the caller's Uint8Array buffer.
    pdf = await getDocumentProxy(bytes.slice(), {
      useSystemFonts: true,
      disableFontFace: true,
    });

    const totalPages = Math.min(pdf.numPages, MAX_PDF_PAGES);
    const pageTexts: string[] = [];
    let totalChars = 0;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const formatted = formatPdfPageText(textContent.items);
        if (formatted) {
          const section =
            pdf.numPages > 1 ? `--- Page ${pageNum} ---\n${formatted}` : formatted;
          pageTexts.push(section);
          totalChars += section.length + 2;
        }
      } finally {
        page.cleanup();
      }

      if (totalChars >= MAX_EXTRACTED_TEXT_CHARS) {
        break;
      }
    }

    const combined = pageTexts
      .join("\n\n")
      .replace(/[^\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    // Reject noisy gibberish if fewer than 4 readable alphanumeric chars were extracted
    const readableChars = (combined.match(/[\p{L}\p{N}]/gu) ?? []).length;
    if (readableChars < 4) return null;

    return combined.slice(0, MAX_EXTRACTED_TEXT_CHARS);
  } catch {
    return null;
  } finally {
    if (pdf) {
      const destroyable = pdf as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
      await (destroyable.destroy?.() ?? destroyable.cleanup?.())?.catch(() => {});
    }
  }
}

function extractIpynbText(bytes: Uint8Array): string | null {
  try {
    const raw = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true }).decode(bytes);
    const parsed = JSON.parse(raw) as {
      cells?: Array<{
        cell_type?: string;
        source?: string | string[];
      }>;
    };
    if (!Array.isArray(parsed.cells)) return null;
    const sections: string[] = [];
    for (let i = 0; i < parsed.cells.length; i++) {
      const cell = parsed.cells[i];
      const src = Array.isArray(cell.source)
        ? cell.source.join("")
        : typeof cell.source === "string"
          ? cell.source
          : "";
      if (!src.trim()) continue;
      const label = cell.cell_type === "code" ? "Code" : "Markdown";
      sections.push(`### Cell ${i + 1} (${label})\n${src.trim()}`);
    }
    const combined = sections.join("\n\n").trim();
    return combined ? combined.slice(0, MAX_EXTRACTED_TEXT_CHARS) : null;
  } catch {
    return null;
  }
}

export async function extractTextFromFileBytes(
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
): Promise<string | null> {
  const ext = getFileExtension(filename);
  if (ext === ".ipynb") {
    return extractIpynbText(bytes);
  }
  if (ext === ".docx" || ext === ".pptx" || ext === ".xlsx") {
    return extractOoxmlText(bytes, ext);
  }
  if (ext === ".pdf" || mimeType === "application/pdf") {
    return extractPdfText(bytes);
  }
  // Plain text files are read directly from their primary R2 object; no companion needed.
  return null;
}

async function verifyFolderInWorkspace(
  ctx: CoreContext,
  folderId: string | null,
): Promise<void> {
  if (folderId === null) return;
  const exists = await store.folderExists(
    ctx.db,
    ctx.actor.workspaceId,
    folderId,
  );
  if (!exists) {
    throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder not found.");
  }
}

export interface CreateFileInput {
  filename: unknown;
  title?: unknown;
  bytes: Uint8Array;
  mimeType?: string | null;
  folderId?: unknown;
  subject?: unknown;
  tags?: unknown;
  description?: unknown;
  visibility?: unknown;
  changeSummary?: unknown;
  extractedText?: unknown;
}

function resolveIndexableFileText(
  bytes: Uint8Array,
  mimeType: string,
  extractedText: string | null,
): string | null {
  if (extractedText && extractedText.trim().length > 0) {
    return extractedText.trim();
  }
  if (isPlainTextMime(mimeType)) {
    const decoded = new TextDecoder("utf-8", {
      fatal: false,
      ignoreBOM: true,
    })
      .decode(bytes)
      .trim();
    return decoded.length > 0 ? decoded : null;
  }
  return null;
}

export async function createFileDocument(
  ctx: CoreContext,
  input: CreateFileInput,
): Promise<DocumentMetadata> {
  assertPermission(ctx.actor, "documents:write");

  const filename = validateTextField(input.filename, "filename", "file");
  const defaultTitle = filename.replace(/\.[^.]+$/, "") || filename;
  const title =
    input.title !== undefined &&
    input.title !== null &&
    String(input.title).trim().length > 0
      ? validateTextField(input.title, "title", "file")
      : validateTextField(defaultTitle.slice(0, 200), "title", "file");

  if (!(input.bytes instanceof Uint8Array) || input.bytes.byteLength === 0) {
    throw new ApiError(400, "INVALID_FILE", "File must not be empty.");
  }
  assertFileWithinLimit(input.bytes.byteLength, ctx.entitlements);

  const mimeType = resolveFileMimeType(filename, input.mimeType);
  const ext = getFileExtension(filename) || ".bin";

  const folderId =
    input.folderId !== undefined && input.folderId !== null && input.folderId !== ""
      ? validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID")
      : null;
  await verifyFolderInWorkspace(ctx, folderId);

  const subject = validateSubject(input.subject);
  const tags = validateTags(input.tags);
  const description = validateDescription(input.description);
  const visibility: DocumentVisibility =
    input.visibility !== undefined
      ? validateVisibility(input.visibility)
      : "private";
  const changeSummary = validateChangeSummary(input.changeSummary);

  if (ctx.entitlements.enforceQuotas) {
    const [workspace, docCount] = await Promise.all([
      store.getWorkspace(ctx.db, ctx.actor.workspaceId),
      store.countWorkspaceDocuments(ctx.db, ctx.actor.workspaceId),
    ]);
    assertDocumentCountWithinQuota(docCount, ctx.entitlements);
    if (workspace) {
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        input.bytes.byteLength,
        ctx.entitlements,
      );
    }
  }

  let extractedText: string | null = null;
  if (typeof input.extractedText === "string" && input.extractedText.trim()) {
    extractedText = input.extractedText.trim().slice(0, MAX_EXTRACTED_TEXT_CHARS);
  } else {
    extractedText = await extractTextFromFileBytes(
      input.bytes,
      filename,
      mimeType,
    );
  }

  const now = currentTimestamp(ctx);
  const id = crypto.randomUUID();
  const sha256 = await checksum(input.bytes);
  const r2Key = fileObjectKey(ctx.actor.workspaceId, id, 1, ext);
  const writtenKeys: string[] = [];

  const putResult = await store.putImmutableBlob(ctx.bucket, r2Key, input.bytes, {
    contentType: mimeType,
    sha256,
    customMetadata: {
      documentId: id,
      workspaceId: ctx.actor.workspaceId,
      version: "1",
      kind: "file",
      filename,
      mimeType,
      sha256,
    },
  });
  if (!putResult.written) {
    throw new ApiError(
      409,
      "STORAGE_CONFLICT",
      "Object version key already exists.",
    );
  }
  writtenKeys.push(r2Key);

  let extractedTextR2Key: string | null = null;
  if (extractedText) {
    const textBytes = new TextEncoder().encode(extractedText);
    const textSha = await checksum(textBytes);
    const textKey = extractedTextObjectKey(ctx.actor.workspaceId, id, 1);
    const textPut = await store.putImmutableBlob(ctx.bucket, textKey, textBytes, {
      contentType: "text/plain; charset=utf-8",
      sha256: textSha,
      customMetadata: {
        documentId: id,
        workspaceId: ctx.actor.workspaceId,
        version: "1",
        kind: "extracted_text",
      },
    });
    if (textPut.written) {
      extractedTextR2Key = textKey;
      writtenKeys.push(textKey);
    }
  }

  const docRow: store.DocumentRow = {
    id,
    workspace_id: ctx.actor.workspaceId,
    owner_id: ctx.actor.userId,
    kind: "file",
    schema_version: null,
    title,
    filename,
    mime_type: mimeType,
    description,
    r2_key: r2Key,
    extracted_text_r2_key: extractedTextR2Key,
    html: null,
    size_bytes: input.bytes.byteLength,
    content_sha256: sha256,
    version: 1,
    visibility,
    passcode_hash: null,
    expires_at: null,
    folder_id: folderId,
    subject,
    tags_json: JSON.stringify(tags),
    question_count: null,
    created_at: now,
    updated_at: now,
  };

  const versionRow: store.DocumentVersionRow = {
    id: crypto.randomUUID(),
    document_id: id,
    version: 1,
    kind: "file",
    r2_key: r2Key,
    size_bytes: input.bytes.byteLength,
    content_sha256: sha256,
    created_by: ctx.actor.userId,
    change_summary: changeSummary ?? "Initial upload",
    created_at: now,
  };

  const contentText = resolveIndexableFileText(
    input.bytes,
    mimeType,
    extractedText,
  );

  try {
    await store.insertDocumentWithVersion(ctx.db, {
      doc: docRow,
      version: versionRow,
      ftsTags: store.formatTagsForFts(tags),
      contentText,
    });
  } catch (err) {
    await store.deleteBlobs(ctx.bucket, writtenKeys).catch(() => undefined);
    throw err;
  }

  return toDocumentMetadata(docRow, ctx.contentBaseUrl, ctx.appBaseUrl);
}

export interface ReplaceFileContentInput {
  documentId: string;
  expectedVersion: number;
  bytes: Uint8Array;
  mimeType?: string | null;
  filename?: string;
  changeSummary?: unknown;
  extractedText?: unknown;
}

export async function replaceFileDocumentContent(
  ctx: CoreContext,
  input: ReplaceFileContentInput,
): Promise<DocumentMetadata> {
  assertPermission(ctx.actor, "documents:write");

  const id = validateUuid(input.documentId);
  const expectedVersion = validatePositiveVersion(input.expectedVersion);
  const changeSummary = validateChangeSummary(input.changeSummary);

  if (!(input.bytes instanceof Uint8Array) || input.bytes.byteLength === 0) {
    throw new ApiError(400, "INVALID_FILE", "File must not be empty.");
  }
  assertFileWithinLimit(input.bytes.byteLength, ctx.entitlements);

  const existing = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!existing) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (existing.kind !== "file") {
    throw new ApiError(
      400,
      "INVALID_KIND",
      "Binary file replacement is only supported for Drive file documents.",
    );
  }
  if (existing.version !== expectedVersion) {
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  if (ctx.entitlements.enforceQuotas) {
    const workspace = await store.getWorkspace(ctx.db, ctx.actor.workspaceId);
    if (workspace) {
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        input.bytes.byteLength,
        ctx.entitlements,
      );
    }
  }

  const effectiveFilename = input.filename || existing.filename;
  const mimeType = resolveFileMimeType(
    effectiveFilename,
    input.mimeType ?? existing.mime_type,
  );
  const ext = getFileExtension(effectiveFilename) || ".bin";
  const nextVersion = existing.version + 1;
  const sha256 = await checksum(input.bytes);
  const r2Key = fileObjectKey(ctx.actor.workspaceId, id, nextVersion, ext);
  const writtenKeys: string[] = [];

  const putResult = await store.putImmutableBlob(ctx.bucket, r2Key, input.bytes, {
    contentType: mimeType,
    sha256,
    customMetadata: {
      documentId: id,
      workspaceId: ctx.actor.workspaceId,
      version: String(nextVersion),
      kind: "file",
      mimeType,
      sha256,
    },
  });
  if (!putResult.written) {
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }
  writtenKeys.push(r2Key);

  let extractedText: string | null = null;
  if (typeof input.extractedText === "string" && input.extractedText.trim()) {
    extractedText = input.extractedText.trim().slice(0, MAX_EXTRACTED_TEXT_CHARS);
  } else {
    extractedText = await extractTextFromFileBytes(
      input.bytes,
      effectiveFilename,
      mimeType,
    );
  }

  let extractedTextR2Key: string | null = null;
  if (extractedText) {
    const textBytes = new TextEncoder().encode(extractedText);
    const textSha = await checksum(textBytes);
    const textKey = extractedTextObjectKey(ctx.actor.workspaceId, id, nextVersion);
    const textPut = await store.putImmutableBlob(ctx.bucket, textKey, textBytes, {
      contentType: "text/plain; charset=utf-8",
      sha256: textSha,
    });
    if (textPut.written) {
      extractedTextR2Key = textKey;
      writtenKeys.push(textKey);
    }
  }

  const contentText = resolveIndexableFileText(
    input.bytes,
    mimeType,
    extractedText,
  );

  const now = currentTimestamp(ctx);
  try {
    const updated = await store.replaceDocumentContentVersion(ctx.db, {
      workspaceId: ctx.actor.workspaceId,
      documentId: id,
      expectedVersion,
      kind: "file",
      r2Key,
      hasExtractedTextR2Key: true,
      extractedTextR2Key,
      mimeType,
      sizeBytes: input.bytes.byteLength,
      contentSha256: sha256,
      versionId: crypto.randomUUID(),
      createdBy: ctx.actor.userId,
      changeSummary: changeSummary ?? `Updated file (v${nextVersion})`,
      hasContentText: true,
      contentText,
      now,
    });
    if (!updated) {
      await store.deleteBlobs(ctx.bucket, writtenKeys).catch(() => undefined);
      throw new ApiError(
        412,
        "VERSION_CONFLICT",
        "Document changed. Fetch its current version before retrying.",
      );
    }
    return toDocumentMetadata(updated, ctx.contentBaseUrl, ctx.appBaseUrl);
  } catch (err) {
    await store.deleteBlobs(ctx.bucket, writtenKeys).catch(() => undefined);
    throw err;
  }
}

async function readCachedBlobText(
  ctx: CoreContext,
  r2Key: string,
  version: number,
  contentType: string,
): Promise<string | null> {
  const cacheKey = store.rawBlobCacheKey(r2Key);
  const cached = await ctx.cache?.match(cacheKey);
  if (cached) {
    return new TextDecoder("utf-8", { fatal: false, ignoreBOM: true }).decode(
      new Uint8Array(await cached.arrayBuffer()),
    );
  }
  const bytes = await store.getBlobBytes(ctx.bucket, r2Key);
  if (bytes === null) return null;
  await ctx.cache?.put(
    cacheKey,
    store.createImmutableCachedResponse(bytes, contentType, `"${version}"`),
    ctx.waitUntil,
  );
  return new TextDecoder("utf-8", { fatal: false, ignoreBOM: true }).decode(
    bytes,
  );
}

export async function getDocumentReadableText(
  ctx: CoreContext,
  documentIdInput: string,
  options: { maxChars?: number; offset?: number } = {},
): Promise<DocumentTextResponse> {
  assertPermission(ctx.actor, "documents:read");
  const id = validateUuid(documentIdInput);
  const row = await store.getDocumentContentPointer(
    ctx.db,
    id,
    ctx.actor.workspaceId,
  );
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }

  const maxChars = Math.min(Math.max(options.maxChars ?? 64_000, 100), 200_000);
  const offset = Math.max(options.offset ?? 0, 0);

  let fullText: string | null = null;
  let extractionStatus: DocumentTextResponse["extractionStatus"] = "binary_only";

  if (row.kind === "html") {
    const html = row.r2_key
      ? await readCachedBlobText(
          ctx,
          row.r2_key,
          row.version,
          "text/html; charset=utf-8",
        )
      : await store.getLegacyInlineHtml(ctx.db, id);
    if (html !== null) {
      fullText = html;
      extractionStatus = "native_text";
    }
  } else if (row.kind === "quiz" || row.kind === "deck") {
    const quizJson = row.r2_key
      ? await readCachedBlobText(
          ctx,
          row.r2_key,
          row.version,
          "application/json; charset=utf-8",
        )
      : null;
    if (quizJson !== null) {
      fullText = quizJson;
      extractionStatus = "native_text";
    }
  } else if (row.extracted_text_r2_key) {
    const extracted = await readCachedBlobText(
      ctx,
      row.extracted_text_r2_key,
      row.version,
      "text/plain; charset=utf-8",
    );
    if (extracted !== null) {
      fullText = extracted;
      extractionStatus = "extracted";
    }
  } else if (isPlainTextMime(row.mime_type) && row.r2_key) {
    const text = await readCachedBlobText(
      ctx,
      row.r2_key,
      row.version,
      row.mime_type ?? "text/plain; charset=utf-8",
    );
    if (text !== null) {
      fullText = text;
      extractionStatus = "native_text";
    }
  }

  if (fullText === null) {
    return {
      documentId: row.id,
      title: row.title,
      filename: row.filename,
      kind: row.kind,
      mimeType: row.mime_type,
      text: null,
      truncated: false,
      totalChars: 0,
      extractionStatus: "binary_only",
    };
  }

  const totalChars = fullText.length;
  const sliced = fullText.slice(offset, offset + maxChars);
  const truncated = offset + sliced.length < totalChars;

  return {
    documentId: row.id,
    title: row.title,
    filename: row.filename,
    kind: row.kind,
    mimeType: row.mime_type,
    text: sliced,
    truncated,
    totalChars,
    extractionStatus,
  };
}

/**
 * Re-runs text extraction against the stored R2 file bytes, writes a fresh immutable
 * extracted-text companion object, updates D1 + FTS5, and removes the previous companion.
 * Useful for refreshing older uploads after extractor upgrades (e.g. CID/ToUnicode PDFs).
 */
export async function reextractDocumentText(
  ctx: CoreContext,
  id: string,
): Promise<DocumentTextResponse> {
  assertPermission(ctx.actor, "documents:write");
  validateUuid(id);

  const row = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!row) {
    throw new ApiError(404, "DOCUMENT_NOT_FOUND", "Document not found.");
  }
  if (row.kind !== "file" || !row.r2_key) {
    return getDocumentReadableText(ctx, id);
  }

  const blob = await ctx.bucket.get(row.r2_key);
  if (!blob) {
    throw new ApiError(404, "CONTENT_NOT_FOUND", "Stored file bytes not found.");
  }

  const rawBytes = new Uint8Array(await blob.arrayBuffer());
  const mimeType = row.mime_type ?? "application/octet-stream";
  const extractedText = isPlainTextMime(row.mime_type)
    ? new TextDecoder("utf-8", { fatal: false, ignoreBOM: true })
        .decode(rawBytes)
        .slice(0, MAX_EXTRACTED_TEXT_CHARS)
    : await extractTextFromFileBytes(rawBytes, row.filename, mimeType);

  const oldExtractedKey = row.extracted_text_r2_key;
  let newExtractedKey: string | null = null;

  if (!isPlainTextMime(row.mime_type) && extractedText) {
    const textBytes = new TextEncoder().encode(extractedText);
    const textSha = await checksum(textBytes);
    const stamp = Date.now().toString(36);
    const candidateKey = `workspaces/${ctx.actor.workspaceId}/documents/${id}/v${row.version}.extracted.${stamp}.txt`;
    const put = await store.putImmutableBlob(ctx.bucket, candidateKey, textBytes, {
      contentType: "text/plain; charset=utf-8",
      sha256: textSha,
      customMetadata: {
        documentId: id,
        workspaceId: ctx.actor.workspaceId,
        version: String(row.version),
        kind: "extracted_text",
      },
    });
    if (put.written) {
      newExtractedKey = candidateKey;
    }
  }

  if (!isPlainTextMime(row.mime_type)) {
    await ctx.db
      .prepare(
        `UPDATE documents
         SET extracted_text_r2_key = ?, updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
      )
      .bind(newExtractedKey, currentTimestamp(ctx), id, ctx.actor.workspaceId)
      .run();
  }

  await store.syncDocumentContentFts(ctx.db, {
    documentId: id,
    workspaceId: ctx.actor.workspaceId,
    content: extractedText,
  });

  if (oldExtractedKey && oldExtractedKey !== newExtractedKey) {
    const cleanup = ctx.bucket.delete(oldExtractedKey).catch(() => {});
    if (ctx.waitUntil) ctx.waitUntil(cleanup);
    else await cleanup;
  }

  return getDocumentReadableText(ctx, id);
}
