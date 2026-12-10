import {
  ApiError,
  MAX_BLOOM_STATE_BYTES,
  PASSCODE_HEADER,
  STATE_ID_HEADER,
  STATE_TOKEN_HEADER,
  UUID,
  VIEWER_TOKEN_PARAM,
  contentOriginFor,
  viewUrl,
  type EdgeInitialStatePayload,
  type ViewerTokenClaims,
} from "../../../packages/contracts/src/index";
import {
  checkFields,
  checkSameOriginMutation,
  expectedVersion,
  hashText,
  parseStateToken,
  readJsonObject,
} from "../../../packages/contracts/src/http";
import {
  applyResponseBookmark,
  createDefaultEdgeCache,
  extractRequestBookmark,
  openDbSession,
  resolveCacheOrigin,
  type ContentEdgeCache,
  type DbSessionHandle,
  type DocumentStateRow,
  type StateAccess,
} from "../../../packages/storage/src/index";
import { createCoreContext } from "../../../packages/core/src/context";
import {
  getPublicDocumentHtml,
  isUnlistedQuiz,
  unlockPublicHtmlDocument,
} from "../../../packages/core/src/documents";
import {
  documentUnlockCookieName,
  extractCookieValue,
} from "../../../packages/core/src/passcode";
import {
  createPublicDocumentState,
  deletePublicDocumentState,
  getPublicDocumentState,
  toDocumentStateRecord,
  updatePublicDocumentState,
} from "../../../packages/core/src/states";
import {
  resolveViewerPublicKeyJwk,
  verifyViewerJwt,
} from "../../../packages/core/src/viewer-jwt";
import { documentErrorPageResponse } from "./error-page";
import { STORAGE_SDK_HASH, STORAGE_SDK_JS } from "./generated/storage-sdk";

const PLACEHOLDER_ID = "00000000-0000-4000-8000-000000000000";
const MAX_STATE_JSON_ENVELOPE = MAX_BLOOM_STATE_BYTES * 6 + 4096;
const DAEMON_STORAGE_PATH = `/__hd/storage.${STORAGE_SDK_HASH}.js`;
const DAEMON_STORAGE_TAG = `<script src="${DAEMON_STORAGE_PATH}"></script>`;
const DAEMON_STORAGE_ETAG = `"${STORAGE_SDK_HASH}"`;
const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#2ea06a"/><path d="M11.5 11L6.5 16L11.5 21M20.5 11L25.5 16L20.5 21M17.5 9.5L14.5 22.5" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const edgeCacheByOrigin = new Map<string, ContentEdgeCache>();
function getEdgeCache(contentBaseUrl?: string | null): ContentEdgeCache {
  const origin = resolveCacheOrigin(contentBaseUrl);
  let cached = edgeCacheByOrigin.get(origin);
  if (!cached) {
    cached = createDefaultEdgeCache(origin);
    edgeCacheByOrigin.set(origin, cached);
  }
  return cached;
}

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (!header) return false;
  if (header.trim() === "*") return true;
  return header.split(",").some((candidate) => {
    const trimmed = candidate.trim();
    return trimmed === etag || trimmed === `W/${etag}`;
  });
}

export function injectDaemonRuntime(html: string): string {
  if (html.includes("/__hd/storage.") || html.includes("/__hd/storage.js"))
    return html;
  const hasBom = html.startsWith("\uFEFF");
  const body = hasBom ? html.slice(1) : html;
  const bom = hasBom ? "\uFEFF" : "";
  const headMatch = /<head(?:\s[^>]*)?>/i.exec(body);
  if (headMatch) {
    const idx = headMatch.index + headMatch[0].length;
    return bom + body.slice(0, idx) + DAEMON_STORAGE_TAG + body.slice(idx);
  }
  const doctypeMatch = /^\s*<!doctype\s[^>]*>/i.exec(body);
  if (doctypeMatch) {
    const idx = doctypeMatch.index + doctypeMatch[0].length;
    return bom + body.slice(0, idx) + DAEMON_STORAGE_TAG + body.slice(idx);
  }
  return bom + DAEMON_STORAGE_TAG + body;
}

function serializeSafeJsonScript(payload: EdgeInitialStatePayload): string {
  const escaped = JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<script type="application/json" id="__hd_initial_state__">${escaped}</script>`;
}

/**
 * Splices per-user edge-hydrated account state immediately before the runtime SDK script
 * without polluting the shared immutable HTML edge cache.
 */
export function injectInitialAccountState(
  renderedHtml: string,
  payload: EdgeInitialStatePayload,
): string {
  const tag = serializeSafeJsonScript(payload);
  const sdkIdx = renderedHtml.indexOf(DAEMON_STORAGE_TAG);
  if (sdkIdx !== -1) {
    return renderedHtml.slice(0, sdkIdx) + tag + renderedHtml.slice(sdkIdx);
  }
  const legacySdkIdx = renderedHtml.indexOf('<script src="/__hd/storage');
  if (legacySdkIdx !== -1) {
    return (
      renderedHtml.slice(0, legacySdkIdx) +
      tag +
      renderedHtml.slice(legacySdkIdx)
    );
  }
  return tag + renderedHtml;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function passcodeGateResponse(
  documentId: string,
  title: string,
  adminOrigin: string,
  errorMessage?: string,
): Response {
  const safeTitle = escapeHtml(title || "Protected document");
  const safeError = errorMessage ? escapeHtml(errorMessage) : "";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>${safeTitle} · Bonsai</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f6f7f8; color: #111827; }
  @media (prefers-color-scheme: dark) { body { background: #111315; color: #f3f4f6; } .card { background: #1a1d21; border-color: #2c3138; } input { background: #111315; border-color: #323841; color: #f3f4f6; } }
  .card { width: 100%; max-width: 380px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 24px; box-shadow: 0 8px 30px rgba(0,0,0,0.06); }
  .badge { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: #2ea06a; background: rgba(46,160,106,0.12); padding: 4px 10px; border-radius: 999px; margin-bottom: 12px; }
  h1 { margin: 0 0 6px; font-size: 18px; font-weight: 600; }
  p { margin: 0 0 18px; font-size: 13px; line-height: 1.5; opacity: 0.78; }
  label { display: block; font-size: 12px; font-weight: 500; margin-bottom: 6px; }
  input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #d1d5db; font-size: 14px; margin-bottom: 12px; }
  button { width: 100%; padding: 10px 14px; border-radius: 8px; border: 0; background: #2ea06a; color: #ffffff; font-size: 13.5px; font-weight: 600; cursor: pointer; }
  button:hover { background: #258758; }
  .err { background: rgba(220,38,38,0.1); border: 1px solid rgba(220,38,38,0.28); color: #dc2626; font-size: 12.5px; padding: 8px 10px; border-radius: 8px; margin-bottom: 12px; }
</style>
</head>
<body>
  <main class="card">
    <div class="badge">Passcode protected</div>
    <h1>${safeTitle}</h1>
    <p>Enter the passcode provided by the document owner to view this page.</p>
    ${safeError ? `<div class="err" role="alert">${safeError}</div>` : ""}
    <form method="POST" action="/d/${encodeURIComponent(documentId)}/unlock">
      <label for="passcode">Passcode</label>
      <input id="passcode" name="passcode" type="password" required autocomplete="off" autofocus placeholder="Enter passcode" />
      <button type="submit">Unlock document</button>
    </form>
  </main>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": "inline",
      "Cache-Control": "no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "same-origin",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors ${adminOrigin}`,
    },
  });
}

export function contentHeaders(adminOrigin: string) {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Disposition": "inline",
    "Cache-Control": "no-store, no-transform",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Origin-Agent-Cluster": "?1",
    "Content-Security-Policy": `sandbox allow-scripts allow-same-origin allow-downloads allow-modals; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'self'; frame-src blob:; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${adminOrigin}`,
  };
}

function isValidSdkOrigin(template: string, url: URL): boolean {
  const hostId = url.hostname.split(".")[0];
  if (UUID.test(hostId) && url.origin === contentOriginFor(template, hostId))
    return true;
  return url.origin === contentOriginFor(template, PLACEHOLDER_ID);
}

function stateJsonResponse(
  row: DocumentStateRow,
  status: number,
  headers: Record<string, string> = {},
  token?: string,
): Response {
  const mode = row.owner_id ? "account" : "link";
  const tokenField =
    token === undefined ? "" : `,"token":${JSON.stringify(token)}`;
  const body = `{"id":${JSON.stringify(row.id)},"documentId":${JSON.stringify(row.document_id)},"mode":${JSON.stringify(mode)},"data":${row.data},"sizeBytes":${row.size_bytes},"version":${row.version},"createdAt":${JSON.stringify(row.created_at)},"updatedAt":${JSON.stringify(row.updated_at)}${tokenField}}`;
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

function apiResponse(
  response: Response,
  requestId: string,
  session: DbSessionHandle,
): Response {
  const wrapped = new Response(response.body, response);
  wrapped.headers.set("X-Request-Id", requestId);
  wrapped.headers.set("X-Content-Type-Options", "nosniff");
  wrapped.headers.set("Cache-Control", "no-store, no-transform");
  wrapped.headers.set("Referrer-Policy", "no-referrer");
  applyResponseBookmark(wrapped.headers, session);
  return wrapped;
}

function extractRawViewerToken(
  request: Request,
  url: URL,
  allowQueryParam: boolean,
): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== null) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match) {
      throw new ApiError(
        401,
        "INVALID_VIEWER_TOKEN",
        "Use Authorization: Bearer <viewer_token>.",
      );
    }
    return match[1].trim();
  }
  if (allowQueryParam) {
    const queryToken = url.searchParams.get(VIEWER_TOKEN_PARAM);
    if (queryToken !== null && queryToken.trim().length > 0) {
      return queryToken.trim();
    }
  }
  return null;
}

async function verifyOptionalViewerToken(
  request: Request,
  env: ContentEnv,
  url: URL,
  docId: string,
  allowQueryParam: boolean,
): Promise<ViewerTokenClaims | null> {
  const rawToken = extractRawViewerToken(request, url, allowQueryParam);
  if (!rawToken) return null;
  const publicJwk = resolveViewerPublicKeyJwk(
    env.VIEWER_JWT_PUBLIC_KEY,
    url.origin,
  );
  return verifyViewerJwt(rawToken, publicJwk, { expectedDocId: docId });
}

async function resolveStateAccess(
  request: Request,
  viewerClaims: ViewerTokenClaims | null,
): Promise<StateAccess> {
  // Explicit link-token / state-id headers allow viewing/editing a specific link state
  // (including when a workspace owner inspects a link state on a private document using a Viewer JWT).
  const tokenHeader = request.headers.get(STATE_TOKEN_HEADER);
  if (tokenHeader !== null) {
    const token = parseStateToken(tokenHeader);
    return { kind: "token", tokenHash: await hashText(token) };
  }
  const stateIdHeader = request.headers.get(STATE_ID_HEADER);
  if (stateIdHeader !== null) {
    const stateId = stateIdHeader.trim();
    if (!UUID.test(stateId)) {
      throw new ApiError(
        400,
        "INVALID_STATE_ID",
        "Expected a lowercase UUID state ID.",
      );
    }
    return { kind: "id", id: stateId };
  }
  if (viewerClaims) {
    return { kind: "owner", ownerId: viewerClaims.sub };
  }
  const token = parseStateToken(null);
  return { kind: "token", tokenHash: await hashText(token) };
}

async function handleStateApi(
  request: Request,
  env: ContentEnv,
  url: URL,
  id: string,
  ctx?: ExecutionContext,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const method = request.method;
  const session = openDbSession(env.DB, {
    bookmark: extractRequestBookmark(request),
    preferPrimary: !["GET", "HEAD"].includes(method),
  });
  const coreCtx = createCoreContext({
    db: session.db,
    bucket: env.CONTENT_BUCKET,
    cache: getEdgeCache(env.CONTENT_BASE_URL),
    contentBaseUrl: env.CONTENT_BASE_URL,
    appBaseUrl: env.ADMIN_ORIGIN,
    waitUntil: ctx ? (p) => ctx.waitUntil(p) : undefined,
  });

  try {
    if (!UUID.test(id))
      throw new ApiError(
        400,
        "INVALID_ID",
        "Expected a lowercase UUID document ID.",
      );
    if (url.origin !== contentOriginFor(env.CONTENT_BASE_URL, id))
      throw new ApiError(404, "NOT_FOUND", "Document not found.");
    if (!["GET", "HEAD"].includes(method))
      checkSameOriginMutation(request, url);

    const viewerClaims = await verifyOptionalViewerToken(
      request,
      env,
      url,
      id,
      false,
    );

    if (method === "POST") {
      const body = await readJsonObject(
        request,
        MAX_STATE_JSON_ENVELOPE,
        "STATE_TOO_LARGE",
      );
      checkFields(body, ["data"]);
      const dataValue = "data" in body ? body.data : {};
      const { row, token } = await createPublicDocumentState(
        coreCtx,
        id,
        dataValue,
        { viewerClaims },
      );
      return apiResponse(
        stateJsonResponse(
          row,
          201,
          {
            Location: `/api/v1/documents/${id}/state`,
            ETag: '"1"',
          },
          token,
        ),
        requestId,
        session,
      );
    }

    if (method === "GET") {
      const access = await resolveStateAccess(request, viewerClaims);
      const row = await getPublicDocumentState(coreCtx, id, access, {
        viewerClaims,
      });
      return apiResponse(
        stateJsonResponse(row, 200, { ETag: `"${row.version}"` }),
        requestId,
        session,
      );
    }

    if (method === "PUT") {
      const access = await resolveStateAccess(request, viewerClaims);
      const version = expectedVersion(request);
      const body = await readJsonObject(
        request,
        MAX_STATE_JSON_ENVELOPE,
        "STATE_TOO_LARGE",
      );
      checkFields(body, ["data"]);
      if (!("data" in body))
        throw new ApiError(400, "INVALID_FIELD", "Provide data.");
      const row = await updatePublicDocumentState(
        coreCtx,
        id,
        access,
        version,
        body.data,
        { viewerClaims },
      );
      return apiResponse(
        stateJsonResponse(row, 200, { ETag: `"${row.version}"` }),
        requestId,
        session,
      );
    }

    if (method === "DELETE") {
      const access = await resolveStateAccess(request, viewerClaims);
      const version = expectedVersion(request);
      await deletePublicDocumentState(coreCtx, id, access, version, {
        viewerClaims,
      });
      return apiResponse(
        new Response(null, { status: 204 }),
        requestId,
        session,
      );
    }

    return apiResponse(
      new Response(null, {
        status: 405,
        headers: { Allow: "GET, POST, PUT, DELETE" },
      }),
      requestId,
      session,
    );
  } catch (error) {
    const known = error instanceof ApiError;
    if (!known) {
      console.error(
        JSON.stringify({
          event: "state_request_failed",
          requestId,
          id,
          message: error instanceof Error ? error.message : "Unknown error",
        }),
      );
    }
    return apiResponse(
      Response.json(
        {
          error: {
            code: known ? error.code : "INTERNAL_ERROR",
            message: known ? error.message : "Internal server error.",
            requestId,
          },
        },
        { status: known ? error.status : 500 },
      ),
      requestId,
      session,
    );
  }
}

export default {
  async fetch(
    request: Request,
    env: ContentEnv,
    ctx?: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/favicon.svg" || url.pathname === "/favicon.ico") {
      if (!["GET", "HEAD"].includes(request.method)) {
        return new Response(null, {
          status: 405,
          headers: { Allow: "GET, HEAD" },
        });
      }
      return new Response(request.method === "HEAD" ? null : FAVICON_SVG, {
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
        },
      });
    }

    if (
      url.pathname === DAEMON_STORAGE_PATH ||
      url.pathname === "/__hd/storage.js"
    ) {
      const isImmutable = url.pathname === DAEMON_STORAGE_PATH;
      const sdkHeaders = {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": isImmutable
          ? "public, max-age=31536000, immutable, no-transform"
          : "public, max-age=300, no-transform",
        ETag: DAEMON_STORAGE_ETAG,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      };
      if (!isValidSdkOrigin(env.CONTENT_BASE_URL, url))
        return new Response("Not found.", {
          status: 404,
          headers: {
            ...sdkHeaders,
            "Cache-Control": "no-store, no-transform",
          },
        });
      if (!["GET", "HEAD"].includes(request.method))
        return new Response(null, {
          status: 405,
          headers: {
            ...sdkHeaders,
            "Cache-Control": "no-store, no-transform",
            Allow: "GET, HEAD",
          },
        });
      if (
        matchesIfNoneMatch(
          request.headers.get("if-none-match"),
          DAEMON_STORAGE_ETAG,
        )
      ) {
        return new Response(null, { status: 304, headers: sdkHeaders });
      }
      return new Response(request.method === "HEAD" ? null : STORAGE_SDK_JS, {
        headers: sdkHeaders,
      });
    }

    const stateMatch = /^\/api\/v1\/documents\/([^/]+)\/state$/.exec(
      url.pathname,
    );
    if (stateMatch)
      return handleStateApi(request, env, url, stateMatch[1], ctx);

    // Passcode unlock handler for passcode-protected unlisted HTML documents.
    const unlockMatch = /^\/d\/([^/]+)\/unlock$/.exec(url.pathname);
    if (unlockMatch) {
      const unlockId = unlockMatch[1];
      const gateHeaders = contentHeaders(env.ADMIN_ORIGIN);
      if (
        !UUID.test(unlockId) ||
        `${url.origin}/d/${unlockId}` !==
          viewUrl(env.CONTENT_BASE_URL, unlockId)
      ) {
        return documentErrorPageResponse({
          status: 404,
          adminOrigin: env.ADMIN_ORIGIN,
          method: request.method,
        });
      }
      if (request.method !== "POST") {
        return new Response(null, {
          status: 405,
          headers: { ...gateHeaders, Allow: "POST" },
        });
      }
      try {
        checkSameOriginMutation(request, url);
        const ct = (request.headers.get("content-type") ?? "").toLowerCase();
        let passcode = "";
        if (ct.includes("application/x-www-form-urlencoded")) {
          const buf = new Uint8Array(await request.arrayBuffer());
          if (buf.byteLength > 4096) {
            throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request too large.");
          }
          const text = new TextDecoder("utf-8").decode(buf);
          passcode = new URLSearchParams(text).get("passcode") ?? "";
        } else if (ct.includes("application/json")) {
          const body = await readJsonObject(request, 4096, "PAYLOAD_TOO_LARGE");
          passcode = typeof body.passcode === "string" ? body.passcode : "";
        } else {
          return new Response("Unsupported media type.", {
            status: 415,
            headers: gateHeaders,
          });
        }

        const session = openDbSession(env.DB, {
          bookmark: extractRequestBookmark(request),
          preferPrimary: false,
        });
        const coreCtx = createCoreContext({
          db: session.db,
          bucket: env.CONTENT_BUCKET,
          cache: getEdgeCache(env.CONTENT_BASE_URL),
          contentBaseUrl: env.CONTENT_BASE_URL,
          appBaseUrl: env.ADMIN_ORIGIN,
          waitUntil: ctx ? (p) => ctx.waitUntil(p) : undefined,
        });
        const unlocked = await unlockPublicHtmlDocument(
          coreCtx,
          unlockId,
          passcode,
        );
        if (!unlocked.unlocked) {
          return passcodeGateResponse(
            unlockId,
            unlocked.documentTitle,
            env.ADMIN_ORIGIN,
            "Incorrect passcode. Please try again.",
          );
        }
        const secureAttr = url.protocol === "https:" ? "; Secure" : "";
        const cookieHeader = unlocked.token
          ? `${unlocked.cookieName}=${unlocked.token}; Path=/d/${unlockId}; Max-Age=${unlocked.maxAgeSeconds}; HttpOnly; SameSite=Lax${secureAttr}`
          : "";
        return new Response(null, {
          status: 303,
          headers: {
            Location: `/d/${unlockId}`,
            "Cache-Control": "no-store, no-transform",
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
            ...(cookieHeader ? { "Set-Cookie": cookieHeader } : {}),
          },
        });
      } catch (error) {
        if (error instanceof ApiError) {
          return documentErrorPageResponse({
            status: error.status,
            adminOrigin: env.ADMIN_ORIGIN,
            documentId: unlockId,
            method: request.method,
            description: error.message,
          });
        }
        return documentErrorPageResponse({
          status: 500,
          adminOrigin: env.ADMIN_ORIGIN,
          documentId: unlockId,
          method: request.method,
        });
      }
    }

    const headers = contentHeaders(env.ADMIN_ORIGIN);
    if (!["GET", "HEAD"].includes(request.method))
      return new Response(null, {
        status: 405,
        headers: { ...headers, Allow: "GET, HEAD" },
      });
    const candidate =
      url.pathname.match(/^\/d\/([^/]+)$/)?.[1] ?? url.hostname.split(".")[0];
    const baseHref = `${url.origin}${url.pathname}`;
    if (
      !UUID.test(candidate) ||
      baseHref !== viewUrl(env.CONTENT_BASE_URL, candidate)
    )
      return documentErrorPageResponse({
        status: 404,
        adminOrigin: env.ADMIN_ORIGIN,
        method: request.method,
      });
    const id = candidate;

    // Verify optional Viewer JWT locally with Ed25519 public key (zero DB round-trip).
    let viewerClaims: ViewerTokenClaims | null = null;
    try {
      viewerClaims = await verifyOptionalViewerToken(
        request,
        env,
        url,
        id,
        true,
      );
    } catch (error) {
      if (error instanceof ApiError) {
        return documentErrorPageResponse({
          status: error.status,
          adminOrigin: env.ADMIN_ORIGIN,
          documentId: id,
          method: request.method,
        });
      }
      return documentErrorPageResponse({
        status: 401,
        adminOrigin: env.ADMIN_ORIGIN,
        documentId: id,
        method: request.method,
      });
    }

    const session = openDbSession(env.DB, {
      bookmark: extractRequestBookmark(request),
      preferPrimary: false,
    });
    const coreCtx = createCoreContext({
      db: session.db,
      bucket: env.CONTENT_BUCKET,
      cache: getEdgeCache(env.CONTENT_BASE_URL),
      contentBaseUrl: env.CONTENT_BASE_URL,
      appBaseUrl: env.ADMIN_ORIGIN,
      waitUntil: ctx ? (p) => ctx.waitUntil(p) : undefined,
    });

    const unlockCookieToken = extractCookieValue(
      request.headers.get("cookie"),
      documentUnlockCookieName(id),
    );
    const headerPasscode = request.headers.get(PASSCODE_HEADER);

    try {
      const result = await getPublicDocumentHtml(coreCtx, id, {
        sdkHash: STORAGE_SDK_HASH,
        injectRuntime: injectDaemonRuntime,
        viewerClaims,
        unlockCookieToken,
        passcode: headerPasscode,
        ifNoneMatch: request.headers.get("if-none-match"),
        streamCacheHit: request.method === "GET" && !viewerClaims,
      });
      if (!result) {
        if (await isUnlistedQuiz(coreCtx, id)) {
          const target = new URL(`/q/${id}`, env.ADMIN_ORIGIN).toString();
          return new Response(null, {
            status: 302,
            headers: {
              Location: target,
              "Cache-Control": "no-store, no-transform",
              "Referrer-Policy": "no-referrer",
              "X-Content-Type-Options": "nosniff",
              "X-Robots-Tag": "noindex, nofollow",
            },
          });
        }
        return documentErrorPageResponse({
          status: 404,
          adminOrigin: env.ADMIN_ORIGIN,
          documentId: id,
          method: request.method,
        });
      }

      const isPublicCacheable =
        result.visibility === "unlisted" && !result.hasPasscode && !viewerClaims;
      const responseHeaders = new Headers({
        ...headers,
        "Cache-Control": isPublicCacheable
          ? "public, no-cache, no-transform"
          : "private, no-cache, no-transform",
        ETag: result.etag,
        "X-Content-Source": result.source,
      });
      if (!isPublicCacheable) {
        responseHeaders.set("Vary", "Authorization, Cookie");
      }
      applyResponseBookmark(responseHeaders, session);

      if (result.notModified) {
        return new Response(null, {
          status: 304,
          headers: responseHeaders,
        });
      }

      if (result.htmlStream && request.method !== "HEAD") {
        return new Response(result.htmlStream, {
          headers: responseHeaders,
        });
      }

      let html = result.html;
      if (viewerClaims && request.method !== "HEAD") {
        const edgePayload: EdgeInitialStatePayload = {
          mode: "account",
          documentId: id,
          canWriteState: viewerClaims.canWriteState,
          state: result.accountState
            ? toDocumentStateRecord(result.accountState)
            : null,
        };
        html = injectInitialAccountState(html, edgePayload);
      }
      return new Response(request.method === "HEAD" ? null : html, {
        headers: responseHeaders,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "PASSCODE_REQUIRED") {
          const docTitle =
            typeof error.details?.documentTitle === "string"
              ? error.details.documentTitle
              : "Protected document";
          return passcodeGateResponse(id, docTitle, env.ADMIN_ORIGIN);
        }
        return documentErrorPageResponse({
          status: error.status,
          adminOrigin: env.ADMIN_ORIGIN,
          documentId: id,
          method: request.method,
          ...(error.status !== 404 && error.status !== 410
            ? { description: error.message }
            : {}),
        });
      }
      console.error(JSON.stringify({ event: "content_read_failed", id }));
      return documentErrorPageResponse({
        status: 500,
        adminOrigin: env.ADMIN_ORIGIN,
        documentId: id,
        method: request.method,
      });
    }
  },
} satisfies ExportedHandler<ContentEnv>;
