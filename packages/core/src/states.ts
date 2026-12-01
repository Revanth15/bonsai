import {
  ApiError,
  STATE_TOKEN,
  viewUrl,
  type ClaimStateResponse,
  type DocumentStateList,
  type DocumentStateRecord,
  type DocumentStateSummary,
  type ViewerTokenClaims,
} from "../../contracts/src/index";
import {
  checkStateData,
  generateStateToken,
  hashText,
} from "../../contracts/src/http";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import {
  assertCloudSyncWithinQuota,
  resolveWorkspaceEntitlements,
  type WorkspaceEntitlements,
} from "./entitlements";
import { validatePositiveVersion, validateUuid } from "./validation";

function toStateSummary(
  row: store.DocumentStateSummaryRow,
  contentBaseUrl: string,
): DocumentStateSummary {
  const baseUrl = viewUrl(contentBaseUrl, row.document_id);
  return {
    id: row.id,
    documentId: row.document_id,
    mode: row.owner_id ? "account" : "link",
    sizeBytes: row.size_bytes,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    viewUrl: row.owner_id ? baseUrl : `${baseUrl}#sid=${row.id}`,
  };
}

export function toDocumentStateRecord(
  row: store.DocumentStateRow,
): DocumentStateRecord {
  let parsedData: unknown = null;
  try {
    parsedData = JSON.parse(row.data);
  } catch {
    parsedData = null;
  }
  return {
    id: row.id,
    documentId: row.document_id,
    mode: row.owner_id ? "account" : "link",
    data: parsedData,
    sizeBytes: row.size_bytes,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function missedStateMutation(
  ctx: CoreContext,
  documentId: string,
  access: store.StateAccess,
  notFoundMessage = "State not found.",
  conflictMessage = "State changed. Reload the latest version before retrying.",
): Promise<never> {
  if (!(await store.documentStateExists(ctx.db, documentId, access))) {
    throw new ApiError(404, "NOT_FOUND", notFoundMessage);
  }
  throw new ApiError(412, "VERSION_CONFLICT", conflictMessage);
}

async function assertDocumentAccessibleForContentState(
  ctx: CoreContext,
  documentId: string,
  viewerClaims: ViewerTokenClaims | null,
): Promise<store.DocumentContentPointerRow> {
  const doc = await store.getDocumentContentPointer(ctx.db, documentId);
  if (!doc) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (doc.expires_at && Date.parse(doc.expires_at) <= Date.now()) {
    throw new ApiError(
      410,
      "DOCUMENT_EXPIRED",
      "This document link has expired.",
    );
  }
  if (doc.visibility !== "unlisted") {
    if (
      !viewerClaims ||
      viewerClaims.docId !== doc.id ||
      viewerClaims.workspaceId !== doc.workspace_id
    ) {
      throw new ApiError(404, "NOT_FOUND", "Document not found.");
    }
  }
  return doc;
}

export async function listDocumentStates(
  ctx: CoreContext,
  documentIdInput: string,
): Promise<DocumentStateList> {
  assertPermission(ctx.actor, "states:read");
  const documentId = validateUuid(documentIdInput);
  if (
    !(await store.documentExists(ctx.db, documentId, ctx.actor.workspaceId))
  ) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  const rows = await store.listDocumentStates(ctx.db, documentId, {
    ownerId: ctx.actor.userId,
  });
  return {
    states: rows.map((row) => toStateSummary(row, ctx.contentBaseUrl)),
  };
}

export async function deleteDocumentStateById(
  ctx: CoreContext,
  documentIdInput: string,
  stateIdInput: string,
  expectedVersionInput: number,
): Promise<void> {
  assertPermission(ctx.actor, "states:delete");
  const documentId = validateUuid(documentIdInput);
  const stateId = validateUuid(stateIdInput, "INVALID_STATE_ID", "state ID");
  const version = validatePositiveVersion(expectedVersionInput);

  if (
    !(await store.documentExists(ctx.db, documentId, ctx.actor.workspaceId))
  ) {
    throw new ApiError(404, "NOT_FOUND", "Cloud state not found.");
  }

  const deleted = await store.deleteDocumentStateByIdForActor(
    ctx.db,
    documentId,
    stateId,
    version,
    ctx.actor.userId,
  );
  if (!deleted) {
    const exists = await store.documentStateExistsForActor(
      ctx.db,
      documentId,
      stateId,
      ctx.actor.userId,
    );
    if (!exists) {
      throw new ApiError(404, "NOT_FOUND", "Cloud state not found.");
    }
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Cloud state changed. Refresh its current version before retrying.",
    );
  }
}

async function resolveDocumentWorkspaceEntitlements(
  ctx: CoreContext,
  workspaceId: string,
): Promise<WorkspaceEntitlements> {
  const { entitlements } = await resolveWorkspaceEntitlements({
    db: ctx.db,
    workspaceId,
    enforceQuotas: ctx.entitlements.enforceQuotas,
    waitUntil: ctx.waitUntil,
  });
  return entitlements;
}

export async function createPublicDocumentState(
  ctx: CoreContext,
  documentIdInput: string,
  dataValue: unknown,
  options: {
    viewerClaims?: ViewerTokenClaims | null;
    enforceVisibility?: boolean;
  } = {},
): Promise<{ row: store.DocumentStateRow; token?: string }> {
  const documentId = validateUuid(documentIdInput);
  const viewerClaims = options.viewerClaims ?? null;

  if (viewerClaims) {
    if (viewerClaims.docId !== documentId) {
      throw new ApiError(
        403,
        "VIEWER_TOKEN_SCOPE_MISMATCH",
        "Viewer token is not scoped to this document.",
      );
    }
    if (!viewerClaims.canWriteState) {
      throw new ApiError(
        403,
        "STATE_READ_ONLY",
        "Viewer token does not permit state writes.",
      );
    }
    const doc = await assertDocumentAccessibleForContentState(
      ctx,
      documentId,
      viewerClaims,
    );
    const wsEntitlements = await resolveDocumentWorkspaceEntitlements(
      ctx,
      doc.workspace_id,
    );
    const { serialized, sizeBytes } = checkStateData(
      dataValue,
      wsEntitlements.maxStateBytes,
    );

    const existing = await store.getDocumentState(ctx.db, documentId, {
      kind: "owner",
      ownerId: viewerClaims.sub,
    });
    if (existing) {
      throw new ApiError(
        409,
        "STATE_ALREADY_EXISTS",
        "Account cloud state already exists for this document. Use PUT with If-Match to update it.",
      );
    }

    if (
      wsEntitlements.enforceQuotas &&
      wsEntitlements.maxCloudSyncedDocs !== null
    ) {
      const alreadySynced = await store.documentHasAnyCloudState(
        ctx.db,
        documentId,
      );
      if (!alreadySynced) {
        const syncedDocCount = await store.countWorkspaceCloudSyncedDocuments(
          ctx.db,
          doc.workspace_id,
        );
        assertCloudSyncWithinQuota(syncedDocCount, wsEntitlements);
      }
    }

    const now = currentTimestamp(ctx);
    const row: store.DocumentStateRow = {
      id: crypto.randomUUID(),
      document_id: documentId,
      owner_id: viewerClaims.sub,
      token_hash: null,
      data: serialized,
      size_bytes: sizeBytes,
      version: 1,
      created_at: now,
      updated_at: now,
    };
    await store.insertDocumentState(ctx.db, row);
    return { row };
  }

  let doc: store.DocumentContentPointerRow | null = null;
  if (options.enforceVisibility ?? true) {
    doc = await assertDocumentAccessibleForContentState(ctx, documentId, null);
  } else {
    doc = await store.getDocumentContentPointer(ctx.db, documentId);
    if (!doc) {
      throw new ApiError(404, "NOT_FOUND", "Document not found.");
    }
  }

  const wsEntitlements = await resolveDocumentWorkspaceEntitlements(
    ctx,
    doc.workspace_id,
  );
  const { serialized, sizeBytes } = checkStateData(
    dataValue,
    wsEntitlements.maxStateBytes,
  );

  if (
    wsEntitlements.enforceQuotas &&
    wsEntitlements.maxCloudSyncedDocs !== null
  ) {
    const alreadySynced = await store.documentHasAnyCloudState(
      ctx.db,
      documentId,
    );
    if (!alreadySynced) {
      const syncedDocCount = await store.countWorkspaceCloudSyncedDocuments(
        ctx.db,
        doc.workspace_id,
      );
      assertCloudSyncWithinQuota(syncedDocCount, wsEntitlements);
    }
  }

  const token = generateStateToken();
  const tokenHash = await hashText(token);
  const now = currentTimestamp(ctx);
  const row: store.DocumentStateRow = {
    id: crypto.randomUUID(),
    document_id: documentId,
    owner_id: ctx.actor.userId,
    token_hash: tokenHash,
    data: serialized,
    size_bytes: sizeBytes,
    version: 1,
    created_at: now,
    updated_at: now,
  };
  await store.insertDocumentState(ctx.db, row);
  return { row, token };
}

export async function getPublicDocumentState(
  ctx: CoreContext,
  documentIdInput: string,
  access: store.StateAccess,
  options: {
    viewerClaims?: ViewerTokenClaims | null;
    enforceVisibility?: boolean;
  } = {},
): Promise<store.DocumentStateRow> {
  const documentId = validateUuid(documentIdInput);
  if (options.enforceVisibility ?? true) {
    await assertDocumentAccessibleForContentState(
      ctx,
      documentId,
      options.viewerClaims ?? null,
    );
  }
  const row = await store.getDocumentState(ctx.db, documentId, access);
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "State not found.");
  }
  return row;
}

export async function updatePublicDocumentState(
  ctx: CoreContext,
  documentIdInput: string,
  access: store.StateAccess,
  expectedVersionInput: number,
  dataValue: unknown,
  options: {
    viewerClaims?: ViewerTokenClaims | null;
    enforceVisibility?: boolean;
  } = {},
): Promise<store.DocumentStateRow> {
  const documentId = validateUuid(documentIdInput);
  const version = validatePositiveVersion(expectedVersionInput);
  const viewerClaims = options.viewerClaims ?? null;
  if (viewerClaims && !viewerClaims.canWriteState) {
    throw new ApiError(
      403,
      "STATE_READ_ONLY",
      "Viewer token does not permit state writes.",
    );
  }
  let doc: store.DocumentContentPointerRow | null = null;
  if (options.enforceVisibility ?? true) {
    doc = await assertDocumentAccessibleForContentState(
      ctx,
      documentId,
      viewerClaims,
    );
  } else {
    doc = await store.getDocumentContentPointer(ctx.db, documentId);
  }
  const maxStateBytes = doc
    ? (await resolveDocumentWorkspaceEntitlements(ctx, doc.workspace_id))
        .maxStateBytes
    : ctx.entitlements.maxStateBytes;
  const { serialized, sizeBytes } = checkStateData(dataValue, maxStateBytes);
  const row = await store.updateDocumentState(
    ctx.db,
    documentId,
    access,
    version,
    serialized,
    sizeBytes,
  );
  if (!row) {
    return missedStateMutation(ctx, documentId, access);
  }
  return row;
}

export async function deletePublicDocumentState(
  ctx: CoreContext,
  documentIdInput: string,
  access: store.StateAccess,
  expectedVersionInput: number,
  options: {
    viewerClaims?: ViewerTokenClaims | null;
    enforceVisibility?: boolean;
  } = {},
): Promise<void> {
  const documentId = validateUuid(documentIdInput);
  const version = validatePositiveVersion(expectedVersionInput);
  const viewerClaims = options.viewerClaims ?? null;
  if (viewerClaims && !viewerClaims.canWriteState) {
    throw new ApiError(
      403,
      "STATE_READ_ONLY",
      "Viewer token does not permit state writes.",
    );
  }
  if (options.enforceVisibility ?? true) {
    await assertDocumentAccessibleForContentState(ctx, documentId, viewerClaims);
  }
  const deleted = await store.deleteDocumentState(
    ctx.db,
    documentId,
    access,
    version,
  );
  if (!deleted) {
    return missedStateMutation(ctx, documentId, access);
  }
}

export async function claimDocumentStateForOwner(
  ctx: CoreContext,
  documentIdInput: string,
  tokenHash: string,
  ownerId: string,
  revokeLinkToken = false,
): Promise<store.DocumentStateRow | null> {
  const documentId = validateUuid(documentIdInput);
  return store.claimDocumentState(
    ctx.db,
    documentId,
    tokenHash,
    ownerId,
    revokeLinkToken,
  );
}

export interface ClaimLegacyStateInput {
  documentId: string;
  token: unknown;
  revokeLinkToken?: unknown;
  overwrite?: unknown;
}

/**
 * Claims an anonymous `#s=<token>` cloud state into the signed-in user's account.
 * Works for documents in the user's workspace as well as unlisted documents.
 */
export async function claimLegacyDocumentState(
  ctx: CoreContext,
  input: ClaimLegacyStateInput,
): Promise<ClaimStateResponse> {
  assertPermission(ctx.actor, "states:write");
  if (!ctx.actor.userId) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Sign in to claim cloud state into your account.",
    );
  }
  const documentId = validateUuid(input.documentId);
  if (typeof input.token !== "string" || !STATE_TOKEN.test(input.token.trim())) {
    throw new ApiError(
      400,
      "INVALID_STATE_TOKEN",
      "Provide a valid legacy state token from a #s= link.",
    );
  }
  const token = input.token.trim();
  const revokeLinkToken =
    input.revokeLinkToken === undefined ? true : Boolean(input.revokeLinkToken);
  const overwrite = Boolean(input.overwrite);

  const doc = await store.getDocumentContentPointer(ctx.db, documentId);
  if (!doc) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (
    doc.workspace_id !== ctx.actor.workspaceId &&
    doc.visibility !== "unlisted"
  ) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }

  const tokenHash = await hashText(token);
  const legacyRow = await store.getDocumentState(ctx.db, documentId, {
    kind: "token",
    tokenHash,
  });
  if (!legacyRow) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      "Legacy cloud state not found for that token.",
    );
  }
  if (legacyRow.owner_id !== null) {
    if (legacyRow.owner_id === ctx.actor.userId) {
      return { claimed: true, state: toDocumentStateRecord(legacyRow) };
    }
    throw new ApiError(
      409,
      "STATE_ALREADY_CLAIMED",
      "This cloud state has already been claimed by another account.",
    );
  }

  const existingOwnerState = await store.getDocumentState(ctx.db, documentId, {
    kind: "owner",
    ownerId: ctx.actor.userId,
  });
  if (existingOwnerState) {
    if (!overwrite) {
      throw new ApiError(
        409,
        "ACCOUNT_STATE_EXISTS",
        "Your account already has saved cloud state for this document. Pass overwrite: true to replace it.",
      );
    }
    const updated = await store.overwriteOwnerStateFromLink(
      ctx.db,
      documentId,
      ctx.actor.userId,
      legacyRow.data,
      legacyRow.size_bytes,
      legacyRow.id,
      revokeLinkToken,
      currentTimestamp(ctx),
    );
    if (!updated) {
      throw new ApiError(
        409,
        "STATE_CLAIM_CONFLICT",
        "Unable to claim cloud state. Please retry.",
      );
    }
    return { claimed: true, state: toDocumentStateRecord(updated) };
  }

  const claimed = await store.claimDocumentState(
    ctx.db,
    documentId,
    tokenHash,
    ctx.actor.userId,
    revokeLinkToken,
  );
  if (!claimed) {
    throw new ApiError(
      409,
      "STATE_CLAIM_CONFLICT",
      "Cloud state could not be claimed. It may have already been claimed.",
    );
  }
  return { claimed: true, state: toDocumentStateRecord(claimed) };
}
