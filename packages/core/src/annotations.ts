import {
  ApiError,
  FILE_ANNOTATION_ID_REGEX,
  MAX_ANNOTATION_LABEL_LENGTH,
  MAX_ANNOTATION_NOTE_LENGTH,
  MAX_ANNOTATION_QUOTE_LENGTH,
  MAX_ANNOTATION_TAG_LENGTH,
  MAX_ANNOTATION_TAGS,
  MAX_ANNOTATIONS_PER_DOCUMENT,
  type FileAnnotationColor,
  type FileAnnotationKind,
  type FileAnnotationListResponse,
  type FileAnnotationRecord,
  type FileAnnotationSummary,
  type NormalizedAnnotationRect,
  type WorkspaceAnnotationItem,
  type WorkspaceAnnotationListResponse,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { validateUuid } from "./validation";

const VALID_KINDS = new Set<FileAnnotationKind>([
  "bookmark",
  "highlight",
  "note",
]);

const VALID_COLORS = new Set<FileAnnotationColor>([
  "amber",
  "green",
  "blue",
  "pink",
  "purple",
]);

const MAX_PAGE_NUMBER = 10_000;
const MAX_CHAR_SPAN = MAX_ANNOTATION_QUOTE_LENGTH;
const MAX_RECTS_PER_ANNOTATION = 80;

function resolveAnnotationUserId(ctx: CoreContext): string {
  return ctx.actor.userId ?? "local_default";
}

function generateAnnotationId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, "0");
  }
  return `ann_${hex}`;
}

export function validateAnnotationId(raw: string): string {
  if (!FILE_ANNOTATION_ID_REGEX.test(raw)) {
    throw new ApiError(400, "INVALID_ANNOTATION_ID", "Invalid annotation ID.");
  }
  return raw;
}

function validateKind(raw: unknown): FileAnnotationKind {
  if (typeof raw !== "string" || !VALID_KINDS.has(raw as FileAnnotationKind)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "kind must be one of 'bookmark', 'highlight', or 'note'.",
    );
  }
  return raw as FileAnnotationKind;
}

function validateColor(raw: unknown): FileAnnotationColor {
  if (raw === undefined || raw === null || raw === "") return "amber";
  if (
    typeof raw !== "string" ||
    !VALID_COLORS.has(raw as FileAnnotationColor)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "color must be one of 'amber', 'green', 'blue', 'pink', or 'purple'.",
    );
  }
  return raw as FileAnnotationColor;
}

function validateOptionalPageNumber(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const num = typeof raw === "string" ? Number(raw) : raw;
  if (
    typeof num !== "number" ||
    !Number.isInteger(num) ||
    num < 1 ||
    num > MAX_PAGE_NUMBER
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `pageNumber must be an integer between 1 and ${MAX_PAGE_NUMBER}.`,
    );
  }
  return num;
}

function validateOptionalText(
  raw: unknown,
  field: string,
  maxLength: number,
  disallowControlChars: boolean,
): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") {
    throw new ApiError(400, "INVALID_FIELD", `${field} must be a string.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLength || !trimmed.isWellFormed()) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `${field} must be at most ${maxLength} valid characters.`,
    );
  }
  if (disallowControlChars && /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `${field} must not contain control characters.`,
    );
  }
  return trimmed;
}

function validateCharRange(
  rawStart: unknown,
  rawEnd: unknown,
): { charStart: number | null; charEnd: number | null } {
  if (
    (rawStart === undefined || rawStart === null) &&
    (rawEnd === undefined || rawEnd === null)
  ) {
    return { charStart: null, charEnd: null };
  }
  if (
    typeof rawStart !== "number" ||
    !Number.isInteger(rawStart) ||
    rawStart < 0
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "charStart must be a non-negative integer.",
    );
  }
  if (rawEnd === undefined || rawEnd === null) {
    return { charStart: rawStart, charEnd: rawStart };
  }
  if (
    typeof rawEnd !== "number" ||
    !Number.isInteger(rawEnd) ||
    rawEnd < rawStart
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "charEnd must be an integer greater than or equal to charStart.",
    );
  }
  if (rawEnd - rawStart > MAX_CHAR_SPAN) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `Highlighted text span cannot exceed ${MAX_CHAR_SPAN} characters.`,
    );
  }
  return { charStart: rawStart, charEnd: rawEnd };
}

function validateAnnotationTags(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new ApiError(400, "INVALID_FIELD", "tags must be an array of strings.");
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") {
      throw new ApiError(400, "INVALID_FIELD", "Each tag must be a string.");
    }
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (
      trimmed.length > MAX_ANNOTATION_TAG_LENGTH ||
      !trimmed.isWellFormed() ||
      /[\u0000-\u001f\u007f]/.test(trimmed)
    ) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        `Each tag must be 1–${MAX_ANNOTATION_TAG_LENGTH} valid characters.`,
      );
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
    if (out.length > MAX_ANNOTATION_TAGS) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        `At most ${MAX_ANNOTATION_TAGS} tags are allowed per annotation.`,
      );
    }
  }
  return out;
}

function validateAnnotationRects(raw: unknown): NormalizedAnnotationRect[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "rects must be an array of normalized { x, y, w, h } objects.",
    );
  }
  if (raw.length > MAX_RECTS_PER_ANNOTATION) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `At most ${MAX_RECTS_PER_ANNOTATION} highlight rectangles are allowed per annotation.`,
    );
  }
  const out: NormalizedAnnotationRect[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      throw new ApiError(400, "INVALID_FIELD", "Invalid highlight rectangle.");
    }
    const r = item as Record<string, unknown>;
    const x = typeof r.x === "number" ? r.x : NaN;
    const y = typeof r.y === "number" ? r.y : NaN;
    const w = typeof r.w === "number" ? r.w : NaN;
    const h = typeof r.h === "number" ? r.h : NaN;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      x < 0 ||
      x > 1 ||
      y < 0 ||
      y > 1 ||
      w <= 0 ||
      w > 1 ||
      h <= 0 ||
      h > 1
    ) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "Highlight rectangle coordinates must be finite numbers in [0, 1] with positive w and h.",
      );
    }
    out.push({
      x: Math.round(x * 10000) / 10000,
      y: Math.round(y * 10000) / 10000,
      w: Math.round(w * 10000) / 10000,
      h: Math.round(h * 10000) / 10000,
    });
  }
  return out;
}

function parseRectsJson(raw: string | null): NormalizedAnnotationRect[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is NormalizedAnnotationRect =>
        Boolean(r) &&
        typeof r === "object" &&
        typeof (r as NormalizedAnnotationRect).x === "number" &&
        typeof (r as NormalizedAnnotationRect).y === "number" &&
        typeof (r as NormalizedAnnotationRect).w === "number" &&
        typeof (r as NormalizedAnnotationRect).h === "number",
    );
  } catch {
    return [];
  }
}

function parseTagsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((t): t is string => typeof t === "string")
      : [];
  } catch {
    return [];
  }
}

function toRecord(row: store.FileAnnotationRow): FileAnnotationRecord {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    documentId: row.document_id,
    userId: row.user_id,
    kind: row.kind,
    pageNumber: row.page_number,
    label: row.label,
    quote: row.quote,
    note: row.note,
    color: row.color,
    charStart: row.char_start,
    charEnd: row.char_end,
    rects: parseRectsJson(row.rects_json),
    tags: parseTagsJson(row.tags_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function summarizeAnnotations(
  annotations: ReadonlyArray<Pick<FileAnnotationRecord, "kind" | "pageNumber">>,
): FileAnnotationSummary {
  let bookmarks = 0;
  let highlights = 0;
  let notes = 0;
  const pageSet = new Set<number>();

  for (const ann of annotations) {
    if (ann.kind === "bookmark") bookmarks++;
    else if (ann.kind === "highlight") highlights++;
    else if (ann.kind === "note") notes++;
    if (ann.pageNumber !== null) pageSet.add(ann.pageNumber);
  }

  return {
    total: annotations.length,
    bookmarks,
    highlights,
    notes,
    flaggedPages: Array.from(pageSet).sort((a, b) => a - b),
  };
}

function assertAnnotationHasContent(input: {
  kind: FileAnnotationKind;
  pageNumber: number | null;
  label: string | null;
  quote: string | null;
  note: string | null;
}): void {
  if (input.kind === "highlight" && !input.quote) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "A highlight annotation requires a non-empty quote.",
    );
  }
  if (input.kind === "note" && !input.note) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "A margin note annotation requires a non-empty note.",
    );
  }
  if (
    input.kind === "bookmark" &&
    input.pageNumber === null &&
    !input.label &&
    !input.note
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "A bookmark requires a pageNumber, label, or note.",
    );
  }
}

async function assertAnnotatableDocument(
  ctx: CoreContext,
  documentId: string,
): Promise<store.DocumentMetadataRow> {
  validateUuid(documentId);
  const doc = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
  );
  if (!doc) {
    throw new ApiError(404, "DOCUMENT_NOT_FOUND", "Document not found.");
  }
  if (doc.kind !== "file" && doc.kind !== "html") {
    throw new ApiError(
      400,
      "INVALID_DOCUMENT_KIND",
      "Active Reading annotations are supported on Study Drive files and HTML study guides.",
    );
  }
  return doc;
}

export async function listDocumentAnnotations(
  ctx: CoreContext,
  documentId: string,
  filters?: {
    kind?: unknown;
    pageNumber?: unknown;
    limit?: unknown;
  },
): Promise<FileAnnotationListResponse> {
  assertPermission(ctx.actor, "documents:read");
  await assertAnnotatableDocument(ctx, documentId);

  const kind =
    filters?.kind !== undefined && filters.kind !== null && filters.kind !== ""
      ? validateKind(filters.kind)
      : undefined;
  const pageNumber =
    filters?.pageNumber !== undefined &&
    filters.pageNumber !== null &&
    filters.pageNumber !== ""
      ? (validateOptionalPageNumber(filters.pageNumber) ?? undefined)
      : undefined;
  const limit =
    typeof filters?.limit === "number" && Number.isFinite(filters.limit)
      ? Math.min(Math.max(Math.trunc(filters.limit), 1), 200)
      : 200;

  const userId = resolveAnnotationUserId(ctx);
  const rows = await store.listDocumentAnnotations(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    documentId,
    userId,
    kind,
    pageNumber,
    limit,
  });
  const annotations = rows.map(toRecord);

  return {
    documentId,
    annotations,
    summary: summarizeAnnotations(annotations),
  };
}

export async function createFileAnnotation(
  ctx: CoreContext,
  documentId: string,
  input: {
    kind?: unknown;
    pageNumber?: unknown;
    label?: unknown;
    quote?: unknown;
    note?: unknown;
    color?: unknown;
    charStart?: unknown;
    charEnd?: unknown;
    rects?: unknown;
    tags?: unknown;
  },
): Promise<FileAnnotationRecord> {
  assertPermission(ctx.actor, "documents:write");
  await assertAnnotatableDocument(ctx, documentId);

  const kind = validateKind(input.kind);
  const pageNumber = validateOptionalPageNumber(input.pageNumber);
  const label = validateOptionalText(
    input.label,
    "label",
    MAX_ANNOTATION_LABEL_LENGTH,
    true,
  );
  const quote = validateOptionalText(
    input.quote,
    "quote",
    MAX_ANNOTATION_QUOTE_LENGTH,
    false,
  );
  const note = validateOptionalText(
    input.note,
    "note",
    MAX_ANNOTATION_NOTE_LENGTH,
    false,
  );
  const color = validateColor(input.color);
  const { charStart, charEnd } = validateCharRange(
    input.charStart,
    input.charEnd,
  );
  const rects = validateAnnotationRects(input.rects);
  const tags = validateAnnotationTags(input.tags);

  assertAnnotationHasContent({ kind, pageNumber, label, quote, note });

  const userId = resolveAnnotationUserId(ctx);
  const now = currentTimestamp(ctx);

  // Prevent duplicate page bookmarks on the same page: upsert the existing bookmark instead.
  if (kind === "bookmark" && pageNumber !== null) {
    const existingBookmark = await store.findPageBookmark(
      ctx.db,
      ctx.actor.workspaceId,
      documentId,
      userId,
      pageNumber,
    );
    if (existingBookmark) {
      const updated = await store.updateFileAnnotation(
        ctx.db,
        ctx.actor.workspaceId,
        documentId,
        existingBookmark.id,
        userId,
        {
          label: label ?? existingBookmark.label,
          note: note ?? existingBookmark.note,
          color: input.color !== undefined ? color : existingBookmark.color,
          tags_json:
            tags.length > 0 ? JSON.stringify(tags) : existingBookmark.tags_json,
          updated_at: now,
        },
      );
      return toRecord(updated ?? existingBookmark);
    }
  }

  const existingCount = await store.countDocumentAnnotations(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
    userId,
  );
  if (existingCount >= MAX_ANNOTATIONS_PER_DOCUMENT) {
    throw new ApiError(
      400,
      "ANNOTATION_LIMIT_EXCEEDED",
      `You can save up to ${MAX_ANNOTATIONS_PER_DOCUMENT} annotations per file.`,
    );
  }

  const row: store.FileAnnotationRow = {
    id: generateAnnotationId(),
    workspace_id: ctx.actor.workspaceId,
    document_id: documentId,
    user_id: userId,
    kind,
    page_number: pageNumber,
    label,
    quote,
    note,
    color,
    char_start: charStart,
    char_end: charEnd,
    rects_json: rects.length > 0 ? JSON.stringify(rects) : null,
    tags_json: JSON.stringify(tags),
    created_at: now,
    updated_at: now,
  };

  await store.insertFileAnnotation(ctx.db, row);
  return toRecord(row);
}

export async function updateFileAnnotation(
  ctx: CoreContext,
  documentId: string,
  annotationId: string,
  input: {
    kind?: unknown;
    pageNumber?: unknown;
    label?: unknown;
    quote?: unknown;
    note?: unknown;
    color?: unknown;
    charStart?: unknown;
    charEnd?: unknown;
    rects?: unknown;
    tags?: unknown;
  },
): Promise<FileAnnotationRecord> {
  assertPermission(ctx.actor, "documents:write");
  await assertAnnotatableDocument(ctx, documentId);
  validateAnnotationId(annotationId);

  const userId = resolveAnnotationUserId(ctx);
  const existing = await store.getFileAnnotation(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
    annotationId,
    userId,
  );
  if (!existing) {
    throw new ApiError(404, "ANNOTATION_NOT_FOUND", "Annotation not found.");
  }

  const nextKind =
    input.kind !== undefined ? validateKind(input.kind) : existing.kind;
  const nextPageNumber =
    "pageNumber" in input
      ? validateOptionalPageNumber(input.pageNumber)
      : existing.page_number;
  const nextLabel =
    "label" in input
      ? validateOptionalText(
          input.label,
          "label",
          MAX_ANNOTATION_LABEL_LENGTH,
          true,
        )
      : existing.label;
  const nextQuote =
    "quote" in input
      ? validateOptionalText(
          input.quote,
          "quote",
          MAX_ANNOTATION_QUOTE_LENGTH,
          false,
        )
      : existing.quote;
  const nextNote =
    "note" in input
      ? validateOptionalText(
          input.note,
          "note",
          MAX_ANNOTATION_NOTE_LENGTH,
          false,
        )
      : existing.note;
  const nextColor =
    input.color !== undefined ? validateColor(input.color) : existing.color;
  const { charStart: nextCharStart, charEnd: nextCharEnd } =
    "charStart" in input || "charEnd" in input
      ? validateCharRange(
          "charStart" in input ? input.charStart : existing.char_start,
          "charEnd" in input ? input.charEnd : existing.char_end,
        )
      : { charStart: existing.char_start, charEnd: existing.char_end };
  const nextRectsJson =
    "rects" in input
      ? (() => {
          const parsed = validateAnnotationRects(input.rects);
          return parsed.length > 0 ? JSON.stringify(parsed) : null;
        })()
      : existing.rects_json;
  const nextTagsJson =
    "tags" in input
      ? JSON.stringify(validateAnnotationTags(input.tags))
      : existing.tags_json;

  assertAnnotationHasContent({
    kind: nextKind,
    pageNumber: nextPageNumber,
    label: nextLabel,
    quote: nextQuote,
    note: nextNote,
  });

  const updated = await store.updateFileAnnotation(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
    annotationId,
    userId,
    {
      kind: nextKind,
      page_number: nextPageNumber,
      label: nextLabel,
      quote: nextQuote,
      note: nextNote,
      color: nextColor,
      char_start: nextCharStart,
      char_end: nextCharEnd,
      rects_json: nextRectsJson,
      tags_json: nextTagsJson,
      updated_at: currentTimestamp(ctx),
    },
  );
  if (!updated) {
    throw new ApiError(404, "ANNOTATION_NOT_FOUND", "Annotation not found.");
  }
  return toRecord(updated);
}

export async function deleteFileAnnotation(
  ctx: CoreContext,
  documentId: string,
  annotationId: string,
): Promise<void> {
  assertPermission(ctx.actor, "documents:write");
  await assertAnnotatableDocument(ctx, documentId);
  validateAnnotationId(annotationId);

  const userId = resolveAnnotationUserId(ctx);
  const deleted = await store.deleteFileAnnotation(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
    annotationId,
    userId,
  );
  if (!deleted) {
    throw new ApiError(404, "ANNOTATION_NOT_FOUND", "Annotation not found.");
  }
}

export async function countAnnotationsByDocuments(
  ctx: CoreContext,
  documentIds: string[],
): Promise<Map<string, number>> {
  assertPermission(ctx.actor, "documents:read");
  return store.countAnnotationsByDocuments(
    ctx.db,
    ctx.actor.workspaceId,
    resolveAnnotationUserId(ctx),
    documentIds,
  );
}

export async function listWorkspaceAnnotations(
  ctx: CoreContext,
  filters?: {
    documentId?: string;
    folderIds?: string[];
    kind?: unknown;
    pageNumber?: unknown;
    limit?: unknown;
  },
): Promise<WorkspaceAnnotationListResponse> {
  assertPermission(ctx.actor, "documents:read");

  if (filters?.documentId) {
    validateUuid(filters.documentId);
  }
  const kind =
    filters?.kind !== undefined && filters.kind !== null && filters.kind !== ""
      ? validateKind(filters.kind)
      : undefined;
  const pageNumber =
    filters?.pageNumber !== undefined &&
    filters.pageNumber !== null &&
    filters.pageNumber !== ""
      ? (validateOptionalPageNumber(filters.pageNumber) ?? undefined)
      : undefined;
  const limit =
    typeof filters?.limit === "number" && Number.isFinite(filters.limit)
      ? Math.min(Math.max(Math.trunc(filters.limit), 1), 200)
      : 50;

  const rows = await store.listWorkspaceAnnotations(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    userId: resolveAnnotationUserId(ctx),
    documentId: filters?.documentId,
    folderIds: filters?.folderIds,
    kind,
    pageNumber,
    limit,
  });

  const appOrigin = ctx.appBaseUrl?.replace(/\/+$/, "") ?? "";
  const annotations: WorkspaceAnnotationItem[] = rows.map((row) => ({
    ...toRecord(row),
    documentTitle: row.document_title,
    filename: row.filename,
    folderId: row.folder_id,
    subject: row.subject,
    appUrl: appOrigin
      ? `${appOrigin}/documents/${row.document_id}`
      : `/documents/${row.document_id}`,
  }));

  return {
    annotations,
    summary: summarizeAnnotations(annotations),
  };
}
