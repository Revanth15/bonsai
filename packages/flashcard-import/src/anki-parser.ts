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
  isImageOcclusion?: boolean;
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

interface CardTemplateMeta {
  ord: number;
  name: string;
  qfmt: string;
  afmt: string;
}

interface ModelMeta {
  name: string;
  isCloze: boolean;
  fieldNames: string[];
  templates: Map<number, CardTemplateMeta>;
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
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  sect: "§",
  para: "¶",
  euro: "€",
  pound: "£",
  yen: "¥",
  cent: "¢",
  rarr: "→",
  larr: "←",
  uarr: "↑",
  darr: "↓",
  harr: "↔",
  rArr: "⇒",
  lArr: "⇐",
  hArr: "⇔",
  times: "×",
  divide: "÷",
  plusmn: "±",
  minus: "−",
  deg: "°",
  micro: "µ",
  le: "≤",
  ge: "≥",
  ne: "≠",
  asymp: "≈",
  approx: "≈",
  equiv: "≡",
  infin: "∞",
  sum: "∑",
  prod: "∏",
  radic: "√",
  int: "∫",
  part: "∂",
  forall: "∀",
  exist: "∃",
  isin: "∈",
  notin: "∉",
  sub: "⊂",
  sup: "⊃",
  cup: "∪",
  cap: "∩",
  and: "∧",
  or: "∨",
  not: "¬",
  there4: "∴",
  prime: "′",
  Prime: "″",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  sup1: "¹",
  sup2: "²",
  sup3: "³",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  Gamma: "Γ",
  delta: "δ",
  Delta: "Δ",
  epsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  Theta: "Θ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  Lambda: "Λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  Xi: "Ξ",
  pi: "π",
  Pi: "Π",
  rho: "ρ",
  sigma: "σ",
  Sigma: "Σ",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  Phi: "Φ",
  chi: "χ",
  psi: "ψ",
  Psi: "Ψ",
  omega: "ω",
  Omega: "Ω",
  aacute: "á",
  Aacute: "Á",
  agrave: "à",
  Agrave: "À",
  acirc: "â",
  Acirc: "Â",
  auml: "ä",
  Auml: "Ä",
  atilde: "ã",
  Atilde: "Ã",
  aring: "å",
  Aring: "Å",
  aelig: "æ",
  AElig: "Æ",
  ccedil: "ç",
  Ccedil: "Ç",
  eacute: "é",
  Eacute: "É",
  egrave: "è",
  Egrave: "È",
  ecirc: "ê",
  Ecirc: "Ê",
  euml: "ë",
  Euml: "Ë",
  iacute: "í",
  Iacute: "Í",
  igrave: "ì",
  Igrave: "Ì",
  icirc: "î",
  Icirc: "Î",
  iuml: "ï",
  Iuml: "Ï",
  ntilde: "ñ",
  Ntilde: "Ñ",
  oacute: "ó",
  Oacute: "Ó",
  ograve: "ò",
  Ograve: "Ò",
  ocirc: "ô",
  Ocirc: "Ô",
  ouml: "ö",
  Ouml: "Ö",
  otilde: "õ",
  Otilde: "Õ",
  oslash: "ø",
  Oslash: "Ø",
  uacute: "ú",
  Uacute: "Ú",
  ugrave: "ù",
  Ugrave: "Ù",
  ucirc: "û",
  Ucirc: "Û",
  uuml: "ü",
  Uuml: "Ü",
  yacute: "ý",
  yuml: "ÿ",
  szlig: "ß",
  oelig: "œ",
  OElig: "Œ",
};

let domEntityDecoderEl: { innerHTML: string; value: string } | null = null;

function decodeNamedEntityFallback(match: string): string {
  const maybeDoc = (
    globalThis as {
      document?: {
        createElement?: (tag: string) => { innerHTML: string; value: string };
      };
    }
  ).document;
  if (!maybeDoc || typeof maybeDoc.createElement !== "function") return match;
  try {
    if (!domEntityDecoderEl) {
      domEntityDecoderEl = maybeDoc.createElement("textarea");
    }
    domEntityDecoderEl.innerHTML = match;
    return domEntityDecoderEl.value || match;
  } catch {
    return match;
  }
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z0-9]+);/g,
    (match, code: string) => {
      if (code.startsWith("#x") || code.startsWith("#X")) {
        const cp = Number.parseInt(code.slice(2), 16);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : match;
      }
      if (code.startsWith("#")) {
        const cp = Number.parseInt(code.slice(1), 10);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : match;
      }
      const mapped = HTML_ENTITY_MAP[code];
      if (mapped !== undefined) return mapped;
      return decodeNamedEntityFallback(match);
    },
  );
}

function safeDecodeUriComponent(value: string): string {
  if (!value.includes("%")) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function extractMediaRefs(html: string): string[] {
  const refs = new Set<string>();
  const imgRegex = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi;
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(html)) !== null) {
    const src = (m[1] || m[2] || m[3] || "").trim();
    if (
      src &&
      !src.startsWith("http://") &&
      !src.startsWith("https://") &&
      !src.startsWith("data:")
    ) {
      refs.add(safeDecodeUriComponent(decodeHtmlEntities(src)));
    }
  }
  const soundRegex = /\[sound:([^\]]+)\]/gi;
  while ((m = soundRegex.exec(html)) !== null) {
    const src = (m[1] || "").trim();
    if (src) refs.add(safeDecodeUriComponent(src));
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
    // Format <ruby>base<rt>reading</rt></ruby> as "base (reading)"
    .replace(/<rp\b[^>]*>[\s\S]*?<\/rp>/gi, "")
    .replace(
      /<ruby\b[^>]*>([\s\S]*?)<\/ruby>/gi,
      (_m, inner: string) => {
        const formatted = inner.replace(
          /([\s\S]*?)<rt\b[^>]*>([\s\S]*?)<\/rt>/gi,
          (_r, base: string, rt: string) => {
            const cleanBase = base.replace(/<[^>]+>/g, "").trim();
            const cleanRt = rt.replace(/<[^>]+>/g, "").trim();
            if (!cleanRt) return cleanBase;
            return cleanBase ? `${cleanBase} (${cleanRt})` : cleanRt;
          },
        );
        return formatted;
      },
    )
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<(td|th)\b[^>]*>/gi, " ")
    .replace(
      /<img\b[^>]*alt\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi,
      (_, a1: string, a2: string) => {
        const alt = (a1 || a2 || "").trim();
        return alt ? `[${alt}]` : "";
      },
    )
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
  "ruby",
  "rt",
  "rp",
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
 * Resolves embedded image filenames (including URL-encoded names) against `mediaUrlMap`.
 */
export function sanitizeAnkiHtml(
  html: string,
  mediaUrlMap?: Readonly<Record<string, string>>,
): string {
  if (!html) return "";

  let cleaned = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, "")
    .replace(/<embed\b[^>]*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  cleaned = cleaned.replace(/\[sound:([^\]]+)\]/gi, (_, rawName: string) => {
    const fileName = rawName.trim();
    const safeName = escapeHtmlAttr(fileName);
    return `<span class="anki-sound-pill" title="${safeName}">🔊 ${safeName}</span>`;
  });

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
        const srcMatch = rawAttrs.match(
          /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i,
        );
        const altMatch = rawAttrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const rawSrc = decodeHtmlEntities(
          (srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || "").trim(),
        );
        const decodedSrc = safeDecodeUriComponent(rawSrc);
        const alt = (
          altMatch?.[1] ||
          altMatch?.[2] ||
          decodedSrc ||
          "Anki media"
        ).trim();
        const resolved = mediaUrlMap?.[rawSrc] ?? mediaUrlMap?.[decodedSrc];

        if (resolved) {
          return `<img src="${escapeHtmlAttr(resolved)}" alt="${escapeHtmlAttr(alt)}" class="anki-media-img" loading="lazy" />`;
        }
        return `<span class="anki-media-placeholder">🖼 ${escapeHtmlAttr(alt)}</span>`;
      }

      if (tag === "span" || tag === "mark") {
        const classMatch = rawAttrs.match(
          /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
        );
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

const CLOZE_START_RE = /^\{\{c(\d+)::/;

export function hasClozeSyntax(input: string): boolean {
  return /\{\{c\d+::/.test(input);
}

/**
 * Balanced cloze parser that handles:
 * - Nested clozes: `{{c1::The {{c2::mitochondria}} is the powerhouse}}`
 * - Answers containing `::`: `{{c1::std::vector::container}}` and `{{c1::std::vector::}}`
 * - Standard clozes with optional hints: `{{c1::mitochondria::organelle}}`
 */
function transformClozeBalanced(
  input: string,
  targetNum: number,
  mode: "front" | "back",
): string {
  if (!input.includes("{{c")) return input;

  let out = "";
  let i = 0;

  while (i < input.length) {
    if (input[i] === "{" && input[i + 1] === "{") {
      const startMatch = CLOZE_START_RE.exec(input.slice(i));
      if (startMatch) {
        const clozeNum = Number.parseInt(startMatch[1], 10);
        const bodyStart = i + startMatch[0].length;

        // Scan forward for matching `}}`, tracking nested `{{` ... `}}`
        let depth = 1;
        let j = bodyStart;
        let lastTopLevelSep = -1;
        while (j < input.length - 1 && depth > 0) {
          if (input[j] === "{" && input[j + 1] === "{") {
            depth += 1;
            j += 2;
            continue;
          }
          if (input[j] === "}" && input[j + 1] === "}") {
            depth -= 1;
            if (depth === 0) break;
            j += 2;
            continue;
          }
          if (depth === 1 && input[j] === ":" && input[j + 1] === ":") {
            lastTopLevelSep = j;
            j += 2;
            continue;
          }
          j += 1;
        }

        if (depth === 0) {
          let answerRaw: string;
          let hintRaw: string | undefined;
          if (lastTopLevelSep >= 0) {
            answerRaw = input.slice(bodyStart, lastTopLevelSep);
            hintRaw = input.slice(lastTopLevelSep + 2, j);
          } else {
            answerRaw = input.slice(bodyStart, j);
          }

          if (clozeNum === targetNum) {
            if (mode === "front") {
              const trimmedHint = hintRaw ? stripAnkiHtml(hintRaw).trim() : "";
              const placeholder = trimmedHint ? `[${trimmedHint}]` : "[…]";
              out += `<span class="anki-cloze">${escapeHtmlAttr(placeholder)}</span>`;
            } else {
              // Reveal target cloze and unwrap any nested clozes inside it
              const renderedAnswer = transformClozeBalanced(
                answerRaw,
                -1,
                "back",
              );
              out += `<mark class="anki-cloze-answer">${renderedAnswer}</mark>`;
            }
          } else {
            // Non-target cloze: reveal its inner content (still evaluating nested clozes)
            out += transformClozeBalanced(answerRaw, targetNum, mode);
          }

          i = j + 2;
          continue;
        }
      }
    }

    out += input[i];
    i += 1;
  }

  return out;
}

export function renderClozeFront(html: string, clozeOrdinal: number): string {
  return transformClozeBalanced(html, clozeOrdinal + 1, "front");
}

export function renderClozeBack(html: string, clozeOrdinal: number): string {
  return transformClozeBalanced(html, clozeOrdinal + 1, "back");
}

function readVarint(buf: Uint8Array, pos: number): [number, number] {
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
}

/**
 * Decodes Anki 2.1.50+ protobuf `MediaEntries`:
 * `repeated MediaEntry entries = 1;`
 * `message MediaEntry { string name = 1; uint32 size = 2; bytes sha1 = 3; optional uint32 legacy_zip_filename = 255; }`
 */
function parseProtobufMediaManifest(
  bytes: Uint8Array,
): Record<string, string> {
  const result: Record<string, string> = {};
  const decoder = new TextDecoder("utf-8", { fatal: false, ignoreBOM: false });
  let offset = 0;
  let index = 0;

  while (offset < bytes.length) {
    const [tag, nextPos] = readVarint(bytes, offset);
    if (nextPos === offset) break;
    offset = nextPos;
    const fieldNumber = tag >>> 3;
    const wireType = tag & 0x07;

    if (wireType === 2) {
      const [len, dataStart] = readVarint(bytes, offset);
      const dataEnd = dataStart + len;
      if (dataEnd > bytes.length) break;

      if (fieldNumber === 1) {
        let inner = dataStart;
        let name = "";
        let legacyZipFilename: number | null = null;
        while (inner < dataEnd) {
          const [innerTag, innerNext] = readVarint(bytes, inner);
          if (innerNext === inner) break;
          inner = innerNext;
          const innerField = innerTag >>> 3;
          const innerWire = innerTag & 0x07;
          if (innerWire === 2) {
            const [innerLen, strStart] = readVarint(bytes, inner);
            const strEnd = strStart + innerLen;
            if (strEnd > dataEnd) break;
            if (innerField === 1) {
              name = decoder.decode(bytes.subarray(strStart, strEnd));
            }
            inner = strEnd;
          } else if (innerWire === 0) {
            const [val, afterVarint] = readVarint(bytes, inner);
            if (innerField === 255) {
              legacyZipFilename = val;
            }
            inner = afterVarint;
          } else if (innerWire === 1) {
            inner += 8;
          } else if (innerWire === 5) {
            inner += 4;
          } else {
            break;
          }
        }
        if (name) {
          const key =
            legacyZipFilename !== null
              ? String(legacyZipFilename)
              : String(index);
          result[key] = name;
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

/**
 * Decodes `Notetype.Config` protobuf (`kind = 1`: 0 = normal, 1 = cloze).
 */
function parseNotetypeConfigIsCloze(bytes: Uint8Array): boolean {
  let offset = 0;
  while (offset < bytes.length) {
    const [tag, nextPos] = readVarint(bytes, offset);
    if (nextPos === offset) break;
    offset = nextPos;
    const fieldNumber = tag >>> 3;
    const wireType = tag & 0x07;
    if (wireType === 0) {
      const [val, after] = readVarint(bytes, offset);
      if (fieldNumber === 1) {
        return val === 1;
      }
      offset = after;
    } else if (wireType === 2) {
      const [len, dataStart] = readVarint(bytes, offset);
      offset = dataStart + len;
    } else if (wireType === 1) {
      offset += 8;
    } else if (wireType === 5) {
      offset += 4;
    } else {
      break;
    }
  }
  return false;
}

/**
 * Decodes `CardTemplate.Config` protobuf (`q_format = 1`, `a_format = 2`).
 */
function parseTemplateConfig(bytes: Uint8Array): { qfmt: string; afmt: string } {
  const decoder = new TextDecoder("utf-8", { fatal: false, ignoreBOM: false });
  let qfmt = "";
  let afmt = "";
  let offset = 0;
  while (offset < bytes.length) {
    const [tag, nextPos] = readVarint(bytes, offset);
    if (nextPos === offset) break;
    offset = nextPos;
    const fieldNumber = tag >>> 3;
    const wireType = tag & 0x07;
    if (wireType === 2) {
      const [len, dataStart] = readVarint(bytes, offset);
      const dataEnd = dataStart + len;
      if (dataEnd > bytes.length) break;
      if (fieldNumber === 1) {
        qfmt = decoder.decode(bytes.subarray(dataStart, dataEnd));
      } else if (fieldNumber === 2) {
        afmt = decoder.decode(bytes.subarray(dataStart, dataEnd));
      }
      offset = dataEnd;
    } else if (wireType === 0) {
      const [, after] = readVarint(bytes, offset);
      offset = after;
    } else if (wireType === 1) {
      offset += 8;
    } else if (wireType === 5) {
      offset += 4;
    } else {
      break;
    }
  }
  return { qfmt, afmt };
}

function tryParseJsonMediaManifest(
  bytes: Uint8Array,
): Record<string, string> | null {
  // Never trim arbitrary binary bytes: protobuf MediaEntries starts with 0x0a ('\n')
  // which `.trim()` strips, and a 123-byte entry starts with 0x7b ('{')!
  // Check raw leading bytes for valid JSON object start without binary control bytes.
  let first = 0;
  while (
    first < bytes.length &&
    (bytes[first] === 0x20 ||
      bytes[first] === 0x09 ||
      bytes[first] === 0x0d ||
      bytes[first] === 0x0a)
  ) {
    // Protobuf field 1 length-delimited starts with 0x0a; JSON manifests start with '{'
    // (or UTF-8 BOM + '{'), never a single 0x0a followed by binary length + 0x0a.
    if (first === 0 && bytes[0] === 0x0a && bytes.length > 2 && bytes[2] === 0x0a) {
      return null;
    }
    first += 1;
  }
  if (first >= bytes.length || bytes[first] !== 0x7b) {
    return null;
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false })
      .decode(bytes)
      .trim();
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const mapping: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string") {
        mapping[k] = v;
      }
    }
    return mapping;
  } catch {
    return null;
  }
}

function parseMediaFiles(
  files: Record<string, Uint8Array>,
): Record<string, Uint8Array> {
  const manifestRaw = files["media"];
  if (!manifestRaw || manifestRaw.length === 0) {
    return {};
  }

  let mapping: Record<string, string> = {};
  try {
    const manifestBytes = isZstd(manifestRaw)
      ? zstdDecompress(manifestRaw)
      : manifestRaw;
    const jsonMap = tryParseJsonMediaManifest(manifestBytes);
    mapping = jsonMap ?? parseProtobufMediaManifest(manifestBytes);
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

/**
 * Strips Anki's custom `COLLATE unicase` from Schema v18 `sqlite_master` DDL so
 * standard `sql.js` WASM can query `decks`, `notetypes`, `fields`, and `templates`
 * without failing with `no query solution` / `no such collation sequence: unicase`.
 */
function stripUnicaseCollation(db: Database): void {
  try {
    const check = db.exec(
      "SELECT 1 FROM sqlite_master WHERE sql LIKE '%unicase%' LIMIT 1",
    );
    if (!check.length || !check[0].values.length) return;
    db.exec("PRAGMA writable_schema = ON;");
    db.exec(
      `UPDATE sqlite_master
       SET sql = REPLACE(
         REPLACE(
           REPLACE(
             REPLACE(sql, ' COLLATE unicase', ''),
             ' collate unicase', ''
           ),
           ' COLLATE "unicase"', ''
         ),
         ' collate "unicase"', ''
       )
       WHERE sql LIKE '%unicase%';`,
    );
    db.exec("PRAGMA writable_schema = RESET;");
    // Force SQLite to reload the updated schema immediately
    db.exec("SELECT count(*) FROM sqlite_master;");
  } catch {
    // Non-fatal if DB doesn't support writable_schema
  }
}

function tableExists(db: Database, tableName: string): boolean {
  const res = db.exec(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='${tableName.replace(/'/g, "''")}'`,
  );
  return res.length > 0 && res[0].values.length > 0;
}

function tableHasColumn(
  db: Database,
  tableName: string,
  columnName: string,
): boolean {
  try {
    const res = db.exec(`PRAGMA table_info('${tableName.replace(/'/g, "''")}')`);
    if (!res.length) return false;
    return res[0].values.some(
      (row) => String(row[1] ?? "").toLowerCase() === columnName.toLowerCase(),
    );
  } catch {
    return false;
  }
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

  // Modern Anki 2.1.50+ normalized notetypes + fields + templates tables
  if (tableExists(db, "notetypes")) {
    try {
      const hasConfig = tableHasColumn(db, "notetypes", "config");
      const ntRes = db.exec(
        hasConfig
          ? "SELECT id, name, config FROM notetypes"
          : "SELECT id, name FROM notetypes",
      );

      const fieldMap = new Map<number, Array<{ ord: number; name: string }>>();
      if (tableExists(db, "fields")) {
        try {
          const fldRes = db.exec("SELECT ntid, ord, name FROM fields");
          if (fldRes.length > 0) {
            for (const row of fldRes[0].values) {
              const ntid = Number(row[0]);
              const ord = Number(row[1] ?? 0);
              const name = String(row[2] ?? "");
              const list = fieldMap.get(ntid) ?? [];
              list.push({ ord, name });
              fieldMap.set(ntid, list);
            }
          }
        } catch {
          // Keep partial notetypes even if fields query fails
        }
      }

      const templateMap = new Map<number, Map<number, CardTemplateMeta>>();
      if (tableExists(db, "templates")) {
        try {
          const tmplHasConfig = tableHasColumn(db, "templates", "config");
          const tmplRes = db.exec(
            tmplHasConfig
              ? "SELECT ntid, ord, name, config FROM templates"
              : "SELECT ntid, ord, name FROM templates",
          );
          if (tmplRes.length > 0) {
            for (const row of tmplRes[0].values) {
              const ntid = Number(row[0]);
              const ord = Number(row[1] ?? 0);
              const name = String(row[2] ?? `Card ${ord + 1}`);
              const rawCfg = tmplHasConfig ? row[3] : null;
              const cfgBytes =
                rawCfg instanceof Uint8Array ? rawCfg : new Uint8Array(0);
              const { qfmt, afmt } =
                cfgBytes.length > 0
                  ? parseTemplateConfig(cfgBytes)
                  : { qfmt: "", afmt: "" };
              let byOrd = templateMap.get(ntid);
              if (!byOrd) {
                byOrd = new Map<number, CardTemplateMeta>();
                templateMap.set(ntid, byOrd);
              }
              byOrd.set(ord, { ord, name, qfmt, afmt });
            }
          }
        } catch {
          // Non-fatal; fallback rendering still works
        }
      }

      if (ntRes.length > 0) {
        for (const row of ntRes[0].values) {
          const id = Number(row[0]);
          const name = String(row[1] ?? "Basic");
          const rawConfig = hasConfig ? row[2] : null;
          const configIsCloze =
            rawConfig instanceof Uint8Array && rawConfig.length > 0
              ? parseNotetypeConfigIsCloze(rawConfig)
              : false;
          if (Number.isFinite(id)) {
            const sortedFields = (fieldMap.get(id) ?? [])
              .sort((a, b) => a.ord - b.ord)
              .map((f, idx) => f.name || `Field ${idx + 1}`);
            models.set(id, {
              name,
              isCloze: configIsCloze || name.toLowerCase().includes("cloze"),
              fieldNames: sortedFields,
              templates: templateMap.get(id) ?? new Map(),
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
            tmpls?: Array<{
              name?: string;
              ord?: number;
              qfmt?: string;
              afmt?: string;
            }>;
          }
        >;
        for (const [idStr, meta] of Object.entries(parsed)) {
          const id = Number(idStr);
          if (!Number.isFinite(id)) continue;
          const sortedFields = [...(meta.flds ?? [])]
            .sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0))
            .map((f, idx) => f.name || `Field ${idx + 1}`);
          const templates = new Map<number, CardTemplateMeta>();
          for (let i = 0; i < (meta.tmpls ?? []).length; i++) {
            const t = meta.tmpls![i];
            const ord = typeof t.ord === "number" ? t.ord : i;
            templates.set(ord, {
              ord,
              name: t.name || `Card ${ord + 1}`,
              qfmt: t.qfmt ?? "",
              afmt: t.afmt ?? "",
            });
          }
          models.set(id, {
            name: meta.name || "Basic",
            isCloze:
              meta.type === 1 ||
              (meta.name ?? "").toLowerCase().includes("cloze"),
            fieldNames: sortedFields,
            templates,
          });
        }
      }
    } catch {
      // Ignore malformed col.models
    }
  }

  return models;
}

const IMAGE_OCCLUSION_DATA_RE = /image-occlusion:rect:/i;

function isFieldPopulated(field: AnkiFieldValue | undefined): boolean {
  if (!field) return false;
  if (field.text.trim().length > 0) return true;
  if (/<img\b/i.test(field.html) || /\[sound:/i.test(field.html)) return true;
  return false;
}

/**
 * Evaluates an Anki Mustache template (`qfmt` or `afmt`) against a note's fields.
 * Supports `{{#Field}}`, `{{^Field}}`, `{{FrontSide}}`, `{{cloze:Field}}`,
 * `{{type:Field}}`, `{{text:Field}}`, `{{hint:Field}}`, `{{furigana:Field}}`, etc.
 */
function renderAnkiTemplate(
  template: string,
  fields: AnkiFieldValue[],
  options: {
    side: "front" | "back";
    ord: number;
    frontHtml?: string;
  },
): string {
  if (!template) return "";

  const fieldByLower = new Map<string, AnkiFieldValue>();
  for (const field of fields) {
    fieldByLower.set(field.name.trim().toLowerCase(), field);
  }
  const lookupField = (name: string): AnkiFieldValue | undefined =>
    fieldByLower.get(name.trim().toLowerCase());

  let rendered = template
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");

  // For back templates that wrap `{{FrontSide}}<hr id=answer>...`, strip the
  // repeated FrontSide prefix on non-cloze cards so backHtml contains the answer cleanly.
  if (options.side === "back") {
    const frontSideHrRe =
      /^\s*\{\{\s*FrontSide\s*\}\}\s*(?:<br\s*\/?>|\s)*<hr\b[^>]*id\s*=\s*["']?answer["']?[^>]*\/?>\s*/i;
    if (frontSideHrRe.test(rendered)) {
      rendered = rendered.replace(frontSideHrRe, "");
    }
  }

  // Resolve conditional blocks `{{#Field}}...{{/Field}}` and `{{^Field}}...{{/Field}}`
  // from innermost outward (up to 12 passes to guard against malformed templates).
  const conditionalRe =
    /\{\{([#^])\s*([^{}]+?)\s*\}\}((?:(?!\{\{[#^]).)*?)\{\{\/\s*\2\s*\}\}/gis;
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    rendered = rendered.replace(
      conditionalRe,
      (_match, op: string, rawName: string, inner: string) => {
        changed = true;
        const fieldName = rawName.includes(":")
          ? rawName.slice(rawName.lastIndexOf(":") + 1)
          : rawName;
        const populated = isFieldPopulated(lookupField(fieldName));
        if (op === "#") return populated ? inner : "";
        return populated ? "" : inner;
      },
    );
    if (!changed) break;
  }

  // Replace `{{FrontSide}}` if still referenced elsewhere in the template
  rendered = rendered.replace(
    /\{\{\s*FrontSide\s*\}\}/gi,
    () => options.frontHtml ?? "",
  );

  // Replace field placeholders `{{Field}}` and `{{filter:Field}}`
  const SPECIAL_FIELDS = new Set([
    "tags",
    "type",
    "deck",
    "subdeck",
    "card",
    "cardflag",
    "frontside",
  ]);

  rendered = rendered.replace(
    /\{\{\s*([^{}]+?)\s*\}\}/g,
    (fullMatch, rawExpr: string) => {
      // Leave Anki cloze deletions untouched if somehow present literally
      if (/^c\d+::/i.test(rawExpr)) return fullMatch;

      const expr = rawExpr.trim();
      const lowerExpr = expr.toLowerCase();
      if (SPECIAL_FIELDS.has(lowerExpr) || lowerExpr.startsWith("tts ")) {
        return "";
      }

      const colonIdx = expr.lastIndexOf(":");
      const filter =
        colonIdx >= 0 ? expr.slice(0, colonIdx).trim().toLowerCase() : "";
      const fieldName =
        colonIdx >= 0 ? expr.slice(colonIdx + 1).trim() : expr;

      if (SPECIAL_FIELDS.has(fieldName.toLowerCase())) {
        return "";
      }

      const field = lookupField(fieldName);
      if (!field) return "";

      if (filter.includes("cloze")) {
        return options.side === "front"
          ? renderClozeFront(field.html, options.ord)
          : renderClozeBack(field.html, options.ord);
      }
      if (filter === "text") {
        return escapeHtmlAttr(field.text);
      }
      if (filter === "type") {
        // On front, `{{type:Back}}` renders a typing input box in Anki; don't spoil the answer!
        return options.side === "front" ? "" : field.html;
      }
      return field.html;
    },
  );

  return rendered.trim();
}

let cachedSqlJsPromise: Promise<SqlJsStatic> | null = null;

async function defaultSqlJsLoader(): Promise<SqlJsStatic> {
  if (!cachedSqlJsPromise) {
    cachedSqlJsPromise = (async () => {
      const mod = await import("sql.js");
      const initSqlJs =
        (mod.default as unknown as (
          cfg?: Record<string, unknown>,
        ) => Promise<SqlJsStatic>) ??
        (mod as unknown as (
          cfg?: Record<string, unknown>,
        ) => Promise<SqlJsStatic>);
      return initSqlJs({
        locateFile: () => "/wasm/sql-wasm.wasm",
      });
    })();
  }
  return cachedSqlJsPromise;
}

/**
 * Parses an Anki `.apkg` (or `.colpkg`) binary buffer entirely in-browser.
 * Supports legacy `collection.anki2`, `collection.anki21`, and modern zstd-compressed
 * `collection.anki21b` (including Schema v18 `COLLATE unicase` tables, Protobuf `media`,
 * card templates, nested clozes, and Image Occlusion detection).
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
    try {
      dbBytes = isZstd(raw) ? zstdDecompress(raw) : raw;
    } catch {
      throw new Error(
        "Could not decompress the zstd collection database inside this .apkg file. Try re-exporting the deck from Anki.",
      );
    }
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
  let db: Database;
  try {
    db = new SQL.Database(dbBytes);
  } catch {
    throw new Error(
      "Could not open the SQLite database inside this .apkg archive. The file may be corrupted.",
    );
  }

  try {
    // Strip Anki's custom `COLLATE unicase` before querying Schema v18 tables
    stripUnicaseCollation(db);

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
      const isImageOcclusion =
        modelName.toLowerCase().includes("image occlusion") ||
        fields.some((f) => IMAGE_OCCLUSION_DATA_RE.test(f.html));

      const isCloze =
        !isImageOcclusion &&
        (Boolean(model?.isCloze) ||
          fields.some((f) => hasClozeSyntax(f.html)));

      let frontHtml = "";
      let backHtml = "";

      if (isImageOcclusion) {
        // Built-in Anki 23.10+ Image Occlusion fields:
        // [Occlusion, Image, Header, Back Extra, Comments]
        const fieldByLower = new Map(
          fields.map((f) => [f.name.trim().toLowerCase(), f]),
        );
        const headerField = fieldByLower.get("header") ?? fields[2];
        const imageField = fieldByLower.get("image") ?? fields[1];
        const backExtraField = fieldByLower.get("back extra") ?? fields[3];
        const commentsField = fieldByLower.get("comments") ?? fields[4];

        const frontParts = [headerField?.html, imageField?.html].filter(
          (part): part is string =>
            Boolean(part && part.trim() && !IMAGE_OCCLUSION_DATA_RE.test(part)),
        );
        const backParts = [backExtraField?.html, commentsField?.html].filter(
          (part): part is string =>
            Boolean(part && part.trim() && !IMAGE_OCCLUSION_DATA_RE.test(part)),
        );

        frontHtml =
          frontParts.join("<br />") ||
          `<div>Image Occlusion (Mask ${ord + 1})</div>`;
        backHtml =
          backParts.join("<hr />") ||
          frontParts.join("<br />") ||
          `<div>Image Occlusion answer (Mask ${ord + 1})</div>`;
      } else {
        // Prefer actual card template (`templates` in v18 / `tmpls` in v11)
        const template =
          model?.templates.get(isCloze ? 0 : ord) ?? model?.templates.get(ord);

        if (template && template.qfmt.trim()) {
          frontHtml = renderAnkiTemplate(template.qfmt, fields, {
            side: "front",
            ord,
          });
          backHtml = template.afmt.trim()
            ? renderAnkiTemplate(template.afmt, fields, {
                side: "back",
                ord,
                frontHtml,
              })
            : "";
        }

        // Fallback if template was missing or evaluated empty
        if (!frontHtml && !backHtml) {
          if (isCloze) {
            const clozeFieldIdx = fields.findIndex((f) =>
              hasClozeSyntax(f.html),
            );
            const targetIdx = clozeFieldIdx >= 0 ? clozeFieldIdx : 0;
            const clozeSource = fields[targetIdx]?.html ?? primaryHtml;
            frontHtml = renderClozeFront(clozeSource, ord);
            const revealed = renderClozeBack(clozeSource, ord);
            const extras = fields
              .filter((_, idx) => idx !== targetIdx)
              .filter((f) => isFieldPopulated(f))
              .map((f) => f.html)
              .join("<hr />");
            backHtml = extras ? `${revealed}<hr />${extras}` : revealed;
          } else if (ord === 1 && modelName.toLowerCase().includes("reversed")) {
            frontHtml = secondaryHtml || primaryHtml;
            backHtml = primaryHtml;
          } else {
            frontHtml = primaryHtml;
            if (fields.length > 2) {
              const extras = fields
                .slice(2)
                .filter((f) => f.text.length > 0)
                .map(
                  (f) =>
                    `<div><strong>${escapeHtmlAttr(f.name)}:</strong> ${f.html}</div>`,
                )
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
        ...(isImageOcclusion ? { isImageOcclusion: true } : {}),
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

export function escapeCsvCell(
  value: string,
  delimiter: "," | "\t" = ",",
): string {
  const needsQuotes =
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r");
  if (!needsQuotes) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Exports parsed Anki cards into RFC-4180 CSV or TSV suitable for Excel, Google Sheets,
 * Notion, Quizlet, or Bonsai import.
 */
export function exportCardsToCsv(
  cards: ParsedAnkiCard[],
  options: CsvExportOptions = {},
): string {
  const delimiter = options.delimiter ?? ",";
  const includeHeader = options.includeHeader ?? true;
  const stripHtml = options.stripHtml ?? true;
  const includeDeck = options.includeDeck ?? true;
  const includeTags = options.includeTags ?? true;
  const includeNoteType = options.includeNoteType ?? false;
  const includeAllFields = options.includeAllFields ?? false;
  const utf8Bom = options.utf8Bom ?? true;

  const rows: string[][] = [];

  if (includeHeader) {
    const header = ["Front", "Back"];
    if (includeDeck) header.push("Deck");
    if (includeTags) header.push("Tags");
    if (includeNoteType) header.push("Note Type");
    if (includeAllFields) header.push("All Fields");
    rows.push(header);
  }

  for (const card of cards) {
    const front = stripHtml ? card.frontText : card.frontHtml;
    const back = stripHtml ? card.backText : card.backHtml;
    const row = [front, back];
    if (includeDeck) row.push(card.deckName);
    if (includeTags) row.push(card.tags.join(" "));
    if (includeNoteType) row.push(card.modelName);
    if (includeAllFields) {
      const joined = card.fields
        .map((f) => `${f.name}: ${stripHtml ? f.text : f.html}`)
        .join(" | ");
      row.push(joined);
    }
    rows.push(row);
  }

  const csvBody = rows
    .map((cols) => cols.map((c) => escapeCsvCell(c, delimiter)).join(delimiter))
    .join("\r\n");

  return utf8Bom ? `\uFEFF${csvBody}` : csvBody;
}
