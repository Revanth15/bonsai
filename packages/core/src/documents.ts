import {
  ApiError,
  DECK_SCHEMA_VERSION,
  MAX_DECK_BYTES,
  MAX_QUIZ_BYTES,
  QUIZ_SCHEMA_VERSION,
  deckObjectKey,
  extractedTextObjectKey,
  fileObjectKey,
  htmlObjectKey,
  quizObjectKey,
  quizPublicObjectKey,
  viewUrl,
  type CloneDocumentResponse,
  type DeckDocumentV1,
  type DocumentKind,
  type DocumentList,
  type DocumentMetadata,
  type DocumentVersionList,
  type DocumentVersionSummary,
  type DocumentVisibility,
  type PdfExportAllowanceResponse,
  type PublicSharedDocumentMetadata,
  type PublicSharedDocumentResponse,
  type QuizDocumentV1,
  type ViewerMode,
  type ViewerTokenClaims,
  type ViewerTokenResponse,
  type WorkspaceTagList,
  type WorkspaceTagSummary,
} from "../../contracts/src/index";
import { stripQuizSolutions } from "../../contracts/src/quiz";
import { checksum } from "../../contracts/src/http";
import * as store from "../../storage/src/index";
import { assertPermission, hasPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import {
  assertDocumentCountWithinQuota,
  assertFeatureEnabled,
  assertFileWithinLimit,
  assertHtmlWithinLimit,
  assertStorageWithinQuota,
} from "./entitlements";
import {
  createDocumentUnlockToken,
  documentUnlockCookieName,
  hashDocumentPasscode,
  validateDocumentExpiresAt,
  validateDocumentPasscode,
  verifyDocumentPasscode,
  verifyDocumentUnlockToken,
} from "./passcode";
import { buildViewerUrl, signViewerJwt } from "./viewer-jwt";
import {
  encodeDocumentCursor,
  parseDocumentCursor,
  validateChangeSummary,
  validateDescription,
  validateDocumentKind,
  validateHtmlContent,
  validatePositiveVersion,
  validateSubject,
  validateTags,
  validateTextField,
  validateUuid,
  validateVisibility,
} from "./validation";

export type ContentReadSource = "cache" | "r2" | "d1-legacy";

export function toDocumentMetadata(
  row: store.DocumentMetadataRow,
  contentBaseUrl: string,
  appBaseUrl?: string,
): DocumentMetadata {
  const normalizedAppBase = appBaseUrl
    ? appBaseUrl.replace(/\/+$/, "")
    : undefined;
  const appUrl = normalizedAppBase
    ? `${normalizedAppBase}/documents/${row.id}`
    : `/documents/${row.id}`;
  const resolvedViewUrl =
    row.kind === "quiz"
      ? row.visibility === "unlisted"
        ? normalizedAppBase
          ? `${normalizedAppBase}/q/${row.id}`
          : `/q/${row.id}`
        : appUrl
      : row.kind === "file" || row.kind === "deck"
        ? row.visibility === "unlisted"
          ? normalizedAppBase
            ? `${normalizedAppBase}/s/${row.id}`
            : `/s/${row.id}`
          : appUrl
        : viewUrl(contentBaseUrl, row.id);
  const resolvedMimeType =
    row.mime_type ??
    (row.kind === "quiz" || row.kind === "deck"
      ? "application/json"
      : row.kind === "html"
        ? "text/html"
        : "application/octet-stream");
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    ownerId: row.owner_id,
    kind: row.kind,
    schemaVersion: row.schema_version,
    title: row.title,
    filename: row.filename,
    mimeType: resolvedMimeType,
    description: row.description ?? null,
    hasExtractedText: Boolean(row.extracted_text_r2_key),
    sizeBytes: row.size_bytes,
    contentSha256: row.content_sha256,
    version: row.version,
    visibility: row.visibility,
    folderId: row.folder_id,
    subject: row.subject,
    tags: store.parseTagsJson(row.tags_json),
    questionCount: row.question_count,
    clonedFromDocumentId: row.cloned_from_document_id ?? null,
    cloneCount: row.clone_count ?? 0,
    expiresAt: row.expires_at,
    hasPasscode: Boolean(row.passcode_hash),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    appUrl,
    viewUrl: resolvedViewUrl,
    downloadUrl: `/v1/documents/${row.id}/content`,
  };
}

function toVersionSummary(
  row: store.DocumentVersionRow,
): DocumentVersionSummary {
  return {
    id: row.id,
    documentId: row.document_id,
    version: row.version,
    kind: row.kind,
    sizeBytes: row.size_bytes,
    contentSha256: row.content_sha256,
    createdBy: row.created_by,
    changeSummary: row.change_summary,
    createdAt: row.created_at,
  };
}

async function missedDocumentMutation(
  ctx: CoreContext,
  id: string,
): Promise<never> {
  if (!(await store.documentExists(ctx.db, id, ctx.actor.workspaceId))) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  throw new ApiError(
    412,
    "VERSION_CONFLICT",
    "Document changed. Fetch its current version before retrying.",
  );
}

async function verifyFolderInWorkspace(
  ctx: CoreContext,
  folderId: string | null,
): Promise<void> {
  if (folderId === null) return;
  const exists = await store.folderExists(
    ctx.db,
    ctx.actor.workspaceId,
    folderId,
  );
  if (!exists) {
    throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder not found.");
  }
}

export interface CreateDocumentInput {
  title: unknown;
  filename: unknown;
  html: unknown;
  folderId?: unknown;
  subject?: unknown;
  tags?: unknown;
  description?: unknown;
  visibility?: unknown;
  changeSummary?: unknown;
}

export function extractSearchableHtmlText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export async function createDocument(
  ctx: CoreContext,
  input: CreateDocumentInput,
): Promise<DocumentMetadata> {
  assertPermission(ctx.actor, "documents:write");

  const title = validateTextField(input.title, "title");
  const filename = validateTextField(input.filename, "filename");
  const { html, bytes } = validateHtmlContent(
    input.html,
    ctx.entitlements.maxHtmlBytes,
  );
  assertHtmlWithinLimit(bytes.length, ctx.entitlements);

  const folderId =
    input.folderId !== undefined && input.folderId !== null
      ? validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID")
      : null;
  await verifyFolderInWorkspace(ctx, folderId);

  const subject = validateSubject(input.subject);
  const tags = validateTags(input.tags);
  const description = validateDescription(input.description);
  const visibility: DocumentVisibility =
    input.visibility !== undefined
      ? validateVisibility(input.visibility)
      : "private";
  const changeSummary = validateChangeSummary(input.changeSummary);

  if (ctx.entitlements.enforceQuotas) {
    const [workspace, docCount] = await Promise.all([
      store.getWorkspace(ctx.db, ctx.actor.workspaceId),
      store.countWorkspaceDocuments(ctx.db, ctx.actor.workspaceId),
    ]);
    assertDocumentCountWithinQuota(docCount, ctx.entitlements);
    if (workspace) {
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        bytes.length,
        ctx.entitlements,
      );
    }
  }

  const now = currentTimestamp(ctx);
  const id = crypto.randomUUID();
  const sha256 = await checksum(bytes);
  const r2Key = htmlObjectKey(ctx.actor.workspaceId, id, 1);

  // Write immutable blob to R2 first; clean up if D1 commit fails.
  const putResult = await store.putImmutableBlob(ctx.bucket, r2Key, bytes, {
    contentType: "text/html; charset=utf-8",
    sha256,
    customMetadata: {
      documentId: id,
      workspaceId: ctx.actor.workspaceId,
      version: "1",
      kind: "html",
      sha256,
    },
  });
  if (!putResult.written) {
    throw new ApiError(
      409,
      "STORAGE_CONFLICT",
      "Object version key already exists.",
    );
  }

  const docRow: store.DocumentRow = {
    id,
    workspace_id: ctx.actor.workspaceId,
    owner_id: ctx.actor.userId,
    kind: "html",
    schema_version: null,
    title,
    filename,
    mime_type: "text/html",
    description,
    r2_key: r2Key,
    extracted_text_r2_key: null,
    html: null,
    size_bytes: bytes.length,
    content_sha256: sha256,
    version: 1,
    visibility,
    passcode_hash: null,
    expires_at: null,
    folder_id: folderId,
    subject,
    tags_json: JSON.stringify(tags),
    question_count: null,
    created_at: now,
    updated_at: now,
  };

  const versionRow: store.DocumentVersionRow = {
    id: crypto.randomUUID(),
    document_id: id,
    version: 1,
    kind: "html",
    r2_key: r2Key,
    size_bytes: bytes.length,
    content_sha256: sha256,
    created_by: ctx.actor.userId,
    change_summary: changeSummary ?? "Initial upload",
    created_at: now,
  };

  try {
    await store.insertDocumentWithVersion(ctx.db, {
      doc: docRow,
      version: versionRow,
      ftsTags: store.formatTagsForFts(tags),
      contentText: extractSearchableHtmlText(html),
    });
  } catch (err) {
    await store.deleteBlobs(ctx.bucket, [r2Key]).catch(() => undefined);
    throw err;
  }

  return toDocumentMetadata(docRow, ctx.contentBaseUrl, ctx.appBaseUrl);
}

export interface ListDocumentsInput {
  limit?: number;
  search?: string;
  cursor?: string | null;
  kind?: string | null;
  folderId?: string | null;
  includeSubfolders?: boolean;
  subject?: string | null;
  tags?: string[] | null;
}

export async function listDocuments(
  ctx: CoreContext,
  input: ListDocumentsInput = {},
): Promise<DocumentList> {
  assertPermission(ctx.actor, "documents:read");

  const limit = input.limit ?? 25;
  const search = input.search ?? "";
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    search.length > 200
  ) {
    throw new ApiError(
      400,
      "INVALID_QUERY",
      "limit must be 1–100; search must be at most 200 characters.",
    );
  }

  const cursor = parseDocumentCursor(input.cursor);
  const kind: DocumentKind | undefined = input.kind
    ? validateDocumentKind(input.kind)
    : undefined;
  let folderId: string | "root" | undefined = undefined;
  if (input.folderId === "root") {
    folderId = "root";
  } else if (input.folderId) {
    folderId = validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID");
  }
  const subject = input.subject
    ? (validateSubject(input.subject) ?? undefined)
    : undefined;
  const tags =
    input.tags && input.tags.length > 0 ? validateTags(input.tags) : undefined;

  const rows = await store.listDocuments(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    limit,
    search,
    kind,
    folderId,
    includeSubfolders: Boolean(input.includeSubfolders),
    subject,
    tags,
    cursor,
  });

  const more = rows.length > limit;
  const documents = rows.slice(0, limit);
  const last = documents.at(-1);

  return {
    documents: documents.map((row) =>
      toDocumentMetadata(row, ctx.contentBaseUrl, ctx.appBaseUrl),
    ),
    nextCursor:
      more && last
        ? encodeDocumentCursor({ date: last.created_at, id: last.id })
        : null,
  };
}

export async function listWorkspaceTags(
  ctx: CoreContext,
): Promise<WorkspaceTagList> {
  assertPermission(ctx.actor, "documents:read");

  const rows = await store.listWorkspaceDocumentTags(
    ctx.db,
    ctx.actor.workspaceId,
  );

  const buckets = new Map<
    string,
    {
      casingCounts: Map<string, number>;
      documentCount: number;
      latestUpdatedAt: string;
      kinds: Set<DocumentKind>;
    }
  >();
  let totalTaggedDocuments = 0;

  for (const row of rows) {
    const parsed = store.parseTagsJson(row.tags_json);
    const seenInDoc = new Set<string>();
    for (const rawTag of parsed) {
      const cleaned = rawTag.trim().replace(/^#+/, "").trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seenInDoc.has(key)) continue;
      seenInDoc.add(key);

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          casingCounts: new Map(),
          documentCount: 0,
          latestUpdatedAt: row.updated_at,
          kinds: new Set(),
        };
        buckets.set(key, bucket);
      }
      bucket.documentCount += 1;
      bucket.casingCounts.set(
        cleaned,
        (bucket.casingCounts.get(cleaned) ?? 0) + 1,
      );
      if (row.updated_at > bucket.latestUpdatedAt) {
        bucket.latestUpdatedAt = row.updated_at;
      }
      bucket.kinds.add(row.kind);
    }
    if (seenInDoc.size > 0) {
      totalTaggedDocuments += 1;
    }
  }

  const tags: WorkspaceTagSummary[] = Array.from(buckets.values())
    .map((bucket) => {
      let bestLabel = "";
      let bestCount = -1;
      for (const [label, count] of bucket.casingCounts.entries()) {
        if (
          count > bestCount ||
          (count === bestCount && label.localeCompare(bestLabel) < 0)
        ) {
          bestLabel = label;
          bestCount = count;
        }
      }
      return {
        tag: bestLabel,
        documentCount: bucket.documentCount,
        latestUpdatedAt: bucket.latestUpdatedAt,
        kinds: Array.from(bucket.kinds),
      };
    })
    .sort((a, b) => {
      if (b.documentCount !== a.documentCount) {
        return b.documentCount - a.documentCount;
      }
      if (b.latestUpdatedAt !== a.latestUpdatedAt) {
        return b.latestUpdatedAt.localeCompare(a.latestUpdatedAt);
      }
      return a.tag.localeCompare(b.tag, undefined, { sensitivity: "base" });
    });

  return { tags, totalTaggedDocuments };
}

export interface SearchDocumentsInput {
  query: string;
  limit?: number;
  kind?: string | null;
  folderId?: string | null;
  includeSubfolders?: boolean;
  subject?: string | null;
  includeContent?: boolean;
}

export interface SearchDocumentMatch extends DocumentMetadata {
  matchSource: "metadata" | "content" | "both";
  matchSnippet: string | null;
}

export async function searchDocumentsWithContent(
  ctx: CoreContext,
  input: SearchDocumentsInput,
): Promise<{ documents: SearchDocumentMatch[] }> {
  assertPermission(ctx.actor, "documents:read");

  const limit = input.limit ?? 25;
  const search = input.query.trim();
  if (
    !search ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    search.length > 200
  ) {
    throw new ApiError(
      400,
      "INVALID_QUERY",
      "query must be 1–200 characters; limit must be 1–100.",
    );
  }

  const kind: DocumentKind | undefined = input.kind
    ? validateDocumentKind(input.kind)
    : undefined;
  let folderId: string | "root" | undefined = undefined;
  if (input.folderId === "root") {
    folderId = "root";
  } else if (input.folderId) {
    folderId = validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID");
  }
  const subject = input.subject
    ? (validateSubject(input.subject) ?? undefined)
    : undefined;
  const includeContent = input.includeContent !== false;

  const baseQuery = {
    workspaceId: ctx.actor.workspaceId,
    limit,
    search,
    kind,
    folderId,
    includeSubfolders: Boolean(input.includeSubfolders),
    subject,
  };

  const [metaRows, contentRows] = await Promise.all([
    store.listDocuments(ctx.db, baseQuery),
    includeContent
      ? store.searchDocumentContent(ctx.db, baseQuery)
      : Promise.resolve([]),
  ]);

  const merged = new Map<
    string,
    {
      row: store.DocumentMetadataRow;
      matchSource: "metadata" | "content" | "both";
      matchSnippet: string | null;
      priority: number;
    }
  >();

  for (const row of metaRows.slice(0, limit)) {
    merged.set(row.id, {
      row,
      matchSource: "metadata",
      matchSnippet: null,
      priority: 1,
    });
  }

  for (const row of contentRows) {
    const existing = merged.get(row.id);
    if (existing) {
      existing.matchSource = "both";
      existing.matchSnippet = row.match_snippet;
      existing.priority = 0;
    } else {
      merged.set(row.id, {
        row,
        matchSource: "content",
        matchSnippet: row.match_snippet,
        priority: 2,
      });
    }
  }

  const ordered = Array.from(merged.values())
    .sort((a, b) => a.priority - b.priority)
    .slice(0, limit);

  return {
    documents: ordered.map((entry) => ({
      ...toDocumentMetadata(entry.row, ctx.contentBaseUrl, ctx.appBaseUrl),
      matchSource: entry.matchSource,
      matchSnippet: entry.matchSnippet,
    })),
  };
}

export async function getDocument(
  ctx: CoreContext,
  documentIdInput: string,
): Promise<DocumentMetadata> {
  assertPermission(ctx.actor, "documents:read");
  const id = validateUuid(documentIdInput);
  const row = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  return toDocumentMetadata(row, ctx.contentBaseUrl, ctx.appBaseUrl);
}

export interface DocumentContentResult {
  bytes: Uint8Array;
  filename: string;
  mimeType: string | null;
  version: number;
  contentSha256: string;
  kind: DocumentKind;
  source: ContentReadSource;
}

export async function getDocumentContent(
  ctx: CoreContext,
  documentIdInput: string,
): Promise<DocumentContentResult> {
  assertPermission(ctx.actor, "documents:read");
  const id = validateUuid(documentIdInput);
  const row = await store.getDocumentContentPointer(
    ctx.db,
    id,
    ctx.actor.workspaceId,
  );
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }

  if (row.r2_key) {
    const cacheKey = store.rawBlobCacheKey(row.r2_key);
    const cached = await ctx.cache?.match(cacheKey);
    if (cached) {
      return {
        bytes: new Uint8Array(await cached.arrayBuffer()),
        filename: row.filename,
        mimeType: row.mime_type,
        version: row.version,
        contentSha256: row.content_sha256,
        kind: row.kind,
        source: "cache",
      };
    }

    const r2Bytes = await store.getBlobBytes(ctx.bucket, row.r2_key);
    if (r2Bytes !== null) {
      const contentType =
        row.kind === "quiz" || row.kind === "deck"
          ? "application/json; charset=utf-8"
          : row.kind === "file"
            ? (row.mime_type ?? "application/octet-stream")
            : "text/html; charset=utf-8";
      await ctx.cache?.put(
        cacheKey,
        store.createImmutableCachedResponse(
          r2Bytes,
          contentType,
          `"${row.version}"`,
        ),
        ctx.waitUntil,
      );
      return {
        bytes: r2Bytes,
        filename: row.filename,
        mimeType: row.mime_type,
        version: row.version,
        contentSha256: row.content_sha256,
        kind: row.kind,
        source: "r2",
      };
    }
  }

  // Dual-read fallback for pre-backfill inline D1 documents.
  const legacyHtml = await store.getLegacyInlineHtml(ctx.db, id);
  if (legacyHtml === null) {
    throw new ApiError(
      500,
      "CONTENT_BLOB_MISSING",
      "Document content could not be loaded from storage.",
    );
  }
  return {
    bytes: new TextEncoder().encode(legacyHtml),
    filename: row.filename,
    mimeType: row.mime_type ?? "text/html",
    version: row.version,
    contentSha256: row.content_sha256,
    kind: row.kind,
    source: "d1-legacy",
  };
}

export interface PublicContentResult {
  html: string;
  htmlStream?: ReadableStream<Uint8Array> | null;
  notModified?: boolean;
  etag: string;
  hasPasscode: boolean;
  version: number;
  contentSha256: string;
  filename: string;
  visibility: DocumentVisibility;
  workspaceId: string;
  source: ContentReadSource;
  accountState: store.DocumentStateRow | null;
}

function matchesEtagHeader(header: string | null | undefined, etag: string): boolean {
  if (!header) return false;
  if (header.trim() === "*") return true;
  return header.split(",").some((candidate) => {
    const trimmed = candidate.trim();
    return trimmed === etag || trimmed === `W/${etag}`;
  });
}

export function computePublicHtmlEtag(params: {
  contentSha256: string;
  sdkHash: string;
  viewerClaims: ViewerTokenClaims | null;
  accountState: store.DocumentStateRow | null;
}): string {
  const base = `${params.contentSha256.slice(0, 16)}-${params.sdkHash}`;
  if (!params.viewerClaims) {
    return `"${base}"`;
  }
  const statePart = params.accountState
    ? `${params.accountState.id.slice(0, 8)}v${params.accountState.version}`
    : "0";
  const writeFlag = params.viewerClaims.canWriteState ? "1" : "0";
  return `"${base}-u${params.viewerClaims.sub.slice(0, 8)}-w${writeFlag}-s${statePart}"`;
}

/**
 * Serves rendered HTML for `apps/content` with visibility enforcement,
 * dual-read fallback (R2 -> legacy D1), immutable edge caching keyed on
 * (r2_key, sdkHash), conditional ETag/304 short-circuiting, zero-copy streaming
 * on anonymous edge cache hits, and parallel account-state + cache fetch.
 */
export async function getPublicDocumentHtml(
  ctx: CoreContext,
  documentIdInput: string,
  options: {
    sdkHash: string;
    injectRuntime: (html: string) => string;
    viewerClaims?: ViewerTokenClaims | null;
    enforceVisibility?: boolean;
    unlockCookieToken?: string | null;
    passcode?: string | null;
    ifNoneMatch?: string | null;
    streamCacheHit?: boolean;
  },
): Promise<PublicContentResult | null> {
  const id = validateUuid(documentIdInput);
  const viewerClaims = options.viewerClaims ?? null;
  const enforceVisibility = options.enforceVisibility ?? true;

  // Overlap local PoP edge-cache lookup with D1 pointer + state read when a signed Viewer JWT hints r2Key.
  const canPrefetchCache = Boolean(
    viewerClaims?.r2Key && !options.ifNoneMatch && ctx.cache,
  );
  const prefetchedKey = canPrefetchCache ? viewerClaims!.r2Key! : null;

  const [row, accountState, prefetchedCache] = await Promise.all([
    store.getDocumentContentPointer(ctx.db, id),
    viewerClaims
      ? store.getDocumentState(ctx.db, id, {
          kind: "owner",
          ownerId: viewerClaims.sub,
        })
      : Promise.resolve(null),
    prefetchedKey
      ? ctx.cache!.match(store.renderedHtmlCacheKey(prefetchedKey, options.sdkHash))
      : Promise.resolve(undefined),
  ]);

  const cancelPrefetched = () => {
    try {
      void prefetchedCache?.body?.cancel();
    } catch {
      // Ignore already-closed stream errors.
    }
  };

  if (!row || row.kind !== "html") {
    cancelPrefetched();
    return null;
  }

  const hasValidOwnerToken = Boolean(
    viewerClaims &&
    viewerClaims.docId === row.id &&
    viewerClaims.workspaceId === row.workspace_id,
  );

  if (
    !hasValidOwnerToken &&
    row.expires_at &&
    Date.parse(row.expires_at) <= Date.now()
  ) {
    cancelPrefetched();
    throw new ApiError(
      410,
      "DOCUMENT_EXPIRED",
      "This document link has expired.",
    );
  }

  if (enforceVisibility && row.visibility !== "unlisted") {
    if (!hasValidOwnerToken) {
      cancelPrefetched();
      return null;
    }
  }

  // Passcode gate for anonymous unlisted access (authenticated workspace owners via Viewer JWT bypass it).
  if (enforceVisibility && !hasValidOwnerToken && row.passcode_hash) {
    let unlocked = await verifyDocumentUnlockToken(
      row.id,
      row.passcode_hash,
      options.unlockCookieToken,
    );
    if (!unlocked && options.passcode) {
      unlocked = await verifyDocumentPasscode(
        row.passcode_hash,
        options.passcode,
      );
    }
    if (!unlocked) {
      cancelPrefetched();
      throw new ApiError(
        401,
        "PASSCODE_REQUIRED",
        "This document is protected by a passcode.",
        { documentTitle: row.title, hasPasscode: true },
      );
    }
  }

  const etag = computePublicHtmlEtag({
    contentSha256: row.content_sha256,
    sdkHash: options.sdkHash,
    viewerClaims: hasValidOwnerToken ? viewerClaims : null,
    accountState,
  });
  const hasPasscode = Boolean(row.passcode_hash);

  // Conditional 304 short-circuit strictly AFTER auth, visibility, expiry, and passcode checks succeed.
  if (matchesEtagHeader(options.ifNoneMatch, etag)) {
    cancelPrefetched();
    return {
      html: "",
      notModified: true,
      etag,
      hasPasscode,
      version: row.version,
      contentSha256: row.content_sha256,
      filename: row.filename,
      visibility: row.visibility,
      workspaceId: row.workspace_id,
      source: "cache",
      accountState,
    };
  }

  if (row.r2_key) {
    const cacheKey = store.renderedHtmlCacheKey(row.r2_key, options.sdkHash);
    let cached: Response | undefined;
    if (prefetchedCache && prefetchedKey === row.r2_key) {
      cached = prefetchedCache;
    } else {
      cancelPrefetched();
      cached = await ctx.cache?.match(cacheKey);
    }
    if (cached) {
      if (options.streamCacheHit && !viewerClaims && cached.body) {
        return {
          html: "",
          htmlStream: cached.body,
          etag,
          hasPasscode,
          version: row.version,
          contentSha256: row.content_sha256,
          filename: row.filename,
          visibility: row.visibility,
          workspaceId: row.workspace_id,
          source: "cache",
          accountState,
        };
      }
      const cachedBytes = new Uint8Array(await cached.arrayBuffer());
      return {
        html: new TextDecoder("utf-8", {
          fatal: false,
          ignoreBOM: true,
        }).decode(cachedBytes),
        etag,
        hasPasscode,
        version: row.version,
        contentSha256: row.content_sha256,
        filename: row.filename,
        visibility: row.visibility,
        workspaceId: row.workspace_id,
        source: "cache",
        accountState,
      };
    }

    const r2Text = await store.getBlobText(ctx.bucket, row.r2_key);
    if (r2Text !== null) {
      const rendered = options.injectRuntime(r2Text);
      await ctx.cache?.put(
        cacheKey,
        store.createImmutableCachedResponse(
          rendered,
          "text/html; charset=utf-8",
          `"${row.version}"`,
        ),
        ctx.waitUntil,
      );
      return {
        html: rendered,
        etag,
        hasPasscode,
        version: row.version,
        contentSha256: row.content_sha256,
        filename: row.filename,
        visibility: row.visibility,
        workspaceId: row.workspace_id,
        source: "r2",
        accountState,
      };
    }
  } else {
    cancelPrefetched();
  }

  // Dual-read fallback for legacy documents not yet backfilled into R2.
  const legacyHtml = await store.getLegacyInlineHtml(ctx.db, id);
  if (legacyHtml === null) {
    throw new ApiError(
      500,
      "CONTENT_BLOB_MISSING",
      "Document content could not be loaded from storage.",
    );
  }
  return {
    html: options.injectRuntime(legacyHtml),
    etag,
    hasPasscode,
    version: row.version,
    contentSha256: row.content_sha256,
    filename: row.filename,
    visibility: row.visibility,
    workspaceId: row.workspace_id,
    source: "d1-legacy",
    accountState,
  };
}

export async function unlockPublicHtmlDocument(
  ctx: CoreContext,
  documentIdInput: string,
  passcodeInput: string,
): Promise<
  | { unlocked: true; cookieName: string; token: string; maxAgeSeconds: number }
  | { unlocked: false; documentTitle: string }
> {
  const id = validateUuid(documentIdInput);
  const row = await store.getDocumentContentPointer(ctx.db, id);
  if (!row || row.kind !== "html" || row.visibility !== "unlisted") {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    throw new ApiError(
      410,
      "DOCUMENT_EXPIRED",
      "This document link has expired.",
    );
  }
  if (!row.passcode_hash) {
    return {
      unlocked: true,
      cookieName: documentUnlockCookieName(row.id),
      token: "",
      maxAgeSeconds: 0,
    };
  }
  const ok = await verifyDocumentPasscode(
    row.passcode_hash,
    passcodeInput.trim(),
  );
  if (!ok) {
    return { unlocked: false, documentTitle: row.title };
  }
  const { token, maxAgeSeconds } = await createDocumentUnlockToken(
    row.id,
    row.passcode_hash,
  );
  return {
    unlocked: true,
    cookieName: documentUnlockCookieName(row.id),
    token,
    maxAgeSeconds,
  };
}

export async function isUnlistedQuiz(
  ctx: CoreContext,
  documentIdInput: string,
): Promise<boolean> {
  const id = validateUuid(documentIdInput);
  const row = await store.getDocumentContentPointer(ctx.db, id);
  if (!row || row.kind !== "quiz") return false;
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    throw new ApiError(
      410,
      "DOCUMENT_EXPIRED",
      "This document link has expired.",
    );
  }
  return row.visibility === "unlisted";
}

export interface MintViewerTokenInput {
  documentId: string;
  mode?: unknown;
  canWriteState?: unknown;
  ttlSeconds?: number;
}

export async function mintDocumentViewerToken(
  ctx: CoreContext,
  input: MintViewerTokenInput,
  privateJwk: JsonWebKey & { kid?: string },
): Promise<ViewerTokenResponse> {
  assertPermission(ctx.actor, "documents:read");
  if (!ctx.actor.userId) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Sign in to mint a document viewer token.",
    );
  }
  const id = validateUuid(input.documentId);
  const doc = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!doc) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }

  let mode: ViewerMode = "view";
  if (input.mode !== undefined) {
    if (
      input.mode !== "view" &&
      input.mode !== "preview" &&
      input.mode !== "exam"
    ) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "mode must be 'view', 'preview', or 'exam'.",
      );
    }
    mode = input.mode;
  }

  const actorCanWrite = hasPermission(ctx.actor, "states:write");
  let canWriteState = actorCanWrite;
  if (input.canWriteState !== undefined) {
    if (typeof input.canWriteState !== "boolean") {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "canWriteState must be a boolean.",
      );
    }
    canWriteState = input.canWriteState && actorCanWrite;
  }

  const signed = await signViewerJwt(
    {
      sub: ctx.actor.userId,
      workspaceId: doc.workspace_id,
      docId: doc.id,
      version: doc.version,
      r2Key: doc.r2_key,
      mode,
      canWriteState,
      ttlSeconds: input.ttlSeconds,
    },
    privateJwk,
  );

  return {
    token: signed.token,
    expiresAt: signed.expiresAt,
    viewerUrl: buildViewerUrl(ctx.contentBaseUrl, doc.id, signed.token),
  };
}

export interface ReplaceDocumentContentInput {
  documentId: string;
  expectedVersion: number;
  html: unknown;
  preEncodedBytes?: Uint8Array;
  changeSummary?: unknown;
}

export async function replaceDocumentContent(
  ctx: CoreContext,
  input: ReplaceDocumentContentInput,
): Promise<DocumentMetadata> {
  assertPermission(ctx.actor, "documents:write");
  const id = validateUuid(input.documentId);
  const expectedVersion = validatePositiveVersion(input.expectedVersion);
  const { html, bytes } = validateHtmlContent(
    input.html,
    ctx.entitlements.maxHtmlBytes,
    input.preEncodedBytes,
  );
  assertHtmlWithinLimit(bytes.length, ctx.entitlements);
  const changeSummary = validateChangeSummary(input.changeSummary);

  const current = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!current) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (current.kind !== "html") {
    throw new ApiError(
      400,
      "NOT_HTML_DOCUMENT",
      "Use the quiz update endpoints to modify structured quizzes.",
    );
  }
  if (current.version !== expectedVersion) {
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  if (ctx.entitlements.enforceQuotas) {
    const workspace = await store.getWorkspace(ctx.db, ctx.actor.workspaceId);
    if (workspace) {
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        bytes.length,
        ctx.entitlements,
      );
    }
  }

  const nextVersion = expectedVersion + 1;
  const sha256 = await checksum(bytes);
  const r2Key = htmlObjectKey(ctx.actor.workspaceId, id, nextVersion);

  // Conditional write-once put prevents concurrent racers from clobbering each other's R2 blob.
  const putResult = await store.putImmutableBlob(ctx.bucket, r2Key, bytes, {
    contentType: "text/html; charset=utf-8",
    sha256,
    customMetadata: {
      documentId: id,
      workspaceId: ctx.actor.workspaceId,
      version: String(nextVersion),
      kind: current.kind,
      sha256,
    },
  });
  if (!putResult.written) {
    // Another concurrent writer already claimed `v{nextVersion}` in R2.
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  const now = currentTimestamp(ctx);
  let updated: store.DocumentMetadataRow | null = null;
  try {
    updated = await store.replaceDocumentContentVersion(ctx.db, {
      workspaceId: ctx.actor.workspaceId,
      documentId: id,
      expectedVersion,
      kind: current.kind,
      r2Key,
      sizeBytes: bytes.length,
      contentSha256: sha256,
      versionId: crypto.randomUUID(),
      createdBy: ctx.actor.userId,
      changeSummary: changeSummary ?? `Updated to v${nextVersion}`,
      hasContentText: true,
      contentText: extractSearchableHtmlText(html),
      now,
    });
  } catch (err) {
    await store.deleteBlobs(ctx.bucket, [r2Key]).catch(() => undefined);
    throw err;
  }

  if (!updated) {
    // D1 conditional update missed (e.g., concurrent PATCH bumped version); clean up our unreferenced blob.
    await store.deleteBlobs(ctx.bucket, [r2Key]).catch(() => undefined);
    return missedDocumentMutation(ctx, id);
  }

  return toDocumentMetadata(updated, ctx.contentBaseUrl, ctx.appBaseUrl);
}

export interface UpdateDocumentMetadataInput {
  documentId: string;
  expectedVersion: number;
  title?: unknown;
  filename?: unknown;
  hasDescription?: boolean;
  description?: unknown;
  hasFolderId?: boolean;
  folderId?: unknown;
  hasSubject?: boolean;
  subject?: unknown;
  hasTags?: boolean;
  tags?: unknown;
  visibility?: unknown;
  hasPasscode?: boolean;
  passcode?: unknown;
  hasExpiresAt?: boolean;
  expiresAt?: unknown;
}

export async function updateDocumentMetadata(
  ctx: CoreContext,
  input: UpdateDocumentMetadataInput,
): Promise<DocumentMetadata> {
  assertPermission(ctx.actor, "documents:write");
  const id = validateUuid(input.documentId);
  const expectedVersion = validatePositiveVersion(input.expectedVersion);

  const title =
    input.title !== undefined
      ? validateTextField(input.title, "title")
      : undefined;
  let filename: string | undefined = undefined;
  if (input.filename !== undefined) {
    const existing = await store.getDocumentMetadata(
      ctx.db,
      ctx.actor.workspaceId,
      id,
    );
    filename = validateTextField(
      input.filename,
      "filename",
      existing?.kind ?? "html",
    );
  }
  const description = input.hasDescription
    ? validateDescription(input.description)
    : undefined;
  let folderId: string | null | undefined = undefined;
  if (input.hasFolderId) {
    folderId =
      input.folderId === null
        ? null
        : validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID");
    await verifyFolderInWorkspace(ctx, folderId);
  }
  const subject = input.hasSubject ? validateSubject(input.subject) : undefined;
  const tagsJson = input.hasTags
    ? JSON.stringify(validateTags(input.tags))
    : undefined;
  const visibility =
    input.visibility !== undefined
      ? validateVisibility(input.visibility)
      : undefined;

  const now = currentTimestamp(ctx);

  let passcodeHash: string | null | undefined = undefined;
  if (input.hasPasscode) {
    const rawPasscode = validateDocumentPasscode(input.passcode);
    if (rawPasscode !== null) {
      assertFeatureEnabled(
        ctx.entitlements.canUsePasscodeLinks,
        "passcode_links",
        "Passcode-protected share links require a Bloom plan.",
        ctx.entitlements,
      );
      passcodeHash = await hashDocumentPasscode(rawPasscode);
    } else {
      passcodeHash = null;
    }
  }

  let expiresAt: string | null | undefined = undefined;
  if (input.hasExpiresAt) {
    const validatedExpiry = validateDocumentExpiresAt(input.expiresAt, now);
    if (validatedExpiry !== null) {
      assertFeatureEnabled(
        ctx.entitlements.canUsePasscodeLinks,
        "passcode_links",
        "Expiring share links require a Bloom plan.",
        ctx.entitlements,
      );
      expiresAt = validatedExpiry;
    } else {
      expiresAt = null;
    }
  }

  if (
    title === undefined &&
    filename === undefined &&
    !input.hasDescription &&
    !input.hasFolderId &&
    !input.hasSubject &&
    !input.hasTags &&
    visibility === undefined &&
    !input.hasPasscode &&
    !input.hasExpiresAt
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Provide at least one metadata field to update.",
    );
  }

  const updated = await store.updateDocumentMetadataRow(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    documentId: id,
    expectedVersion,
    title,
    filename,
    hasDescription: input.hasDescription,
    description,
    hasFolderId: input.hasFolderId,
    folderId,
    hasSubject: input.hasSubject,
    subject,
    hasTags: input.hasTags,
    tagsJson,
    visibility,
    hasPasscodeHash: input.hasPasscode,
    passcodeHash,
    hasExpiresAt: input.hasExpiresAt,
    expiresAt,
    now,
  });

  if (!updated) {
    return missedDocumentMutation(ctx, id);
  }

  return toDocumentMetadata(updated, ctx.contentBaseUrl, ctx.appBaseUrl);
}

export async function deleteDocument(
  ctx: CoreContext,
  documentIdInput: string,
  expectedVersionInput: number,
): Promise<void> {
  assertPermission(ctx.actor, "documents:delete");
  const id = validateUuid(documentIdInput);
  const expectedVersion = validatePositiveVersion(expectedVersionInput);

  const result = await store.deleteDocumentRow(
    ctx.db,
    ctx.actor.workspaceId,
    id,
    expectedVersion,
    currentTimestamp(ctx),
  );
  if (!result.deleted) {
    return missedDocumentMutation(ctx, id);
  }

  if (result.r2Keys.length > 0) {
    const cleanup = store
      .deleteBlobs(ctx.bucket, result.r2Keys)
      .catch(() => undefined);
    if (ctx.waitUntil) {
      ctx.waitUntil(cleanup);
    } else {
      await cleanup;
    }
  }
}

export async function listDocumentVersions(
  ctx: CoreContext,
  documentIdInput: string,
): Promise<DocumentVersionList> {
  assertPermission(ctx.actor, "documents:read");
  const id = validateUuid(documentIdInput);
  if (!(await store.documentExists(ctx.db, id, ctx.actor.workspaceId))) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  const rows = await store.listDocumentVersions(
    ctx.db,
    id,
    ctx.entitlements.maxVersionHistory,
  );
  return {
    versions: rows.map(toVersionSummary),
  };
}

export async function getDocumentVersionContent(
  ctx: CoreContext,
  documentIdInput: string,
  versionInput: number,
): Promise<DocumentContentResult> {
  assertPermission(ctx.actor, "documents:read");
  const id = validateUuid(documentIdInput);
  const version = validatePositiveVersion(versionInput);

  const doc = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!doc) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }

  const versionRow = await store.getDocumentVersion(ctx.db, id, version);
  if (!versionRow) {
    throw new ApiError(
      404,
      "VERSION_NOT_FOUND",
      `Version ${version} not found for document.`,
    );
  }

  const cacheKey = store.rawBlobCacheKey(versionRow.r2_key);
  const cached = await ctx.cache?.match(cacheKey);
  if (cached) {
    return {
      bytes: new Uint8Array(await cached.arrayBuffer()),
      filename: doc.filename,
      mimeType: doc.mime_type,
      version: versionRow.version,
      contentSha256: versionRow.content_sha256,
      kind: versionRow.kind,
      source: "cache",
    };
  }

  const bytes = await store.getBlobBytes(ctx.bucket, versionRow.r2_key);
  if (bytes === null) {
    throw new ApiError(
      500,
      "CONTENT_BLOB_MISSING",
      "Historical version blob could not be loaded from storage.",
    );
  }

  const contentType =
    versionRow.kind === "quiz" || versionRow.kind === "deck"
      ? "application/json; charset=utf-8"
      : versionRow.kind === "file"
        ? (doc.mime_type ?? "application/octet-stream")
        : "text/html; charset=utf-8";
  await ctx.cache?.put(
    cacheKey,
    store.createImmutableCachedResponse(
      bytes,
      contentType,
      `"${versionRow.version}"`,
    ),
    ctx.waitUntil,
  );

  return {
    bytes,
    filename: doc.filename,
    mimeType: doc.mime_type,
    version: versionRow.version,
    contentSha256: versionRow.content_sha256,
    kind: versionRow.kind,
    source: "r2",
  };
}

export async function restoreDocumentVersion(
  ctx: CoreContext,
  input: {
    documentId: string;
    targetVersion: number;
    expectedVersion: number;
    changeSummary?: unknown;
  },
): Promise<DocumentMetadata> {
  assertPermission(ctx.actor, "documents:write");
  assertFeatureEnabled(
    ctx.entitlements.canRestoreVersions,
    "version_restore",
    "Restoring previous document versions requires a Bloom plan. Upgrade to unlock 30-version history & restore.",
    ctx.entitlements,
  );
  const id = validateUuid(input.documentId);
  const targetVersion = validatePositiveVersion(input.targetVersion);
  const expectedVersion = validatePositiveVersion(input.expectedVersion);

  const historical = await getDocumentVersionContent(ctx, id, targetVersion);
  if (historical.kind === "file") {
    const { replaceFileDocumentContent } = await import("./files");
    return replaceFileDocumentContent(ctx, {
      documentId: id,
      expectedVersion,
      bytes: historical.bytes,
      mimeType: historical.mimeType,
      filename: historical.filename,
      changeSummary: input.changeSummary ?? `Restored from v${targetVersion}`,
    });
  }
  const text = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(historical.bytes);

  if (historical.kind === "quiz") {
    const { replaceQuiz } = await import("./quizzes");
    const restored = await replaceQuiz(ctx, {
      documentId: id,
      expectedVersion,
      quiz: JSON.parse(text),
      changeSummary: input.changeSummary ?? `Restored from v${targetVersion}`,
    });
    return restored.document;
  }

  if (historical.kind === "deck") {
    const { replaceDeck } = await import("./decks");
    const restored = await replaceDeck(ctx, {
      documentId: id,
      expectedVersion,
      deck: JSON.parse(text),
      changeSummary: input.changeSummary ?? `Restored from v${targetVersion}`,
    });
    return restored.document;
  }

  return replaceDocumentContent(ctx, {
    documentId: id,
    expectedVersion,
    html: text,
    preEncodedBytes: historical.bytes,
    changeSummary: input.changeSummary ?? `Restored from v${targetVersion}`,
  });
}

export async function consumeDocumentPdfExport(
  ctx: CoreContext,
  documentIdInput: string,
): Promise<PdfExportAllowanceResponse> {
  assertPermission(ctx.actor, "documents:read");
  const id = validateUuid(documentIdInput);
  if (!(await store.documentExists(ctx.db, id, ctx.actor.workspaceId))) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }

  assertFeatureEnabled(
    ctx.entitlements.canExportPdf,
    "pdf_export",
    "PDF Export requires a Bloom plan. Upgrade to unlock clean PDF worksheet exports.",
    ctx.entitlements,
  );

  const limit = ctx.entitlements.maxPdfExports;
  const watermark = ctx.entitlements.pdfExportWatermark;

  if (!ctx.entitlements.enforceQuotas || limit === null) {
    return {
      allowed: true,
      used: 0,
      limit: null,
      remaining: null,
      watermark,
    };
  }

  const consumed = await store.consumeWorkspaceFeatureUsage(
    ctx.db,
    ctx.actor.workspaceId,
    "pdf_exports",
    limit,
    currentTimestamp(ctx),
  );
  if (!consumed.allowed) {
    throw new ApiError(
      403,
      "PLAN_UPGRADE_REQUIRED",
      `You've used all ${limit} free PDF exports. Upgrade to Bloom or grab a $9.99 Semester Pass for unlimited unbranded PDF exports.`,
      {
        feature: "pdf_export",
        tier: ctx.entitlements.tier,
        requiredTier: "bloom",
        used: consumed.usedCount,
        limit,
      },
    );
  }

  return {
    allowed: true,
    used: consumed.usedCount,
    limit,
    remaining: Math.max(0, limit - consumed.usedCount),
    watermark,
  };
}

export function toPublicSharedDocumentMetadata(
  row: store.DocumentMetadataRow,
  contentBaseUrl: string,
  appBaseUrl?: string,
): PublicSharedDocumentMetadata {
  const full = toDocumentMetadata(row, contentBaseUrl, appBaseUrl);
  return {
    id: full.id,
    kind: full.kind,
    title: full.title,
    filename: full.filename,
    mimeType: full.mimeType,
    description: full.description,
    sizeBytes: full.sizeBytes,
    version: full.version,
    subject: full.subject,
    tags: full.tags,
    questionCount: full.questionCount,
    cloneCount: full.cloneCount ?? 0,
    createdAt: full.createdAt,
    updatedAt: full.updatedAt,
    viewUrl: full.viewUrl,
  };
}

async function assertPublicUnlistedAccess(
  row: store.DocumentMetadataRow | null,
  passcode?: string | null,
): Promise<store.DocumentMetadataRow> {
  if (!row || row.visibility !== "unlisted") {
    throw new ApiError(404, "NOT_FOUND", "Shared document not found.");
  }
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    throw new ApiError(
      410,
      "DOCUMENT_EXPIRED",
      "This shared link has expired.",
    );
  }
  if (row.passcode_hash) {
    const candidate = passcode?.trim() ?? "";
    if (!candidate) {
      throw new ApiError(
        401,
        "PASSCODE_REQUIRED",
        "A passcode is required to view this shared document.",
        { documentTitle: row.title },
      );
    }
    const ok = await verifyDocumentPasscode(row.passcode_hash, candidate);
    if (!ok) {
      throw new ApiError(
        401,
        "INVALID_PASSCODE",
        "Incorrect passcode. Please try again.",
        { documentTitle: row.title },
      );
    }
  }
  return row;
}

export async function getPublicSharedDocument(
  ctx: CoreContext,
  documentIdInput: string,
  options: { passcode?: string | null } = {},
): Promise<PublicSharedDocumentResponse> {
  const id = validateUuid(documentIdInput);
  const row = await assertPublicUnlistedAccess(
    await store.getDocumentMetadataById(ctx.db, id),
    options.passcode,
  );
  const doc = toPublicSharedDocumentMetadata(
    row,
    ctx.contentBaseUrl,
    ctx.appBaseUrl,
  );

  if (row.kind === "html") {
    return {
      document: doc,
      contentUrl: viewUrl(ctx.contentBaseUrl, row.id),
    };
  }

  if (row.kind === "deck") {
    if (!row.r2_key) {
      throw new ApiError(
        500,
        "CONTENT_BLOB_MISSING",
        "Flashcard deck content could not be loaded from storage.",
      );
    }
    const text = await store.getBlobText(ctx.bucket, row.r2_key);
    if (text === null) {
      throw new ApiError(
        500,
        "CONTENT_BLOB_MISSING",
        "Flashcard deck content could not be loaded from storage.",
      );
    }
    const deck = JSON.parse(text) as DeckDocumentV1;
    return {
      document: doc,
      deck,
    };
  }

  if (row.kind === "file") {
    let textPreview: string | null = null;
    if (row.extracted_text_r2_key) {
      const extracted = await store.getBlobText(
        ctx.bucket,
        row.extracted_text_r2_key,
      );
      if (extracted !== null) {
        textPreview = extracted.slice(0, 12_000);
      }
    } else if (row.r2_key) {
      const { isPlainTextMime } = await import("./files");
      if (isPlainTextMime(row.mime_type)) {
        const rawText = await store.getBlobText(ctx.bucket, row.r2_key);
        if (rawText !== null) {
          textPreview = rawText.slice(0, 12_000);
        }
      }
    }
    return {
      document: doc,
      fileContentUrl: `/v1/public/documents/${row.id}/content`,
      textPreview,
    };
  }

  // kind === "quiz"
  return { document: doc };
}

export interface PublicOgMetadata {
  id: string;
  title: string;
  subject: string | null;
  kind: DocumentKind;
  questionCount: number | null;
  isPasscodeProtected: boolean;
}

export async function getPublicOgMetadata(
  db: CoreContext["db"],
  documentIdInput: string,
): Promise<PublicOgMetadata | null> {
  const trimmed = documentIdInput.trim();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      trimmed,
    )
  ) {
    return null;
  }
  const row = await store.getDocumentMetadataById(db, trimmed);
  if (!row || row.visibility !== "unlisted") return null;
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    return null;
  }
  return {
    id: row.id,
    title: row.title,
    subject: row.subject ?? null,
    kind: row.kind,
    questionCount:
      typeof row.question_count === "number" ? row.question_count : null,
    isPasscodeProtected: Boolean(row.passcode_hash),
  };
}

export async function getPublicSharedFileContent(
  ctx: CoreContext,
  documentIdInput: string,
  options: { passcode?: string | null } = {},
): Promise<{
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  contentSha256: string;
}> {
  const id = validateUuid(documentIdInput);
  const row = await assertPublicUnlistedAccess(
    await store.getDocumentMetadataById(ctx.db, id),
    options.passcode,
  );
  if (row.kind !== "file" || !row.r2_key) {
    throw new ApiError(404, "NOT_FOUND", "Shared file not found.");
  }
  const bytes = await store.getBlobBytes(ctx.bucket, row.r2_key);
  if (bytes === null) {
    throw new ApiError(
      500,
      "CONTENT_BLOB_MISSING",
      "Shared file content could not be loaded from storage.",
    );
  }
  return {
    bytes,
    filename: row.filename,
    mimeType: row.mime_type ?? "application/octet-stream",
    contentSha256: row.content_sha256,
  };
}

export interface CloneSharedDocumentInput {
  sourceDocumentId: string;
  folderId?: unknown;
  title?: unknown;
  passcode?: string | null;
  /** Internal server-only flag used when cloning explicitly bundled docs inside an unlisted Exam Pack. */
  bypassVisibilityCheck?: boolean;
}

export async function cloneSharedDocument(
  ctx: CoreContext,
  input: CloneSharedDocumentInput,
): Promise<CloneDocumentResponse> {
  assertPermission(ctx.actor, "documents:write");
  const sourceId = validateUuid(input.sourceDocumentId);
  const rawSource = await store.getDocumentMetadataById(ctx.db, sourceId);
  if (!rawSource) {
    throw new ApiError(404, "NOT_FOUND", "Shared document not found.");
  }

  const isSameWorkspace = rawSource.workspace_id === ctx.actor.workspaceId;
  const source =
    isSameWorkspace || input.bypassVisibilityCheck
      ? rawSource
      : await assertPublicUnlistedAccess(rawSource, input.passcode);

  const folderId =
    input.folderId !== undefined && input.folderId !== null
      ? validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID")
      : null;
  await verifyFolderInWorkspace(ctx, folderId);

  const title =
    input.title !== undefined &&
    input.title !== null &&
    String(input.title).trim().length > 0
      ? validateTextField(input.title, "title")
      : source.title;

  if (ctx.entitlements.enforceQuotas) {
    const [workspace, docCount] = await Promise.all([
      store.getWorkspace(ctx.db, ctx.actor.workspaceId),
      store.countWorkspaceDocuments(ctx.db, ctx.actor.workspaceId),
    ]);
    assertDocumentCountWithinQuota(docCount, ctx.entitlements);
    if (workspace) {
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        source.size_bytes,
        ctx.entitlements,
      );
    }
  }

  const now = currentTimestamp(ctx);
  const newId = crypto.randomUUID();
  const tags = store.parseTagsJson(source.tags_json);
  const writtenKeys: string[] = [];

  let r2Key = "";
  let extractedTextR2Key: string | null = null;
  let sizeBytes = 0;
  let sha256 = "";
  let schemaVersion: number | null = source.schema_version;
  let questionCount: number | null = source.question_count;
  let mimeType: string | null = source.mime_type;
  let contentText: string | null = null;

  try {
    if (source.kind === "html") {
      let bytes: Uint8Array | null = source.r2_key
        ? await store.getBlobBytes(ctx.bucket, source.r2_key)
        : null;
      if (bytes === null) {
        const legacyHtml = await store.getLegacyInlineHtml(ctx.db, source.id);
        if (legacyHtml !== null) {
          bytes = new TextEncoder().encode(legacyHtml);
        }
      }
      if (bytes === null) {
        throw new ApiError(
          500,
          "CONTENT_BLOB_MISSING",
          "Source HTML content could not be loaded from storage.",
        );
      }
      assertHtmlWithinLimit(bytes.length, ctx.entitlements);
      sizeBytes = bytes.length;
      sha256 = await checksum(bytes);
      r2Key = htmlObjectKey(ctx.actor.workspaceId, newId, 1);
      mimeType = "text/html";
      const putResult = await store.putImmutableBlob(ctx.bucket, r2Key, bytes, {
        contentType: "text/html; charset=utf-8",
        sha256,
        customMetadata: {
          documentId: newId,
          workspaceId: ctx.actor.workspaceId,
          version: "1",
          kind: "html",
          sha256,
        },
      });
      if (!putResult.written) {
        throw new ApiError(
          409,
          "STORAGE_CONFLICT",
          "Object version key already exists.",
        );
      }
      writtenKeys.push(r2Key);
      const htmlText = new TextDecoder("utf-8", {
        fatal: false,
        ignoreBOM: true,
      }).decode(bytes);
      contentText = extractSearchableHtmlText(htmlText);
    } else if (source.kind === "quiz") {
      if (!source.r2_key) {
        throw new ApiError(
          500,
          "CONTENT_BLOB_MISSING",
          "Source quiz content could not be loaded from storage.",
        );
      }
      const rawJson = await store.getBlobText(ctx.bucket, source.r2_key);
      if (rawJson === null) {
        throw new ApiError(
          500,
          "CONTENT_BLOB_MISSING",
          "Source quiz content could not be loaded from storage.",
        );
      }
      const quizObj = JSON.parse(rawJson) as QuizDocumentV1;
      const clonedQuiz: QuizDocumentV1 = { ...quizObj, title };
      const encoder = new TextEncoder();
      const fullBytes = encoder.encode(JSON.stringify(clonedQuiz, null, 2));
      if (fullBytes.length > MAX_QUIZ_BYTES) {
        throw new ApiError(
          413,
          "DOCUMENT_TOO_LARGE",
          "Quiz JSON exceeds the 2 MiB size limit.",
        );
      }
      const publicBytes = encoder.encode(
        JSON.stringify(stripQuizSolutions(clonedQuiz, { stripHints: true })),
      );
      sizeBytes = fullBytes.length;
      sha256 = await checksum(fullBytes);
      schemaVersion = QUIZ_SCHEMA_VERSION;
      mimeType = "application/json";
      r2Key = quizObjectKey(ctx.actor.workspaceId, newId, 1);
      const publicKey = quizPublicObjectKey(ctx.actor.workspaceId, newId, 1);
      const publicSha256 = await checksum(publicBytes);
      const [putFull, putPublic] = await Promise.all([
        store.putImmutableBlob(ctx.bucket, r2Key, fullBytes, {
          contentType: "application/json; charset=utf-8",
          sha256,
          customMetadata: {
            documentId: newId,
            workspaceId: ctx.actor.workspaceId,
            version: "1",
            kind: "quiz",
            sha256,
          },
        }),
        store.putImmutableBlob(ctx.bucket, publicKey, publicBytes, {
          contentType: "application/json; charset=utf-8",
          sha256: publicSha256,
          customMetadata: {
            documentId: newId,
            workspaceId: ctx.actor.workspaceId,
            version: "1",
            kind: "quiz-public",
            sha256: publicSha256,
          },
        }),
      ]);
      if (putFull.written) writtenKeys.push(r2Key);
      if (putPublic.written) writtenKeys.push(publicKey);
      if (!putFull.written || !putPublic.written) {
        throw new ApiError(
          409,
          "STORAGE_CONFLICT",
          "Object version key already exists.",
        );
      }
      const { extractSearchableQuizText } = await import("./quizzes");
      contentText = extractSearchableQuizText(clonedQuiz);
    } else if (source.kind === "deck") {
      if (!source.r2_key) {
        throw new ApiError(
          500,
          "CONTENT_BLOB_MISSING",
          "Source flashcard deck could not be loaded from storage.",
        );
      }
      const rawJson = await store.getBlobText(ctx.bucket, source.r2_key);
      if (rawJson === null) {
        throw new ApiError(
          500,
          "CONTENT_BLOB_MISSING",
          "Source flashcard deck could not be loaded from storage.",
        );
      }
      const deckObj = JSON.parse(rawJson) as DeckDocumentV1;
      const clonedDeck: DeckDocumentV1 = { ...deckObj, title };
      const fullBytes = new TextEncoder().encode(
        JSON.stringify(clonedDeck, null, 2),
      );
      if (fullBytes.length > MAX_DECK_BYTES) {
        throw new ApiError(
          413,
          "DOCUMENT_TOO_LARGE",
          "Deck JSON exceeds the 2 MiB size limit.",
        );
      }
      sizeBytes = fullBytes.length;
      sha256 = await checksum(fullBytes);
      schemaVersion = DECK_SCHEMA_VERSION;
      questionCount = clonedDeck.cards.length;
      mimeType = "application/json";
      r2Key = deckObjectKey(ctx.actor.workspaceId, newId, 1);
      const putResult = await store.putImmutableBlob(
        ctx.bucket,
        r2Key,
        fullBytes,
        {
          contentType: "application/json; charset=utf-8",
          sha256,
          customMetadata: {
            documentId: newId,
            workspaceId: ctx.actor.workspaceId,
            version: "1",
            kind: "deck",
            sha256,
          },
        },
      );
      if (!putResult.written) {
        throw new ApiError(
          409,
          "STORAGE_CONFLICT",
          "Object version key already exists.",
        );
      }
      writtenKeys.push(r2Key);
      const { extractSearchableDeckText } = await import("./decks");
      contentText = extractSearchableDeckText(clonedDeck);
    } else {
      // kind === "file"
      if (!source.r2_key) {
        throw new ApiError(
          500,
          "CONTENT_BLOB_MISSING",
          "Source file content could not be loaded from storage.",
        );
      }
      const bytes = await store.getBlobBytes(ctx.bucket, source.r2_key);
      if (bytes === null) {
        throw new ApiError(
          500,
          "CONTENT_BLOB_MISSING",
          "Source file content could not be loaded from storage.",
        );
      }
      assertFileWithinLimit(bytes.length, ctx.entitlements);
      sizeBytes = bytes.length;
      sha256 = await checksum(bytes);
      mimeType = source.mime_type ?? "application/octet-stream";
      r2Key = fileObjectKey(ctx.actor.workspaceId, newId, 1);
      const putResult = await store.putImmutableBlob(ctx.bucket, r2Key, bytes, {
        contentType: mimeType,
        sha256,
        customMetadata: {
          documentId: newId,
          workspaceId: ctx.actor.workspaceId,
          version: "1",
          kind: "file",
          sha256,
        },
      });
      if (!putResult.written) {
        throw new ApiError(
          409,
          "STORAGE_CONFLICT",
          "Object version key already exists.",
        );
      }
      writtenKeys.push(r2Key);

      if (source.extracted_text_r2_key) {
        const extractedText = await store.getBlobText(
          ctx.bucket,
          source.extracted_text_r2_key,
        );
        if (extractedText !== null) {
          extractedTextR2Key = extractedTextObjectKey(
            ctx.actor.workspaceId,
            newId,
            1,
          );
          const extractedBytes = new TextEncoder().encode(extractedText);
          const extractedSha256 = await checksum(extractedBytes);
          const putExtracted = await store.putImmutableBlob(
            ctx.bucket,
            extractedTextR2Key,
            extractedBytes,
            {
              contentType: "text/plain; charset=utf-8",
              sha256: extractedSha256,
              customMetadata: {
                documentId: newId,
                workspaceId: ctx.actor.workspaceId,
                version: "1",
                kind: "file-extracted-text",
                sha256: extractedSha256,
              },
            },
          );
          if (putExtracted.written) {
            writtenKeys.push(extractedTextR2Key);
          }
          contentText = extractedText;
        }
      } else {
        const { isPlainTextMime } = await import("./files");
        if (isPlainTextMime(mimeType)) {
          contentText = new TextDecoder("utf-8", {
            fatal: false,
            ignoreBOM: true,
          }).decode(bytes);
        }
      }
    }

    const docRow: store.DocumentRow = {
      id: newId,
      workspace_id: ctx.actor.workspaceId,
      owner_id: ctx.actor.userId,
      kind: source.kind,
      schema_version: schemaVersion,
      title,
      filename: source.filename,
      mime_type: mimeType,
      description: source.description,
      r2_key: r2Key,
      extracted_text_r2_key: extractedTextR2Key,
      html: null,
      size_bytes: sizeBytes,
      content_sha256: sha256,
      version: 1,
      visibility: "private",
      passcode_hash: null,
      expires_at: null,
      folder_id: folderId,
      subject: source.subject,
      tags_json: JSON.stringify(tags),
      question_count: questionCount,
      cloned_from_document_id: source.id,
      clone_count: 0,
      created_at: now,
      updated_at: now,
    };

    const versionRow: store.DocumentVersionRow = {
      id: crypto.randomUUID(),
      document_id: newId,
      version: 1,
      kind: source.kind,
      r2_key: r2Key,
      size_bytes: sizeBytes,
      content_sha256: sha256,
      created_by: ctx.actor.userId,
      change_summary: `Cloned from shared ${source.kind}`,
      created_at: now,
    };

    await store.insertDocumentWithVersion(ctx.db, {
      doc: docRow,
      version: versionRow,
      ftsTags: store.formatTagsForFts(tags),
      contentText,
    });

    if (!isSameWorkspace) {
      await store
        .incrementDocumentCloneCount(ctx.db, source.id)
        .catch(() => undefined);
    }

    return {
      document: toDocumentMetadata(docRow, ctx.contentBaseUrl, ctx.appBaseUrl),
      clonedFromDocumentId: source.id,
    };
  } catch (err) {
    if (writtenKeys.length > 0) {
      await store.deleteBlobs(ctx.bucket, writtenKeys).catch(() => undefined);
    }
    throw err;
  }
}
