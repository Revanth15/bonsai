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
  createBetterAuth,
  resolveRequestAuth,
  toSessionResponse,
} from "../../../packages/core/src/auth";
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

/**
 * Defense-in-depth enforcement of Guardrail #1: strip any accidental Domain= attribute
 * from Set-Cookie headers so auth cookies remain strictly host-only.
 */
function enforceHostOnlyCookies(headers: Headers): void {
  const getSetCookie = (
    headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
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

  // Better Auth endpoints (/api/auth/*): Email+Password, Google OAuth, Organization, JWKS.
  if (path === "/api/auth" || path.startsWith("/api/auth/")) {
    if (
      method === "POST" &&
      (path.startsWith("/api/auth/sign-in") ||
        path.startsWith("/api/auth/sign-up"))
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

  // Session & auth provider discovery endpoint (always returns 200 so SPA boots cleanly).
  if (path === "/v1/session") {
    if (method === "GET") {
      const resolved = await resolveRequestAuth({
        request,
        db,
        env,
        waitUntil,
      });
      return json(toSessionResponse(resolved));
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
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

  const resolvedAuth = await resolveRequestAuth({
    request,
    db,
    env,
    waitUntil,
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
    waitUntil,
  });

  if (path === "/v1/workspace") {
    if (method === "GET") {
      return json(await core.getWorkspace(coreCtx));
    }
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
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

  throw new ApiError(404, "NOT_FOUND", "API route not found.");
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
    const preferPrimary =
      isMutation ||
      requestPath.startsWith("/api/auth/") ||
      requestPath === "/v1/session";
    const session = openDbSession(env.DB, {
      bookmark: extractRequestBookmark(request),
      preferPrimary,
    });
    const waitUntil = ctx ? (p: Promise<unknown>) => ctx.waitUntil(p) : undefined;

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
    if (!response.headers.has("Content-Security-Policy")) {
      const contentOrigin = new URL(
        viewUrl(env.CONTENT_BASE_URL, "example"),
      ).origin.replace("example.", "*.");
      response.headers.set(
        "Content-Security-Policy",
        `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://lh3.googleusercontent.com; connect-src 'self'; frame-src ${contentOrigin} blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      );
    }
    return response;
  },
} satisfies ExportedHandler<ManagementEnv>;
