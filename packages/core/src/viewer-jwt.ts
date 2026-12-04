import {
  ApiError,
  UUID,
  VIEWER_JWT_TTL_SECONDS,
  VIEWER_TOKEN_PARAM,
  viewUrl,
  type ViewerMode,
  type ViewerTokenClaims,
} from "../../contracts/src/index";

const VIEWER_JWT_ISSUER = "html-daemon-management" as const;
const VIEWER_JWT_AUDIENCE = "html-daemon-content" as const;
const CLOCK_SKEW_SEC = 5;

/**
 * Localhost-only development Ed25519 keypair.
 * NEVER used on non-localhost origins — production & staging fail closed if
 * VIEWER_JWT_PRIVATE_KEY / VIEWER_JWT_PUBLIC_KEY are not configured.
 */
const DEV_PRIVATE_JWK: JsonWebKey & { kid: string } = {
  kty: "OKP",
  crv: "Ed25519",
  d: "wL1KqX8knItjck3nab21CfcT7WQeWjOo7cK4xrhghuE",
  x: "h9pZthAYyR7eComMMmeMEI09Pr4NoEQMLh9Feuh5Ueg",
  kid: "dev-ed25519-1",
};

const DEV_PUBLIC_JWK: JsonWebKey & { kid: string } = {
  kty: "OKP",
  crv: "Ed25519",
  x: "h9pZthAYyR7eComMMmeMEI09Pr4NoEQMLh9Feuh5Ueg",
  kid: "dev-ed25519-1",
};

const signingKeyCache = new Map<string, Promise<CryptoKey>>();
const verifyKeyCache = new Map<string, Promise<CryptoKey>>();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input + "=".repeat((4 - (input.length % 4)) % 4);
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function isLocalOrigin(urlOrOrigin: string): boolean {
  try {
    const host = new URL(urlOrOrigin).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

function parseJwk(raw: string, label: string): JsonWebKey & { kid?: string } {
  try {
    const parsed = JSON.parse(raw) as JsonWebKey & { kid?: string };
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.kty !== "OKP" ||
      parsed.crv !== "Ed25519" ||
      typeof parsed.x !== "string"
    ) {
      throw new Error("Invalid OKP Ed25519 JWK.");
    }
    return parsed;
  } catch {
    throw new ApiError(
      500,
      "AUTH_CONFIG_ERROR",
      `${label} must be a valid Ed25519 JWK JSON string.`,
    );
  }
}

export function resolveViewerPrivateKeyJwk(
  configuredKey: string | undefined,
  requestOrigin: string,
): JsonWebKey & { kid?: string } {
  if (configuredKey && configuredKey.trim().length > 0) {
    const jwk = parseJwk(configuredKey, "VIEWER_JWT_PRIVATE_KEY");
    if (typeof jwk.d !== "string") {
      throw new ApiError(
        500,
        "AUTH_CONFIG_ERROR",
        "VIEWER_JWT_PRIVATE_KEY is missing private component 'd'.",
      );
    }
    return jwk;
  }
  if (isLocalOrigin(requestOrigin)) {
    return DEV_PRIVATE_JWK;
  }
  throw new ApiError(
    500,
    "AUTH_CONFIG_ERROR",
    "VIEWER_JWT_PRIVATE_KEY is required outside localhost.",
  );
}

export function resolveViewerPublicKeyJwk(
  configuredKey: string | undefined,
  requestOrigin: string,
): JsonWebKey & { kid?: string } {
  if (configuredKey && configuredKey.trim().length > 0) {
    return parseJwk(configuredKey, "VIEWER_JWT_PUBLIC_KEY");
  }
  if (isLocalOrigin(requestOrigin)) {
    return DEV_PUBLIC_JWK;
  }
  throw new ApiError(
    500,
    "AUTH_CONFIG_ERROR",
    "VIEWER_JWT_PUBLIC_KEY is required outside localhost.",
  );
}

function importSigningKey(jwk: JsonWebKey): Promise<CryptoKey> {
  const normalized: JsonWebKey = {
    kty: "OKP",
    crv: "Ed25519",
    x: jwk.x,
    d: jwk.d,
  };
  const cacheKey = JSON.stringify(normalized);
  let promise = signingKeyCache.get(cacheKey);
  if (!promise) {
    promise = crypto.subtle
      .importKey("jwk", normalized, { name: "Ed25519" }, false, ["sign"])
      .catch((err) => {
        signingKeyCache.delete(cacheKey);
        throw err;
      });
    signingKeyCache.set(cacheKey, promise);
  }
  return promise;
}

function importVerifyKey(jwk: JsonWebKey): Promise<CryptoKey> {
  const normalized: JsonWebKey = {
    kty: "OKP",
    crv: "Ed25519",
    x: jwk.x,
  };
  const cacheKey = JSON.stringify(normalized);
  let promise = verifyKeyCache.get(cacheKey);
  if (!promise) {
    promise = crypto.subtle
      .importKey("jwk", normalized, { name: "Ed25519" }, false, ["verify"])
      .catch((err) => {
        verifyKeyCache.delete(cacheKey);
        throw err;
      });
    verifyKeyCache.set(cacheKey, promise);
  }
  return promise;
}

export interface SignViewerJwtInput {
  sub: string;
  workspaceId: string;
  docId: string;
  version: number;
  r2Key?: string | null;
  mode?: ViewerMode;
  canWriteState?: boolean;
  ttlSeconds?: number;
  nowSeconds?: number;
}

export async function signViewerJwt(
  input: SignViewerJwtInput,
  privateJwk: JsonWebKey & { kid?: string },
): Promise<{ token: string; claims: ViewerTokenClaims; expiresAt: string }> {
  const nowSec = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = Math.min(
    3600,
    Math.max(60, Math.round(input.ttlSeconds ?? VIEWER_JWT_TTL_SECONDS)),
  );
  const claims: ViewerTokenClaims = {
    iss: VIEWER_JWT_ISSUER,
    aud: VIEWER_JWT_AUDIENCE,
    sub: input.sub,
    workspaceId: input.workspaceId,
    docId: input.docId,
    version: input.version,
    ...(input.r2Key ? { r2Key: input.r2Key } : {}),
    mode: input.mode ?? "view",
    canWriteState: input.canWriteState ?? true,
    iat: nowSec,
    exp: nowSec + ttl,
    jti: crypto.randomUUID(),
  };

  const header = {
    alg: "EdDSA",
    typ: "JWT",
    ...(privateJwk.kid ? { kid: privateJwk.kid } : {}),
  };
  const encoder = new TextEncoder();
  const headerB64 = base64UrlEncode(encoder.encode(JSON.stringify(header)));
  const payloadB64 = base64UrlEncode(encoder.encode(JSON.stringify(claims)));
  const signingInput = `${headerB64}.${payloadB64}`;

  const key = await importSigningKey(privateJwk);
  const signature = await crypto.subtle.sign(
    "Ed25519",
    key,
    encoder.encode(signingInput),
  );
  const sigB64 = base64UrlEncode(new Uint8Array(signature));
  return {
    token: `${signingInput}.${sigB64}`,
    claims,
    expiresAt: new Date(claims.exp * 1000).toISOString(),
  };
}

export interface VerifyViewerJwtOptions {
  expectedDocId?: string;
  nowSeconds?: number;
}

export async function verifyViewerJwt(
  token: string,
  publicJwk: JsonWebKey,
  options: VerifyViewerJwtOptions = {},
): Promise<ViewerTokenClaims> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new ApiError(401, "INVALID_VIEWER_TOKEN", "Malformed viewer token.");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const headerBytes = base64UrlDecode(headerB64);
  const payloadBytes = base64UrlDecode(payloadB64);
  const sigBytes = base64UrlDecode(sigB64);
  if (!headerBytes || !payloadBytes || !sigBytes || sigBytes.length !== 64) {
    throw new ApiError(401, "INVALID_VIEWER_TOKEN", "Malformed viewer token.");
  }

  let header: { alg?: unknown; typ?: unknown };
  let payload: Partial<ViewerTokenClaims>;
  try {
    const decoder = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    });
    header = JSON.parse(decoder.decode(headerBytes));
    payload = JSON.parse(decoder.decode(payloadBytes));
  } catch {
    throw new ApiError(401, "INVALID_VIEWER_TOKEN", "Malformed viewer token.");
  }

  // Strictly enforce EdDSA to prevent JWT algorithm confusion attacks.
  if (header.alg !== "EdDSA") {
    throw new ApiError(
      401,
      "INVALID_VIEWER_TOKEN",
      "Unsupported viewer token algorithm.",
    );
  }

  const key = await importVerifyKey(publicJwk);
  const signingBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sigCopy = new Uint8Array(sigBytes.length);
  sigCopy.set(sigBytes);
  const valid = await crypto.subtle.verify(
    "Ed25519",
    key,
    sigCopy,
    signingBytes,
  );
  if (!valid) {
    throw new ApiError(
      401,
      "INVALID_VIEWER_TOKEN",
      "Invalid viewer token signature.",
    );
  }

  const nowSec = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (
    payload.iss !== VIEWER_JWT_ISSUER ||
    payload.aud !== VIEWER_JWT_AUDIENCE ||
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    typeof payload.workspaceId !== "string" ||
    payload.workspaceId.length === 0 ||
    typeof payload.docId !== "string" ||
    !UUID.test(payload.docId) ||
    typeof payload.version !== "number" ||
    !Number.isSafeInteger(payload.version) ||
    payload.version < 1 ||
    (payload.r2Key !== undefined &&
      (typeof payload.r2Key !== "string" || payload.r2Key.length === 0)) ||
    (payload.mode !== "view" &&
      payload.mode !== "preview" &&
      payload.mode !== "exam") ||
    typeof payload.canWriteState !== "boolean" ||
    typeof payload.iat !== "number" ||
    typeof payload.exp !== "number" ||
    typeof payload.jti !== "string"
  ) {
    throw new ApiError(
      401,
      "INVALID_VIEWER_TOKEN",
      "Viewer token claims are invalid.",
    );
  }

  if (nowSec >= payload.exp + CLOCK_SKEW_SEC) {
    throw new ApiError(
      401,
      "VIEWER_TOKEN_EXPIRED",
      "Viewer token has expired.",
    );
  }
  if (payload.iat > nowSec + 30) {
    throw new ApiError(
      401,
      "INVALID_VIEWER_TOKEN",
      "Viewer token issued in the future.",
    );
  }

  if (options.expectedDocId && payload.docId !== options.expectedDocId) {
    throw new ApiError(
      403,
      "VIEWER_TOKEN_SCOPE_MISMATCH",
      "Viewer token is not scoped to this document.",
    );
  }

  return payload as ViewerTokenClaims;
}

export function buildViewerUrl(
  contentBaseUrl: string,
  docId: string,
  token: string,
  hash?: string,
): string {
  const url = new URL(viewUrl(contentBaseUrl, docId));
  url.searchParams.set(VIEWER_TOKEN_PARAM, token);
  if (hash) {
    url.hash = hash.startsWith("#") ? hash.slice(1) : hash;
  }
  return url.toString();
}

export async function generateEd25519KeyPairJwks(kid = crypto.randomUUID()) {
  const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const privateJwk = {
    ...(await crypto.subtle.exportKey("jwk", kp.privateKey)),
    kid,
  };
  const publicJwk = {
    ...(await crypto.subtle.exportKey("jwk", kp.publicKey)),
    kid,
  };
  return { privateJwk, publicJwk };
}
