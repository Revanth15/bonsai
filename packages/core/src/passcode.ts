import {
  ApiError,
  PASSCODE_MAX_LENGTH,
  PASSCODE_MIN_LENGTH,
} from "../../contracts/src/index";
import { hashPassword, timingSafeEqual, verifyPassword } from "./password";

const UNLOCK_TOKEN_TTL_SECONDS = 12 * 60 * 60; // 12 hours

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input + "=".repeat((4 - (input.length % 4)) % 4);
  try {
    const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function validateDocumentPasscode(value: unknown): string | null {
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "passcode must be a string or null.",
    );
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (
    trimmed.length < PASSCODE_MIN_LENGTH ||
    trimmed.length > PASSCODE_MAX_LENGTH ||
    !trimmed.isWellFormed() ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    throw new ApiError(
      400,
      "INVALID_PASSCODE",
      `Passcode must be ${PASSCODE_MIN_LENGTH}–${PASSCODE_MAX_LENGTH} printable characters.`,
    );
  }
  return trimmed;
}

export function validateDocumentExpiresAt(
  value: unknown,
  nowIso: string,
): string | null {
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "expiresAt must be an ISO-8601 timestamp string or null.",
    );
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || parsed <= Date.parse(nowIso)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "expiresAt must be a valid future timestamp.",
    );
  }
  return new Date(parsed).toISOString();
}

export async function hashDocumentPasscode(passcode: string): Promise<string> {
  return hashPassword(passcode);
}

export async function verifyDocumentPasscode(
  passcodeHash: string,
  candidate: string,
): Promise<boolean> {
  if (!candidate || candidate.length > PASSCODE_MAX_LENGTH * 2) return false;
  return verifyPassword({ hash: passcodeHash, password: candidate });
}

async function signUnlockPayload(
  passcodeHash: string,
  payload: string,
): Promise<Uint8Array> {
  // Deriving the HMAC key from `passcodeHash` guarantees that changing or clearing
  // a document's passcode immediately invalidates all previously issued unlock cookies.
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`hd_unlock_v1:${passcodeHash}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return new Uint8Array(mac);
}

export function documentUnlockCookieName(documentId: string): string {
  return `hd_pass_${documentId.replace(/-/g, "").slice(0, 16)}`;
}

export async function createDocumentUnlockToken(
  documentId: string,
  passcodeHash: string,
  nowMs = Date.now(),
  ttlSeconds = UNLOCK_TOKEN_TTL_SECONDS,
): Promise<{ token: string; maxAgeSeconds: number }> {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `${documentId}.${exp}`;
  const mac = await signUnlockPayload(passcodeHash, payload);
  return {
    token: `${exp}.${bytesToBase64Url(mac)}`,
    maxAgeSeconds: ttlSeconds,
  };
}

export async function verifyDocumentUnlockToken(
  documentId: string,
  passcodeHash: string,
  token: string | null | undefined,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const sigStr = token.slice(dot + 1);
  if (!/^\d{1,12}$/.test(expStr)) return false;
  const exp = Number(expStr);
  if (exp <= Math.floor(nowMs / 1000)) return false;
  const sigBytes = base64UrlToBytes(sigStr);
  if (!sigBytes) return false;
  const expected = await signUnlockPayload(
    passcodeHash,
    `${documentId}.${exp}`,
  );
  return timingSafeEqual(sigBytes, expected);
}

export function extractCookieValue(
  cookieHeader: string | null,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq).trim() === name) {
      return trimmed.slice(eq + 1).trim();
    }
  }
  return null;
}
