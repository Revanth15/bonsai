import {
  ApiError,
  MAX_CHANGE_SUMMARY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_FOLDER_NAME_LENGTH,
  MAX_HTML_BYTES,
  MAX_SUBJECT_LENGTH,
  MAX_TAG_LENGTH,
  MAX_TAGS_PER_DOCUMENT,
  UUID,
  type DocumentKind,
  type DocumentVisibility,
} from "../../contracts/src/index";

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function validateUuid(
  value: unknown,
  code = "INVALID_ID",
  label = "document ID",
): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new ApiError(400, code, `Expected a lowercase UUID ${label}.`);
  }
  return value;
}

export function validateTextField(
  value: unknown,
  name: "title" | "filename",
  kind: DocumentKind = "html",
): string {
  if (
    typeof value !== "string" ||
    !value.isWellFormed() ||
    !value.trim() ||
    value.length > 200 ||
    CONTROL_CHARS.test(value)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `${name} must be 1–200 characters without control characters.`,
    );
  }
  const trimmed = value.trim();
  if (name === "filename") {
    if (/[\\/]/.test(trimmed) || trimmed === "." || trimmed === "..") {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "filename must not contain path separators.",
      );
    }
    if (kind !== "file") {
      const requiredExt =
        kind === "quiz" || kind === "deck" ? ".json" : ".html";
      if (!trimmed.toLowerCase().endsWith(requiredExt)) {
        throw new ApiError(
          400,
          "INVALID_FIELD",
          `filename must be a plain ${requiredExt} filename.`,
        );
      }
    }
  }
  return trimmed;
}

export function validateHtmlContent(
  value: unknown,
  maxBytes = MAX_HTML_BYTES,
  preEncodedBytes?: Uint8Array,
): { html: string; bytes: Uint8Array } {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.includes("\0") ||
    value.isWellFormed() === false
  ) {
    throw new ApiError(
      400,
      "INVALID_HTML",
      "Provide a nonempty UTF-8 HTML document.",
    );
  }
  const bytes = preEncodedBytes ?? new TextEncoder().encode(value);
  if (bytes.length > maxBytes) {
    const mib = Math.round(maxBytes / (1024 * 1024));
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      `HTML exceeds the ${mib} MiB limit.`,
    );
  }
  return { html: value, bytes };
}

export function validateSubject(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (
    typeof value !== "string" ||
    !value.isWellFormed() ||
    CONTROL_CHARS.test(value)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `subject must be at most ${MAX_SUBJECT_LENGTH} characters without control characters.`,
    );
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_SUBJECT_LENGTH) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `subject must be at most ${MAX_SUBJECT_LENGTH} characters.`,
    );
  }
  return trimmed;
}

export function validateTags(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "tags must be an array of strings.",
    );
  }
  if (value.length > MAX_TAGS_PER_DOCUMENT) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `A document may have at most ${MAX_TAGS_PER_DOCUMENT} tags.`,
    );
  }
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of value) {
    if (
      typeof raw !== "string" ||
      !raw.isWellFormed() ||
      CONTROL_CHARS.test(raw)
    ) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "Each tag must be a valid string without control characters.",
      );
    }
    const trimmed = raw.trim().replace(/^#+/, "").trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_TAG_LENGTH) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        `Each tag must be at most ${MAX_TAG_LENGTH} characters.`,
      );
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(trimmed);
    }
  }
  return normalized;
}

const VALID_VISIBILITIES = new Set<DocumentVisibility>([
  "private",
  "unlisted",
  "workspace",
  "assigned",
]);

export function validateVisibility(value: unknown): DocumentVisibility {
  if (
    typeof value !== "string" ||
    !VALID_VISIBILITIES.has(value as DocumentVisibility)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "visibility must be private, unlisted, workspace, or assigned.",
    );
  }
  return value as DocumentVisibility;
}

const VALID_KINDS = new Set<DocumentKind>(["html", "quiz", "file", "deck"]);

export function validateDocumentKind(value: unknown): DocumentKind {
  if (typeof value !== "string" || !VALID_KINDS.has(value as DocumentKind)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "kind must be html, quiz, file, or deck.",
    );
  }
  return value as DocumentKind;
}

export function validateDescription(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || !value.isWellFormed()) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `description must be at most ${MAX_DESCRIPTION_LENGTH} characters.`,
    );
  }
  // Allow newlines and tabs in descriptions, forbid other control characters.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "description contains invalid control characters.",
    );
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `description must be at most ${MAX_DESCRIPTION_LENGTH} characters.`,
    );
  }
  return trimmed;
}

export function validateFolderName(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.isWellFormed() ||
    !value.trim() ||
    value.length > MAX_FOLDER_NAME_LENGTH ||
    CONTROL_CHARS.test(value)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `Folder name must be 1–${MAX_FOLDER_NAME_LENGTH} characters without control characters.`,
    );
  }
  return value.trim();
}

export function validateChangeSummary(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (
    typeof value !== "string" ||
    !value.isWellFormed() ||
    CONTROL_CHARS.test(value)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `changeSummary must be at most ${MAX_CHANGE_SUMMARY_LENGTH} characters without control characters.`,
    );
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_CHANGE_SUMMARY_LENGTH) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `changeSummary must be at most ${MAX_CHANGE_SUMMARY_LENGTH} characters.`,
    );
  }
  return trimmed;
}

export function validatePositiveVersion(
  value: unknown,
  code = "INVALID_VERSION",
): number {
  const version = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new ApiError(400, code, "Version must be a positive integer.");
  }
  return version;
}

export function parseDocumentCursor(
  value: string | null | undefined,
): { date: string; id: string } | undefined {
  if (!value) return undefined;
  try {
    const cursor = JSON.parse(atob(value));
    if (
      typeof cursor.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(cursor.date) ||
      !UUID.test(cursor.id)
    ) {
      throw 0;
    }
    return { date: cursor.date, id: cursor.id };
  } catch {
    throw new ApiError(400, "INVALID_CURSOR", "Invalid pagination cursor.");
  }
}

export function encodeDocumentCursor(cursor: {
  date: string;
  id: string;
}): string {
  return btoa(JSON.stringify(cursor));
}
