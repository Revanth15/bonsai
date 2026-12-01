import type { WorkspaceRole } from "../../contracts/src/index";
import type { D1Queryable } from "./session";
import type { WorkspaceRow } from "./workspaces";

export interface WorkspaceMemberRow {
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  joined_at: string;
}

export interface UserWorkspaceRow extends WorkspaceRow {
  role: WorkspaceRole;
  joined_at: string;
}

export async function insertWorkspaceMember(
  db: D1Queryable,
  row: WorkspaceMemberRow,
): Promise<void> {
  await db
    .prepare(
      "INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)",
    )
    .bind(row.workspace_id, row.user_id, row.role, row.joined_at)
    .run();
}

export function getWorkspaceMember(
  db: D1Queryable,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceMemberRow | null> {
  return db
    .prepare(
      "SELECT workspace_id, user_id, role, joined_at FROM workspace_members WHERE workspace_id = ? AND user_id = ?",
    )
    .bind(workspaceId, userId)
    .first<WorkspaceMemberRow>();
}

export async function listUserWorkspaces(
  db: D1Queryable,
  userId: string,
): Promise<UserWorkspaceRow[]> {
  return (
    await db
      .prepare(
        `SELECT w.id, w.type, w.name, w.slug, w.plan_tier, w.storage_used_bytes, w.created_at, w.updated_at,
                m.role, m.joined_at
         FROM workspace_members m
         JOIN workspaces w ON w.id = m.workspace_id
         WHERE m.user_id = ?
         ORDER BY CASE WHEN w.type = 'personal' THEN 0 ELSE 1 END ASC, m.joined_at ASC, w.id ASC`,
      )
      .bind(userId)
      .all<UserWorkspaceRow>()
  ).results;
}

export function getPersonalWorkspaceForUser(
  db: D1Queryable,
  userId: string,
): Promise<UserWorkspaceRow | null> {
  return db
    .prepare(
      `SELECT w.id, w.type, w.name, w.slug, w.plan_tier, w.storage_used_bytes, w.created_at, w.updated_at,
              m.role, m.joined_at
       FROM workspace_members m
       JOIN workspaces w ON w.id = m.workspace_id
       WHERE m.user_id = ? AND w.type = 'personal'
       ORDER BY m.joined_at ASC
       LIMIT 1`,
    )
    .bind(userId)
    .first<UserWorkspaceRow>();
}

export async function deleteWorkspaceMember(
  db: D1Queryable,
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      "DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ? RETURNING workspace_id",
    )
    .bind(workspaceId, userId)
    .first<{ workspace_id: string }>();
  return Boolean(row);
}
