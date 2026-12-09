import type { PlanTier, WorkspaceType } from "../../contracts/src/index";
import { collectAttemptAttachmentsStorage } from "./attempts";
import type { D1Queryable } from "./session";

export interface WorkspaceRow {
  id: string;
  type: WorkspaceType;
  name: string;
  slug: string | null;
  plan_tier: PlanTier;
  storage_used_bytes: number;
  created_at: string;
  updated_at: string;
}

export interface FolderRow {
  id: string;
  workspace_id: string;
  parent_id: string | null;
  name: string;
  icon: string | null;
  created_at: string;
  updated_at: string;
}

const workspaceColumns =
  "id,type,name,slug,plan_tier,storage_used_bytes,created_at,updated_at";
const folderColumns =
  "id,workspace_id,parent_id,name,icon,created_at,updated_at";

export function getWorkspace(db: D1Queryable, id: string) {
  return db
    .prepare(`SELECT ${workspaceColumns} FROM workspaces WHERE id=?`)
    .bind(id)
    .first<WorkspaceRow>();
}

export async function ensureWorkspace(db: D1Queryable, row: WorkspaceRow) {
  await db
    .prepare(
      "INSERT OR IGNORE INTO workspaces (id,type,name,slug,plan_tier,storage_used_bytes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
    )
    .bind(
      row.id,
      row.type,
      row.name,
      row.slug,
      row.plan_tier,
      row.storage_used_bytes,
      row.created_at,
      row.updated_at,
    )
    .run();
}

export async function adjustWorkspaceStorageBytes(
  db: D1Queryable,
  workspaceId: string,
  deltaBytes: number,
  now: string,
) {
  await db
    .prepare(
      "UPDATE workspaces SET storage_used_bytes = MAX(0, storage_used_bytes + ?), updated_at = ? WHERE id = ?",
    )
    .bind(deltaBytes, now, workspaceId)
    .run();
}

export async function recalculateWorkspaceStorageBytes(
  db: D1Queryable,
  workspaceId: string,
  now: string,
) {
  const attemptRows = (
    await db
      .prepare(
        "SELECT attachments_json FROM quiz_attempts WHERE workspace_id = ? AND attachments_json != '{}'",
      )
      .bind(workspaceId)
      .all<{ attachments_json: string }>()
  ).results;
  let attachmentBytes = 0;
  for (const row of attemptRows) {
    attachmentBytes += collectAttemptAttachmentsStorage(
      row.attachments_json,
    ).totalBytes;
  }

  await db
    .prepare(
      `UPDATE workspaces
       SET storage_used_bytes = COALESCE(
         (SELECT SUM(v.size_bytes) FROM document_versions v JOIN documents d ON d.id = v.document_id WHERE d.workspace_id = ?),
         0
       ) + COALESCE(
         (SELECT SUM(size_bytes) FROM documents WHERE workspace_id = ? AND r2_key IS NULL),
         0
       ) + ?,
       updated_at = ?
       WHERE id = ?`,
    )
    .bind(workspaceId, workspaceId, attachmentBytes, now, workspaceId)
    .run();
}

export async function listFolders(db: D1Queryable, workspaceId: string) {
  return (
    await db
      .prepare(
        `SELECT ${folderColumns} FROM folders WHERE workspace_id=? ORDER BY name COLLATE NOCASE ASC, id ASC`,
      )
      .bind(workspaceId)
      .all<FolderRow>()
  ).results;
}

export function getFolder(
  db: D1Queryable,
  workspaceId: string,
  folderId: string,
) {
  return db
    .prepare(
      `SELECT ${folderColumns} FROM folders WHERE id=? AND workspace_id=?`,
    )
    .bind(folderId, workspaceId)
    .first<FolderRow>();
}

export async function folderExists(
  db: D1Queryable,
  workspaceId: string,
  folderId: string,
) {
  return Boolean(
    await db
      .prepare("SELECT 1 AS ok FROM folders WHERE id=? AND workspace_id=?")
      .bind(folderId, workspaceId)
      .first<{ ok: number }>(),
  );
}

export async function insertFolder(db: D1Queryable, row: FolderRow) {
  await db
    .prepare(
      "INSERT INTO folders (id,workspace_id,parent_id,name,icon,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
    )
    .bind(
      row.id,
      row.workspace_id,
      row.parent_id,
      row.name,
      row.icon,
      row.created_at,
      row.updated_at,
    )
    .run();
}

export function updateFolder(
  db: D1Queryable,
  workspaceId: string,
  folderId: string,
  updates: {
    name?: string;
    parentId?: string | null;
    hasParentId?: boolean;
    icon?: string | null;
    hasIcon?: boolean;
  },
  now: string,
) {
  return db
    .prepare(
      `UPDATE folders
       SET name = COALESCE(?, name),
           parent_id = CASE WHEN ? THEN ? ELSE parent_id END,
           icon = CASE WHEN ? THEN ? ELSE icon END,
           updated_at = ?
       WHERE id = ? AND workspace_id = ?
       RETURNING ${folderColumns}`,
    )
    .bind(
      updates.name ?? null,
      updates.hasParentId ? 1 : 0,
      updates.parentId ?? null,
      updates.hasIcon ? 1 : 0,
      updates.icon ?? null,
      now,
      folderId,
      workspaceId,
    )
    .first<FolderRow>();
}

export function deleteFolder(
  db: D1Queryable,
  workspaceId: string,
  folderId: string,
) {
  return db
    .prepare("DELETE FROM folders WHERE id=? AND workspace_id=? RETURNING id")
    .bind(folderId, workspaceId)
    .first<{ id: string }>();
}

export async function reparentAndDeleteFolder(
  db: D1Queryable,
  workspaceId: string,
  folderId: string,
  parentId: string | null,
  now: string,
): Promise<{ id: string } | null> {
  const existing = await getFolder(db, workspaceId, folderId);
  if (!existing) return null;

  await db.batch([
    db
      .prepare(
        "UPDATE folders SET parent_id = ?, updated_at = ? WHERE workspace_id = ? AND parent_id = ?",
      )
      .bind(parentId, now, workspaceId, folderId),
    db
      .prepare(
        "UPDATE documents SET folder_id = ?, updated_at = ? WHERE workspace_id = ? AND folder_id = ?",
      )
      .bind(parentId, now, workspaceId, folderId),
    db
      .prepare("DELETE FROM folders WHERE id = ? AND workspace_id = ?")
      .bind(folderId, workspaceId),
  ]);

  return { id: folderId };
}

export async function countDocumentsByFolder(
  db: D1Queryable,
  workspaceId: string,
): Promise<Map<string | null, number>> {
  const rows = (
    await db
      .prepare(
        "SELECT folder_id, COUNT(*) AS count FROM documents WHERE workspace_id = ? GROUP BY folder_id",
      )
      .bind(workspaceId)
      .all<{ folder_id: string | null; count: number }>()
  ).results;
  const counts = new Map<string | null, number>();
  for (const row of rows) {
    counts.set(row.folder_id, row.count);
  }
  return counts;
}
