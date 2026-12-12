import { unzipSync } from "fflate";
import { decompress as zstdDecompress } from "fzstd";
import type { Database, SqlJsStatic } from "sql.js";

export interface AnkiFieldValue {
  name: string;
  html: string;
  text: string;
}

export interface ParsedAnkiCard {
  id: number;
  noteId: number;
  deckName: string;
  modelName: string;
  isCloze: boolean;
  cardOrdinal: number;
  frontHtml: string;
  backHtml: string;
  frontText: string;
  backText: string;
  tags: string[];
  fields: AnkiFieldValue[];
  reps: number;
  lapses: number;
  mediaRefs: string[];
}

export interface ParsedAnkiDeck {
  fileName: string;
  fileSize: number;
  format: "anki21b" | "anki21" | "anki2" | "sample";
  decks: string[];
  tags: string[];
  noteTypes: string[];
  noteCount: number;
  cards: ParsedAnkiCard[];
  media: Record<string, Uint8Array>;
}

export interface CsvExportOptions {
  delimiter?: "," | "\t";
  includeHeader?: boolean;
  stripHtml?: boolean;
  includeDeck?: boolean;
  includeTags?: boolean;
  includeNoteType?: boolean;
  includeAllFields?: boolean;
  utf8Bom?: boolean;
}

export interface ParseApkgOptions {
  fileName?: string;
  sqlJsLoader?: () => Promise<SqlJsStatic>;
}

interface ModelMeta {
  name: string;
  isCloze: boolean;
  fieldNames: string[];
}

const ZSTD_MAGIC = [0x28, 0xb5, 0x2f, 0xfd] as const;

function isZstd(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === ZSTD_MAGIC[0] &&
    bytes[1] === ZSTD_MAGIC[1] &&
    bytes[2] === ZSTD_MAGIC[2] &&
    bytes[3] === ZSTD_MAGIC[3]
  );
}

const HTML_ENTITY_MAP: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rarr: "→",
  larr: "←",
  times: "×",
  divide: "÷",
  plusmn: "±",
  deg: "°",
  micro: "µ",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  Delta: "Δ",
  pi: "π",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z0-9]+);/g, (match, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const cp = Number.parseInt(code.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
    }
    if (code.startsWith("#")) {
      const cp = Number.parseInt(code.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
    }
    return HTML_ENTITY_MAP[code] ?? match;
  });
}

export function extractMediaRefs(html: string): string[] {
  const refs = new Set<string>();
  const imgRegex = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi;
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(html)) !== null) {
    const src = (m[1] || m[2] || m[3] || "").trim();
    if (src && !src.startsWith("http://") && !src.startsWith("https://") && !src.startsWith("data:")) {
      refs.add(decodeHtmlEntities(src));
    }
  }
  const soundRegex = /\[sound:([^\]]+)\]/gi;
  while ((m = soundRegex.exec(html)) !== null) {
    const src = (m[1] || "").trim();
    if (src) refs.add(src);
  }
  return Array.from(refs);
}

export function stripAnkiHtml(html: string): string {
  if (!html) return "";
  let text = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\[sound:([^\]]+)\]/gi, "")
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<(td|th)\b[^>]*>/gi, " ")
    .replace(/<img\b[^>]*alt\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (_, a1: string, a2: string) => {
      const alt = (a1 || a2 || "").trim();
      return alt ? `[${alt}]` : "";
    })
    .replace(/<[^>]+>/g, "");

  text = decodeHtmlEntities(text);
  text = text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  return text;
}

const ALLOWED_TAGS = new Set([
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "strike",
  "sub",
  "sup",
  "br",
  "p",
  "div",
  "span",
  "mark",
  "ul",
  "ol",
  "li",
  "code",
  "pre",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "hr",
  "img",
  "h1",
  "h2",
  "h3",
  "h4",
]);

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Sanitizes Anki card HTML against XSS using a strict tag and attribute allowlist.
 * Resolves embedded image filenames against `mediaUrlMap` when available.
 */
export function sanitizeAnkiHtml(
  html: string,
  mediaUrlMap?: Readonly<Record<string, string>>,
): string {
  if (!html) return "";

  // Strip dangerous container blocks first
  let cleaned = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, "")
    .replace(/<embed\b[^>]*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // Replace [sound:file.mp3] with a subtle pill
  cleaned = cleaned.replace(/\[sound:([^\]]+)\]/gi, (_, rawName: string) => {
    const fileName = rawName.trim();
    const safeName = escapeHtmlAttr(fileName);
    return `<span class="anki-sound-pill" title="${safeName}">🔊 ${safeName}</span>`;
  });

  // Sanitize remaining HTML tags
  cleaned = cleaned.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g,
    (_full, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        return "";
      }
      if (slash === "/") {
        return `</${tag}>`;
      }

      if (tag === "img") {
        const srcMatch = rawAttrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
        const altMatch = rawAttrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const rawSrc = decodeHtmlEntities((srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || "").trim());
        const alt = (altMatch?.[1] || altMatch?.[2] || rawSrc || "Anki media").trim();
        const resolved = mediaUrlMap?.[rawSrc];

        if (resolved) {
          return `<img src="${escapeHtmlAttr(resolved)}" alt="${escapeHtmlAttr(alt)}" class="anki-media-img" loading="lazy" />`;
        }
        return `<span class="anki-media-placeholder">🖼 ${escapeHtmlAttr(alt)}</span>`;
      }

      // Preserve only our own internal cloze/sound classes on span/mark
      if (tag === "span" || tag === "mark") {
        const classMatch = rawAttrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const cls = (classMatch?.[1] || classMatch?.[2] || "").trim();
        if (
          cls === "anki-cloze" ||
          cls === "anki-cloze-answer" ||
          cls === "anki-sound-pill"
        ) {
          return `<${tag} class="${cls}">`;
        }
      }

      if (tag === "br" || tag === "hr") {
        return `<${tag} />`;
      }

      return `<${tag}>`;
    },
  );

  return cleaned.trim();
}

const CLOZE_REGEX = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

export function hasClozeSyntax(input: string): boolean {
  CLOZE_REGEX.lastIndex = 0;
  return CLOZE_REGEX.test(input);
}

export function renderClozeFront(html: string, clozeOrdinal: number): string {
  const targetNum = clozeOrdinal + 1;
  return html.replace(
    CLOZE_REGEX,
    (_match, numStr: string, answer: string, hint?: string) => {
      const num = Number.parseInt(numStr, 10);
      if (num === targetNum) {
        const placeholder = hint && hint.trim() ? `[${hint.trim()}]` : "[…]";
        return `<span class="anki-cloze">${placeholder}</span>`;
      }
      return answer;
    },
  );
}

export function renderClozeBack(html: string, clozeOrdinal: number): string {
  const targetNum = clozeOrdinal + 1;
  return html.replace(
    CLOZE_REGEX,
    (_match, numStr: string, answer: string) => {
      const num = Number.parseInt(numStr, 10);
      if (num === targetNum) {
        return `<mark class="anki-cloze-answer">${answer}</mark>`;
      }
      return answer;
    },
  );
}

/**
 * Decodes Anki 2.1.50+ protobuf `MediaEntries` (repeated field 1: MediaEntry { string name = 1; }).
 * Returns index -> filename map (matching legacy JSON media manifest).
 */
function parseProtobufMediaManifest(bytes: Uint8Array): Record<string, string> {
  const result: Record<string, string> = {};
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let offset = 0;
  let index = 0;

  const readVarint = (buf: Uint8Array, pos: number): [number, number] => {
    let value = 0;
    let shift = 0;
    let i = pos;
    while (i < buf.length && shift < 35) {
      const byte = buf[i++];
      value |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return [value >>> 0, i];
      shift += 7;
    }
    return [value >>> 0, i];
  };

  while (offset < bytes.length) {
    const [tag, nextPos] = readVarint(bytes, offset);
    offset = nextPos;
    const fieldNumber = tag >>> 3;
    const wireType = tag & 0x07;

    if (wireType === 2) {
      const [len, dataStart] = readVarint(bytes, offset);
      const dataEnd = dataStart + len;
      if (dataEnd > bytes.length) break;

      if (fieldNumber === 1) {
        // Parse nested MediaEntry to find field 1 (name string)
        let inner = dataStart;
        while (inner < dataEnd) {
          const [innerTag, innerNext] = readVarint(bytes, inner);
          inner = innerNext;
          const innerField = innerTag >>> 3;
          const innerWire = innerTag & 0x07;
          if (innerWire === 2) {
            const [innerLen, strStart] = readVarint(bytes, inner);
            const strEnd = strStart + innerLen;
            if (strEnd > dataEnd) break;
            if (innerField === 1) {
              const name = decoder.decode(bytes.subarray(strStart, strEnd));
              if (name) {
                result[String(index)] = name;
              }
            }
            inner = strEnd;
          } else if (innerWire === 0) {
            const [, afterVarint] = readVarint(bytes, inner);
            inner = afterVarint;
          } else if (innerWire === 1) {
            inner += 8;
          } else if (innerWire === 5) {
            inner += 4;
          } else {
            break;
          }
        }
        index += 1;
      }
      offset = dataEnd;
    } else if (wireType === 0) {
      const [, afterVarint] = readVarint(bytes, offset);
      offset = afterVarint;
    } else if (wireType === 1) {
      offset += 8;
    } else if (wireType === 5) {
      offset += 4;
    } else {
      break;
    }
  }

  return result;
}

function parseMediaFiles(files: Record<string, Uint8Array>): Record<string, Uint8Array> {
  const manifestRaw = files["media"];
  if (!manifestRaw || manifestRaw.length === 0) {
    return {};
  }

  let mapping: Record<string, string> = {};
  try {
    const manifestBytes = isZstd(manifestRaw)
      ? zstdDecompress(manifestRaw)
      : manifestRaw;
    const text = new TextDecoder("utf-8").decode(manifestBytes).trim();
    if (text.startsWith("{")) {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string") {
          mapping[k] = v;
        }
      }
    } else {
      mapping = parseProtobufMediaManifest(manifestBytes);
    }
  } catch {
    return {};
  }

  const media: Record<string, Uint8Array> = {};
  for (const [key, filename] of Object.entries(mapping)) {
    const raw = files[key];
    if (!raw) continue;
    try {
      media[filename] = isZstd(raw) ? zstdDecompress(raw) : raw;
    } catch {
      media[filename] = raw;
    }
  }
  return media;
}

function tableExists(db: Database, tableName: string): boolean {
  const res = db.exec(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='${tableName.replace(/'/g, "''")}'`,
  );
  return res.length > 0 && res[0].values.length > 0;
}

function readDecksMap(db: Database): Map<number, string> {
  const decks = new Map<number, string>();

  // Modern Anki 2.1.50+ normalized decks table
  if (tableExists(db, "decks")) {
    try {
      const res = db.exec("SELECT id, name FROM decks");
      if (res.length > 0) {
        for (const row of res[0].values) {
          const id = Number(row[0]);
          const rawName = String(row[1] ?? "Default");
          const normalized = rawName.replace(/\x1f/g, "::");
          if (Number.isFinite(id)) {
            decks.set(id, normalized);
          }
        }
      }
    } catch {
      // Fallback to col.decks JSON
    }
  }

  // Legacy col.decks JSON
  if (decks.size === 0 && tableExists(db, "col")) {
    try {
      const res = db.exec("SELECT decks FROM col LIMIT 1");
      const raw = res[0]?.values[0]?.[0];
      if (typeof raw === "string" && raw.trim().startsWith("{")) {
        const parsed = JSON.parse(raw) as Record<string, { name?: string }>;
        for (const [idStr, meta] of Object.entries(parsed)) {
          const id = Number(idStr);
          if (Number.isFinite(id) && meta?.name) {
            decks.set(id, meta.name.replace(/\x1f/g, "::"));
          }
        }
      }
    } catch {
      // Ignore malformed col.decks
    }
  }

  return decks;
}

function readModelsMap(db: Database): Map<number, ModelMeta> {
  const models = new Map<number, ModelMeta>();

  // Modern Anki 2.1.50+ normalized notetypes + fields tables
  if (tableExists(db, "notetypes")) {
    try {
      const ntRes = db.exec("SELECT id, name FROM notetypes");
      const fieldMap = new Map<number, string[]>();
      if (tableExists(db, "fields")) {
        const fldRes = db.exec(
          "SELECT ntid, ord, name FROM fields ORDER BY ntid ASC, ord ASC",
        );
        if (fldRes.length > 0) {
          for (const row of fldRes[0].values) {
            const ntid = Number(row[0]);
            const name = String(row[2] ?? "");
            const list = fieldMap.get(ntid) ?? [];
            list.push(name);
            fieldMap.set(ntid, list);
          }
        }
      }

      if (ntRes.length > 0) {
        for (const row of ntRes[0].values) {
          const id = Number(row[0]);
          const name = String(row[1] ?? "Basic");
          if (Number.isFinite(id)) {
            models.set(id, {
              name,
              isCloze: name.toLowerCase().includes("cloze"),
              fieldNames: fieldMap.get(id) ?? [],
            });
          }
        }
      }
    } catch {
      // Fallback to col.models JSON
    }
  }

  // Legacy col.models JSON
  if (models.size === 0 && tableExists(db, "col")) {
    try {
      const res = db.exec("SELECT models FROM col LIMIT 1");
      const raw = res[0]?.values[0]?.[0];
      if (typeof raw === "string" && raw.trim().startsWith("{")) {
        const parsed = JSON.parse(raw) as Record<
          string,
          {
            name?: string;
            type?: number;
            flds?: Array<{ name?: string; ord?: number }>;
          }
        >;
        for (const [idStr, meta] of Object.entries(parsed)) {
          const id = Number(idStr);
          if (!Number.isFinite(id)) continue;
          const sortedFields = [...(meta.flds ?? [])]
            .sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0))
            .map((f, idx) => f.name || `Field ${idx + 1}`);
          models.set(id, {
            name: meta.name || "Basic",
            isCloze: meta.type === 1 || (meta.name ?? "").toLowerCase().includes("cloze"),
            fieldNames: sortedFields,
          });
        }
      }
    } catch {
      // Ignore malformed col.models
    }
  }

  return models;
}

let cachedSqlJsPromise: Promise<SqlJsStatic> | null = null;

async function defaultSqlJsLoader(): Promise<SqlJsStatic> {
  if (!cachedSqlJsPromise) {
    cachedSqlJsPromise = (async () => {
      const mod = await import("sql.js");
      const initSqlJs =
        (mod.default as unknown as (cfg?: Record<string, unknown>) => Promise<SqlJsStatic>) ??
        (mod as unknown as (cfg?: Record<string, unknown>) => Promise<SqlJsStatic>);
      return initSqlJs({
        locateFile: () => "/wasm/sql-wasm.wasm",
      });
    })();
  }
  return cachedSqlJsPromise;
}

/**
 * Parses an Anki `.apkg` (or `.colpkg`) binary buffer entirely in-browser.
 * Supports legacy `collection.anki2`, `collection.anki21`, and modern zstd-compressed `collection.anki21b`.
 */
export async function parseApkgBuffer(
  buffer: ArrayBuffer | Uint8Array,
  options: ParseApkgOptions = {},
): Promise<ParsedAnkiDeck> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const fileName = options.fileName ?? "deck.apkg";

  if (bytes.byteLength < 22) {
    throw new Error("This file is too small to be a valid Anki .apkg archive.");
  }

  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error(
      "Could not unzip this file. Please upload a valid Anki .apkg export.",
    );
  }

  let dbBytes: Uint8Array | null = null;
  let format: ParsedAnkiDeck["format"] = "anki2";

  if (files["collection.anki21b"]) {
    const raw = files["collection.anki21b"];
    dbBytes = isZstd(raw) ? zstdDecompress(raw) : raw;
    format = "anki21b";
  } else if (files["collection.anki21"]) {
    dbBytes = files["collection.anki21"];
    format = "anki21";
  } else if (files["collection.anki2"]) {
    dbBytes = files["collection.anki2"];
    format = "anki2";
  }

  if (!dbBytes) {
    throw new Error(
      "No Anki collection database found inside this archive (expected collection.anki2, collection.anki21, or collection.anki21b).",
    );
  }

  const SQL = await (options.sqlJsLoader ?? defaultSqlJsLoader)();
  const db = new SQL.Database(dbBytes);

  try {
    const decksMap = readDecksMap(db);
    const modelsMap = readModelsMap(db);
    const media = parseMediaFiles(files);

    // Load notes
    const notesMap = new Map<
      number,
      {
        id: number;
        mid: number;
        tags: string[];
        rawFields: string[];
      }
    >();

    if (tableExists(db, "notes")) {
      const notesRes = db.exec("SELECT id, mid, tags, flds FROM notes");
      if (notesRes.length > 0) {
        for (const row of notesRes[0].values) {
          const id = Number(row[0]);
          const mid = Number(row[1]);
          const tagsRaw = String(row[2] ?? "").trim();
          const tags = tagsRaw ? tagsRaw.split(/\s+/).filter(Boolean) : [];
          const fldsRaw = String(row[3] ?? "");
          const rawFields = fldsRaw.split("\x1f");
          notesMap.set(id, { id, mid, tags, rawFields });
        }
      }
    }

    const cards: ParsedAnkiCard[] = [];
    const seenNoteIds = new Set<number>();

    const buildCard = (
      cardId: number,
      noteId: number,
      deckId: number,
      ord: number,
      reps: number,
      lapses: number,
    ): ParsedAnkiCard | null => {
      const note = notesMap.get(noteId);
      if (!note) return null;

      const model = modelsMap.get(note.mid);
      const modelName = model?.name ?? "Basic";
      const deckName = decksMap.get(deckId) ?? "Default";

      const fields: AnkiFieldValue[] = note.rawFields.map((rawHtml, idx) => ({
        name: model?.fieldNames[idx] || `Field ${idx + 1}`,
        html: rawHtml,
        text: stripAnkiHtml(rawHtml),
      }));

      const primaryHtml = fields[0]?.html ?? "";
      const secondaryHtml = fields[1]?.html ?? "";
      const isCloze = Boolean(model?.isCloze) || hasClozeSyntax(primaryHtml);

      let frontHtml: string;
      let backHtml: string;

      if (isCloze) {
        frontHtml = renderClozeFront(primaryHtml, ord);
        const revealed = renderClozeBack(primaryHtml, ord);
        backHtml = secondaryHtml
          ? `${revealed}<hr />${secondaryHtml}`
          : revealed;
      } else if (ord === 1 && modelName.toLowerCase().includes("reversed")) {
        frontHtml = secondaryHtml || primaryHtml;
        backHtml = primaryHtml;
      } else {
        frontHtml = primaryHtml;
        if (fields.length > 2) {
          const extras = fields
            .slice(2)
            .filter((f) => f.text.length > 0)
            .map((f) => `<div><strong>${escapeHtmlAttr(f.name)}:</strong> ${f.html}</div>`)
            .join("");
          backHtml = extras
            ? secondaryHtml
              ? `${secondaryHtml}<hr />${extras}`
              : extras
            : secondaryHtml;
        } else {
          backHtml = secondaryHtml;
        }
      }

      const frontText = stripAnkiHtml(frontHtml);
      const backText = stripAnkiHtml(backHtml);
      const mediaRefs = Array.from(
        new Set(fields.flatMap((f) => extractMediaRefs(f.html))),
      );

      return {
        id: cardId,
        noteId,
        deckName,
        modelName,
        isCloze,
        cardOrdinal: ord,
        frontHtml,
        backHtml,
        frontText,
        backText,
        tags: note.tags,
        fields,
        reps,
        lapses,
        mediaRefs,
      };
    };

    if (tableExists(db, "cards")) {
      const cardsRes = db.exec(
        "SELECT id, nid, did, ord, reps, lapses FROM cards ORDER BY did ASC, id ASC",
      );
      if (cardsRes.length > 0) {
        for (const row of cardsRes[0].values) {
          const card = buildCard(
            Number(row[0]),
            Number(row[1]),
            Number(row[2]),
            Number(row[3] ?? 0),
            Number(row[4] ?? 0),
            Number(row[5] ?? 0),
          );
          if (card) {
            seenNoteIds.add(card.noteId);
            cards.push(card);
          }
        }
      }
    }

    // Fallback: include any orphan notes that had no rows in `cards`
    for (const note of notesMap.values()) {
      if (!seenNoteIds.has(note.id)) {
        const card = buildCard(note.id, note.id, 1, 0, 0, 0);
        if (card) cards.push(card);
      }
    }

    const deckSet = new Set<string>();
    const tagSet = new Set<string>();
    const noteTypeSet = new Set<string>();

    for (const card of cards) {
      deckSet.add(card.deckName);
      noteTypeSet.add(card.modelName);
      for (const t of card.tags) tagSet.add(t);
    }

    return {
      fileName,
      fileSize: bytes.byteLength,
      format,
      decks: Array.from(deckSet).sort((a, b) => a.localeCompare(b)),
      tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b)),
      noteTypes: Array.from(noteTypeSet).sort((a, b) => a.localeCompare(b)),
      noteCount: notesMap.size,
      cards,
      media,
    };
  } finally {
    db.close();
  }
}

export function escapeCsvCell(value: string, delimiter: "," | "\t" = ","): string {
  const needsQuotes =
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r");
  if (!needsQuotes) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

export function exportCardsToCsv(
  cards: ReadonlyArray<ParsedAnkiCard>,
  options: CsvExportOptions = {},
): string {
  const {
    delimiter = ",",
    includeHeader = true,
    stripHtml = true,
    includeDeck = true,
    includeTags = true,
    includeNoteType = false,
    includeAllFields = false,
    utf8Bom = true,
  } = options;

  const lines: string[] = [];

  // Determine maximum extra fields if includeAllFields is enabled
  let maxExtraFieldCount = 0;
  if (includeAllFields) {
    for (const card of cards) {
      if (card.fields.length > 2) {
        maxExtraFieldCount = Math.max(maxExtraFieldCount, card.fields.length - 2);
      }
    }
  }

  if (includeHeader) {
    const header = ["Front", "Back"];
    if (includeAllFields) {
      for (let i = 0; i < maxExtraFieldCount; i += 1) {
        header.push(`Field ${i + 3}`);
      }
    }
    if (includeDeck) header.push("Deck");
    if (includeTags) header.push("Tags");
    if (includeNoteType) header.push("Note Type");
    lines.push(header.map((col) => escapeCsvCell(col, delimiter)).join(delimiter));
  }

  for (const card of cards) {
    const row: string[] = [
      stripHtml ? card.frontText : card.frontHtml,
      stripHtml ? card.backText : card.backHtml,
    ];

    if (includeAllFields) {
      for (let i = 0; i < maxExtraFieldCount; i += 1) {
        const field = card.fields[i + 2];
        row.push(field ? (stripHtml ? field.text : field.html) : "");
      }
    }

    if (includeDeck) row.push(card.deckName);
    if (includeTags) row.push(card.tags.join(" "));
    if (includeNoteType) row.push(card.modelName);

    lines.push(row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter));
  }

  const body = lines.join("\r\n");
  return utf8Bom ? `\uFEFF${body}` : body;
}
