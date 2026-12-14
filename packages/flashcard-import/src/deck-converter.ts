import {
  DeckDocumentV1Schema,
  type DeckDocumentV1,
  type FlashcardItem,
} from "../../contracts/src/deck";
import {
  decodeHtmlEntities,
  type ParsedAnkiCard,
  type ParsedAnkiDeck,
} from "./anki-parser";
import type { ColumnMapping, ParsedDelimitedResult } from "./delimited-parser";

export const MAX_CARDS_PER_BONSAI_DECK = 500;
/** Safe margin under server's 2 MiB `MAX_DECK_BYTES` limit (includes JSON envelope). */
export const MAX_BONSAI_DECK_BYTES = 1_850_000;

const MAX_TITLE_LEN = 200;
const MAX_DESC_LEN = 1_000;
const MAX_SUBJECT_LEN = 80;
const MAX_FRONT_LEN = 4_000;
const MAX_BACK_LEN = 8_000;
const MAX_HINT_LEN = 1_000;
const MAX_TOPIC_LEN = 80;
const MAX_TAG_LEN = 40;
const MAX_CARD_TAGS = 10;
const MAX_DECK_TAGS = 20;

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const TEXT_ENCODER = new TextEncoder();

export interface DeckConversionStats {
  totalInputCards: number;
  importedCards: number;
  skippedEmpty: number;
  skippedImageOcclusion: number;
  skippedDuplicates: number;
  cardsWithMedia: number;
  truncatedFields: number;
  truncatedTags: number;
  splitIntoDecks: number;
}

export interface DeckConversionResult {
  decks: DeckDocumentV1[];
  stats: DeckConversionStats;
  warnings: string[];
}

export interface AnkiToBonsaiOptions {
  title?: string;
  description?: string;
  subject?: string;
  selectedDeck?: string; // "all" or exact subdeck name
  splitBySubdeck?: boolean;
  deduplicate?: boolean;
  skipImageOcclusion?: boolean;
}

export interface DelimitedToBonsaiOptions {
  title?: string;
  description?: string;
  subject?: string;
  mapping?: ColumnMapping;
  convertHtml?: boolean;
  deduplicate?: boolean;
  splitByDeckColumn?: boolean;
}

function stripControlChars(value: string): string {
  return value.replace(CONTROL_CHARS_RE, " ").replace(/\s+/g, " ").trim();
}

function clampString(
  value: string,
  maxLen: number,
  counter?: { truncated: number },
): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLen) return trimmed;
  if (counter) counter.truncated += 1;
  return `${trimmed.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

/**
 * Normalizes tags to Bonsai's contract (`1..40` chars, no leading `#`, no control chars,
 * deduplicated case-insensitively). For deep AnKing hierarchical tags like
 * `#AK_Step1_v12::#FirstAid::04_Cardiology::Pathology::Arrhythmias`, keeps the most
 * informative trailing segments within 40 characters.
 */
export function sanitizeBonsaiTags(
  rawTags: string[],
  maxCount: number,
  counter?: { truncated: number },
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of rawTags) {
    let cleaned = stripControlChars(raw).replace(/^#+/, "").trim();
    if (!cleaned) continue;

    if (cleaned.length > MAX_TAG_LEN) {
      if (counter) counter.truncated += 1;
      if (cleaned.includes("::")) {
        const parts = cleaned
          .split("::")
          .map((p) => p.replace(/^#+/, "").trim())
          .filter(Boolean);
        // Keep trailing segments that fit within MAX_TAG_LEN
        let acc = "";
        for (let i = parts.length - 1; i >= 0; i--) {
          const candidate = acc ? `${parts[i]}::${acc}` : parts[i];
          if (candidate.length <= MAX_TAG_LEN) {
            acc = candidate;
          } else {
            break;
          }
        }
        cleaned = acc || parts[parts.length - 1]?.slice(0, MAX_TAG_LEN) || cleaned.slice(0, MAX_TAG_LEN);
      } else {
        cleaned = cleaned.slice(0, MAX_TAG_LEN).trim();
      }
    }

    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxCount) {
      if (counter && rawTags.length > maxCount) counter.truncated += 1;
      break;
    }
  }

  return out;
}

/**
 * Normalizes Anki MathJax (`\(...\)`, `\[...\]`) and legacy LaTeX
 * (`[latex]...[/latex]`, `[$]...[/$]`, `[$$]...[/$$]`) into Bonsai KaTeX
 * (`$...$` and `$$...$$`).
 */
export function normalizeAnkiMath(input: string): string {
  if (!input) return "";
  let text = input;

  // Display math: \[ ... \] -> $$ ... $$
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_m, expr: string) => {
    const clean = expr.trim();
    return clean ? `\n$$\n${clean}\n$$\n` : "";
  });

  // Inline math: \( ... \) -> $ ... $
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_m, expr: string) => {
    const clean = expr.trim();
    return clean ? `$${clean}$` : "";
  });

  // Legacy Anki display LaTeX: [$$] ... [/$$]
  text = text.replace(/\[\$\$\]([\s\S]*?)\[\/\$\$\]/gi, (_m, expr: string) => {
    const clean = expr.trim();
    return clean ? `\n$$\n${clean}\n$$\n` : "";
  });

  // Legacy Anki inline LaTeX: [$] ... [/$]
  text = text.replace(/\[\$\]([\s\S]*?)\[\/\$\]/gi, (_m, expr: string) => {
    const clean = expr.trim();
    return clean ? `$${clean}$` : "";
  });

  // Legacy Anki [latex] ... [/latex]
  text = text.replace(/\[latex\]([\s\S]*?)\[\/latex\]/gi, (_m, expr: string) => {
    const clean = expr.trim();
    if (!clean) return "";
    if (clean.includes("\n") || /\\begin\{/.test(clean)) {
      return `\n$$\n${clean}\n$$\n`;
    }
    return `$${clean}$`;
  });

  return text;
}

/**
 * Converts Anki HTML to clean Markdown compatible with Bonsai's `RichMarkdown` renderer:
 * - Preserves bold, italic, strikethrough, inline/fenced code, headings, lists, blockquotes
 * - Converts MathJax/LaTeX delimiters to KaTeX (`$...$` / `$$...$$`)
 * - Renders cloze placeholders (`[…]`/`[hint]`) and bold cloze answers (`**answer**`)
 * - Strips unsupported `<img>` and `[sound:...]` tags cleanly (preserving meaningful alt text)
 */
export function ankiHtmlToMarkdown(html: string): string {
  if (!html) return "";

  let text = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\[sound:([^\]]+)\]/gi, "");

  // Normalize MathJax/LaTeX before HTML transformations
  text = normalizeAnkiMath(text);

  // Extract fenced <pre><code> blocks into placeholders so inner whitespace is preserved
  const codeBlocks: string[] = [];
  text = text.replace(
    /<pre\b[^>]*>(?:\s*<code\b[^>]*>)?([\s\S]*?)(?:<\/code>\s*)?<\/pre>/gi,
    (_m, inner: string) => {
      const decoded = decodeHtmlEntities(inner.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""));
      const token = `@@BONSAI_CODE_BLOCK_${codeBlocks.length}@@`;
      codeBlocks.push(`\n\`\`\`\n${decoded.trim()}\n\`\`\`\n`);
      return token;
    },
  );

  // Ruby annotations (Japanese furigana): <ruby>日本語<rt>にほんご</rt></ruby> -> 日本語 (にほんご)
  text = text
    .replace(/<rp\b[^>]*>[\s\S]*?<\/rp>/gi, "")
    .replace(/<ruby\b[^>]*>([\s\S]*?)<\/ruby>/gi, (_m, inner: string) =>
      inner.replace(
        /([\s\S]*?)<rt\b[^>]*>([\s\S]*?)<\/rt>/gi,
        (_r, base: string, rt: string) => {
          const cleanBase = base.replace(/<[^>]+>/g, "").trim();
          const cleanRt = rt.replace(/<[^>]+>/g, "").trim();
          if (!cleanRt) return cleanBase;
          return cleanBase ? `${cleanBase} (${cleanRt})` : cleanRt;
        },
      ),
    );

  // Cloze markers generated by renderClozeFront / renderClozeBack
  text = text.replace(
    /<mark\b[^>]*class=["']anki-cloze-answer["'][^>]*>([\s\S]*?)<\/mark>/gi,
    (_m, inner: string) => {
      const clean = inner.trim();
      return clean ? `**${clean}**` : "";
    },
  );
  text = text.replace(
    /<span\b[^>]*class=["']anki-cloze["'][^>]*>([\s\S]*?)<\/span>/gi,
    (_m, inner: string) => inner.trim(),
  );

  // Inline formatting
  text = text
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
      const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, "")).trim();
      return clean ? `\`${clean.replace(/`/g, "'")}\`` : "";
    })
    .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, (_m, inner: string) => {
      const clean = inner.trim();
      return clean ? `**${clean}**` : "";
    })
    .replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, (_m, inner: string) => {
      const clean = inner.trim();
      return clean ? `*${clean}*` : "";
    })
    .replace(/<(?:s|strike|del)\b[^>]*>([\s\S]*?)<\/(?:s|strike|del)>/gi, (_m, inner: string) => {
      const clean = inner.trim();
      return clean ? `~~${clean}~~` : "";
    });

  // Safe HTTP(S) links
  text = text.replace(
    /<a\b[^>]*href\s*=\s*(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)')[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, h1: string, h2: string, label: string) => {
      const url = (h1 || h2 || "").trim();
      const cleanLabel = label.replace(/<[^>]+>/g, "").trim() || url;
      return `[${cleanLabel}](${url})`;
    },
  );

  // Headings
  text = text.replace(
    /<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi,
    (_m, level: string, inner: string) => {
      const clean = inner.replace(/<[^>]+>/g, "").trim();
      return clean ? `\n${"#".repeat(Number(level))} ${clean}\n` : "";
    },
  );

  // Ordered & unordered lists
  text = text.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_m, body: string) => {
    let num = 0;
    const items = body.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_li, item: string) => {
      num += 1;
      const clean = item.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").trim();
      return clean ? `\n${num}. ${clean}` : "";
    });
    return `\n${items}\n`;
  });
  text = text.replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_m, body: string) => {
    const items = body.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_li, item: string) => {
      const clean = item.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").trim();
      return clean ? `\n- ${clean}` : "";
    });
    return `\n${items}\n`;
  });
  text = text.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, item: string) => {
    const clean = item.replace(/<[^>]+>/g, "").trim();
    return clean ? `\n- ${clean}` : "";
  });

  // Blockquotes
  text = text.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
    const clean = inner.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim();
    if (!clean) return "";
    return `\n${clean
      .split("\n")
      .map((line) => `> ${line.trim()}`)
      .join("\n")}\n`;
  });

  // Images: preserve non-filename alt text, drop raw img tags
  text = text.replace(
    /<img\b[^>]*alt\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi,
    (_m, a1: string, a2: string) => {
      const alt = (a1 || a2 || "").trim();
      if (!alt || /\.(?:png|jpe?g|gif|webp|svg)$/i.test(alt)) return "";
      return `[${alt}]`;
    },
  );

  // Line breaks & block dividers
  text = text
    .replace(/<hr\b[^>]*\/?>/gi, "\n\n---\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[5-6])>/gi, "\n")
    .replace(/<(td|th)\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "");

  text = decodeHtmlEntities(text);

  // Restore fenced code blocks
  for (let i = 0; i < codeBlocks.length; i++) {
    text = text.replace(`@@BONSAI_CODE_BLOCK_${i}@@`, codeBlocks[i]);
  }

  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function estimateDeckBytes(deck: DeckDocumentV1): number {
  return TEXT_ENCODER.encode(JSON.stringify(deck)).byteLength;
}

function chunkCardsIntoValidDecks(
  baseTitle: string,
  cards: FlashcardItem[],
  meta: {
    description?: string;
    subject?: string;
    tags?: string[];
  },
): DeckDocumentV1[] {
  if (cards.length === 0) return [];

  const batches: FlashcardItem[][] = [];
  let current: FlashcardItem[] = [];
  let currentByteEstimate = 256;

  for (const card of cards) {
    const cardBytes = TEXT_ENCODER.encode(JSON.stringify(card)).byteLength + 2;
    const wouldExceedCount = current.length >= MAX_CARDS_PER_BONSAI_DECK;
    const wouldExceedBytes =
      current.length > 0 &&
      currentByteEstimate + cardBytes > MAX_BONSAI_DECK_BYTES;

    if (wouldExceedCount || wouldExceedBytes) {
      batches.push(current);
      current = [];
      currentByteEstimate = 256;
    }
    current.push(card);
    currentByteEstimate += cardBytes;
  }
  if (current.length > 0) {
    batches.push(current);
  }

  const totalParts = batches.length;
  const result: DeckDocumentV1[] = [];

  for (let i = 0; i < batches.length; i++) {
    const partSuffix = totalParts > 1 ? ` (Part ${i + 1} of ${totalParts})` : "";
    const maxBaseLen = Math.max(1, MAX_TITLE_LEN - partSuffix.length);
    const trimmedBase =
      baseTitle.length > maxBaseLen
        ? `${baseTitle.slice(0, maxBaseLen - 1).trimEnd()}…`
        : baseTitle;
    const title = stripControlChars(`${trimmedBase}${partSuffix}`) || "Imported Flashcards";

    // Assign fresh valid IDs per deck (`c1`, `c2`, ...)
    const indexedCards = batches[i].map((card, idx) => ({
      ...card,
      id: `c${idx + 1}`,
    }));

    const candidate: DeckDocumentV1 = {
      schemaVersion: 1,
      kind: "deck",
      title,
      ...(meta.description ? { description: meta.description } : {}),
      ...(meta.subject ? { subject: meta.subject } : {}),
      ...(meta.tags && meta.tags.length > 0 ? { tags: meta.tags } : {}),
      cards: indexedCards,
    };

    // Double-check exact byte budget & Zod schema validity
    if (estimateDeckBytes(candidate) > MAX_BONSAI_DECK_BYTES && indexedCards.length > 1) {
      const mid = Math.ceil(indexedCards.length / 2);
      result.push(
        ...chunkCardsIntoValidDecks(baseTitle, indexedCards.slice(0, mid), meta),
        ...chunkCardsIntoValidDecks(baseTitle, indexedCards.slice(mid), meta),
      );
      continue;
    }

    result.push(DeckDocumentV1Schema.parse(candidate));
  }

  return result;
}

function formatSubdeckTopic(deckName: string, counter: { truncated: number }): string | undefined {
  const cleaned = stripControlChars(deckName);
  if (!cleaned || cleaned.toLowerCase() === "default") return undefined;
  const readable = cleaned.replace(/::/g, " / ");
  return clampString(readable, MAX_TOPIC_LEN, counter);
}

/**
 * Converts a parsed Anki `.apkg` deck into one or more schema-validated Bonsai
 * `DeckDocumentV1` payloads ready for `POST /v1/decks` or staged cloning.
 */
export function convertAnkiToBonsaiDecks(
  parsed: ParsedAnkiDeck,
  options: AnkiToBonsaiOptions = {},
): DeckConversionResult {
  const warnings: string[] = [];
  const fieldTrunc = { truncated: 0 };
  const tagTrunc = { truncated: 0 };

  const selectedDeck = options.selectedDeck ?? "all";
  const deduplicate = options.deduplicate ?? false;
  const skipImageOcclusion = options.skipImageOcclusion ?? false;

  const sourceCards =
    selectedDeck !== "all"
      ? parsed.cards.filter((c) => c.deckName === selectedDeck)
      : parsed.cards;

  const stats: DeckConversionStats = {
    totalInputCards: sourceCards.length,
    importedCards: 0,
    skippedEmpty: 0,
    skippedImageOcclusion: 0,
    skippedDuplicates: 0,
    cardsWithMedia: 0,
    truncatedFields: 0,
    truncatedTags: 0,
    splitIntoDecks: 0,
  };

  // Group cards either by subdeck or into a single deck
  const groups = new Map<string, ParsedAnkiCard[]>();
  const defaultTitle =
    stripControlChars(
      options.title ||
        (selectedDeck !== "all"
          ? selectedDeck.replace(/::/g, " — ")
          : parsed.decks.length === 1 && parsed.decks[0] !== "Default"
            ? parsed.decks[0].replace(/::/g, " — ")
            : parsed.fileName.replace(/\.(apkg|colpkg)$/i, "") || "Imported Anki Deck"),
    ) || "Imported Anki Deck";

  if (options.splitBySubdeck && selectedDeck === "all" && parsed.decks.length > 1) {
    for (const card of sourceCards) {
      const groupTitle =
        stripControlChars(card.deckName.replace(/::/g, " — ")) || defaultTitle;
      const list = groups.get(groupTitle) ?? [];
      list.push(card);
      groups.set(groupTitle, list);
    }
  } else {
    groups.set(defaultTitle, sourceCards);
  }

  const allDecks: DeckDocumentV1[] = [];
  const seenPairs = new Set<string>();

  for (const [groupTitle, groupCards] of groups.entries()) {
    const convertedCards: FlashcardItem[] = [];
    const collectedTags: string[] = [];

    for (const card of groupCards) {
      if (card.mediaRefs.length > 0) {
        stats.cardsWithMedia += 1;
      }

      if (card.isImageOcclusion && skipImageOcclusion) {
        stats.skippedImageOcclusion += 1;
        continue;
      }

      const rawFront = ankiHtmlToMarkdown(card.frontHtml);
      const rawBack = ankiHtmlToMarkdown(card.backHtml);

      if (!rawFront || !rawBack) {
        // Image-only Anki cards produce empty text after stripping <img>
        stats.skippedEmpty += 1;
        continue;
      }

      const front = clampString(rawFront, MAX_FRONT_LEN, fieldTrunc);
      const back = clampString(rawBack, MAX_BACK_LEN, fieldTrunc);

      if (deduplicate) {
        const pairKey = `${front.toLowerCase()}\u0000${back.toLowerCase()}`;
        if (seenPairs.has(pairKey)) {
          stats.skippedDuplicates += 1;
          continue;
        }
        seenPairs.add(pairKey);
      }

      const cardTags = sanitizeBonsaiTags(card.tags, MAX_CARD_TAGS, tagTrunc);
      collectedTags.push(...card.tags);
      const topic = formatSubdeckTopic(card.deckName, fieldTrunc);

      convertedCards.push({
        id: `c${convertedCards.length + 1}`,
        front,
        back,
        ...(topic ? { topic } : {}),
        ...(cardTags.length > 0 ? { tags: cardTags } : {}),
      });
    }

    if (convertedCards.length === 0) continue;

    const deckTags = sanitizeBonsaiTags(collectedTags, MAX_DECK_TAGS, tagTrunc);
    const description = options.description
      ? clampString(stripControlChars(options.description), MAX_DESC_LEN, fieldTrunc)
      : `Imported from Anki (${parsed.fileName})`;
    const subject = options.subject
      ? clampString(stripControlChars(options.subject), MAX_SUBJECT_LEN, fieldTrunc)
      : undefined;

    const chunked = chunkCardsIntoValidDecks(groupTitle, convertedCards, {
      description,
      subject,
      tags: deckTags,
    });
    allDecks.push(...chunked);
    stats.importedCards += convertedCards.length;
  }

  stats.truncatedFields = fieldTrunc.truncated;
  stats.truncatedTags = tagTrunc.truncated;
  stats.splitIntoDecks = allDecks.length;

  if (stats.cardsWithMedia > 0) {
    warnings.push(
      `${stats.cardsWithMedia} ${stats.cardsWithMedia === 1 ? "card references" : "cards reference"} embedded Anki images or audio. Text and math were imported; media files are not stored in Bonsai decks yet.`,
    );
  }
  if (stats.skippedImageOcclusion > 0) {
    warnings.push(
      `Skipped ${stats.skippedImageOcclusion} Image Occlusion ${stats.skippedImageOcclusion === 1 ? "card" : "cards"}.`,
    );
  }
  if (stats.skippedEmpty > 0) {
    warnings.push(
      `Skipped ${stats.skippedEmpty} ${stats.skippedEmpty === 1 ? "card" : "cards"} with an empty front or back (e.g. image-only cards).`,
    );
  }
  if (stats.skippedDuplicates > 0) {
    warnings.push(
      `Removed ${stats.skippedDuplicates} duplicate ${stats.skippedDuplicates === 1 ? "card" : "cards"}.`,
    );
  }
  if (allDecks.length > 1 && !options.splitBySubdeck) {
    warnings.push(
      `Split into ${allDecks.length} decks to stay within Bonsai's 500-card / 2 MB per-deck limit.`,
    );
  }
  if (stats.truncatedTags > 0) {
    warnings.push(
      `Shortened or capped ${stats.truncatedTags} long tag entries to fit Bonsai's 40-character tag limit.`,
    );
  }

  return { decks: allDecks, stats, warnings };
}

function splitTagCell(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  // Support both comma-separated ("bio, exam 1") and Anki space-separated ("bio exam-1")
  if (trimmed.includes(",")) {
    return trimmed
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return trimmed.split(/\s+/).filter(Boolean);
}

/**
 * Converts parsed Quizlet / CSV / TSV / Anki-`.txt` rows into one or more
 * schema-validated Bonsai `DeckDocumentV1` payloads.
 */
export function convertDelimitedToBonsaiDecks(
  parsed: ParsedDelimitedResult,
  options: DelimitedToBonsaiOptions = {},
): DeckConversionResult {
  const warnings = [...parsed.warnings];
  const fieldTrunc = { truncated: 0 };
  const tagTrunc = { truncated: 0 };

  const mapping = options.mapping ?? parsed.suggestedMapping;
  const convertHtml = options.convertHtml ?? parsed.containsHtml;
  const deduplicate = options.deduplicate ?? false;

  const stats: DeckConversionStats = {
    totalInputCards: parsed.rows.length,
    importedCards: 0,
    skippedEmpty: 0,
    skippedImageOcclusion: 0,
    skippedDuplicates: 0,
    cardsWithMedia: 0,
    truncatedFields: 0,
    truncatedTags: 0,
    splitIntoDecks: 0,
  };

  const defaultTitle =
    stripControlChars(
      options.title ||
        parsed.ankiDirectives?.deckName?.replace(/::/g, " — ") ||
        "Imported Flashcards",
    ) || "Imported Flashcards";

  const formatCell = (value: string): string => {
    if (!value) return "";
    return convertHtml ? ankiHtmlToMarkdown(value) : value.trim();
  };

  const groups = new Map<string, string[][]>();
  const canSplitByDeck =
    Boolean(options.splitByDeckColumn) && mapping.deck !== null;

  if (canSplitByDeck && mapping.deck !== null) {
    for (const row of parsed.rows) {
      const rawDeck = stripControlChars(row[mapping.deck] ?? "").replace(
        /::/g,
        " — ",
      );
      const groupTitle = rawDeck || defaultTitle;
      const list = groups.get(groupTitle) ?? [];
      list.push(row);
      groups.set(groupTitle, list);
    }
  } else {
    groups.set(defaultTitle, parsed.rows);
  }

  const allDecks: DeckDocumentV1[] = [];
  const seenPairs = new Set<string>();

  for (const [groupTitle, rows] of groups.entries()) {
    const cards: FlashcardItem[] = [];
    const collectedTags: string[] = [];

    for (const row of rows) {
      const rawFront = formatCell(row[mapping.front] ?? "");
      const rawBack = formatCell(row[mapping.back] ?? "");

      if (!rawFront || !rawBack) {
        stats.skippedEmpty += 1;
        continue;
      }

      const front = clampString(rawFront, MAX_FRONT_LEN, fieldTrunc);
      const back = clampString(rawBack, MAX_BACK_LEN, fieldTrunc);

      if (deduplicate) {
        const pairKey = `${front.toLowerCase()}\u0000${back.toLowerCase()}`;
        if (seenPairs.has(pairKey)) {
          stats.skippedDuplicates += 1;
          continue;
        }
        seenPairs.add(pairKey);
      }

      const rawHint =
        mapping.hint !== null ? formatCell(row[mapping.hint] ?? "") : "";
      const hint = rawHint
        ? clampString(rawHint, MAX_HINT_LEN, fieldTrunc)
        : undefined;

      const rawTopicSource =
        mapping.topic !== null
          ? row[mapping.topic] ?? ""
          : !canSplitByDeck && mapping.deck !== null
            ? row[mapping.deck] ?? ""
            : "";
      const topic = rawTopicSource.trim()
        ? formatSubdeckTopic(rawTopicSource, fieldTrunc)
        : undefined;

      const rawTagTokens =
        mapping.tags !== null ? splitTagCell(row[mapping.tags] ?? "") : [];
      const cardTags = sanitizeBonsaiTags(rawTagTokens, MAX_CARD_TAGS, tagTrunc);
      collectedTags.push(...rawTagTokens);

      cards.push({
        id: `c${cards.length + 1}`,
        front,
        back,
        ...(hint ? { hint } : {}),
        ...(topic ? { topic } : {}),
        ...(cardTags.length > 0 ? { tags: cardTags } : {}),
      });
    }

    if (cards.length === 0) continue;

    const deckTags = sanitizeBonsaiTags(collectedTags, MAX_DECK_TAGS, tagTrunc);
    const description = options.description
      ? clampString(stripControlChars(options.description), MAX_DESC_LEN, fieldTrunc)
      : parsed.detectedMode === "quizlet"
        ? "Imported from Quizlet / text"
        : parsed.detectedMode === "anki-txt"
          ? "Imported from Anki text export"
          : "Imported from CSV / TSV";
    const subject = options.subject
      ? clampString(stripControlChars(options.subject), MAX_SUBJECT_LEN, fieldTrunc)
      : undefined;

    const chunked = chunkCardsIntoValidDecks(groupTitle, cards, {
      description,
      subject,
      tags: deckTags,
    });
    allDecks.push(...chunked);
    stats.importedCards += cards.length;
  }

  stats.truncatedFields = fieldTrunc.truncated;
  stats.truncatedTags = tagTrunc.truncated;
  stats.splitIntoDecks = allDecks.length;

  if (stats.skippedEmpty > 0) {
    warnings.push(
      `Skipped ${stats.skippedEmpty} ${stats.skippedEmpty === 1 ? "row" : "rows"} missing a front or back value.`,
    );
  }
  if (stats.skippedDuplicates > 0) {
    warnings.push(
      `Removed ${stats.skippedDuplicates} duplicate ${stats.skippedDuplicates === 1 ? "card" : "cards"}.`,
    );
  }
  if (allDecks.length > 1 && !canSplitByDeck) {
    warnings.push(
      `Split into ${allDecks.length} decks to stay within Bonsai's 500-card / 2 MB per-deck limit.`,
    );
  }

  return { decks: allDecks, stats, warnings };
}
