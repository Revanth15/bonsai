import {
  ApiError,
  type FolderList,
  type FolderRecord,
  type WorkspaceSummary,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { validateFolderName, validateUuid } from "./validation";

function toWorkspaceSummary(row: store.WorkspaceRow): WorkspaceSummary {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    slug: row.slug,
    planTier: row.plan_tier,
    storageUsedBytes: row.storage_used_bytes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toFolderRecord(row: store.FolderRow): FolderRecord {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    parentId: row.parent_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getWorkspace(
  ctx: CoreContext,
): Promise<WorkspaceSummary> {
  assertPermission(ctx.actor, "workspace:read");
  const row = await store.getWorkspace(ctx.db, ctx.actor.workspaceId);
  if (!row) {
    throw new ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  }
  return toWorkspaceSummary(row);
}

export async function listFolders(ctx: CoreContext): Promise<FolderList> {
  assertPermission(ctx.actor, "documents:read");
  const rows = await store.listFolders(ctx.db, ctx.actor.workspaceId);
  return {
    folders: rows.map(toFolderRecord),
  };
}

export interface CreateFolderInput {
  name: unknown;
  parentId?: unknown;
}

export async function createFolder(
  ctx: CoreContext,
  input: CreateFolderInput,
): Promise<FolderRecord> {
  assertPermission(ctx.actor, "folders:write");
  const name = validateFolderName(input.name);
  let parentId: string | null = null;
  if (input.parentId !== undefined && input.parentId !== null) {
    parentId = validateUuid(input.parentId, "INVALID_FOLDER_ID", "folder ID");
    const exists = await store.folderExists(
      ctx.db,
      ctx.actor.workspaceId,
      parentId,
    );
    if (!exists) {
      throw new ApiError(404, "FOLDER_NOT_FOUND", "Parent folder not found.");
    }
  }

  const now = currentTimestamp(ctx);
  const row: store.FolderRow = {
    id: crypto.randomUUID(),
    workspace_id: ctx.actor.workspaceId,
    parent_id: parentId,
    name,
    created_at: now,
    updated_at: now,
  };
  await store.insertFolder(ctx.db, row);
  return toFolderRecord(row);
}

export interface UpdateFolderInput {
  folderId: string;
  name?: unknown;
  parentId?: unknown;
  hasParentId?: boolean;
}

export async function updateFolder(
  ctx: CoreContext,
  input: UpdateFolderInput,
): Promise<FolderRecord> {
  assertPermission(ctx.actor, "folders:write");
  const folderId = validateUuid(
    input.folderId,
    "INVALID_FOLDER_ID",
    "folder ID",
  );
  const name =
    input.name !== undefined ? validateFolderName(input.name) : undefined;
  let parentId: string | null | undefined = undefined;

  if (input.hasParentId) {
    if (input.parentId === null) {
      parentId = null;
    } else {
      const candidate = validateUuid(
        input.parentId,
        "INVALID_FOLDER_ID",
        "folder ID",
      );
      if (candidate === folderId) {
        throw new ApiError(
          400,
          "INVALID_FOLDER_PARENT",
          "A folder cannot be its own parent.",
        );
      }
      // Verify candidate exists in workspace and does not create a cycle.
      const folders = await store.listFolders(ctx.db, ctx.actor.workspaceId);
      const byId = new Map(folders.map((f) => [f.id, f]));
      if (!byId.has(candidate)) {
        throw new ApiError(404, "FOLDER_NOT_FOUND", "Parent folder not found.");
      }
      let cursor: string | null = candidate;
      const visited = new Set<string>();
      while (cursor) {
        if (cursor === folderId) {
          throw new ApiError(
            400,
            "FOLDER_CYCLE",
            "Cannot move a folder inside one of its own descendants.",
          );
        }
        if (visited.has(cursor)) break;
        visited.add(cursor);
        cursor = byId.get(cursor)?.parent_id ?? null;
      }
      parentId = candidate;
    }
  }

  if (name === undefined && !input.hasParentId) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Provide name or parentId to update a folder.",
    );
  }

  const updated = await store.updateFolder(
    ctx.db,
    ctx.actor.workspaceId,
    folderId,
    {
      name,
      parentId,
      hasParentId: input.hasParentId,
    },
    currentTimestamp(ctx),
  );
  if (!updated) {
    throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder not found.");
  }
  return toFolderRecord(updated);
}

export async function deleteFolder(
  ctx: CoreContext,
  folderIdInput: string,
): Promise<void> {
  assertPermission(ctx.actor, "folders:write");
  const folderId = validateUuid(
    folderIdInput,
    "INVALID_FOLDER_ID",
    "folder ID",
  );
  const deleted = await store.deleteFolder(
    ctx.db,
    ctx.actor.workspaceId,
    folderId,
  );
  if (!deleted) {
    throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder not found.");
  }
}
