import { ApiError, MAX_STATE_BYTES, STATE_TOKEN } from "./index";

export async function readTextWithBytes(
  request: Request,
  maxBytes: number,
  tooLargeCode = "DOCUMENT_TOO_LARGE",
): Promise<{ text: string; bytes: Uint8Array }> {
  const length = request.headers.get("content-length");
  if (length && Number(length) > maxBytes)
    throw new ApiError(413, tooLargeCode, "Request exceeds the size limit.");
  const reader = request.body?.getReader();
  if (!reader) return { text: "", bytes: new Uint8Array(0) };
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
          tooLargeCode,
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
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    return { text, bytes };
  } catch {
    throw new ApiError(400, "INVALID_UTF8", "Body must contain valid UTF-8.");
  }
}

export async function readText(
  request: Request,
  maxBytes: number,
  tooLargeCode = "DOCUMENT_TOO_LARGE",
) {
  return (await readTextWithBytes(request, maxBytes, tooLargeCode)).text;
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

export async function readJsonObject(
  request: Request,
  maxBytes: number,
  tooLargeCode = "DOCUMENT_TOO_LARGE",
): Promise<Record<string, unknown>> {
  requireType(request, "application/json");
  let value: unknown;
  try {
    value = JSON.parse(await readText(request, maxBytes, tooLargeCode));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, "INVALID_JSON", "Request must be valid JSON.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ApiError(400, "INVALID_JSON", "Expected a JSON object.");
  return value as Record<string, unknown>;
}

export async function checksum(bytes: BufferSource) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export function hashText(text: string) {
  return checksum(new TextEncoder().encode(text));
}

export function generateStateToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function parseStateToken(header: string | null) {
  if (!header)
    throw new ApiError(
      401,
      "MISSING_STATE_TOKEN",
      "Provide X-State-Token to access cloud state.",
    );
  const token = header.trim();
  if (!STATE_TOKEN.test(token))
    throw new ApiError(400, "INVALID_STATE_TOKEN", "Invalid state token.");
  return token;
}

function hasLoneSurrogate(value: unknown): boolean {
  if (typeof value === "string") return !value.isWellFormed();
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (hasLoneSurrogate(value[i])) return true;
    }
    return false;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const k in record) {
      if (
        Object.hasOwn(record, k) &&
        (!k.isWellFormed() || hasLoneSurrogate(record[k]))
      ) {
        return true;
      }
    }
  }
  return false;
}

export function checkStateData(value: unknown, maxBytes = MAX_STATE_BYTES) {
  if (hasLoneSurrogate(value))
    throw new ApiError(
      400,
      "INVALID_STATE",
      "State data must be valid Unicode JSON.",
    );
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new ApiError(400, "INVALID_STATE", "State data must be valid JSON.");
  }
  if (serialized === undefined)
    throw new ApiError(
      400,
      "INVALID_STATE",
      "State data must be valid Unicode JSON.",
    );
  const bytes = new TextEncoder().encode(serialized);
  if (bytes.length > maxBytes)
    throw new ApiError(
      413,
      "STATE_TOO_LARGE",
      `State exceeds the ${Math.round(maxBytes / 1024)} KiB limit.`,
    );
  return { serialized, sizeBytes: bytes.length };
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

export function checkFields(body: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(body).some((k) => !allowed.includes(k)))
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Request contains an unsupported field.",
    );
}

export function checkSameOriginMutation(request: Request, url: URL) {
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== url.origin) ||
    ["cross-site", "same-site"].includes(
      request.headers.get("sec-fetch-site") ?? "",
    )
  )
    throw new ApiError(
      403,
      "CROSS_ORIGIN_REQUEST",
      "Cross-origin mutations are not allowed.",
    );
}
