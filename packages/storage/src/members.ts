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

export interface SessionWithUserRow {
  session_id: string;
  expires_at: string | number;
  updated_at: string | number;
  user_id: string;
  email: string;
  name: string;
  image: string | null;
  email_verified: number | boolean;
}

/**
 * Loads the Better Auth session + user + workspace memberships in a single D1
 * batch round trip (eliminating Better Auth/Kysely per-request startup overhead
 * while preserving instant DB-backed session revocation).
 */
export async function getSessionUserAndWorkspacesByToken(
  db: D1Queryable,
  token: string,
): Promise<{
  session: SessionWithUserRow | null;
  workspaces: UserWorkspaceRow[];
}> {
  const [sessionResult, workspacesResult] = await db.batch([
    db
      .prepare(
        `SELECT s.id AS session_id, s.expiresAt AS expires_at, s.updatedAt AS updated_at,
                u.id AS user_id, u.email, u.name, u.image, u.emailVerified AS email_verified
         FROM session s
         JOIN user u ON u.id = s.userId
         WHERE s.token = ?
         LIMIT 1`,
      )
      .bind(token),
    db
      .prepare(
        `SELECT w.id, w.type, w.name, w.slug, w.plan_tier, w.storage_used_bytes, w.created_at, w.updated_at,
                m.role, m.joined_at
         FROM workspace_members m
         JOIN workspaces w ON w.id = m.workspace_id
         WHERE m.user_id = (SELECT userId FROM session WHERE token = ? LIMIT 1)
         ORDER BY CASE WHEN w.type = 'personal' THEN 0 ELSE 1 END ASC, m.joined_at ASC, w.id ASC`,
      )
      .bind(token),
  ]);

  const sessionRows = (sessionResult.results ?? []) as SessionWithUserRow[];
  const workspaceRows = (workspacesResult.results ?? []) as UserWorkspaceRow[];
  return {
    session: sessionRows[0] ?? null,
    workspaces: workspaceRows,
  };
}

export async function touchSessionExpiry(
  db: D1Queryable,
  sessionId: string,
  expiresAtIso: string,
  updatedAtIso: string,
): Promise<void> {
  await db
    .prepare("UPDATE session SET expiresAt = ?, updatedAt = ? WHERE id = ?")
    .bind(expiresAtIso, updatedAtIso, sessionId)
    .run();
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
