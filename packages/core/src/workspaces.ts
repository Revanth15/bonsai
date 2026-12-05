import {
  ApiError,
  type FolderList,
  type FolderRecord,
  type WorkspaceMembershipSummary,
  type WorkspaceSummary,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { validateFolderName, validateUuid } from "./validation";

export function toWorkspaceSummary(row: store.WorkspaceRow): WorkspaceSummary {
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

export function toWorkspaceMembershipSummary(
  row: store.UserWorkspaceRow,
): WorkspaceMembershipSummary {
  return {
    ...toWorkspaceSummary(row),
    role: row.role,
  };
}

function normalizeWorkspaceName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "Personal Library";
  const label = `${trimmed}'s Library`;
  return label.length <= 120 ? label : `${trimmed.slice(0, 108)}…'s Library`;
}

/**
 * Idempotently provisions a personal workspace + owner membership for a user.
 * Safe to invoke from Better Auth's user.create.after hook and lazily on login.
 */
export async function ensurePersonalWorkspaceForUser(
  db: store.D1Queryable,
  user: { id: string; name?: string | null; email?: string | null },
  now = new Date().toISOString(),
): Promise<store.UserWorkspaceRow> {
  const existing = await store.getPersonalWorkspaceForUser(db, user.id);
  if (existing) return existing;

  const workspaceId = `ws_${crypto.randomUUID()}`;
  const displayName = normalizeWorkspaceName(user.name || user.email?.split("@")[0]);
  const workspaceRow: store.WorkspaceRow = {
    id: workspaceId,
    type: "personal",
    name: displayName,
    slug: null,
    plan_tier: "free",
    storage_used_bytes: 0,
    created_at: now,
    updated_at: now,
  };
  await store.ensureWorkspace(db, workspaceRow);
  await store.insertWorkspaceMember(db, {
    workspace_id: workspaceId,
    user_id: user.id,
    role: "owner",
    joined_at: now,
  });

  // Re-read in case of concurrent creation so we always return one canonical personal workspace.
  return (
    (await store.getPersonalWorkspaceForUser(db, user.id)) ?? {
      ...workspaceRow,
      role: "owner",
      joined_at: now,
    }
  );
}

export async function listMyWorkspaces(
  ctx: CoreContext,
): Promise<{ workspaces: WorkspaceMembershipSummary[] }> {
  if (!ctx.actor.userId) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in to list workspaces.");
  }
  const rows = await store.listUserWorkspaces(ctx.db, ctx.actor.userId);
  return {
    workspaces: rows.map(toWorkspaceMembershipSummary),
  };
}

export async function createOrganizationWorkspace(
  ctx: CoreContext,
  input: { name: unknown; slug?: unknown },
): Promise<WorkspaceMembershipSummary> {
  if (!ctx.actor.userId || ctx.actor.authMethod !== "session") {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Organization workspaces can only be created from a signed-in session.",
    );
  }
  if (typeof input.name !== "string") {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Workspace name must be a string.",
    );
  }
  const name = input.name.trim();
  if (
    name.length < 1 ||
    name.length > 120 ||
    !name.isWellFormed() ||
    /[\u0000-\u001f\u007f]/.test(name)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Workspace name must be 1–120 valid characters.",
    );
  }
  let slug: string | null = null;
  if (input.slug !== undefined && input.slug !== null && input.slug !== "") {
    if (typeof input.slug !== "string") {
      throw new ApiError(400, "INVALID_FIELD", "slug must be a string.");
    }
    const cleaned = input.slug.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(cleaned)) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "slug must be 3–64 lowercase letters, digits, or hyphens.",
      );
    }
    slug = cleaned;
  }

  const now = currentTimestamp(ctx);
  const workspaceId = `ws_${crypto.randomUUID()}`;
  const row: store.WorkspaceRow = {
    id: workspaceId,
    type: "organization",
    name,
    slug,
    plan_tier: "free",
    storage_used_bytes: 0,
    created_at: now,
    updated_at: now,
  };
  try {
    await store.ensureWorkspace(dbOrThrow(ctx), row);
    const created = await store.getWorkspace(ctx.db, workspaceId);
    if (!created) {
      throw new ApiError(
        409,
        "SLUG_CONFLICT",
        "A workspace with that slug already exists.",
      );
    }
    await store.insertWorkspaceMember(ctx.db, {
      workspace_id: workspaceId,
      user_id: ctx.actor.userId,
      role: "owner",
      joined_at: now,
    });
    return {
      ...toWorkspaceSummary(created),
      role: "owner",
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      409,
      "SLUG_CONFLICT",
      "A workspace with that slug already exists.",
    );
  }
}

function dbOrThrow(ctx: CoreContext): store.D1Queryable {
  return ctx.db;
}

function toFolderRecord(row: store.FolderRow): FolderRecord {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    parentId: row.parent_id,
    name: row.name,
    icon: row.icon ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validateFolderIcon(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") {
    throw new ApiError(
      400,
      "INVALID_FOLDER_ICON",
      "Folder icon must be a string or null.",
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 32) {
    throw new ApiError(
      400,
      "INVALID_FOLDER_ICON",
      "Folder icon must be at most 32 characters.",
    );
  }
  return trimmed;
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
  icon?: unknown;
}

export async function createFolder(
  ctx: CoreContext,
  input: CreateFolderInput,
): Promise<FolderRecord> {
  assertPermission(ctx.actor, "folders:write");
  const name = validateFolderName(input.name);
  const icon = validateFolderIcon(input.icon);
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
    icon,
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
  icon?: unknown;
  hasIcon?: boolean;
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
  const icon = input.hasIcon ? validateFolderIcon(input.icon) : undefined;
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

  if (name === undefined && !input.hasParentId && !input.hasIcon) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Provide name, icon, or parentId to update a folder.",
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
      icon,
      hasIcon: input.hasIcon,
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
