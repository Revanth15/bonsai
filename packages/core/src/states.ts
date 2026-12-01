import {
  ApiError,
  viewUrl,
  type DocumentStateList,
  type DocumentStateSummary,
} from "../../contracts/src/index";
import {
  checkStateData,
  generateStateToken,
  hashText,
} from "../../contracts/src/http";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { validatePositiveVersion, validateUuid } from "./validation";

function toStateSummary(
  row: store.DocumentStateSummaryRow,
  contentBaseUrl: string,
): DocumentStateSummary {
  return {
    id: row.id,
    documentId: row.document_id,
    mode: row.owner_id ? "account" : "link",
    sizeBytes: row.size_bytes,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    viewUrl: `${viewUrl(contentBaseUrl, row.document_id)}#sid=${row.id}`,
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
  const rows = await store.listDocumentStates(ctx.db, documentId);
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

  const access: store.StateAccess = { kind: "id", id: stateId };
  const deleted = await store.deleteDocumentState(
    ctx.db,
    documentId,
    access,
    version,
  );
  if (!deleted) {
    return missedStateMutation(
      ctx,
      documentId,
      access,
      "Cloud state not found.",
      "Cloud state changed. Refresh its current version before retrying.",
    );
  }
}

export async function createPublicDocumentState(
  ctx: CoreContext,
  documentIdInput: string,
  dataValue: unknown,
): Promise<{ row: store.DocumentStateRow; token: string }> {
  const documentId = validateUuid(documentIdInput);
  const { serialized, sizeBytes } = checkStateData(
    dataValue,
    ctx.entitlements.maxStateBytes,
  );
  if (!(await store.documentExists(ctx.db, documentId))) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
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
): Promise<store.DocumentStateRow> {
  const documentId = validateUuid(documentIdInput);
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
): Promise<store.DocumentStateRow> {
  const documentId = validateUuid(documentIdInput);
  const version = validatePositiveVersion(expectedVersionInput);
  const { serialized, sizeBytes } = checkStateData(
    dataValue,
    ctx.entitlements.maxStateBytes,
  );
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
): Promise<void> {
  const documentId = validateUuid(documentIdInput);
  const version = validatePositiveVersion(expectedVersionInput);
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
