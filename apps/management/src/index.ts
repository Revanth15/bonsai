import {
  ApiError,
  MAX_HTML_BYTES,
  UUID,
  viewUrl,
  type DocumentMetadata,
  type DocumentStateSummary,
} from "../../../packages/contracts/src/index";
import * as store from "../../../packages/storage/src/index";
import {
  readJson,
  readTextWithBytes,
  requireType,
  textField,
  checkHtml,
  checksum,
  expectedVersion,
  parseCursor,
  checkFields,
  checkSameOriginMutation,
} from "./validation";

function metadata(
  row: store.MetadataRow,
  env: ManagementEnv,
): DocumentMetadata {
  return {
    id: row.id,
    title: row.title,
    filename: row.filename,
    sizeBytes: row.size_bytes,
    contentSha256: row.content_sha256,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    viewUrl: viewUrl(env.CONTENT_BASE_URL, row.id),
    downloadUrl: `/v1/documents/${row.id}/content`,
  };
}
function stateSummary(
  row: store.DocumentStateSummaryRow,
  env: ManagementEnv,
): DocumentStateSummary {
  return {
    id: row.id,
    documentId: row.document_id,
    mode: row.owner_id ? "account" : "link",
    sizeBytes: row.size_bytes,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    viewUrl: `${viewUrl(env.CONTENT_BASE_URL, row.document_id)}#sid=${row.id}`,
  };
}
const json = (value: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(value, { status, headers });
async function missedMutation(db: D1Database, id: string): Promise<never> {
  if (!(await store.documentExists(db, id)))
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  throw new ApiError(
    412,
    "VERSION_CONFLICT",
    "Document changed. Fetch its current version before retrying.",
  );
}
async function missedStateMutation(
  db: D1Database,
  documentId: string,
  stateId: string,
): Promise<never> {
  if (
    !(await store.documentStateExists(db, documentId, {
      kind: "id",
      id: stateId,
    }))
  )
    throw new ApiError(404, "NOT_FOUND", "Cloud state not found.");
  throw new ApiError(
    412,
    "VERSION_CONFLICT",
    "Cloud state changed. Refresh its current version before retrying.",
  );
}
async function route(request: Request, env: ManagementEnv): Promise<Response> {
  const url = new URL(request.url),
    path = url.pathname,
    method = request.method;
  if (!["GET", "HEAD"].includes(method)) checkSameOriginMutation(request, url);
  if (path === "/health" && method === "GET") return json({ status: "ok" });
  if (path === "/v1/documents") {
    if (method === "POST") {
      const body = await readJson(request, true);
      checkFields(body, ["title", "filename", "html"]);
      const title = textField(body.title, "title"),
        filename = textField(body.filename, "filename");
      const { html, bytes } = checkHtml(body.html);
      const now = new Date().toISOString();
      const row: store.DocumentRow = {
        id: crypto.randomUUID(),
        title,
        filename,
        html,
        size_bytes: bytes.length,
        content_sha256: await checksum(bytes),
        version: 1,
        created_at: now,
        updated_at: now,
      };
      await store.insertDocument(env.DB, row);
      return json(metadata(row, env), 201, {
        Location: `/v1/documents/${row.id}`,
        ETag: '"1"',
      });
    }
    if (method === "GET") {
      const raw = url.searchParams.get("limit") ?? "25";
      const limit = Number(raw),
        search = url.searchParams.get("search") ?? "";
      if (
        !/^\d+$/.test(raw) ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        search.length > 200
      )
        throw new ApiError(
          400,
          "INVALID_QUERY",
          "limit must be 1–100; search must be at most 200 characters.",
        );
      const rows = await store.listDocuments(
        env.DB,
        limit,
        search,
        parseCursor(url.searchParams.get("cursor")),
      );
      const more = rows.length > limit;
      const documents = rows.slice(0, limit);
      const last = documents.at(-1);
      return json({
        documents: documents.map((row) => metadata(row, env)),
        nextCursor:
          more && last
            ? btoa(JSON.stringify({ date: last.created_at, id: last.id }))
            : null,
      });
    }
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }
  const match = /^\/v1\/documents\/([^/]+)(\/content|\/states)?$/.exec(path);
  if (match) {
    const [, id, subpath] = match;
    const content = subpath === "/content";
    const states = subpath === "/states";
    if (!UUID.test(id))
      throw new ApiError(
        400,
        "INVALID_ID",
        "Expected a lowercase UUID document ID.",
      );
    if (states) {
      if (method === "GET") {
        if (!(await store.documentExists(env.DB, id)))
          throw new ApiError(404, "NOT_FOUND", "Document not found.");
        const rows = await store.listDocumentStates(env.DB, id);
        return json({
          states: rows.map((row) => stateSummary(row, env)),
        });
      }
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    if (content && method === "GET") {
      const row = await store.getContent(env.DB, id);
      if (!row) throw new ApiError(404, "NOT_FOUND", "Document not found.");
      const filename = encodeURIComponent(row.filename).replace(
        /['()*]/g,
        (c) => "%" + c.charCodeAt(0).toString(16),
      );
      return new Response(row.html, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="document.html"; filename*=UTF-8''${filename}`,
          ETag: `"${row.version}"`,
          "Content-Security-Policy": "sandbox; default-src 'none'",
        },
      });
    }
    if (!content && method === "GET") {
      const row = await store.getMetadata(env.DB, id);
      if (!row) throw new ApiError(404, "NOT_FOUND", "Document not found.");
      return json(metadata(row, env), 200, { ETag: `"${row.version}"` });
    }
    if (content && method === "PUT") {
      const version = expectedVersion(request);
      requireType(request, "text/html");
      const raw = await readTextWithBytes(request, MAX_HTML_BYTES);
      const { html, bytes } = checkHtml(raw.text, raw.bytes);
      const row = await store.replaceContent(
        env.DB,
        id,
        version,
        html,
        bytes.length,
        await checksum(bytes),
      );
      if (!row) return missedMutation(env.DB, id);
      return json(metadata(row, env), 200, { ETag: `"${row.version}"` });
    }
    if (!content && method === "PATCH") {
      const version = expectedVersion(request),
        body = await readJson(request);
      checkFields(body, ["title", "filename"]);
      if (!Object.keys(body).length)
        throw new ApiError(400, "INVALID_FIELD", "Provide title or filename.");
      const row = await store.updateMetadata(
        env.DB,
        id,
        version,
        body.title === undefined ? undefined : textField(body.title, "title"),
        body.filename === undefined
          ? undefined
          : textField(body.filename, "filename"),
      );
      if (!row) return missedMutation(env.DB, id);
      return json(metadata(row, env), 200, { ETag: `"${row.version}"` });
    }
    if (!content && method === "DELETE") {
      if (!(await store.deleteDocument(env.DB, id, expectedVersion(request))))
        return missedMutation(env.DB, id);
      return new Response(null, { status: 204 });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: content ? "GET, PUT" : "GET, PATCH, DELETE" },
    });
  }
  const stateItemMatch = /^\/v1\/documents\/([^/]+)\/states\/([^/]+)$/.exec(
    path,
  );
  if (stateItemMatch) {
    const [, id, stateId] = stateItemMatch;
    if (!UUID.test(id))
      throw new ApiError(
        400,
        "INVALID_ID",
        "Expected a lowercase UUID document ID.",
      );
    if (!UUID.test(stateId))
      throw new ApiError(
        400,
        "INVALID_STATE_ID",
        "Expected a lowercase UUID state ID.",
      );
    if (method === "DELETE") {
      const version = expectedVersion(request);
      if (
        !(await store.deleteDocumentState(
          env.DB,
          id,
          { kind: "id", id: stateId },
          version,
        ))
      ) {
        return missedStateMutation(env.DB, id, stateId);
      }
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 405, headers: { Allow: "DELETE" } });
  }
  if (path.startsWith("/v1/"))
    throw new ApiError(404, "NOT_FOUND", "API route not found.");
  if (!["GET", "HEAD"].includes(method))
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const asset = await env.ASSETS.fetch(request);
  if (
    asset.status === 404 &&
    !path.startsWith("/assets/") &&
    !path.includes(".")
  ) {
    return env.ASSETS.fetch(new Request(new URL("/", url), request));
  }
  return asset;
}
export default {
  async fetch(request: Request, env: ManagementEnv): Promise<Response> {
    const requestId = crypto.randomUUID();
    const requestPath = new URL(request.url).pathname;
    let response: Response;
    try {
      response = await route(request, env);
    } catch (error) {
      const known = error instanceof ApiError;
      if (!known)
        console.error(
          JSON.stringify({
            event: "request_failed",
            requestId,
            message: error instanceof Error ? error.message : "Unknown error",
          }),
        );
      response = json(
        {
          error: {
            code: known ? error.code : "INTERNAL_ERROR",
            message: known ? error.message : "Internal server error.",
            requestId,
          },
        },
        known ? error.status : 500,
      );
    }
    response = new Response(response.body, response);
    response.headers.set("X-Request-Id", requestId);
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set(
      "Cache-Control",
      requestPath.startsWith("/assets/") && response.status === 200
        ? "public, max-age=31536000, immutable"
        : "no-store, no-transform",
    );
    response.headers.set("Referrer-Policy", "no-referrer");
    if (!response.headers.has("Content-Security-Policy")) {
      const contentOrigin = new URL(
        viewUrl(env.CONTENT_BASE_URL, "example"),
      ).origin.replace("example.", "*.");
      response.headers.set(
        "Content-Security-Policy",
        `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src ${contentOrigin} blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      );
    }
    return response;
  },
} satisfies ExportedHandler<ManagementEnv>;
