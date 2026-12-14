import { hasClozeSyntax, renderClozeBack, renderClozeFront, stripAnkiHtml } from "./anki-parser";

export type DelimitedInputMode = "auto" | "quizlet" | "csv";

export interface ColumnMapping {
  front: number;
  back: number;
  hint: number | null;
  topic: number | null;
  deck: number | null;
  tags: number | null;
}

export interface AnkiTxtDirectives {
  separator?: string;
  html?: boolean;
  deckName?: string;
  notetypeName?: string;
  deckColumn?: number; // 0-based
  tagsColumn?: number; // 0-based
  notetypeColumn?: number; // 0-based
  guidColumn?: number; // 0-based
  columns?: string[];
  directiveCount: number;
}

export interface ParseDelimitedOptions {
  mode?: DelimitedInputMode;
  termDelimiter?: string;
  rowDelimiter?: string;
  hasHeader?: boolean;
  stripHtml?: boolean;
  fileName?: string;
}

export interface ParsedDelimitedResult {
  detectedMode: "quizlet" | "csv" | "anki-txt";
  termDelimiter: string;
  rowDelimiter: string;
  hasHeader: boolean;
  headers: string[];
  rows: string[][];
  columnCount: number;
  suggestedMapping: ColumnMapping;
  ankiDirectives: AnkiTxtDirectives | null;
  containsHtml: boolean;
  warnings: string[];
}

const ANKI_SEPARATOR_MAP: Record<string, string> = {
  tab: "\t",
  comma: ",",
  semicolon: ";",
  colon: ":",
  space: " ",
  pipe: "|",
};

export function normalizeLineEndingsAndBom(raw: string): string {
  const withoutBom = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  return withoutBom.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function parseAnkiTxtDirectives(text: string): {
  directives: AnkiTxtDirectives | null;
  body: string;
} {
  const lines = text.split("\n");
  const directives: AnkiTxtDirectives = { directiveCount: 0 };
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx];
    if (!line.startsWith("#")) break;

    const sepMatch = /^#separator\s*:\s*(.+)$/i.exec(line);
    if (sepMatch) {
      const val = sepMatch[1].trim();
      const mapped = ANKI_SEPARATOR_MAP[val.toLowerCase()];
      directives.separator = mapped ?? (val === "\\t" ? "\t" : val);
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    const htmlMatch = /^#html\s*:\s*(true|false)$/i.exec(line);
    if (htmlMatch) {
      directives.html = htmlMatch[1].toLowerCase() === "true";
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    const deckColMatch = /^#deck\s+column\s*:\s*(\d+)$/i.exec(line);
    if (deckColMatch) {
      directives.deckColumn = Math.max(0, Number.parseInt(deckColMatch[1], 10) - 1);
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    const tagsColMatch = /^#tags\s+column\s*:\s*(\d+)$/i.exec(line);
    if (tagsColMatch) {
      directives.tagsColumn = Math.max(0, Number.parseInt(tagsColMatch[1], 10) - 1);
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    const noteTypeColMatch = /^#notetype\s+column\s*:\s*(\d+)$/i.exec(line);
    if (noteTypeColMatch) {
      directives.notetypeColumn = Math.max(
        0,
        Number.parseInt(noteTypeColMatch[1], 10) - 1,
      );
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    const guidColMatch = /^#guid\s+column\s*:\s*(\d+)$/i.exec(line);
    if (guidColMatch) {
      directives.guidColumn = Math.max(0, Number.parseInt(guidColMatch[1], 10) - 1);
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    const deckNameMatch = /^#deck\s*:\s*(.+)$/i.exec(line);
    if (deckNameMatch) {
      directives.deckName = deckNameMatch[1].trim();
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    const noteTypeNameMatch = /^#notetype\s*:\s*(.+)$/i.exec(line);
    if (noteTypeNameMatch) {
      directives.notetypeName = noteTypeNameMatch[1].trim();
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    const colsMatch = /^#columns\s*:\s*(.+)$/i.exec(line);
    if (colsMatch) {
      directives.columns = colsMatch[1]
        .split(/\t|,/)
        .map((c) => c.trim())
        .filter(Boolean);
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    // Unknown # line: only consume as comment if we already saw valid Anki directives
    if (directives.directiveCount > 0 && /^#[a-z ]+:/i.test(line)) {
      directives.directiveCount += 1;
      idx += 1;
      continue;
    }

    break;
  }

  if (directives.directiveCount === 0) {
    return { directives: null, body: text };
  }

  return {
    directives,
    body: lines.slice(idx).join("\n"),
  };
}

/**
 * Full RFC-4180 parser with unbalanced-quote detection.
 */
function parseRfc4180(
  text: string,
  delimiter: string,
): { rows: string[][]; hadUnbalancedQuote: boolean } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStart = true;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (fieldStart && ch === '"') {
      inQuotes = true;
      fieldStart = false;
      continue;
    }

    if (delimiter.length === 1 ? ch === delimiter : text.startsWith(delimiter, i)) {
      row.push(field);
      field = "";
      fieldStart = true;
      if (delimiter.length > 1) i += delimiter.length - 1;
      continue;
    }

    if (ch === "\n") {
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
      fieldStart = true;
      continue;
    }

    field += ch;
    fieldStart = false;
  }

  // Flush final row
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }

  return { rows, hadUnbalancedQuote: inQuotes };
}

function parseUnquotedDelimited(
  text: string,
  termDelimiter: string,
  rowDelimiter: string,
  limitToTwoColumns: boolean,
): string[][] {
  const rawRecords = text.split(rowDelimiter);
  const rows: string[][] = [];
  for (const record of rawRecords) {
    if (!record.trim()) continue;
    if (limitToTwoColumns && termDelimiter !== "\t") {
      const idx = record.indexOf(termDelimiter);
      if (idx >= 0) {
        rows.push([
          record.slice(0, idx).trim(),
          record.slice(idx + termDelimiter.length).trim(),
        ]);
      } else {
        rows.push([record.trim()]);
      }
    } else {
      rows.push(record.split(termDelimiter).map((cell) => cell.trim()));
    }
  }
  return rows;
}

function countOutsideQuotes(line: string, delim: string): number {
  let inQuotes = false;
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delim) {
      count += 1;
    }
  }
  return count;
}

function sniffDelimiterAndRowSep(
  body: string,
  preferredMode: DelimitedInputMode,
  fileName?: string,
): { termDelimiter: string; rowDelimiter: string; inferredMode: "quizlet" | "csv" } {
  const lowerFile = (fileName ?? "").toLowerCase();
  const lines = body
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return {
      termDelimiter: lowerFile.endsWith(".csv") ? "," : "\t",
      rowDelimiter: "\n",
      inferredMode: lowerFile.endsWith(".csv") ? "csv" : "quizlet",
    };
  }

  // Case 1: Single-line Quizlet "Comma + Semicolon" export (e.g. `Term,Def;Term2,Def2`)
  if (lines.length === 1 && preferredMode !== "csv") {
    const single = lines[0];
    const semiParts = single.split(";").filter((s) => s.trim().length > 0);
    if (
      semiParts.length >= 2 &&
      semiParts.every((p) => p.includes("\t") || p.includes(","))
    ) {
      const tabCount = semiParts.filter((p) => p.includes("\t")).length;
      return {
        termDelimiter: tabCount >= semiParts.length / 2 ? "\t" : ",",
        rowDelimiter: ";",
        inferredMode: "quizlet",
      };
    }
  }

  // Case 2: Blank-line separated (`\n\n`) multiline Quizlet export
  // Every paragraph has a tab on its first line, and at least one paragraph has
  // continuation lines without tabs.
  if (preferredMode !== "csv" && body.includes("\n\n")) {
    const paragraphs = body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (paragraphs.length >= 2) {
      const firstLinesHaveTab = paragraphs.every((p) =>
        p.split("\n")[0].includes("\t"),
      );
      const hasMultilineContinuation = paragraphs.some((p) => {
        const pLines = p.split("\n");
        return pLines.length > 1 && pLines.slice(1).some((l) => !l.includes("\t"));
      });
      if (firstLinesHaveTab && hasMultilineContinuation) {
        return {
          termDelimiter: "\t",
          rowDelimiter: "\n\n",
          inferredMode: "quizlet",
        };
      }
    }
  }

  // Score candidate delimiters (`\t`, `,`, `;`) across sample lines
  const sample = lines.slice(0, 25);
  const candidates: Array<"\t" | "," | ";"> = ["\t", ",", ";"];
  let bestDelim: "\t" | "," | ";" = lowerFile.endsWith(".csv") ? "," : "\t";
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sample.map((l) => countOutsideQuotes(l, delim));
    const nonZero = counts.filter((c) => c > 0);
    if (nonZero.length === 0) continue;

    // Consistency bonus when lines share the same column count
    const freq = new Map<number, number>();
    for (const c of nonZero) {
      freq.set(c, (freq.get(c) ?? 0) + 1);
    }
    const modeMatches = Math.max(...freq.values());
    const coverage = nonZero.length / sample.length;
    const consistency = modeMatches / sample.length;
    // Slight preference for tab > semicolon > comma on ties (commas appear inside prose)
    const tieBreaker = delim === "\t" ? 0.08 : delim === ";" ? 0.03 : 0;
    const score = coverage * 0.6 + consistency * 0.4 + tieBreaker;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  const hasQuotedCsvSyntax =
    /(?:^|[\n,;])"[^"]*(?:""|[\n,;])[^"]*"/.test(body) ||
    lowerFile.endsWith(".csv") ||
    lowerFile.endsWith(".tsv");

  const inferredMode: "quizlet" | "csv" =
    preferredMode === "quizlet"
      ? "quizlet"
      : preferredMode === "csv"
        ? "csv"
        : hasQuotedCsvSyntax || bestDelim === "," || bestDelim === ";"
          ? "csv"
          : "quizlet";

  return {
    termDelimiter: bestDelim,
    rowDelimiter: "\n",
    inferredMode,
  };
}

const FRONT_HEADER_NAMES = new Set([
  "front",
  "term",
  "question",
  "prompt",
  "word",
  "concept",
  "cue",
  "expression",
  "vocab",
  "vocabulary",
  "q",
]);

const BACK_HEADER_NAMES = new Set([
  "back",
  "definition",
  "answer",
  "response",
  "meaning",
  "explanation",
  "translation",
  "def",
  "a",
]);

const HINT_HEADER_NAMES = new Set(["hint", "clue", "mnemonic", "tip"]);
const TOPIC_HEADER_NAMES = new Set([
  "topic",
  "category",
  "chapter",
  "unit",
  "section",
  "subject",
  "notes",
  "extra",
]);
const DECK_HEADER_NAMES = new Set(["deck", "subdeck", "set"]);
const TAGS_HEADER_NAMES = new Set(["tags", "tag", "labels", "label"]);

function detectHeaderAndMapping(
  rows: string[][],
  columnCount: number,
  directives: AnkiTxtDirectives | null,
  explicitHasHeader?: boolean,
): {
  hasHeader: boolean;
  headers: string[];
  dataRows: string[][];
  mapping: ColumnMapping;
} {
  // If Anki .txt directives specified exact column indices, honor them directly
  if (directives && directives.directiveCount > 0) {
    const specialCols = new Set<number>();
    if (directives.notetypeColumn !== undefined) {
      specialCols.add(directives.notetypeColumn);
    }
    if (directives.deckColumn !== undefined) {
      specialCols.add(directives.deckColumn);
    }
    if (directives.tagsColumn !== undefined) {
      specialCols.add(directives.tagsColumn);
    }
    if (directives.guidColumn !== undefined) {
      specialCols.add(directives.guidColumn);
    }

    const contentCols: number[] = [];
    for (let c = 0; c < columnCount; c++) {
      if (!specialCols.has(c)) contentCols.push(c);
    }

    const headers = Array.from({ length: columnCount }, (_, idx) => {
      if (directives.columns?.[idx]) return directives.columns[idx];
      if (idx === directives.notetypeColumn) return "Note Type";
      if (idx === directives.deckColumn) return "Deck";
      if (idx === directives.tagsColumn) return "Tags";
      if (idx === directives.guidColumn) return "GUID";
      if (idx === contentCols[0]) return "Front";
      if (idx === contentCols[1]) return "Back";
      return `Column ${idx + 1}`;
    });

    return {
      hasHeader: false,
      headers,
      dataRows: rows,
      mapping: {
        front: contentCols[0] ?? 0,
        back: contentCols[1] ?? Math.min(1, Math.max(0, columnCount - 1)),
        hint: null,
        topic: null,
        deck: directives.deckColumn ?? null,
        tags: directives.tagsColumn ?? null,
      },
    };
  }

  const firstRow = rows[0] ?? [];
  const normalizedFirst = firstRow.map((cell) =>
    cell
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " "),
  );

  let matchedHeaderCols = 0;
  let frontIdx: number | null = null;
  let backIdx: number | null = null;
  let hintIdx: number | null = null;
  let topicIdx: number | null = null;
  let deckIdx: number | null = null;
  let tagsIdx: number | null = null;

  for (let i = 0; i < normalizedFirst.length; i++) {
    const name = normalizedFirst[i];
    if (frontIdx === null && FRONT_HEADER_NAMES.has(name)) {
      frontIdx = i;
      matchedHeaderCols += 1;
    } else if (backIdx === null && BACK_HEADER_NAMES.has(name)) {
      backIdx = i;
      matchedHeaderCols += 1;
    } else if (hintIdx === null && HINT_HEADER_NAMES.has(name)) {
      hintIdx = i;
      matchedHeaderCols += 1;
    } else if (deckIdx === null && DECK_HEADER_NAMES.has(name)) {
      deckIdx = i;
      matchedHeaderCols += 1;
    } else if (tagsIdx === null && TAGS_HEADER_NAMES.has(name)) {
      tagsIdx = i;
      matchedHeaderCols += 1;
    } else if (topicIdx === null && TOPIC_HEADER_NAMES.has(name)) {
      topicIdx = i;
      matchedHeaderCols += 1;
    }
  }

  const autoHasHeader =
    rows.length >= 2 &&
    ((frontIdx !== null && backIdx !== null) || matchedHeaderCols >= 2);
  const hasHeader = explicitHasHeader ?? autoHasHeader;

  const headers = hasHeader
    ? Array.from({ length: columnCount }, (_, i) =>
        firstRow[i]?.trim() || `Column ${i + 1}`,
      )
    : Array.from({ length: columnCount }, (_, i) =>
        i === 0 ? "Term / Front" : i === 1 ? "Definition / Back" : `Column ${i + 1}`,
      );

  const dataRows = hasHeader ? rows.slice(1) : rows;

  const mapping: ColumnMapping = hasHeader
    ? {
        front: frontIdx ?? 0,
        back: backIdx ?? (frontIdx === 1 ? 0 : Math.min(1, Math.max(0, columnCount - 1))),
        hint: hintIdx,
        topic: topicIdx,
        deck: deckIdx,
        tags: tagsIdx,
      }
    : {
        front: 0,
        back: Math.min(1, Math.max(0, columnCount - 1)),
        hint: null,
        topic: null,
        deck: null,
        tags: columnCount >= 3 ? 2 : null,
      };

  return { hasHeader, headers, dataRows, mapping };
}

/**
 * Parses Quizlet plain-text copy-paste exports, RFC-4180 CSV/TSV files (Google Sheets,
 * Excel, European semicolon CSVs), and Anki plain-text `.txt` exports (`#separator:...`).
 */
export function parseDelimitedFlashcards(
  rawInput: string,
  options: ParseDelimitedOptions = {},
): ParsedDelimitedResult {
  const warnings: string[] = [];
  const normalized = normalizeLineEndingsAndBom(rawInput);

  if (!normalized.trim()) {
    return {
      detectedMode: options.mode === "csv" ? "csv" : "quizlet",
      termDelimiter: options.termDelimiter ?? "\t",
      rowDelimiter: options.rowDelimiter ?? "\n",
      hasHeader: false,
      headers: ["Term / Front", "Definition / Back"],
      rows: [],
      columnCount: 2,
      suggestedMapping: {
        front: 0,
        back: 1,
        hint: null,
        topic: null,
        deck: null,
        tags: null,
      },
      ankiDirectives: null,
      containsHtml: false,
      warnings,
    };
  }

  const { directives, body } = parseAnkiTxtDirectives(normalized);
  const modePref = options.mode ?? "auto";

  let termDelimiter: string;
  let rowDelimiter: string;
  let detectedMode: "quizlet" | "csv" | "anki-txt";

  if (directives && directives.directiveCount > 0) {
    detectedMode = "anki-txt";
    termDelimiter = options.termDelimiter ?? directives.separator ?? "\t";
    rowDelimiter = options.rowDelimiter ?? "\n";
  } else {
    const sniffed = sniffDelimiterAndRowSep(body, modePref, options.fileName);
    detectedMode = sniffed.inferredMode;
    termDelimiter = options.termDelimiter ?? sniffed.termDelimiter;
    rowDelimiter = options.rowDelimiter ?? sniffed.rowDelimiter;
  }

  let rawRows: string[][];
  const useRfc4180 =
    (detectedMode === "csv" || detectedMode === "anki-txt") &&
    rowDelimiter === "\n";

  if (useRfc4180) {
    const rfc = parseRfc4180(body, termDelimiter);
    const totalNonEmptyLines = body
      .split("\n")
      .filter((l) => l.trim().length > 0).length;
    if (rfc.hadUnbalancedQuote) {
      // Unbalanced quote reached EOF; recover with line-by-line unquoted parsing
      // if RFC-4180 collapsed multiple lines into a broken trailing field.
      const lastRowHasNewline =
        rfc.rows.length > 0 &&
        rfc.rows[rfc.rows.length - 1].some((cell) => cell.includes("\n"));
      if (lastRowHasNewline || rfc.rows.length < totalNonEmptyLines) {
        warnings.push(
          "Detected an unclosed quote in the file — recovered remaining rows line by line so no cards were lost.",
        );
        rawRows = parseUnquotedDelimited(body, termDelimiter, "\n", false);
      } else {
        warnings.push("Detected an unclosed quote on the last line.");
        rawRows = rfc.rows;
      }
    } else {
      rawRows = rfc.rows;
    }
  } else {
    // Quizlet raw paste mode (unquoted by default so literal quotes like `12" ruler`
    // or `"Le Chatelier's Principle"` never corrupt parsing)
    rawRows = parseUnquotedDelimited(
      body,
      termDelimiter,
      rowDelimiter,
      detectedMode === "quizlet",
    );
  }

  const columnCount = Math.max(
    2,
    rawRows.reduce((max, r) => Math.max(max, r.length), 0),
  );

  // Normalize ragged rows to columnCount
  const paddedRows = rawRows.map((r) =>
    r.length >= columnCount
      ? r
      : [...r, ...Array<string>(columnCount - r.length).fill("")],
  );

  const { hasHeader, headers, dataRows, mapping } = detectHeaderAndMapping(
    paddedRows,
    columnCount,
    directives,
    options.hasHeader,
  );

  const containsHtml =
    directives?.html === true ||
    dataRows
      .slice(0, 30)
      .some((r) =>
        r.some((cell) => /<\/?(?:b|i|u|br|div|p|span|strong|em|sub|sup|ul|ol|li|img)\b/i.test(cell)),
      );

  // Expand single-column Anki cloze lines in Anki .txt if detected (e.g. `{{c1::...}}`)
  const processedRows = dataRows.map((row) => {
    const front = row[mapping.front] ?? "";
    const back = row[mapping.back] ?? "";
    if (
      detectedMode === "anki-txt" &&
      hasClozeSyntax(front) &&
      !back.trim()
    ) {
      const next = [...row];
      next[mapping.front] = stripAnkiHtml(renderClozeFront(front, 0));
      next[mapping.back] = stripAnkiHtml(renderClozeBack(front, 0));
      return next;
    }
    if (options.stripHtml) {
      return row.map((cell) => stripAnkiHtml(cell));
    }
    return row;
  });

  return {
    detectedMode,
    termDelimiter,
    rowDelimiter,
    hasHeader,
    headers,
    rows: processedRows,
    columnCount,
    suggestedMapping: mapping,
    ankiDirectives: directives,
    containsHtml,
    warnings,
  };
}
