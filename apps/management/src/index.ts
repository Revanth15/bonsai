import {
  ApiError,
  MAX_HTML_BYTES,
  viewUrl,
} from "../../../packages/contracts/src/index";
import {
  applyResponseBookmark,
  createDefaultEdgeCache,
  extractRequestBookmark,
  openDbSession,
} from "../../../packages/storage/src/index";
import * as core from "../../../packages/core/src/index";
import {
  checkFields,
  checkSameOriginMutation,
  encodeAttachmentFilename,
  expectedVersion,
  readJson,
  readTextWithBytes,
  requireType,
} from "./validation";

const edgeCache = createDefaultEdgeCache();

const json = (value: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(value, { status, headers });

function contentDownloadResponse(result: core.DocumentContentResult): Response {
  const filename = encodeAttachmentFilename(result.filename);
  const contentType =
    result.kind === "quiz"
      ? "application/json; charset=utf-8"
      : "text/html; charset=utf-8";
  const fallbackName =
    result.kind === "quiz" ? "document.json" : "document.html";
  return new Response(result.bytes, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${fallbackName}"; filename*=UTF-8''${filename}`,
      ETag: `"${result.version}"`,
      "X-Content-Source": result.source,
      "Content-Security-Policy": "sandbox; default-src 'none'",
    },
  });
}

async function route(
  request: Request,
  env: ManagementEnv,
  coreCtx: core.CoreContext,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (!["GET", "HEAD"].includes(method)) {
    checkSameOriginMutation(request, url);
  }

  if (path === "/health" && method === "GET") {
    return json({ status: "ok" });
  }

  if (path === "/v1/workspace") {
    if (method === "GET") {
      return json(await core.getWorkspace(coreCtx));
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }

  if (path === "/v1/folders") {
    if (method === "GET") {
      return json(await core.listFolders(coreCtx));
    }
    if (method === "POST") {
      const body = await readJson(request);
      checkFields(body, ["name", "parentId"]);
      const folder = await core.createFolder(coreCtx, {
        name: body.name,
        parentId: body.parentId,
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
      checkFields(body, ["name", "parentId"]);
      const folder = await core.updateFolder(coreCtx, {
        folderId,
        name: body.name,
        parentId: body.parentId,
        hasParentId: "parentId" in body,
      });
      return json(folder);
    }
    if (method === "DELETE") {
      await core.deleteFolder(coreCtx, folderId);
      return new Response(null, { status: 204 });
    }
    return new Response(null, {
      status: 405,
      headers: { Allow: "PATCH, DELETE" },
    });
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
      const list = await core.listDocuments(coreCtx, {
        limit: Number(rawLimit),
        search: url.searchParams.get("search") ?? "",
        cursor: url.searchParams.get("cursor"),
        kind: url.searchParams.get("kind"),
        folderId: url.searchParams.get("folderId"),
        subject: url.searchParams.get("subject"),
      });
      return json(list);
    }
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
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

  const docMatch =
    /^\/v1\/documents\/([^/]+)(\/content|\/states|\/versions)?$/.exec(path);
  if (docMatch) {
    const [, id, subpath] = docMatch;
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
        return contentDownloadResponse(result);
      }
      if (method === "PUT") {
        const version = expectedVersion(request);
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
        "folderId",
        "subject",
        "tags",
        "visibility",
      ]);
      const updated = await core.updateDocumentMetadata(coreCtx, {
        documentId: id,
        expectedVersion: version,
        title: body.title,
        filename: body.filename,
        hasFolderId: "folderId" in body,
        folderId: body.folderId,
        hasSubject: "subject" in body,
        subject: body.subject,
        hasTags: "tags" in body,
        tags: body.tags,
        visibility: body.visibility,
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

  if (path.startsWith("/v1/")) {
    throw new ApiError(404, "NOT_FOUND", "API route not found.");
  }
  if (!["GET", "HEAD"].includes(method)) {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }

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
  async fetch(
    request: Request,
    env: ManagementEnv,
    ctx?: ExecutionContext,
  ): Promise<Response> {
    const requestId = crypto.randomUUID();
    const requestPath = new URL(request.url).pathname;
    const isMutation = !["GET", "HEAD"].includes(request.method);
    const session = openDbSession(env.DB, {
      bookmark: extractRequestBookmark(request),
      preferPrimary: isMutation,
    });
    const coreCtx = core.createCoreContext({
      db: session.db,
      bucket: env.CONTENT_BUCKET,
      cache: edgeCache,
      contentBaseUrl: env.CONTENT_BASE_URL,
      waitUntil: ctx ? (p) => ctx.waitUntil(p) : undefined,
    });

    let response: Response;
    try {
      response = await route(request, env, coreCtx);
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
