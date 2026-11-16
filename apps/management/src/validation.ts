import {
  ApiError,
  MAX_HTML_BYTES,
  UUID,
} from "../../../packages/contracts/src/index";
export async function readText(request: Request, maxBytes: number) {
  const length = request.headers.get("content-length");
  if (length && Number(length) > maxBytes)
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      "Request exceeds the size limit.",
    );
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ApiError(
          413,
          "DOCUMENT_TOO_LARGE",
          "Request exceeds the size limit.",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    throw new ApiError(
      400,
      "INVALID_UTF8",
      "Document must contain valid UTF-8.",
    );
  }
}
export function requireType(request: Request, type: string) {
  const parts = (request.headers.get("content-type") ?? "")
    .split(";")
    .map((p) => p.trim().toLowerCase());
  if (
    parts[0] !== type ||
    parts.some(
      (p) => p.startsWith("charset=") && !/^charset=["']?utf-8["']?$/.test(p),
    )
  )
    throw new ApiError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      `Use ${type} with UTF-8 encoding.`,
    );
}
export async function readJson(
  request: Request,
  large = false,
): Promise<Record<string, unknown>> {
  requireType(request, "application/json");
  let value: unknown;
  try {
    value = JSON.parse(
      await readText(request, large ? MAX_HTML_BYTES * 6 + 8192 : 8192),
    );
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, "INVALID_JSON", "Request must be valid JSON.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ApiError(400, "INVALID_JSON", "Expected a JSON object.");
  return value as Record<string, unknown>;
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
export function checkHtml(value: unknown) {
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
  const bytes = new TextEncoder().encode(value);
  if (bytes.length > MAX_HTML_BYTES)
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      "HTML exceeds the 1 MiB limit.",
    );
  return { html: value, bytes };
}
export async function checksum(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export function expectedVersion(request: Request) {
  const header = request.headers.get("if-match");
  if (!header)
    throw new ApiError(
      428,
      "PRECONDITION_REQUIRED",
      'Send If-Match with the current quoted version, e.g. "1".',
    );
  const match = /^"([1-9][0-9]*)"$/.exec(header);
  const version = Number(match?.[1]);
  if (!Number.isSafeInteger(version) || version < 1)
    throw new ApiError(
      400,
      "INVALID_VERSION",
      "If-Match must contain one quoted version.",
    );
  return version;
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
export function checkFields(body: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(body).some((k) => !allowed.includes(k)))
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Request contains an unsupported field.",
    );
}
