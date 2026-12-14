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
  has_password: number | boolean;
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
                u.id AS user_id, u.email, u.name, u.image, u.emailVerified AS email_verified,
                EXISTS (
                  SELECT 1 FROM account a
                  WHERE a.userId = u.id
                    AND a.providerId = 'credential'
                    AND a.password IS NOT NULL
                    AND length(a.password) > 0
                ) AS has_password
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

export interface UserAccountRow {
  id: string;
  email: string;
  name: string;
  image: string | null;
  email_verified: number | boolean;
  has_password: number | boolean;
}

export function getUserById(
  db: D1Queryable,
  userId: string,
): Promise<UserAccountRow | null> {
  return db
    .prepare(
      `SELECT u.id, u.email, u.name, u.image, u.emailVerified AS email_verified,
              EXISTS (
                SELECT 1 FROM account a
                WHERE a.userId = u.id
                  AND a.providerId = 'credential'
                  AND a.password IS NOT NULL
                  AND length(a.password) > 0
              ) AS has_password
       FROM user u
       WHERE u.id = ?
       LIMIT 1`,
    )
    .bind(userId)
    .first<UserAccountRow>();
}

export async function updateUserDisplayName(
  db: D1Queryable,
  userId: string,
  name: string,
  now: string,
): Promise<UserAccountRow | null> {
  await db
    .prepare("UPDATE user SET name = ?, updatedAt = ? WHERE id = ?")
    .bind(name, now, userId)
    .run();
  return getUserById(db, userId);
}

export interface CredentialAccountRow {
  id: string;
  user_id: string;
  password: string | null;
}

export function getCredentialAccountByUserId(
  db: D1Queryable,
  userId: string,
): Promise<CredentialAccountRow | null> {
  return db
    .prepare(
      `SELECT id, userId AS user_id, password
       FROM account
       WHERE userId = ? AND providerId = 'credential'
       LIMIT 1`,
    )
    .bind(userId)
    .first<CredentialAccountRow>();
}

export async function updateCredentialPassword(
  db: D1Queryable,
  accountId: string,
  passwordHash: string,
  now: string,
): Promise<void> {
  await db
    .prepare("UPDATE account SET password = ?, updatedAt = ? WHERE id = ?")
    .bind(passwordHash, now, accountId)
    .run();
}

export async function insertCredentialAccount(
  db: D1Queryable,
  input: {
    id: string;
    userId: string;
    passwordHash: string;
    now: string;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
       VALUES (?, ?, 'credential', ?, ?, ?, ?)`,
    )
    .bind(
      input.id,
      input.userId,
      input.userId,
      input.passwordHash,
      input.now,
      input.now,
    )
    .run();
}

export async function deleteOtherUserSessions(
  db: D1Queryable,
  userId: string,
  keepSessionId?: string | null,
): Promise<void> {
  if (keepSessionId) {
    await db
      .prepare("DELETE FROM session WHERE userId = ? AND id != ?")
      .bind(userId, keepSessionId)
      .run();
  } else {
    await db
      .prepare("DELETE FROM session WHERE userId = ?")
      .bind(userId)
      .run();
  }
}

export async function listWorkspaceMembers(
  db: D1Queryable,
  workspaceId: string,
): Promise<WorkspaceMemberRow[]> {
  return (
    await db
      .prepare(
        "SELECT workspace_id, user_id, role, joined_at FROM workspace_members WHERE workspace_id = ?",
      )
      .bind(workspaceId)
      .all<WorkspaceMemberRow>()
  ).results;
}

export async function listWorkspaceR2Keys(
  db: D1Queryable,
  workspaceId: string,
): Promise<string[]> {
  const [docRows, versionRows] = await db.batch([
    db
      .prepare(
        "SELECT r2_key, extracted_text_r2_key FROM documents WHERE workspace_id = ?",
      )
      .bind(workspaceId),
    db
      .prepare(
        `SELECT v.r2_key
         FROM document_versions v
         JOIN documents d ON d.id = v.document_id
         WHERE d.workspace_id = ?`,
      )
      .bind(workspaceId),
  ]);

  const keys = new Set<string>();
  const addWithCompanion = (key: string | null | undefined) => {
    if (!key) return;
    keys.add(key);
    if (key.endsWith(".quiz.json")) {
      keys.add(key.replace(/\.quiz\.json$/, ".quiz.public.json"));
    }
  };

  for (const row of (docRows.results ?? []) as Array<{
    r2_key: string | null;
    extracted_text_r2_key: string | null;
  }>) {
    addWithCompanion(row.r2_key);
    if (row.extracted_text_r2_key) keys.add(row.extracted_text_r2_key);
  }
  for (const row of (versionRows.results ?? []) as Array<{
    r2_key: string | null;
  }>) {
    addWithCompanion(row.r2_key);
  }
  return Array.from(keys);
}

/**
 * Atomically deletes the user's owned workspaces (including FTS5 virtual table
 * entries which do not cascade via foreign keys), verification rows, and the
 * user record itself (cascading sessions, OAuth tokens, API keys, attempts, etc.).
 */
export async function deleteUserAndWorkspacesAtomic(
  db: D1Queryable,
  input: {
    userId: string;
    userEmail: string;
    workspaceIds: readonly string[];
  },
): Promise<void> {
  const statements: D1PreparedStatement[] = [];
  for (const workspaceId of input.workspaceIds) {
    statements.push(
      db
        .prepare("DELETE FROM documents_fts WHERE workspace_id = ?")
        .bind(workspaceId),
      db
        .prepare("DELETE FROM document_content_fts WHERE workspace_id = ?")
        .bind(workspaceId),
      db.prepare("DELETE FROM workspaces WHERE id = ?").bind(workspaceId),
    );
  }
  statements.push(
    db
      .prepare("DELETE FROM verification WHERE identifier = ?")
      .bind(input.userEmail),
    db.prepare("DELETE FROM user WHERE id = ?").bind(input.userId),
  );
  await db.batch(statements);
}

export interface UserSettingsRow {
  user_id: string;
  settings_json: string;
  updated_at: string;
}

export function getUserSettingsRow(
  db: D1Queryable,
  userId: string,
): Promise<UserSettingsRow | null> {
  return db
    .prepare(
      `SELECT user_id, settings_json, updated_at
       FROM user_settings
       WHERE user_id = ?
       LIMIT 1`,
    )
    .bind(userId)
    .first<UserSettingsRow>();
}

export interface AuthEmailLookupRow {
  user_id: string;
  has_password: number | boolean;
  has_google: number | boolean;
}

export function getAuthMethodsByEmail(
  db: D1Queryable,
  email: string,
): Promise<AuthEmailLookupRow | null> {
  return db
    .prepare(
      `SELECT u.id AS user_id,
              EXISTS (
                SELECT 1 FROM account a
                WHERE a.userId = u.id
                  AND a.providerId = 'credential'
                  AND a.password IS NOT NULL
                  AND length(a.password) > 0
              ) AS has_password,
              EXISTS (
                SELECT 1 FROM account a
                WHERE a.userId = u.id
                  AND a.providerId = 'google'
              ) AS has_google
       FROM user u
       WHERE lower(u.email) = lower(?)
       LIMIT 1`,
    )
    .bind(email)
    .first<AuthEmailLookupRow>();
}

export async function insertUserSettingsIfAbsent(
  db: D1Queryable,
  input: {
    userId: string;
    settingsJson: string;
    updatedAt: string;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO user_settings (user_id, settings_json, updated_at)
       VALUES (?, ?, ?)`,
    )
    .bind(input.userId, input.settingsJson, input.updatedAt)
    .run();
}

export async function upsertUserSettingsRow(
  db: D1Queryable,
  input: {
    userId: string;
    settingsJson: string;
    updatedAt: string;
  },
): Promise<UserSettingsRow> {
  await db
    .prepare(
      `INSERT INTO user_settings (user_id, settings_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         settings_json = excluded.settings_json,
         updated_at = excluded.updated_at`,
    )
    .bind(input.userId, input.settingsJson, input.updatedAt)
    .run();
  return {
    user_id: input.userId,
    settings_json: input.settingsJson,
    updated_at: input.updatedAt,
  };
}
