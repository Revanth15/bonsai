import {
  ApiError,
  MAX_STATE_BYTES,
  STATE_ID_HEADER,
  STATE_TOKEN_HEADER,
  UUID,
  contentOriginFor,
  viewUrl,
} from "../../../packages/contracts/src/index";
import {
  checkFields,
  checkSameOriginMutation,
  checkStateData,
  expectedVersion,
  generateStateToken,
  hashText,
  parseStateToken,
  readJsonObject,
} from "../../../packages/contracts/src/http";
import {
  deleteDocumentState,
  documentExists,
  documentStateExists,
  getContent,
  getDocumentState,
  insertDocumentState,
  updateDocumentState,
  type DocumentStateRow,
  type StateAccess,
} from "../../../packages/storage/src/index";
import { STORAGE_SDK_HASH, STORAGE_SDK_JS } from "./generated/storage-sdk";

const PLACEHOLDER_ID = "00000000-0000-4000-8000-000000000000";
const MAX_STATE_JSON_ENVELOPE = MAX_STATE_BYTES * 6 + 4096;
const DAEMON_STORAGE_PATH = `/__hd/storage.${STORAGE_SDK_HASH}.js`;
const DAEMON_STORAGE_TAG = `<script src="${DAEMON_STORAGE_PATH}"></script>`;
const DAEMON_STORAGE_ETAG = `"${STORAGE_SDK_HASH}"`;
const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#2ea06a"/><path d="M11.5 11L6.5 16L11.5 21M20.5 11L25.5 16L20.5 21M17.5 9.5L14.5 22.5" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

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

export function contentHeaders(adminOrigin: string) {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Disposition": "inline",
    "Cache-Control": "no-store, no-transform",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Origin-Agent-Cluster": "?1",
    "Content-Security-Policy": `sandbox allow-scripts allow-same-origin allow-downloads allow-modals; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'self'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${adminOrigin}`,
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

function apiResponse(response: Response, requestId: string): Response {
  const wrapped = new Response(response.body, response);
  wrapped.headers.set("X-Request-Id", requestId);
  wrapped.headers.set("X-Content-Type-Options", "nosniff");
  wrapped.headers.set("Cache-Control", "no-store, no-transform");
  wrapped.headers.set("Referrer-Policy", "no-referrer");
  return wrapped;
}

async function resolveStateAccess(request: Request): Promise<StateAccess> {
  // Future auth hook: resolve authenticated session / CLI bearer token into
  // { kind: "owner", ownerId } here before falling back to X-State-Token / X-State-Id.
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
  const token = parseStateToken(null);
  return { kind: "token", tokenHash: await hashText(token) };
}

async function missedStateMutation(
  db: D1Database,
  documentId: string,
  access: StateAccess,
): Promise<never> {
  if (!(await documentStateExists(db, documentId, access)))
    throw new ApiError(404, "NOT_FOUND", "State not found.");
  throw new ApiError(
    412,
    "VERSION_CONFLICT",
    "State changed. Reload the latest version before retrying.",
  );
}

async function handleStateApi(
  request: Request,
  env: ContentEnv,
  url: URL,
  id: string,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const method = request.method;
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

    if (method === "POST") {
      const body = await readJsonObject(
        request,
        MAX_STATE_JSON_ENVELOPE,
        "STATE_TOO_LARGE",
      );
      checkFields(body, ["data"]);
      const dataValue = "data" in body ? body.data : {};
      const { serialized, sizeBytes } = checkStateData(dataValue);
      if (!(await documentExists(env.DB, id)))
        throw new ApiError(404, "NOT_FOUND", "Document not found.");
      const token = generateStateToken();
      const tokenHash = await hashText(token);
      const now = new Date().toISOString();
      const row: DocumentStateRow = {
        id: crypto.randomUUID(),
        document_id: id,
        owner_id: null,
        token_hash: tokenHash,
        data: serialized,
        size_bytes: sizeBytes,
        version: 1,
        created_at: now,
        updated_at: now,
      };
      await insertDocumentState(env.DB, row);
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
      );
    }

    if (method === "GET") {
      const access = await resolveStateAccess(request);
      const row = await getDocumentState(env.DB, id, access);
      if (!row) throw new ApiError(404, "NOT_FOUND", "State not found.");
      return apiResponse(
        stateJsonResponse(row, 200, { ETag: `"${row.version}"` }),
        requestId,
      );
    }

    if (method === "PUT") {
      const access = await resolveStateAccess(request);
      const version = expectedVersion(request);
      const body = await readJsonObject(
        request,
        MAX_STATE_JSON_ENVELOPE,
        "STATE_TOO_LARGE",
      );
      checkFields(body, ["data"]);
      if (!("data" in body))
        throw new ApiError(400, "INVALID_FIELD", "Provide data.");
      const { serialized, sizeBytes } = checkStateData(body.data);
      const row = await updateDocumentState(
        env.DB,
        id,
        access,
        version,
        serialized,
        sizeBytes,
      );
      if (!row) return await missedStateMutation(env.DB, id, access);
      return apiResponse(
        stateJsonResponse(row, 200, { ETag: `"${row.version}"` }),
        requestId,
      );
    }

    if (method === "DELETE") {
      const access = await resolveStateAccess(request);
      const version = expectedVersion(request);
      if (!(await deleteDocumentState(env.DB, id, access, version)))
        return await missedStateMutation(env.DB, id, access);
      return apiResponse(new Response(null, { status: 204 }), requestId);
    }

    return apiResponse(
      new Response(null, {
        status: 405,
        headers: { Allow: "GET, POST, PUT, DELETE" },
      }),
      requestId,
    );
  } catch (error) {
    const known = error instanceof ApiError;
    if (!known)
      console.error(
        JSON.stringify({
          event: "state_request_failed",
          requestId,
          id,
          message: error instanceof Error ? error.message : "Unknown error",
        }),
      );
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
    );
  }
}

export default {
  async fetch(request: Request, env: ContentEnv): Promise<Response> {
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
    if (stateMatch) return handleStateApi(request, env, url, stateMatch[1]);

    const headers = contentHeaders(env.ADMIN_ORIGIN);
    if (!["GET", "HEAD"].includes(request.method))
      return new Response(null, {
        status: 405,
        headers: { ...headers, Allow: "GET, HEAD" },
      });
    const candidate =
      url.pathname.match(/^\/d\/([^/]+)$/)?.[1] ?? url.hostname.split(".")[0];
    if (
      !UUID.test(candidate) ||
      url.href !== viewUrl(env.CONTENT_BASE_URL, candidate)
    )
      return new Response("Document not found.", { status: 404, headers });
    const id = candidate;
    try {
      const row = await getContent(env.DB, id);
      if (!row)
        return new Response("Document not found.", { status: 404, headers });
      return new Response(
        request.method === "HEAD" ? null : injectDaemonRuntime(row.html),
        {
          headers: { ...headers, ETag: `"${row.version}"` },
        },
      );
    } catch {
      console.error(JSON.stringify({ event: "content_read_failed", id }));
      return new Response("Unable to load document.", { status: 500, headers });
    }
  },
} satisfies ExportedHandler<ContentEnv>;
