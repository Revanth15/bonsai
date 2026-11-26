import {
  ApiError,
  MAX_HTML_BYTES,
  UUID,
} from "../../../packages/contracts/src/index";
import { readJsonObject } from "../../../packages/contracts/src/http";
export {
  readText,
  readTextWithBytes,
  requireType,
  checksum,
  expectedVersion,
  checkFields,
  checkSameOriginMutation,
} from "../../../packages/contracts/src/http";

export function readJson(
  request: Request,
  large = false,
): Promise<Record<string, unknown>> {
  return readJsonObject(
    request,
    large ? MAX_HTML_BYTES * 6 + 8192 : 8192,
    "DOCUMENT_TOO_LARGE",
  );
}
export function textField(value: unknown, name: string) {
  if (
    typeof value !== "string" ||
    !value.isWellFormed() ||
    !value.trim() ||
    value.length > 200 ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `${name} must be 1–200 characters without control characters.`,
    );
  if (
    name === "filename" &&
    (/[\\/]/.test(value) || !value.toLowerCase().endsWith(".html"))
  )
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "filename must be a plain .html filename.",
    );
  return value.trim();
}
export function checkHtml(value: unknown, preEncodedBytes?: Uint8Array) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.includes("\0") ||
    value.isWellFormed() === false
  )
    throw new ApiError(
      400,
      "INVALID_HTML",
      "Provide a nonempty UTF-8 HTML document.",
    );
  const bytes = preEncodedBytes ?? new TextEncoder().encode(value);
  if (bytes.length > MAX_HTML_BYTES)
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      "HTML exceeds the 1 MiB limit.",
    );
  return { html: value, bytes };
}
export function parseCursor(value: string | null) {
  if (!value) return undefined;
  try {
    const cursor = JSON.parse(atob(value));
    if (
      typeof cursor.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(cursor.date) ||
      !UUID.test(cursor.id)
    )
      throw 0;
    return { date: cursor.date as string, id: cursor.id as string };
  } catch {
    throw new ApiError(400, "INVALID_CURSOR", "Invalid pagination cursor.");
  }
}
