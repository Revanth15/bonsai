import {
  API_KEY_PREFIX,
  ApiError,
  MAX_DECK_BYTES,
  MAX_HTML_BYTES,
  MAX_QUIZ_BYTES,
  MAX_STATE_BYTES,
  OAUTH_ACCESS_TOKEN_PREFIX,
  PASSCODE_HEADER,
  viewUrl,
} from "../../../packages/contracts/src/index";
import { StagedDeckImportPayloadSchema } from "../../../packages/contracts/src/deck";
import {
  applyResponseBookmark,
  createDefaultEdgeCache,
  extractRequestBookmark,
  getWorkspaceFeatureUsage,
  openDbSession,
  resolveCacheOrigin,
  type ContentEdgeCache,
} from "../../../packages/storage/src/index";
import * as core from "../../../packages/core/src/index";
import {
  injectSharedExamOgMeta,
  injectSharedOgMeta,
  renderSharedExamOgSvg,
  renderSharedOgSvg,
} from "./og";
import {
  createBetterAuth,
  resolveAuthBaseUrl,
  resolveRequestAuth,
  toSessionResponse,
} from "../../../packages/core/src/auth";
import {
  checkFields,
  checkSameOriginMutation,
  encodeAttachmentFilename,
  expectedVersion,
  readJson,
  readText,
  readTextWithBytes,
  requireType,
} from "./validation";

const TRUSTED_MCP_ORIGINS = new Set([
  "https://claude.ai",
  "https://chatgpt.com",
  "https://chat.openai.com",
  "https://platform.openai.com",
  "https://web-sandbox.oaiusercontent.com",
  "https://gemini.google.com",
  "https://aistudio.google.com",
]);

function isTrustedMcpOrigin(originHeader: string, selfOrigin: string): boolean {
  return originHeader === selfOrigin || TRUSTED_MCP_ORIGINS.has(originHeader);
}

function mcpCorsHeaders(
  originHeader: string | null,
  selfOrigin: string,
): Record<string, string> {
  if (!originHeader || !isTrustedMcpOrigin(originHeader, selfOrigin)) {
    return {};
  }
  return {
    "Access-Control-Allow-Origin": originHeader,
    "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id",
    "Access-Control-Expose-Headers": "MCP-Protocol-Version, WWW-Authenticate",
    Vary: "Origin",
  };
}

function oauthDiscoveryCorsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

const TRUSTED_IMPORT_ORIGINS = new Set([
  "https://mybonsai.space",
  "https://www.mybonsai.space",
  "http://localhost:3100",
  "http://127.0.0.1:3100",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

function publicDeckImportCorsHeaders(
  originHeader: string | null,
  selfOrigin: string,
): Record<string, string> {
  if (
    !originHeader ||
    (originHeader !== selfOrigin && !TRUSTED_IMPORT_ORIGINS.has(originHeader))
  ) {
    return {};
  }
  return {
    "Access-Control-Allow-Origin": originHeader,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function generateDeckImportToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64url = btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `imp_${base64url}`;
}

const DECK_IMPORT_TTL_SECONDS = 3600;
const DECK_IMPORT_KV_PREFIX = "deck_import:";
const DECK_IMPORT_TOKEN_RE = /^imp_[A-Za-z0-9_-]{16,64}$/;

function oauthErrorResponse(
  status: number,
  error: string,
  errorDescription: string,
  extraHeaders: Record<string, string> = {},
): Response {
  return Response.json(
    { error, error_description: errorDescription },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        Pragma: "no-cache",
        ...extraHeaders,
      },
    },
  );
}

async function readOAuthParams(
  request: Request,
): Promise<Record<string, string>> {
  const ct = (request.headers.get("content-type") ?? "").toLowerCase();
  const raw = await readText(request, 32_768, "INVALID_REQUEST");
  if (ct.includes("application/x-www-form-urlencoded")) {
    const sp = new URLSearchParams(raw);
    const out: Record<string, string> = {};
    for (const [k, v] of sp.entries()) out[k] = v;
    return out;
  }
  if (ct.includes("application/json")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ApiError(400, "invalid_request", "Invalid JSON body.");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ApiError(400, "invalid_request", "Expected a JSON object.");
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  }
  throw new ApiError(
    415,
    "invalid_request",
    "Use application/x-www-form-urlencoded or application/json.",
  );
}

function extractBasicClientCredentials(
  request: Request,
): { clientId: string; clientSecret: string } | null {
  const auth = request.headers.get("authorization");
  if (!auth || !/^Basic\s+/i.test(auth)) return null;
  try {
    const decoded = atob(auth.replace(/^Basic\s+/i, "").trim());
    const idx = decoded.indexOf(":");
    if (idx === -1) return null;
    return {
      clientId: decodeURIComponent(decoded.slice(0, idx)),
      clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
    };
  } catch {
    return null;
  }
}

const edgeCacheByOrigin = new Map<string, ContentEdgeCache>();
function getEdgeCache(baseOrigin?: string | null): ContentEdgeCache {
  const origin = resolveCacheOrigin(baseOrigin);
  let cached = edgeCacheByOrigin.get(origin);
  if (!cached) {
    cached = createDefaultEdgeCache(origin);
    edgeCacheByOrigin.set(origin, cached);
  }
  return cached;
}

const json = (value: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(value, { status, headers });

function shouldSetNoindex(pathname: string): boolean {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return (
    normalized === "/" ||
    normalized === "/login" ||
    normalized === "/signup" ||
    normalized === "/signin" ||
    normalized === "/register" ||
    normalized === "/auth" ||
    normalized.startsWith("/auth/") ||
    normalized === "/oauth" ||
    normalized.startsWith("/oauth/") ||
    normalized === "/api/auth" ||
    normalized.startsWith("/api/auth/") ||
    normalized.startsWith("/q/") ||
    normalized.startsWith("/s/") ||
    normalized.startsWith("/e/") ||
    normalized.startsWith("/og/shared/") ||
    normalized.startsWith("/v1/public/")
  );
}

const SAFE_INLINE_CONTENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "text/plain",
  "text/markdown",
  "text/csv",
  "text/tab-separated-values",
]);

function contentDownloadResponse(
  result: core.DocumentContentResult,
  inline = false,
  ifNoneMatch?: string | null,
): Response {
  const etag = `"${result.version}"`;
  const baseHeaders: Record<string, string> = {
    ETag: etag,
    "X-Content-Source": result.source,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": inline ? "private, max-age=300" : "no-store",
  };
  if (
    ifNoneMatch &&
    ifNoneMatch
      .split(",")
      .some((t) => t.trim() === etag || t.trim() === `W/${etag}` || t.trim() === "*")
  ) {
    return new Response(null, { status: 304, headers: baseHeaders });
  }

  const filename = encodeAttachmentFilename(result.filename);
  const contentType =
    result.kind === "quiz" || result.kind === "deck"
      ? "application/json; charset=utf-8"
      : result.kind === "file"
        ? (result.mimeType ?? "application/octet-stream")
        : "text/html; charset=utf-8";
  const fallbackName =
    result.kind === "quiz" || result.kind === "deck"
      ? "document.json"
      : result.kind === "file"
        ? "file"
        : "document.html";
  const disposition = inline ? "inline" : "attachment";
  const baseMime = contentType.split(";")[0].trim().toLowerCase();
  const allowUnsandboxedInline = inline && SAFE_INLINE_CONTENT_TYPES.has(baseMime);
  return new Response(result.bytes, {
    headers: {
      ...baseHeaders,
      "Content-Type": contentType,
      "Content-Disposition": `${disposition}; filename="${fallbackName}"; filename*=UTF-8''${filename}`,
      ...(allowUnsandboxedInline
        ? {}
        : { "Content-Security-Policy": "sandbox; default-src 'none'" }),
    },
  });
}

/**
 * Defense-in-depth enforcement of Guardrail #1: strip any accidental Domain= attribute
 * from Set-Cookie headers so auth cookies remain strictly host-only.
 */
function enforceHostOnlyCookies(headers: Headers): void {
  const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  if (typeof getSetCookie !== "function") return;
  const cookies = getSetCookie.call(headers);
  if (cookies.length === 0) return;
  headers.delete("set-cookie");
  for (const cookie of cookies) {
    const cleaned = cookie.replace(/;\s*domain=[^;]*/gi, "");
    headers.append("set-cookie", cleaned);
  }
}

async function route(
  request: Request,
  env: ManagementEnv,
  db: ReturnType<typeof openDbSession>["db"],
  waitUntil?: (promise: Promise<unknown>) => void,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === "/health" && method === "GET") {
    return json({ status: "ok" });
  }

  const authBaseOrigin = resolveAuthBaseUrl(env, url);
  const edgeCache = getEdgeCache(authBaseOrigin);

  // OAuth 2.1 Discovery Metadata (RFC 9728 Protected Resource + RFC 8414 Auth Server)
  if (
    path === "/.well-known/oauth-protected-resource" ||
    path === "/.well-known/oauth-protected-resource/mcp"
  ) {
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: oauthDiscoveryCorsHeaders(),
      });
    }
    if (method === "GET") {
      return json(
        core.buildProtectedResourceMetadata(authBaseOrigin),
        200,
        oauthDiscoveryCorsHeaders(),
      );
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, OPTIONS" },
    });
  }

  if (path === "/.well-known/oauth-authorization-server") {
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: oauthDiscoveryCorsHeaders(),
      });
    }
    if (method === "GET") {
      return json(
        core.buildAuthorizationServerMetadata(authBaseOrigin),
        200,
        oauthDiscoveryCorsHeaders(),
      );
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, OPTIONS" },
    });
  }

  // OAuth 2.1 Dynamic Client Registration (RFC 7591)
  if (path === "/oauth/register") {
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: oauthDiscoveryCorsHeaders(),
      });
    }
    if (method === "POST") {
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "oauth_register",
        key: core.extractClientIp(request),
        limit: 30,
        windowSeconds: 60,
      });
      try {
        const body = await readJson(request);
        const registered = await core.registerOAuthClient(db, body);
        return json(registered, 201, {
          ...oauthDiscoveryCorsHeaders(),
          "Cache-Control": "no-store",
        });
      } catch (err) {
        if (err instanceof ApiError) {
          return oauthErrorResponse(
            err.status,
            err.code,
            err.message,
            oauthDiscoveryCorsHeaders(),
          );
        }
        throw err;
      }
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "POST, OPTIONS" },
    });
  }

  // OAuth 2.1 Token Endpoint (authorization_code + refresh_token with rotation)
  if (path === "/oauth/token") {
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: oauthDiscoveryCorsHeaders(),
      });
    }
    if (method === "POST") {
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "oauth_token",
        key: core.extractClientIp(request),
        limit: 60,
        windowSeconds: 60,
      });
      try {
        const params = await readOAuthParams(request);
        const basic = extractBasicClientCredentials(request);
        const tokenRes = await core.exchangeOAuthToken(db, authBaseOrigin, {
          grantType: params.grant_type ?? null,
          code: params.code ?? null,
          redirectUri: params.redirect_uri ?? null,
          clientId: basic?.clientId ?? params.client_id ?? null,
          clientSecret: basic?.clientSecret ?? params.client_secret ?? null,
          codeVerifier: params.code_verifier ?? null,
          refreshToken: params.refresh_token ?? null,
          resource: params.resource ?? null,
        });
        return json(tokenRes, 200, {
          ...oauthDiscoveryCorsHeaders(),
          "Cache-Control": "no-store",
          Pragma: "no-cache",
        });
      } catch (err) {
        if (err instanceof ApiError) {
          return oauthErrorResponse(
            err.status,
            err.code,
            err.message,
            oauthDiscoveryCorsHeaders(),
          );
        }
        throw err;
      }
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "POST, OPTIONS" },
    });
  }

  // OAuth 2.1 Token Revocation (RFC 7009)
  if (path === "/oauth/revoke") {
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: oauthDiscoveryCorsHeaders(),
      });
    }
    if (method === "POST") {
      const params = await readOAuthParams(request);
      await core.revokeOAuthToken(db, params.token ?? null);
      return new Response(null, {
        status: 200,
        headers: oauthDiscoveryCorsHeaders(),
      });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "POST, OPTIONS" },
    });
  }

  // Remote MCP Endpoint (/mcp — Streamable HTTP + OAuth 2.1 / scoped API keys)
  if (path === "/mcp") {
    const reqOrigin = request.headers.get("origin");
    if (reqOrigin && !isTrustedMcpOrigin(reqOrigin, url.origin)) {
      // DNS rebinding & cross-site browser invocation defense.
      throw new ApiError(
        403,
        "FORBIDDEN_ORIGIN",
        "Untrusted Origin header for MCP endpoint.",
      );
    }
    const cors = mcpCorsHeaders(reqOrigin, url.origin);

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (method === "DELETE") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (method !== "POST") {
      return new Response(null, {
        status: 405,
        headers: { ...cors, Allow: "POST, DELETE, OPTIONS" },
      });
    }

    const wwwAuthHeader = `Bearer realm="Bonsai MCP", resource_metadata="${authBaseOrigin}/.well-known/oauth-protected-resource", error="invalid_token"`;
    const authHeader = request.headers.get("authorization");
    const bearerMatch = authHeader
      ? /^Bearer\s+(.+)$/i.exec(authHeader.trim())
      : null;

    if (!bearerMatch) {
      return json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Bearer OAuth 2.1 token or API key required for /mcp.",
          },
        },
        401,
        { ...cors, "WWW-Authenticate": wwwAuthHeader },
      );
    }

    const rawToken = bearerMatch[1].trim();
    let mcpActor: core.ActorContext;
    let mcpWorkspacePlan: "free" | "bloom" | "centre";

    try {
      if (rawToken.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)) {
        const authResult = await core.authenticateOAuthAccessToken(
          db,
          rawToken,
          core.mcpResourceUri(authBaseOrigin),
          waitUntil,
        );
        mcpActor = authResult.actor;
        mcpWorkspacePlan = authResult.workspace.plan_tier;
      } else if (rawToken.startsWith(API_KEY_PREFIX)) {
        const keyResult = await core.authenticateApiKey(
          db,
          rawToken,
          waitUntil,
        );
        mcpActor = keyResult.actor;
        mcpWorkspacePlan = keyResult.workspace.plan_tier;
      } else {
        throw new ApiError(401, "INVALID_TOKEN", "Invalid bearer token.");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return json({ error: { code: err.code, message: err.message } }, 401, {
          ...cors,
          "WWW-Authenticate": wwwAuthHeader,
        });
      }
      throw err;
    }

    await core.assertRateLimit({
      kv: env.AUTH_KV,
      namespace: "mcp",
      key: mcpActor.userId ?? core.extractClientIp(request),
      limit: 120,
      windowSeconds: 60,
    });

    requireType(request, "application/json");
    let rpcBody: unknown;
    try {
      const rawText = await readText(
        request,
        MAX_QUIZ_BYTES,
        "DOCUMENT_TOO_LARGE",
      );
      rpcBody = JSON.parse(rawText);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      return json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error: invalid JSON." },
        },
        400,
        { ...cors, "MCP-Protocol-Version": core.MCP_PROTOCOL_VERSION },
      );
    }

    const { entitlements: mcpEntitlements } =
      await core.resolveWorkspaceEntitlements({
        db,
        kv: env.AUTH_KV,
        workspaceId: mcpActor.workspaceId,
        fallbackTier: mcpWorkspacePlan,
        waitUntil,
      });

    const mcpCtx = core.createCoreContext({
      db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      actor: mcpActor,
      entitlements: mcpEntitlements,
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: authBaseOrigin,
      waitUntil,
    });

    const rpcResult = await core.handleMcpJsonRpc(mcpCtx, rpcBody);
    const mcpHeaders: Record<string, string> = {
      ...cors,
      "MCP-Protocol-Version": core.MCP_PROTOCOL_VERSION,
    };
    if (rpcResult.body === null) {
      return new Response(null, {
        status: rpcResult.status,
        headers: mcpHeaders,
      });
    }
    return json(rpcResult.body, rpcResult.status, mcpHeaders);
  }

  // Better Auth endpoints (/api/auth/*): Email+Password, OTP Verification/Reset, Google OAuth, Organization, JWKS.
  if (path === "/api/auth" || path.startsWith("/api/auth/")) {
    if (
      method === "POST" &&
      (path === "/api/auth/email-otp/send-verification-otp" ||
        path === "/api/auth/email-otp/request-password-reset" ||
        path === "/api/auth/forget-password/email-otp")
    ) {
      checkSameOriginMutation(request, url);
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "auth-otp-send",
        key: core.extractClientIp(request),
        limit: 10,
        windowSeconds: 60,
      });
    } else if (
      method === "POST" &&
      (path.startsWith("/api/auth/sign-in") ||
        path.startsWith("/api/auth/sign-up") ||
        path.startsWith("/api/auth/email-otp/"))
    ) {
      checkSameOriginMutation(request, url);
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "auth",
        key: core.extractClientIp(request),
        limit: 60,
        windowSeconds: 60,
      });
    } else if (!["GET", "HEAD"].includes(method)) {
      checkSameOriginMutation(request, url);
    }

    const auth = createBetterAuth({
      db,
      env,
      requestUrl: url,
      waitUntil,
    });
    const authRes = await auth.handler(request);
    const wrapped = new Response(authRes.body, authRes);
    enforceHostOnlyCookies(wrapped.headers);
    return wrapped;
  }

  // Stripe Billing Webhook (server-to-server, verified strictly via raw-body HMAC-SHA256).
  if (path === "/v1/billing/webhooks/stripe") {
    if (method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    await core.assertRateLimit({
      kv: env.AUTH_KV,
      namespace: "billing_webhook",
      key: core.extractClientIp(request),
      limit: 300,
      windowSeconds: 60,
    });
    const rawBody = await readText(request, 262_144, "WEBHOOK_TOO_LARGE");
    const result = await core.handleBillingWebhook({
      db,
      kv: env.AUTH_KV,
      env,
      origin: authBaseOrigin,
      rawBody,
      signatureHeader: request.headers.get("stripe-signature"),
    });
    return json(result, 200);
  }

  // Email lookup for smart auth routing (rate-limited + same-origin guarded).
  if (path === "/v1/auth/identify") {
    if (method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    checkSameOriginMutation(request, url);
    await core.assertRateLimit({
      kv: env.AUTH_KV,
      namespace: "auth-identify",
      key: core.extractClientIp(request),
      limit: 30,
      windowSeconds: 60,
    });
    const body = await readJson(request);
    checkFields(body, ["email"]);
    return json(await core.identifyAuthEmail(db, body.email));
  }

  // Session & auth provider discovery endpoint (always returns 200 so SPA boots cleanly).
  if (path === "/v1/session") {
    if (method === "GET") {
      const resolved = await resolveRequestAuth({
        request,
        db,
        env,
        waitUntil,
      });
      const [featureUsage, userSettings] = await Promise.all([
        resolved.authenticated && resolved.activeWorkspace
          ? getWorkspaceFeatureUsage(db, resolved.activeWorkspace.id)
          : Promise.resolve(undefined),
        resolved.authenticated && resolved.user
          ? core.getUserSettingsForUserId(db, resolved.user.id)
          : Promise.resolve(undefined),
      ]);
      return json(
        toSessionResponse(resolved, featureUsage, userSettings?.settings),
      );
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  // Public unlisted quiz endpoints (no login required; strictly enforced visibility === "unlisted").
  const publicQuizGradeMatch = /^\/v1\/public\/quizzes\/([^/]+)\/grade$/.exec(
    path,
  );
  if (publicQuizGradeMatch) {
    if (method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    checkSameOriginMutation(request, url);
    await core.assertRateLimit({
      kv: env.AUTH_KV,
      namespace: "public-quiz-grade",
      key: core.extractClientIp(request),
      limit: 60,
      windowSeconds: 60,
    });
    const passcode = request.headers.get(PASSCODE_HEADER);
    if (passcode) {
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "public-quiz-passcode",
        key: `${core.extractClientIp(request)}:${publicQuizGradeMatch[1]}`,
        limit: 15,
        windowSeconds: 300,
      });
    }
    const body = await readJson(request, true, MAX_STATE_BYTES);
    checkFields(body, ["answers", "mode", "durationSec"]);
    const publicCtx = core.createCoreContext({
      db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: authBaseOrigin,
      waitUntil,
    });
    const graded = await core.gradePublicUnlistedQuiz(
      publicCtx,
      publicQuizGradeMatch[1],
      {
        answers: body.answers ?? {},
        mode: body.mode,
        durationSec: body.durationSec,
        passcode,
      },
    );
    return json(graded);
  }

  // --- Public Staged Deck Imports (Marketing Anki Viewer -> app.mybonsai.space direct clone) ---

  if (path === "/v1/public/deck-imports") {
    const cors = publicDeckImportCorsHeaders(
      request.headers.get("Origin"),
      url.origin,
    );
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (method !== "POST") {
      return new Response(null, {
        status: 405,
        headers: { Allow: "POST, OPTIONS", ...cors },
      });
    }
    const originHeader = request.headers.get("Origin");
    if (
      originHeader &&
      originHeader !== url.origin &&
      !TRUSTED_IMPORT_ORIGINS.has(originHeader)
    ) {
      throw new ApiError(403, "FORBIDDEN_ORIGIN", "Origin not allowed.");
    }
    await core.assertRateLimit({
      kv: env.AUTH_KV,
      namespace: "public-deck-import",
      key: core.extractClientIp(request),
      limit: 30,
      windowSeconds: 300,
    });
    const rawBody = await readJson(request, true, MAX_DECK_BYTES);
    const parsed = StagedDeckImportPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new ApiError(
        400,
        "INVALID_DECK_IMPORT",
        parsed.error.issues[0]?.message ?? "Invalid flashcard deck payload.",
      );
    }
    const token = generateDeckImportToken();
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + DECK_IMPORT_TTL_SECONDS * 1000).toISOString();
    const record = {
      token,
      ...parsed.data,
      createdAt,
      expiresAt,
    };
    if (!env.AUTH_KV) {
      throw new ApiError(
        503,
        "SERVICE_UNAVAILABLE",
        "Temporary deck import staging is not configured.",
      );
    }
    await env.AUTH_KV.put(
      `${DECK_IMPORT_KV_PREFIX}${token}`,
      JSON.stringify(record),
      { expirationTtl: DECK_IMPORT_TTL_SECONDS },
    );
    const totalCards = parsed.data.decks.reduce(
      (sum, d) => sum + d.cards.length,
      0,
    );
    return json(
      {
        token,
        expiresAt,
        deckCount: parsed.data.decks.length,
        totalCards,
      },
      201,
      cors,
    );
  }

  const publicDeckImportMatch = /^\/v1\/public\/deck-imports\/([^/]+)$/.exec(
    path,
  );
  if (publicDeckImportMatch) {
    const cors = publicDeckImportCorsHeaders(
      request.headers.get("Origin"),
      url.origin,
    );
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (method !== "GET") {
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, OPTIONS", ...cors },
      });
    }
    const token = publicDeckImportMatch[1];
    if (!DECK_IMPORT_TOKEN_RE.test(token)) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        "This imported deck link has expired or could not be found.",
      );
    }
    const raw = env.AUTH_KV
      ? await env.AUTH_KV.get(`${DECK_IMPORT_KV_PREFIX}${token}`)
      : null;
    if (!raw) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        "This imported deck link has expired or could not be found.",
      );
    }
    return new Response(raw, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...cors,
      },
    });
  }

  const publicDocContentMatch = /^\/v1\/public\/documents\/([^/]+)\/content$/.exec(
    path,
  );
  if (publicDocContentMatch) {
    if (method !== "GET" && method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const passcode =
      request.headers.get(PASSCODE_HEADER) ?? url.searchParams.get("passcode");
    if (passcode) {
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "public-doc-passcode",
        key: `${core.extractClientIp(request)}:${publicDocContentMatch[1]}`,
        limit: 15,
        windowSeconds: 300,
      });
    }
    const publicCtx = core.createCoreContext({
      db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: authBaseOrigin,
      waitUntil,
    });
    const fileRes = await core.getPublicSharedFileContent(
      publicCtx,
      publicDocContentMatch[1],
      { passcode },
    );
    const disposition =
      url.searchParams.get("inline") === "1" ? "inline" : "attachment";
    const safeFilename = encodeAttachmentFilename(fileRes.filename);
    const safeMime =
      fileRes.mimeType.toLowerCase().includes("svg") ||
      fileRes.mimeType.toLowerCase().includes("html")
        ? "application/octet-stream"
        : fileRes.mimeType;
    return new Response(method === "HEAD" ? null : fileRes.bytes, {
      status: 200,
      headers: {
        "Content-Type": safeMime,
        "Content-Disposition": `${disposition}; filename="${safeFilename}"`,
        "Content-Security-Policy": "sandbox",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  }

  const publicDocMatch = /^\/v1\/public\/documents\/([^/]+)$/.exec(path);
  if (publicDocMatch) {
    if (method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    const passcode = request.headers.get(PASSCODE_HEADER);
    if (passcode) {
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "public-doc-passcode",
        key: `${core.extractClientIp(request)}:${publicDocMatch[1]}`,
        limit: 15,
        windowSeconds: 300,
      });
    }
    const publicCtx = core.createCoreContext({
      db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: authBaseOrigin,
      waitUntil,
    });
    const sharedRes = await core.getPublicSharedDocument(
      publicCtx,
      publicDocMatch[1],
      { passcode },
    );
    return json(sharedRes);
  }

  const publicExamQuizGradeMatch =
    /^\/v1\/public\/exams\/([^/]+)\/quizzes\/([^/]+)\/grade$/.exec(path);
  if (publicExamQuizGradeMatch) {
    if (method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    checkSameOriginMutation(request, url);
    await core.assertRateLimit({
      kv: env.AUTH_KV,
      namespace: "public-quiz-grade",
      key: core.extractClientIp(request),
      limit: 60,
      windowSeconds: 60,
    });
    const body = await readJson(request, true, MAX_STATE_BYTES);
    checkFields(body, ["answers", "mode", "durationSec"]);
    const publicCtx = core.createCoreContext({
      db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: authBaseOrigin,
      waitUntil,
    });
    const graded = await core.gradePublicExamPackQuiz(
      publicCtx,
      publicExamQuizGradeMatch[1],
      publicExamQuizGradeMatch[2],
      {
        answers: body.answers ?? {},
        mode: body.mode,
        durationSec: body.durationSec,
      },
    );
    return json(graded);
  }

  const publicExamDocMatch =
    /^\/v1\/public\/exams\/([^/]+)\/documents\/([^/]+)$/.exec(path);
  if (publicExamDocMatch) {
    if (method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    const publicCtx = core.createCoreContext({
      db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: authBaseOrigin,
      waitUntil,
    });
    const docRes = await core.getPublicExamPackDocument(
      publicCtx,
      publicExamDocMatch[1],
      publicExamDocMatch[2],
    );
    return json(docRes);
  }

  const publicExamMatch = /^\/v1\/public\/exams\/([^/]+)$/.exec(path);
  if (publicExamMatch) {
    if (method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    const publicCtx = core.createCoreContext({
      db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: authBaseOrigin,
      waitUntil,
    });
    const pack = await core.getPublicSharedExamPack(
      publicCtx,
      publicExamMatch[1],
    );
    return json(pack);
  }

  const publicQuizMatch = /^\/v1\/public\/quizzes\/([^/]+)$/.exec(path);
  if (publicQuizMatch) {
    if (method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    const passcode = request.headers.get(PASSCODE_HEADER);
    if (passcode) {
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "public-quiz-passcode",
        key: `${core.extractClientIp(request)}:${publicQuizMatch[1]}`,
        limit: 15,
        windowSeconds: 300,
      });
    }
    const publicCtx = core.createCoreContext({
      db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: authBaseOrigin,
      waitUntil,
    });
    const quizRes = await core.getPublicUnlistedQuiz(
      publicCtx,
      publicQuizMatch[1],
      { passcode },
    );
    return json(quizRes);
  }

  // Static SPA assets & client-side routes (non-/v1/).
  if (!path.startsWith("/v1/")) {
    if (!["GET", "HEAD"].includes(method)) {
      checkSameOriginMutation(request, url);
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }
    // Dynamic OG preview image for shared exam packs
    const sharedExamOgMatch = /^\/og\/shared\/exam\/([^/]+)\.svg$/i.exec(path);
    if (sharedExamOgMatch) {
      const meta = await core.getPublicExamPackOgMetadata(
        db,
        sharedExamOgMatch[1],
      );
      if (!meta) {
        return new Response("Not found", { status: 404 });
      }
      const svg = renderSharedExamOgSvg(meta);
      return new Response(method === "HEAD" ? null : svg, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
        },
      });
    }

    // Dynamic OG preview image for shared quizzes, decks, and study docs
    const sharedOgImageMatch = /^\/og\/shared\/([^/]+)\.svg$/i.exec(path);
    if (sharedOgImageMatch) {
      const meta = await core.getPublicOgMetadata(db, sharedOgImageMatch[1]);
      if (!meta) {
        return new Response("Not found", { status: 404 });
      }
      const svg = renderSharedOgSvg(meta);
      return new Response(method === "HEAD" ? null : svg, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
        },
      });
    }

    const asset = await env.ASSETS.fetch(request);
    if (
      asset.status === 404 &&
      !path.startsWith("/assets/") &&
      !path.includes(".")
    ) {
      const indexRes = await env.ASSETS.fetch(
        new Request(new URL("/", url), request),
      );
      const sharedExamRouteMatch = /^\/e\/([^/]+)$/.exec(path);
      if (sharedExamRouteMatch && indexRes.ok) {
        const meta = await core.getPublicExamPackOgMetadata(
          db,
          sharedExamRouteMatch[1],
        );
        if (meta) {
          const rawHtml = await indexRes.text();
          const rewritten = injectSharedExamOgMeta(
            rawHtml,
            meta,
            `${authBaseOrigin}${path}`,
            authBaseOrigin,
          );
          const headers = new Headers(indexRes.headers);
          headers.set("Content-Type", "text/html; charset=utf-8");
          headers.delete("Content-Length");
          return new Response(method === "HEAD" ? null : rewritten, {
            status: indexRes.status,
            headers,
          });
        }
      }
      const sharedRouteMatch = /^\/(?:q|s)\/([^/]+)$/.exec(path);
      if (sharedRouteMatch && indexRes.ok) {
        const meta = await core.getPublicOgMetadata(db, sharedRouteMatch[1]);
        if (meta) {
          const rawHtml = await indexRes.text();
          const rewritten = injectSharedOgMeta(
            rawHtml,
            meta,
            `${authBaseOrigin}${path}`,
            authBaseOrigin,
          );
          const headers = new Headers(indexRes.headers);
          headers.set("Content-Type", "text/html; charset=utf-8");
          headers.delete("Content-Length");
          return new Response(method === "HEAD" ? null : rewritten, {
            status: indexRes.status,
            headers,
          });
        }
      }
      return indexRes;
    }
    return asset;
  }

  // All remaining /v1/* endpoints require authentication (Better Auth session or hd_live_ API key).
  const isMutation = !["GET", "HEAD"].includes(method);
  const hasBearerAuth = request.headers
    .get("authorization")
    ?.trim()
    .toLowerCase()
    .startsWith("bearer ");

  if (isMutation) {
    if (!hasBearerAuth) {
      checkSameOriginMutation(request, url);
    } else {
      const origin = request.headers.get("origin");
      if (origin && origin !== url.origin) {
        throw new ApiError(
          403,
          "CROSS_ORIGIN_REQUEST",
          "Cross-origin mutations are not allowed.",
        );
      }
    }
  }

  // Read-only study/navigation routes never enforce plan quotas or feature gates,
  // so they can skip the extra KV/D1 entitlements lookup.
  const skipEntitlements =
    ((method === "GET" || method === "PATCH") &&
      path === "/v1/account/settings") ||
    (method === "GET" &&
      (path === "/v1/documents" ||
        path === "/v1/folders" ||
        path === "/v1/tags" ||
        path === "/v1/decks/due" ||
        path === "/v1/attempts" ||
        path === "/v1/exams" ||
        /^\/v1\/documents\/[^/]+(\/content|\/text|\/states|\/versions|\/annotations)?$/.test(
          path,
        ) ||
        /^\/v1\/quizzes\/[^/]+$/.test(path) ||
        /^\/v1\/decks\/[^/]+$/.test(path) ||
        /^\/v1\/attempts\/[^/]+(\/attachments\/[^/]+)?$/.test(path) ||
        /^\/v1\/exams\/[^/]+$/.test(path))) ||
    (method === "POST" &&
      (/^\/v1\/documents\/[^/]+\/viewer-token$/.test(path) ||
        /^\/v1\/decks\/[^/]+\/(review|reset)$/.test(path)));

  const resolvedAuth = await resolveRequestAuth({
    request,
    db,
    env,
    waitUntil,
    skipEntitlements,
  });
  if (!resolvedAuth.authenticated || !resolvedAuth.actor) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Sign in or provide a valid API key to access this resource.",
    );
  }

  const coreCtx = core.createCoreContext({
    db,
    bucket: env.CONTENT_BUCKET,
    cache: edgeCache,
    actor: resolvedAuth.actor,
    entitlements: resolvedAuth.entitlements,
    contentBaseUrl: env.CONTENT_BASE_URL,
    appBaseUrl: authBaseOrigin,
    waitUntil,
  });

  if (path === "/v1/account/settings") {
    if (method === "GET") {
      return json(await core.getAccountSettings(coreCtx));
    }
    if (method === "PATCH") {
      const body = await readJson(request);
      checkFields(body, [
        "preferredAiProvider",
        "preferredStudyMethod",
        "textSize",
        "quizShowFlag",
        "quizShowConfidence",
        "onboardingCompletedAt",
        "referralSource",
      ]);
      return json(await core.updateAccountSettings(coreCtx, body));
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, PATCH" },
    });
  }

  if (path === "/v1/onboarding/seed-starter") {
    if (method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    const contentType = request.headers.get("content-type") ?? "";
    let body: Record<string, unknown> = {};
    if (contentType.toLowerCase().includes("application/json")) {
      body = await readJson(request);
      checkFields(body, ["spaceId", "spaceName", "spaceIcon"]);
    }
    return json(
      await core.seedStarterSpace(coreCtx, {
        spaceId: body.spaceId,
        spaceName: body.spaceName,
        spaceIcon: body.spaceIcon,
      }),
      200,
    );
  }

  if (path === "/v1/account/profile") {
    if (method === "PATCH") {
      const body = await readJson(request);
      checkFields(body, ["name"]);
      return json(
        await core.updateAccountProfile(coreCtx, { name: body.name }),
      );
    }
    return new Response(null, { status: 405, headers: { Allow: "PATCH" } });
  }

  if (path === "/v1/account/password") {
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, [
        "currentPassword",
        "newPassword",
        "revokeOtherSessions",
      ]);
      return json(
        await core.changeAccountPassword(
          coreCtx,
          {
            currentPassword: body.currentPassword,
            newPassword: body.newPassword,
            revokeOtherSessions: body.revokeOtherSessions,
          },
          { currentSessionId: resolvedAuth.sessionId },
        ),
      );
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (path === "/v1/account/delete" || path === "/v1/account") {
    if (
      (path === "/v1/account/delete" && method === "POST") ||
      (path === "/v1/account" && method === "DELETE")
    ) {
      const body = await readJson(request);
      checkFields(body, ["confirmation", "password"]);
      const result = await core.deleteAccount(
        coreCtx,
        {
          confirmation: body.confirmation,
          password: body.password,
        },
        env,
        authBaseOrigin,
      );
      const res = json(result, 200);
      const isHttps = authBaseOrigin.startsWith("https://");
      res.headers.append(
        "Set-Cookie",
        "better-auth.session_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
      );
      if (isHttps) {
        res.headers.append(
          "Set-Cookie",
          "__Secure-better-auth.session_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
        );
      }
      return res;
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: path === "/v1/account" ? "DELETE" : "POST" },
    });
  }

  if (path === "/v1/workspace") {
    if (method === "GET") {
      return json(await core.getWorkspace(coreCtx));
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  // --- Stage 4: Billing, Entitlements & Stripe Checkout/Portal ---

  if (path === "/v1/billing") {
    if (method === "GET") {
      return json(
        await core.getWorkspaceBillingStatus(coreCtx, env, authBaseOrigin),
      );
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  if (path === "/v1/billing/checkout") {
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, ["planId", "seats", "successPath", "cancelPath"]);
      const cfCountry = (
        (request as Request & { cf?: { country?: string } }).cf?.country ??
        request.headers.get("cf-ipcountry") ??
        ""
      ).toUpperCase();
      const sessionRes = await core.createWorkspaceCheckoutSession(
        coreCtx,
        {
          planId: body.planId,
          seats: body.seats,
          successPath: body.successPath,
          cancelPath: body.cancelPath,
        },
        env,
        authBaseOrigin,
        {
          userEmail: resolvedAuth.user?.email ?? null,
          currency: cfCountry === "SG" ? "sgd" : undefined,
        },
      );
      return json(sessionRes, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (path === "/v1/billing/checkout/confirm") {
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, ["sessionId"]);
      const confirmRes = await core.confirmWorkspaceCheckoutSession(
        coreCtx,
        { sessionId: body.sessionId },
        env,
        authBaseOrigin,
        { kv: env.AUTH_KV },
      );
      return json(confirmRes, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (path === "/v1/billing/portal") {
    if (method === "POST") {
      let body: Record<string, unknown> = {};
      if (request.headers.get("content-type")) {
        body = await readJson(request);
        checkFields(body, ["returnPath"]);
      }
      const portalRes = await core.createWorkspacePortalSession(
        coreCtx,
        { returnPath: body.returnPath },
        env,
        authBaseOrigin,
      );
      return json(portalRes, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (path === "/v1/workspaces") {
    if (method === "GET") {
      return json(await core.listMyWorkspaces(coreCtx));
    }
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, ["name", "slug"]);
      const created = await core.createOrganizationWorkspace(coreCtx, {
        name: body.name,
        slug: body.slug,
      });
      return json(created, 201, { Location: `/v1/workspaces/${created.id}` });
    }
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }

  if (path === "/v1/api-keys") {
    if (method === "GET") {
      return json(await core.listApiKeys(coreCtx));
    }
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, ["name", "scopes", "expiresAt"]);
      const created = await core.createApiKey(coreCtx, {
        name: body.name,
        scopes: body.scopes,
        expiresAt: body.expiresAt,
      });
      return json(created, 201, { Location: `/v1/api-keys/${created.id}` });
    }
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }

  const apiKeyMatch = /^\/v1\/api-keys\/([^/]+)$/.exec(path);
  if (apiKeyMatch) {
    const [, keyId] = apiKeyMatch;
    if (method === "DELETE") {
      const revoked = await core.revokeApiKey(coreCtx, keyId);
      return json(revoked, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "DELETE" } });
  }

  if (path === "/v1/folders") {
    if (method === "GET") {
      return json(await core.listFolders(coreCtx));
    }
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, ["name", "parentId", "icon"]);
      const folder = await core.createFolder(coreCtx, {
        name: body.name,
        parentId: body.parentId,
        icon: body.icon,
      });
      return json(folder, 201, { Location: `/v1/folders/${folder.id}` });
    }
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }

  const folderMatch = /^\/v1\/folders\/([^/]+)$/.exec(path);
  if (folderMatch) {
    const [, folderId] = folderMatch;
    if (method === "PATCH") {
      const body = await readJson(request);
      checkFields(body, ["name", "parentId", "icon"]);
      const folder = await core.updateFolder(coreCtx, {
        folderId,
        name: body.name,
        parentId: body.parentId,
        hasParentId: "parentId" in body,
        icon: body.icon,
        hasIcon: "icon" in body,
      });
      return json(folder);
    }
    if (method === "DELETE") {
      const rawMode = url.searchParams.get("mode");
      const deleteMode = rawMode === "reparent" ? "reparent" : "unlink";
      await core.deleteFolder(coreCtx, folderId, { mode: deleteMode });
      return new Response(null, { status: 204 });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "PATCH, DELETE" },
    });
  }

  if (path === "/v1/exams") {
    if (method === "GET") {
      const spaceId =
        url.searchParams.get("spaceId") ??
        url.searchParams.get("folderId") ??
        undefined;
      const status = url.searchParams.get("status") ?? undefined;
      return json(
        await core.listExams(coreCtx, {
          spaceId,
          status: status as "upcoming" | "completed" | "archived" | undefined,
        }),
      );
    }
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, [
        "spaceId",
        "folderId",
        "title",
        "examDate",
        "totalMarks",
        "weightPercent",
        "rubricNotes",
        "rubricDocumentId",
        "visibility",
        "sharedDocumentIds",
        "status",
        "topics",
      ]);
      const exam = await core.createExam(coreCtx, {
        spaceId: body.spaceId,
        folderId: body.folderId,
        title: body.title,
        examDate: body.examDate,
        totalMarks: body.totalMarks,
        weightPercent: body.weightPercent,
        rubricNotes: body.rubricNotes,
        rubricDocumentId: body.rubricDocumentId,
        visibility: body.visibility,
        sharedDocumentIds: body.sharedDocumentIds,
        status: body.status,
        topics: body.topics,
      });
      return json(exam, 201, { Location: `/v1/exams/${exam.id}` });
    }
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }

  const examTopicMatch = /^\/v1\/exams\/([^/]+)\/topics\/([^/]+)$/.exec(path);
  if (examTopicMatch) {
    const [, examId, topicId] = examTopicMatch;
    if (method === "PATCH") {
      const body = await readJson(request);
      checkFields(body, [
        "title",
        "description",
        "marksWeight",
        "isCovered",
        "sortOrder",
      ]);
      const updated = await core.updateExamTopic(coreCtx, examId, topicId, {
        title: body.title,
        description: body.description,
        marksWeight: body.marksWeight,
        isCovered: body.isCovered,
        sortOrder: body.sortOrder,
      });
      return json(updated);
    }
    if (method === "DELETE") {
      const updated = await core.deleteExamTopic(coreCtx, examId, topicId);
      return json(updated);
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "PATCH, DELETE" },
    });
  }

  const examTopicsCollectionMatch = /^\/v1\/exams\/([^/]+)\/topics$/.exec(
    path,
  );
  if (examTopicsCollectionMatch) {
    const [, examId] = examTopicsCollectionMatch;
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, [
        "title",
        "description",
        "marksWeight",
        "isCovered",
        "sortOrder",
      ]);
      const updated = await core.addExamTopic(coreCtx, examId, {
        title: body.title,
        description: body.description,
        marksWeight: body.marksWeight,
        isCovered: body.isCovered,
        sortOrder: body.sortOrder,
      });
      return json(updated, 201);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const examCloneMatch = /^\/v1\/exams\/([^/]+)\/clone$/.exec(path);
  if (examCloneMatch) {
    const [, sourceExamId] = examCloneMatch;
    if (method === "POST") {
      await core.assertRateLimit({
        kv: env.AUTH_KV,
        namespace: "exam-pack-clone",
        key: coreCtx.actor.workspaceId,
        limit: 20,
        windowSeconds: 300,
      });
      let body: Record<string, unknown> = {};
      if (request.headers.get("content-type")) {
        body = await readJson(request, true);
        checkFields(body, ["targetSpaceId", "newSpaceName"]);
      }
      const cloned = await core.cloneSharedExamPack(coreCtx, {
        sourceExamId,
        targetSpaceId: body.targetSpaceId,
        newSpaceName: body.newSpaceName,
      });
      return json(cloned, 201, {
        Location: `/v1/exams/${cloned.exam.id}`,
      });
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const examMatch = /^\/v1\/exams\/([^/]+)$/.exec(path);
  if (examMatch) {
    const [, examId] = examMatch;
    if (method === "GET") {
      return json(await core.getExam(coreCtx, examId));
    }
    if (method === "PATCH") {
      const body = await readJson(request);
      checkFields(body, [
        "title",
        "examDate",
        "totalMarks",
        "weightPercent",
        "rubricNotes",
        "rubricDocumentId",
        "visibility",
        "sharedDocumentIds",
        "status",
        "addTopics",
        "updateTopics",
        "removeTopicIds",
      ]);
      const updated = await core.updateExam(coreCtx, examId, {
        title: body.title,
        examDate: body.examDate,
        totalMarks: body.totalMarks,
        weightPercent: body.weightPercent,
        rubricNotes: body.rubricNotes,
        rubricDocumentId: body.rubricDocumentId,
        visibility: body.visibility,
        sharedDocumentIds: body.sharedDocumentIds,
        status: body.status,
        addTopics: body.addTopics,
        updateTopics: body.updateTopics,
        removeTopicIds: body.removeTopicIds,
      });
      return json(updated);
    }
    if (method === "DELETE") {
      await core.deleteExam(coreCtx, examId);
      return new Response(null, { status: 204 });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, PATCH, DELETE" },
    });
  }

  if (path === "/v1/files") {
    if (method === "POST") {
      const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
      if (!contentType.includes("multipart/form-data")) {
        throw new ApiError(
          415,
          "UNSUPPORTED_MEDIA_TYPE",
          "Upload files using multipart/form-data with a 'file' field.",
        );
      }
      const form = await request.formData();
      const uploaded = form.get("file");
      if (!uploaded || typeof uploaded === "string") {
        throw new ApiError(
          400,
          "INVALID_FILE",
          "Multipart form must include a 'file' field.",
        );
      }
      const fileBlob = uploaded as File;
      if (fileBlob.size > coreCtx.entitlements.maxFileBytes) {
        core.assertFileWithinLimit(fileBlob.size, coreCtx.entitlements);
      }
      const bytes = new Uint8Array(await fileBlob.arrayBuffer());
      const rawTags = form.get("tags");
      let parsedTags: unknown = undefined;
      if (typeof rawTags === "string" && rawTags.trim()) {
        try {
          const maybeJson = JSON.parse(rawTags);
          parsedTags = Array.isArray(maybeJson)
            ? maybeJson
            : rawTags
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean);
        } catch {
          parsedTags = rawTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
        }
      }
      const formString = (key: string): string | undefined => {
        const val = form.get(key);
        return typeof val === "string" ? val : undefined;
      };
      const created = await core.createFileDocument(coreCtx, {
        filename: formString("filename") || fileBlob.name || "untitled",
        title: formString("title"),
        bytes,
        mimeType: fileBlob.type || null,
        folderId: formString("folderId") || null,
        subject: formString("subject"),
        tags: parsedTags,
        description: formString("description"),
        visibility: formString("visibility"),
        changeSummary: formString("changeSummary"),
        extractedText: formString("extractedText"),
      });
      return json(created, 201, {
        Location: `/v1/documents/${created.id}`,
        ETag: `"${created.version}"`,
      });
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (path === "/v1/documents") {
    if (method === "POST") {
      const body = await readJson(
        request,
        true,
        coreCtx.entitlements.maxHtmlBytes,
      );
      checkFields(body, [
        "title",
        "filename",
        "html",
        "folderId",
        "subject",
        "tags",
        "description",
        "visibility",
        "changeSummary",
      ]);
      const created = await core.createDocument(coreCtx, {
        title: body.title,
        filename: body.filename,
        html: body.html,
        folderId: body.folderId,
        subject: body.subject,
        tags: body.tags,
        description: body.description,
        visibility: body.visibility,
        changeSummary: body.changeSummary,
      });
      return json(created, 201, {
        Location: `/v1/documents/${created.id}`,
        ETag: `"${created.version}"`,
      });
    }
    if (method === "GET") {
      const rawLimit = url.searchParams.get("limit") ?? "25";
      if (!/^\d+$/.test(rawLimit)) {
        throw new ApiError(
          400,
          "INVALID_QUERY",
          "limit must be 1–100; search must be at most 200 characters.",
        );
      }
      const rawTags = url.searchParams
        .getAll("tag")
        .flatMap((value) => value.split(","))
        .map((value) => value.trim().replace(/^#+/, "").trim())
        .filter(Boolean);
      const list = await core.listDocuments(coreCtx, {
        limit: Number(rawLimit),
        search: url.searchParams.get("search") ?? "",
        cursor: url.searchParams.get("cursor"),
        kind: url.searchParams.get("kind"),
        folderId: url.searchParams.get("folderId"),
        includeSubfolders:
          url.searchParams.get("includeSubfolders") === "true" ||
          url.searchParams.get("includeSubfolders") === "1",
        subject: url.searchParams.get("subject"),
        tags: rawTags.length > 0 ? rawTags : null,
      });
      return json(list);
    }
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }

  if (path === "/v1/tags") {
    if (method === "GET") {
      return json(await core.listWorkspaceTags(coreCtx));
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  const cloneDocMatch = /^\/v1\/documents\/([^/]+)\/clone$/.exec(path);
  if (cloneDocMatch) {
    const [, sourceId] = cloneDocMatch;
    if (method === "POST") {
      let body: Record<string, unknown> = {};
      if (request.headers.get("content-type")) {
        body = await readJson(request, true);
        checkFields(body, ["folderId", "title", "passcode"]);
      }
      const headerPasscode = request.headers.get(PASSCODE_HEADER);
      const bodyPasscode =
        typeof body.passcode === "string" ? body.passcode : null;
      const passcode = headerPasscode ?? bodyPasscode;
      if (passcode) {
        await core.assertRateLimit({
          kv: env.AUTH_KV,
          namespace: "public-doc-passcode",
          key: `${core.extractClientIp(request)}:${sourceId}`,
          limit: 15,
          windowSeconds: 300,
        });
      }
      const cloned = await core.cloneSharedDocument(coreCtx, {
        sourceDocumentId: sourceId,
        folderId: body.folderId,
        title: body.title,
        passcode,
      });
      return json(cloned, 201, {
        Location: `/v1/documents/${cloned.document.id}`,
        ETag: `"${cloned.document.version}"`,
      });
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const viewerTokenMatch = /^\/v1\/documents\/([^/]+)\/viewer-token$/.exec(
    path,
  );
  if (viewerTokenMatch) {
    const [, id] = viewerTokenMatch;
    if (method === "POST") {
      let body: Record<string, unknown> = {};
      if (request.headers.get("content-type")) {
        body = await readJson(request);
        checkFields(body, ["mode", "canWriteState"]);
      }
      const privateJwk = core.resolveViewerPrivateKeyJwk(
        env.VIEWER_JWT_PRIVATE_KEY,
        url.origin,
      );
      const minted = await core.mintDocumentViewerToken(
        coreCtx,
        {
          documentId: id,
          mode: body.mode,
          canWriteState: body.canWriteState,
        },
        privateJwk,
      );
      return json(minted, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const stateClaimMatch = /^\/v1\/documents\/([^/]+)\/states\/claim$/.exec(
    path,
  );
  if (stateClaimMatch) {
    const [, id] = stateClaimMatch;
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, ["token", "revokeLinkToken", "overwrite"]);
      const claimed = await core.claimLegacyDocumentState(coreCtx, {
        documentId: id,
        token: body.token,
        revokeLinkToken: body.revokeLinkToken,
        overwrite: body.overwrite,
      });
      return json(claimed, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const versionActionMatch =
    /^\/v1\/documents\/([^/]+)\/versions\/([^/]+)\/(content|restore)$/.exec(
      path,
    );
  if (versionActionMatch) {
    const [, id, rawVersion, action] = versionActionMatch;
    if (!/^[1-9]\d*$/.test(rawVersion)) {
      throw new ApiError(
        400,
        "INVALID_VERSION",
        "Version must be a positive integer.",
      );
    }
    const targetVersion = Number(rawVersion);
    if (action === "content") {
      if (method === "GET") {
        const result = await core.getDocumentVersionContent(
          coreCtx,
          id,
          targetVersion,
        );
        return contentDownloadResponse(result);
      }
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    if (action === "restore") {
      if (method === "POST") {
        const version = expectedVersion(request);
        let changeSummary: unknown = undefined;
        if (request.headers.get("content-type")) {
          const body = await readJson(request);
          checkFields(body, ["changeSummary"]);
          changeSummary = body.changeSummary;
        }
        const restored = await core.restoreDocumentVersion(coreCtx, {
          documentId: id,
          targetVersion,
          expectedVersion: version,
          changeSummary,
        });
        return json(restored, 200, { ETag: `"${restored.version}"` });
      }
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
  }

  const exportPdfMatch = /^\/v1\/documents\/([^/]+)\/export-pdf$/.exec(path);
  if (exportPdfMatch) {
    const [, id] = exportPdfMatch;
    if (method === "POST") {
      const result = await core.consumeDocumentPdfExport(coreCtx, id);
      return json(result, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const annotationItemMatch =
    /^\/v1\/documents\/([^/]+)\/annotations\/([^/]+)$/.exec(path);
  if (annotationItemMatch) {
    const [, id, annotationId] = annotationItemMatch;
    if (method === "PATCH") {
      const body = await readJson(request);
      checkFields(body, [
        "kind",
        "pageNumber",
        "label",
        "quote",
        "note",
        "color",
        "charStart",
        "charEnd",
        "rects",
        "tags",
      ]);
      const updated = await core.updateFileAnnotation(
        coreCtx,
        id,
        annotationId,
        body,
      );
      return json(updated, 200);
    }
    if (method === "DELETE") {
      await core.deleteFileAnnotation(coreCtx, id, annotationId);
      return new Response(null, { status: 204 });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "PATCH, DELETE" },
    });
  }

  const annotationsCollectionMatch =
    /^\/v1\/documents\/([^/]+)\/annotations$/.exec(path);
  if (annotationsCollectionMatch) {
    const [, id] = annotationsCollectionMatch;
    if (method === "GET") {
      const rawPage = url.searchParams.get("pageNumber");
      const rawLimit = url.searchParams.get("limit");
      const pageNumber =
        rawPage && /^\d+$/.test(rawPage) ? Number(rawPage) : undefined;
      const limit =
        rawLimit && /^\d+$/.test(rawLimit) ? Number(rawLimit) : undefined;
      return json(
        await core.listDocumentAnnotations(coreCtx, id, {
          kind: url.searchParams.get("kind") ?? undefined,
          pageNumber,
          limit,
        }),
      );
    }
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, [
        "kind",
        "pageNumber",
        "label",
        "quote",
        "note",
        "color",
        "charStart",
        "charEnd",
        "rects",
        "tags",
      ]);
      const created = await core.createFileAnnotation(coreCtx, id, body);
      return json(created, 201, {
        Location: `/v1/documents/${id}/annotations/${created.id}`,
      });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, POST" },
    });
  }

  const reextractMatch = /^\/v1\/documents\/([^/]+)\/reextract$/.exec(path);
  if (reextractMatch) {
    const [, id] = reextractMatch;
    if (method === "POST") {
      return json(await core.reextractDocumentText(coreCtx, id), 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const docMatch =
    /^\/v1\/documents\/([^/]+)(\/content|\/text|\/states|\/versions)?$/.exec(
      path,
    );
  if (docMatch) {
    const [, id, subpath] = docMatch;
    if (subpath === "/text") {
      if (method === "GET") {
        const rawMax = url.searchParams.get("maxChars");
        const rawOffset = url.searchParams.get("offset");
        const maxChars = rawMax && /^\d+$/.test(rawMax) ? Number(rawMax) : undefined;
        const offset =
          rawOffset && /^\d+$/.test(rawOffset) ? Number(rawOffset) : undefined;
        return json(
          await core.getDocumentReadableText(coreCtx, id, { maxChars, offset }),
        );
      }
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    if (subpath === "/versions") {
      if (method === "GET") {
        return json(await core.listDocumentVersions(coreCtx, id));
      }
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    if (subpath === "/states") {
      if (method === "GET") {
        return json(await core.listDocumentStates(coreCtx, id));
      }
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    if (subpath === "/content") {
      if (method === "GET") {
        const result = await core.getDocumentContent(coreCtx, id);
        const inline =
          url.searchParams.get("inline") === "1" ||
          url.searchParams.get("disposition") === "inline";
        return contentDownloadResponse(
          result,
          inline,
          request.headers.get("if-none-match"),
        );
      }
      if (method === "PUT") {
        const version = expectedVersion(request);
        const ct = (request.headers.get("content-type") ?? "").toLowerCase();
        if (ct.includes("multipart/form-data")) {
          const form = await request.formData();
          const uploaded = form.get("file");
          if (!uploaded || typeof uploaded === "string") {
            throw new ApiError(
              400,
              "INVALID_FILE",
              "Multipart form must include a 'file' field.",
            );
          }
          const fileBlob = uploaded as File;
          if (fileBlob.size > coreCtx.entitlements.maxFileBytes) {
            core.assertFileWithinLimit(fileBlob.size, coreCtx.entitlements);
          }
          const bytes = new Uint8Array(await fileBlob.arrayBuffer());
          const summaryVal = form.get("changeSummary");
          const updated = await core.replaceFileDocumentContent(coreCtx, {
            documentId: id,
            expectedVersion: version,
            bytes,
            mimeType: fileBlob.type || null,
            filename: fileBlob.name || undefined,
            changeSummary:
              typeof summaryVal === "string"
                ? summaryVal
                : (request.headers.get("x-change-summary") ?? undefined),
          });
          return json(updated, 200, { ETag: `"${updated.version}"` });
        }
        requireType(request, "text/html");
        const raw = await readTextWithBytes(
          request,
          coreCtx.entitlements.maxHtmlBytes ?? MAX_HTML_BYTES,
        );
        const updated = await core.replaceDocumentContent(coreCtx, {
          documentId: id,
          expectedVersion: version,
          html: raw.text,
          preEncodedBytes: raw.bytes,
          changeSummary: request.headers.get("x-change-summary") ?? undefined,
        });
        return json(updated, 200, { ETag: `"${updated.version}"` });
      }
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, PUT" },
      });
    }

    if (method === "GET") {
      const doc = await core.getDocument(coreCtx, id);
      return json(doc, 200, { ETag: `"${doc.version}"` });
    }
    if (method === "PATCH") {
      const version = expectedVersion(request);
      const body = await readJson(request);
      checkFields(body, [
        "title",
        "filename",
        "description",
        "folderId",
        "subject",
        "tags",
        "visibility",
        "passcode",
        "expiresAt",
      ]);
      const updated = await core.updateDocumentMetadata(coreCtx, {
        documentId: id,
        expectedVersion: version,
        title: body.title,
        filename: body.filename,
        hasDescription: "description" in body,
        description: body.description,
        hasFolderId: "folderId" in body,
        folderId: body.folderId,
        hasSubject: "subject" in body,
        subject: body.subject,
        hasTags: "tags" in body,
        tags: body.tags,
        visibility: body.visibility,
        hasPasscode: "passcode" in body,
        passcode: body.passcode,
        hasExpiresAt: "expiresAt" in body,
        expiresAt: body.expiresAt,
      });
      return json(updated, 200, { ETag: `"${updated.version}"` });
    }
    if (method === "DELETE") {
      await core.deleteDocument(coreCtx, id, expectedVersion(request));
      return new Response(null, { status: 204 });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, PATCH, DELETE" },
    });
  }

  const stateItemMatch = /^\/v1\/documents\/([^/]+)\/states\/([^/]+)$/.exec(
    path,
  );
  if (stateItemMatch) {
    const [, id, stateId] = stateItemMatch;
    if (method === "DELETE") {
      await core.deleteDocumentStateById(
        coreCtx,
        id,
        stateId,
        expectedVersion(request),
      );
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 405, headers: { Allow: "DELETE" } });
  }

  // --- Stage 3: OAuth 2.1 Consent & Connected MCP Clients (session-only!) ---

  if (path === "/v1/oauth/authorize/info") {
    if (method === "GET") {
      if (coreCtx.actor.authMethod !== "session" || !coreCtx.actor.userId) {
        throw new ApiError(
          403,
          "SESSION_REQUIRED",
          "Browser session authentication is required for OAuth consent.",
        );
      }
      const info = await core.getAuthorizeConsentInfo(
        db,
        authBaseOrigin,
        coreCtx.actor.userId,
        {
          responseType: url.searchParams.get("response_type"),
          clientId: url.searchParams.get("client_id"),
          redirectUri: url.searchParams.get("redirect_uri"),
          scope: url.searchParams.get("scope"),
          state: url.searchParams.get("state"),
          codeChallenge: url.searchParams.get("code_challenge"),
          codeChallengeMethod: url.searchParams.get("code_challenge_method"),
          resource: url.searchParams.get("resource"),
        },
      );
      return json(info, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  if (path === "/v1/oauth/authorize/decision") {
    if (method === "POST") {
      if (coreCtx.actor.authMethod !== "session" || !coreCtx.actor.userId) {
        throw new ApiError(
          403,
          "SESSION_REQUIRED",
          "Browser session authentication is required for OAuth consent.",
        );
      }
      const body = await readJson(request);
      checkFields(body, [
        "decision",
        "workspaceId",
        "response_type",
        "client_id",
        "redirect_uri",
        "scope",
        "state",
        "code_challenge",
        "code_challenge_method",
        "resource",
      ]);
      const result = await core.completeAuthorizeDecision(
        db,
        authBaseOrigin,
        coreCtx.actor.userId,
        {
          decision: body.decision,
          workspaceId: body.workspaceId,
          responseType:
            typeof body.response_type === "string" ? body.response_type : null,
          clientId: typeof body.client_id === "string" ? body.client_id : null,
          redirectUri:
            typeof body.redirect_uri === "string" ? body.redirect_uri : null,
          scope: typeof body.scope === "string" ? body.scope : null,
          state: typeof body.state === "string" ? body.state : null,
          codeChallenge:
            typeof body.code_challenge === "string"
              ? body.code_challenge
              : null,
          codeChallengeMethod:
            typeof body.code_challenge_method === "string"
              ? body.code_challenge_method
              : null,
          resource: typeof body.resource === "string" ? body.resource : null,
        },
      );
      return json(result, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (path === "/v1/oauth/tokens") {
    if (method === "GET") {
      if (coreCtx.actor.authMethod !== "session") {
        throw new ApiError(
          403,
          "SESSION_REQUIRED",
          "Browser session authentication is required to manage connected apps.",
        );
      }
      return json(await core.listConnectedOAuthTokens(coreCtx), 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  const oauthTokenMatch = /^\/v1\/oauth\/tokens\/([^/]+)$/.exec(path);
  if (oauthTokenMatch) {
    const [, tokenId] = oauthTokenMatch;
    if (method === "DELETE") {
      if (coreCtx.actor.authMethod !== "session") {
        throw new ApiError(
          403,
          "SESSION_REQUIRED",
          "Browser session authentication is required to revoke connected apps.",
        );
      }
      return json(await core.revokeConnectedOAuthToken(coreCtx, tokenId), 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "DELETE" } });
  }

  // --- Stage 3: Structured Quizzes (quiz-v1) ---

  if (path === "/v1/quizzes") {
    if (method === "POST") {
      const body = await readJson(request, true, MAX_QUIZ_BYTES);
      // Accept either `{ quiz: {...}, title?, ... }` wrapper or a direct `quiz-v1` object.
      const isWrapped =
        "quiz" in body && typeof body.quiz === "object" && body.quiz !== null;
      if (isWrapped) {
        checkFields(body, [
          "quiz",
          "title",
          "filename",
          "folderId",
          "subject",
          "tags",
          "visibility",
          "changeSummary",
        ]);
      }
      const created = await core.createQuiz(
        coreCtx,
        isWrapped
          ? {
              quiz: body.quiz,
              title: body.title,
              filename: body.filename,
              folderId: body.folderId,
              subject: body.subject,
              tags: body.tags,
              visibility: body.visibility,
              changeSummary: body.changeSummary,
            }
          : { quiz: body },
      );
      return json(created, 201, {
        Location: `/v1/quizzes/${created.document.id}`,
        ETag: `"${created.document.version}"`,
      });
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const quizAttemptsMatch = /^\/v1\/quizzes\/([^/]+)\/attempts$/.exec(path);
  if (quizAttemptsMatch) {
    const [, quizId] = quizAttemptsMatch;
    if (method === "POST") {
      let body: Record<string, unknown> = {};
      if (request.headers.get("content-type")) {
        body = await readJson(request);
        checkFields(body, ["mode", "documentVersion"]);
      }
      const started = await core.startQuizAttempt(coreCtx, {
        documentId: quizId,
        mode: body.mode,
        documentVersion:
          typeof body.documentVersion === "number"
            ? body.documentVersion
            : undefined,
      });
      return json(started, 201, {
        Location: `/v1/attempts/${started.id}`,
        ETag: `"${started.version}"`,
      });
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const quizMatch = /^\/v1\/quizzes\/([^/]+)$/.exec(path);
  if (quizMatch) {
    const [, quizId] = quizMatch;
    if (method === "GET") {
      const modeParam = url.searchParams.get("mode");
      let mode: "practice" | "exam" | "author" | undefined;
      if (modeParam) {
        if (
          modeParam !== "practice" &&
          modeParam !== "exam" &&
          modeParam !== "author"
        ) {
          throw new ApiError(
            400,
            "INVALID_QUERY",
            "mode must be 'practice', 'exam', or 'author'.",
          );
        }
        mode = modeParam;
      }
      const rawVer = url.searchParams.get("version");
      let version: number | undefined;
      if (rawVer !== null) {
        if (!/^[1-9]\d*$/.test(rawVer)) {
          throw new ApiError(
            400,
            "INVALID_VERSION",
            "version must be a positive integer.",
          );
        }
        version = Number(rawVer);
      }
      const includeAttemptsParam = url.searchParams.get("includeAttempts");
      const includeAttempts =
        includeAttemptsParam === "1" || includeAttemptsParam === "true";
      const quizDoc = await core.getQuizDocument(coreCtx, quizId, {
        mode,
        version,
        includeAttempts,
      });
      return json(quizDoc, 200, { ETag: `"${quizDoc.document.version}"` });
    }
    if (method === "PUT") {
      const version = expectedVersion(request);
      const body = await readJson(request, true, MAX_QUIZ_BYTES);
      const isWrapped =
        "quiz" in body && typeof body.quiz === "object" && body.quiz !== null;
      if (isWrapped) {
        checkFields(body, ["quiz", "changeSummary"]);
      }
      const updated = await core.replaceQuiz(coreCtx, {
        documentId: quizId,
        expectedVersion: version,
        quiz: isWrapped ? body.quiz : body,
        changeSummary: isWrapped
          ? body.changeSummary
          : (request.headers.get("x-change-summary") ?? undefined),
      });
      return json(updated, 200, { ETag: `"${updated.document.version}"` });
    }
    if (method === "PATCH") {
      const version = expectedVersion(request);
      const body = await readJson(request, true, MAX_QUIZ_BYTES);
      checkFields(body, ["operations", "changeSummary"]);
      const updated = await core.patchQuiz(coreCtx, {
        documentId: quizId,
        expectedVersion: version,
        patch: body,
      });
      return json(updated, 200, { ETag: `"${updated.document.version}"` });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, PUT, PATCH" },
    });
  }

  // --- Native Flashcard Decks & Spaced Repetition ---

  if (path === "/v1/decks") {
    if (method === "POST") {
      const body = await readJson(request, true, MAX_DECK_BYTES);
      const isWrapped =
        "deck" in body && typeof body.deck === "object" && body.deck !== null;
      if (isWrapped) {
        checkFields(body, [
          "deck",
          "title",
          "filename",
          "folderId",
          "subject",
          "tags",
          "visibility",
          "changeSummary",
        ]);
      }
      const created = await core.createDeck(
        coreCtx,
        isWrapped
          ? {
              deck: body.deck,
              title: body.title,
              filename: body.filename,
              folderId: body.folderId,
              subject: body.subject,
              tags: body.tags,
              visibility: body.visibility,
              changeSummary: body.changeSummary,
            }
          : { deck: body },
      );
      return json(created, 201, {
        Location: `/v1/decks/${created.document.id}`,
        ETag: `"${created.document.version}"`,
      });
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (path === "/v1/decks/due") {
    if (method === "GET") {
      const rawLimit = url.searchParams.get("limit");
      let limit: number | undefined;
      if (rawLimit !== null) {
        if (!/^\d+$/.test(rawLimit)) {
          throw new ApiError(400, "INVALID_QUERY", "limit must be an integer.");
        }
        limit = Number(rawLimit);
      }
      const includeNewParam = url.searchParams.get("includeNew");
      const summaryOnlyParam = url.searchParams.get("summaryOnly");
      const summaryOnly =
        summaryOnlyParam === "1" || summaryOnlyParam === "true";
      const cramParam = url.searchParams.get("cram");
      const cram = cramParam === "1" || cramParam === "true";
      const due = await core.getDueCards(coreCtx, {
        documentId: url.searchParams.get("documentId") ?? undefined,
        subject: url.searchParams.get("subject") ?? undefined,
        topic: url.searchParams.get("topic") ?? undefined,
        folderId: url.searchParams.get("folderId") ?? undefined,
        includeNew:
          includeNewParam === null ? true : includeNewParam !== "false",
        limit,
        summaryOnly,
        cram,
      });
      return json(due);
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  const deckReviewMatch = /^\/v1\/decks\/([^/]+)\/review$/.exec(path);
  if (deckReviewMatch) {
    const [, deckId] = deckReviewMatch;
    if (method === "POST") {
      const body = await readJson(request, true, 16_384);
      checkFields(body, [
        "cardId",
        "rating",
        "missReason",
        "missReasons",
        "userNote",
      ]);
      const result = await core.reviewFlashcard(coreCtx, {
        documentId: deckId,
        cardId: typeof body.cardId === "string" ? body.cardId : "",
        rating: body.rating,
        missReason: body.missReason,
        missReasons: body.missReasons,
        userNote: body.userNote,
      });
      return json(result);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const deckResetMatch = /^\/v1\/decks\/([^/]+)\/reset$/.exec(path);
  if (deckResetMatch) {
    const [, deckId] = deckResetMatch;
    if (method === "POST") {
      const result = await core.resetDeckProgress(coreCtx, deckId);
      return json(result);
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const deckMatch = /^\/v1\/decks\/([^/]+)$/.exec(path);
  if (deckMatch) {
    const [, deckId] = deckMatch;
    if (method === "GET") {
      const deckDoc = await core.getDeck(coreCtx, deckId);
      return json(deckDoc, 200, { ETag: `"${deckDoc.document.version}"` });
    }
    if (method === "PUT") {
      const version = expectedVersion(request);
      const body = await readJson(request, true, MAX_DECK_BYTES);
      const isWrapped =
        "deck" in body && typeof body.deck === "object" && body.deck !== null;
      if (isWrapped) {
        checkFields(body, ["deck", "changeSummary"]);
      }
      const updated = await core.replaceDeck(coreCtx, {
        documentId: deckId,
        expectedVersion: version,
        deck: isWrapped ? body.deck : body,
        changeSummary: isWrapped
          ? body.changeSummary
          : (request.headers.get("x-change-summary") ?? undefined),
      });
      return json(updated, 200, { ETag: `"${updated.document.version}"` });
    }
    if (method === "PATCH") {
      const version = expectedVersion(request);
      const body = await readJson(request, true, MAX_DECK_BYTES);
      checkFields(body, ["operations", "changeSummary"]);
      const updated = await core.patchDeck(coreCtx, {
        documentId: deckId,
        expectedVersion: version,
        operations: body.operations,
        changeSummary: body.changeSummary,
      });
      return json(updated, 200, { ETag: `"${updated.document.version}"` });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, PUT, PATCH" },
    });
  }

  // --- Stage 3: Quiz Attempts & Grading ---

  if (path === "/v1/attempts") {
    if (method === "GET") {
      const rawLimit = url.searchParams.get("limit") ?? "25";
      if (!/^\d+$/.test(rawLimit)) {
        throw new ApiError(400, "INVALID_QUERY", "limit must be an integer.");
      }
      const list = await core.listAttempts(coreCtx, {
        documentId: url.searchParams.get("documentId"),
        status: url.searchParams.get("status"),
        limit: Number(rawLimit),
      });
      return json(list, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  const attemptActionMatch =
    /^\/v1\/attempts\/([^/]+)\/(submit|self-grade|feedback)$/.exec(path);
  if (attemptActionMatch) {
    const [, attemptId, action] = attemptActionMatch;
    if (method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    if (action === "submit") {
      const version = expectedVersion(request);
      let body: Record<string, unknown> = {};
      if (request.headers.get("content-type")) {
        body = await readJson(request, true, MAX_STATE_BYTES);
        checkFields(body, ["answers", "confidence", "durationSec"]);
      }
      const submitted = await core.submitQuizAttempt(coreCtx, {
        attemptId,
        expectedVersion: version,
        answers: body.answers,
        confidence: body.confidence,
        durationSec: body.durationSec,
      });
      return json(submitted, 200, { ETag: `"${submitted.version}"` });
    }
    if (action === "self-grade") {
      const version = expectedVersion(request);
      const body = await readJson(request);
      checkFields(body, [
        "questionId",
        "pointsAwarded",
        "isCorrect",
        "feedback",
      ]);
      if (typeof body.questionId !== "string") {
        throw new ApiError(400, "INVALID_FIELD", "questionId is required.");
      }
      const updated = await core.saveAttemptFeedback(coreCtx, {
        attemptId,
        expectedVersion: version,
        source: "self",
        items: [
          {
            questionId: body.questionId,
            pointsAwarded:
              typeof body.pointsAwarded === "number"
                ? body.pointsAwarded
                : undefined,
            isCorrect:
              typeof body.isCorrect === "boolean" ? body.isCorrect : undefined,
            feedback:
              typeof body.feedback === "string" || body.feedback === null
                ? body.feedback
                : undefined,
          },
        ],
      });
      return json(updated, 200, { ETag: `"${updated.version}"` });
    }
    if (action === "feedback") {
      const version = expectedVersion(request);
      const body = await readJson(request);
      checkFields(body, ["items", "overallFeedback"]);
      const updated = await core.saveAttemptFeedback(coreCtx, {
        attemptId,
        expectedVersion: version,
        source: "mcp_ai_draft",
        items: body.items as core.FeedbackItemInput[] | undefined,
        overallFeedback: body.overallFeedback as string | null | undefined,
      });
      return json(updated, 200, { ETag: `"${updated.version}"` });
    }
  }

  const attemptAttachmentItemMatch =
    /^\/v1\/attempts\/([^/]+)\/attachments\/([^/]+)$/.exec(path);
  if (attemptAttachmentItemMatch) {
    const [, attemptId, attachmentId] = attemptAttachmentItemMatch;
    if (method === "GET") {
      const loaded = await core.getAttemptWorkAttachmentBytes(coreCtx, {
        attemptId,
        attachmentId,
      });
      return new Response(loaded.bytes, {
        status: 200,
        headers: {
          "Content-Type": loaded.mimeType,
          "Cache-Control": "private, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (method === "DELETE") {
      const result = await core.deleteAttemptWorkAttachment(coreCtx, {
        attemptId,
        attachmentId,
      });
      return json(result, 200);
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, DELETE" },
    });
  }

  const attemptAttachmentsMatch =
    /^\/v1\/attempts\/([^/]+)\/attachments$/.exec(path);
  if (attemptAttachmentsMatch) {
    const [, attemptId] = attemptAttachmentsMatch;
    if (method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      throw new ApiError(
        400,
        "INVALID_CONTENT_TYPE",
        "Expected multipart/form-data with 'file' and 'questionId'.",
      );
    }
    const form = await request.formData();
    const filePart = form.get("file");
    const questionIdPart = form.get("questionId");
    if (!(filePart instanceof File)) {
      throw new ApiError(400, "INVALID_FIELD", "file is required.");
    }
    if (typeof questionIdPart !== "string" || !questionIdPart.trim()) {
      throw new ApiError(400, "INVALID_FIELD", "questionId is required.");
    }
    const bytes = new Uint8Array(await filePart.arrayBuffer());
    const uploaded = await core.uploadAttemptWorkAttachment(coreCtx, {
      attemptId,
      questionId: questionIdPart.trim(),
      filename: filePart.name || "handwritten-work.png",
      mimeType: filePart.type || "image/png",
      bytes,
    });
    return json(uploaded, 201);
  }

  const attemptMatch = /^\/v1\/attempts\/([^/]+)$/.exec(path);
  if (attemptMatch) {
    const [, attemptId] = attemptMatch;
    if (method === "GET") {
      const detail = await core.getAttemptDetail(coreCtx, attemptId);
      return json(detail, 200, { ETag: `"${detail.version}"` });
    }
    if (method === "PATCH") {
      const version = expectedVersion(request);
      const body = await readJson(request, true, MAX_STATE_BYTES);
      checkFields(body, ["answers", "confidence", "durationSec"]);
      const saved = await core.saveAttemptProgress(coreCtx, {
        attemptId,
        expectedVersion: version,
        answers: body.answers,
        confidence: body.confidence,
        durationSec: body.durationSec,
      });
      return json(saved, 200, { ETag: `"${saved.version}"` });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, PATCH" },
    });
  }

  // --- Stage 3: Mistake Bank & Growth Summary ---

  if (path === "/v1/analytics/mistakes") {
    if (method === "GET") {
      const rawLimit = url.searchParams.get("limit") ?? "25";
      if (!/^\d+$/.test(rawLimit)) {
        throw new ApiError(400, "INVALID_QUERY", "limit must be an integer.");
      }
      const rawTags = url.searchParams
        .getAll("tag")
        .flatMap((v) => v.split(","))
        .map((v) => v.trim())
        .filter(Boolean);
      const mistakes = await core.getMissedQuestions(coreCtx, {
        topic: url.searchParams.get("topic"),
        subject: url.searchParams.get("subject"),
        tags: rawTags.length > 0 ? rawTags : null,
        documentId: url.searchParams.get("documentId"),
        includeResolved: url.searchParams.get("includeResolved") === "true",
        limit: Number(rawLimit),
      });
      return json(mistakes, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  if (path === "/v1/analytics/mistakes/retry-quiz") {
    if (method === "POST") {
      let body: Record<string, unknown> = {};
      if (request.headers.get("content-type")) {
        body = await readJson(request);
        checkFields(body, [
          "topic",
          "subject",
          "tag",
          "tags",
          "documentId",
          "title",
          "limit",
        ]);
      }
      const tags = Array.isArray(body.tags)
        ? body.tags.filter((t): t is string => typeof t === "string")
        : null;
      const created = await core.createRetryMissedQuiz(coreCtx, {
        topic: typeof body.topic === "string" ? body.topic : null,
        subject: typeof body.subject === "string" ? body.subject : null,
        tag: typeof body.tag === "string" ? body.tag : null,
        tags,
        documentId:
          typeof body.documentId === "string" ? body.documentId : null,
        title: typeof body.title === "string" ? body.title : undefined,
        limit: typeof body.limit === "number" ? body.limit : undefined,
      });
      return json(created, 201, {
        Location: `/v1/quizzes/${created.document.id}`,
        ETag: `"${created.document.version}"`,
      });
    }
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (path === "/v1/analytics/growth") {
    if (method === "GET") {
      const rawDays = url.searchParams.get("days") ?? "30";
      if (!/^\d+$/.test(rawDays)) {
        throw new ApiError(400, "INVALID_QUERY", "days must be an integer.");
      }
      const summary = await core.getGrowthSummary(coreCtx, {
        days: Number(rawDays),
        subject: url.searchParams.get("subject"),
        tag: url.searchParams.get("tag"),
      });
      return json(summary, 200);
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  throw new ApiError(404, "NOT_FOUND", "API route not found.");
}

const MARKETING_LEGAL_REDIRECTS = new Map<string, string>([
  ["/privacy", "https://mybonsai.space/privacy"],
  ["/terms", "https://mybonsai.space/terms"],
  ["/refunds", "https://mybonsai.space/refunds"],
  ["/support", "https://mybonsai.space/support"],
]);

const STATIC_PUBLIC_CACHE_CONTROL = new Map<string, string>([
  ["/favicon.ico", "public, max-age=86400"],
  ["/favicon-32x32.png", "public, max-age=86400"],
  ["/favicon-64x64.png", "public, max-age=86400"],
  ["/apple-touch-icon.png", "public, max-age=86400"],
  ["/icon-192.png", "public, max-age=86400"],
  ["/icon-512.png", "public, max-age=86400"],
  ["/og-image.png", "public, max-age=86400"],
  ["/robots.txt", "public, max-age=3600"],
  [
    "/manifest.webmanifest",
    "public, max-age=3600, stale-while-revalidate=86400",
  ],
  ["/sw.js", "no-cache, no-store, must-revalidate"],
  ["/theme-init.js", "public, max-age=3600, stale-while-revalidate=86400"],
]);

export default {
  async fetch(
    request: Request,
    env: ManagementEnv,
    ctx?: ExecutionContext,
  ): Promise<Response> {
    const requestId = crypto.randomUUID();
    const requestUrl = new URL(request.url);
    const requestPath = requestUrl.pathname;
    const isReadMethod = ["GET", "HEAD"].includes(request.method);
    const publicCacheControl = STATIC_PUBLIC_CACHE_CONTROL.get(requestPath);

    if (requestPath === "/.well-known/openai-apps-challenge") {
      if (!isReadMethod) {
        return new Response(null, {
          status: 405,
          headers: { Allow: "GET, HEAD" },
        });
      }
      const challenge = (
        env as ManagementEnv & { OPENAI_APPS_CHALLENGE?: string }
      ).OPENAI_APPS_CHALLENGE?.trim();
      if (!challenge) {
        return new Response(request.method === "HEAD" ? null : "Not configured", {
          status: 404,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
      return new Response(request.method === "HEAD" ? null : challenge, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const normalizedPath =
      requestPath.length > 1 ? requestPath.replace(/\/+$/, "") : requestPath;
    const legalRedirect = isReadMethod
      ? MARKETING_LEGAL_REDIRECTS.get(normalizedPath)
      : undefined;
    if (legalRedirect) {
      return new Response(null, {
        status: 301,
        headers: {
          Location: legalRedirect,
          "Cache-Control": "public, max-age=86400",
          "X-Request-Id": requestId,
        },
      });
    }

    // Fast path for static assets if they reach the Worker directly (no D1 session needed).
    if (
      isReadMethod &&
      (requestPath.startsWith("/assets/") || publicCacheControl !== undefined)
    ) {
      const asset = await env.ASSETS.fetch(request);
      const wrapped = new Response(asset.body, asset);
      wrapped.headers.set("X-Request-Id", requestId);
      wrapped.headers.set("X-Content-Type-Options", "nosniff");
      wrapped.headers.set("Referrer-Policy", "no-referrer");
      if (requestPath === "/sw.js") {
        wrapped.headers.set("Service-Worker-Allowed", "/");
      } else if (requestPath === "/manifest.webmanifest" && wrapped.status === 200) {
        wrapped.headers.set(
          "Content-Type",
          "application/manifest+json; charset=utf-8",
        );
      }
      wrapped.headers.set(
        "Cache-Control",
        wrapped.status !== 200 && wrapped.status !== 304
          ? "no-store, no-transform"
          : (publicCacheControl ?? "public, max-age=31536000, immutable"),
      );
      return wrapped;
    }

    const isMutation = !isReadMethod;
    const isReadOnlyPost =
      request.method === "POST" &&
      /^\/v1\/documents\/[^/]+\/viewer-token$/.test(requestPath);
    const preferPrimary =
      (isMutation && !isReadOnlyPost) ||
      requestPath.startsWith("/api/auth/") ||
      requestPath.startsWith("/oauth/") ||
      requestPath === "/mcp" ||
      requestPath === "/v1/session" ||
      requestPath.startsWith("/v1/account") ||
      requestPath.startsWith("/v1/billing");
    const session = openDbSession(env.DB, {
      bookmark: extractRequestBookmark(request),
      preferPrimary,
    });
    const waitUntil = ctx
      ? (p: Promise<unknown>) => ctx.waitUntil(p)
      : undefined;

    let response: Response;
    try {
      response = await route(request, env, session.db, waitUntil);
    } catch (error) {
      const known = error instanceof ApiError;
      if (!known) {
        console.error(
          JSON.stringify({
            event: "request_failed",
            requestId,
            message: error instanceof Error ? error.message : "Unknown error",
          }),
        );
      }
      const extraHeaders: Record<string, string> = {};
      if (
        known &&
        error.status === 429 &&
        typeof error.details?.retryAfter === "number"
      ) {
        extraHeaders["Retry-After"] = String(error.details.retryAfter);
      }
      response = json(
        {
          error: {
            code: known ? error.code : "INTERNAL_ERROR",
            message: known ? error.message : "Internal server error.",
            requestId,
            ...(known && error.details ? { details: error.details } : {}),
          },
        },
        known ? error.status : 500,
        extraHeaders,
      );
    }

    response = new Response(response.body, response);
    response.headers.set("X-Request-Id", requestId);
    response.headers.set("X-Content-Type-Options", "nosniff");
    applyResponseBookmark(response.headers, session);
    response.headers.set(
      "Cache-Control",
      requestPath.startsWith("/assets/") && response.status === 200
        ? "public, max-age=31536000, immutable"
        : "no-store, no-transform",
    );
    response.headers.set("Referrer-Policy", "no-referrer");
    if (shouldSetNoindex(requestPath)) {
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    if (!response.headers.has("Content-Security-Policy")) {
      const exactContentOrigin = new URL(
        viewUrl(env.CONTENT_BASE_URL, "example"),
      ).origin;
      const contentOrigin = exactContentOrigin.replace("example.", "*.");
      response.headers.set(
        "Content-Security-Policy",
        `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; style-src-attr 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https://lh3.googleusercontent.com; connect-src 'self'; frame-src ${contentOrigin} blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      );
      if (
        response.status === 200 &&
        (response.headers.get("content-type") ?? "").includes("text/html") &&
        !exactContentOrigin.includes("example.")
      ) {
        response.headers.append(
          "Link",
          `<${exactContentOrigin}>; rel=preconnect`,
        );
      }
    }
    return response;
  },
} satisfies ExportedHandler<ManagementEnv>;
