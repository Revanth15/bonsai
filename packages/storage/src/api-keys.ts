import type { D1Queryable } from "./session";

export interface ApiKeyRow {
  id: string;
  workspace_id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes_json: string;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

const apiKeyColumns =
  "id,workspace_id,user_id,name,key_prefix,key_hash,scopes_json,last_used_at,expires_at,revoked_at,created_at";

export async function insertApiKey(
  db: D1Queryable,
  row: ApiKeyRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO api_keys (${apiKeyColumns}) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      row.id,
      row.workspace_id,
      row.user_id,
      row.name,
      row.key_prefix,
      row.key_hash,
      row.scopes_json,
      row.last_used_at,
      row.expires_at,
      row.revoked_at,
      row.created_at,
    )
    .run();
}

export function getApiKeyByHash(
  db: D1Queryable,
  keyHash: string,
): Promise<ApiKeyRow | null> {
  return db
    .prepare(`SELECT ${apiKeyColumns} FROM api_keys WHERE key_hash = ?`)
    .bind(keyHash)
    .first<ApiKeyRow>();
}

export function getApiKeyById(
  db: D1Queryable,
  workspaceId: string,
  id: string,
): Promise<ApiKeyRow | null> {
  return db
    .prepare(
      `SELECT ${apiKeyColumns} FROM api_keys WHERE workspace_id = ? AND id = ?`,
    )
    .bind(workspaceId, id)
    .first<ApiKeyRow>();
}

export async function listWorkspaceApiKeys(
  db: D1Queryable,
  workspaceId: string,
  userId?: string,
): Promise<ApiKeyRow[]> {
  if (userId) {
    return (
      await db
        .prepare(
          `SELECT ${apiKeyColumns} FROM api_keys WHERE workspace_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC`,
        )
        .bind(workspaceId, userId)
        .all<ApiKeyRow>()
    ).results;
  }
  return (
    await db
      .prepare(
        `SELECT ${apiKeyColumns} FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC, id DESC`,
      )
      .bind(workspaceId)
      .all<ApiKeyRow>()
  ).results;
}

export async function countActiveWorkspaceApiKeys(
  db: D1Queryable,
  workspaceId: string,
): Promise<number> {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS count FROM api_keys WHERE workspace_id = ? AND revoked_at IS NULL",
    )
    .bind(workspaceId)
    .first<{ count: number }>();
  return Number(row?.count ?? 0);
}

export function revokeApiKey(
  db: D1Queryable,
  workspaceId: string,
  id: string,
  now: string,
  userId?: string,
): Promise<ApiKeyRow | null> {
  if (userId) {
    return db
      .prepare(
        `UPDATE api_keys
         SET revoked_at = COALESCE(revoked_at, ?)
         WHERE workspace_id = ? AND id = ? AND user_id = ?
         RETURNING ${apiKeyColumns}`,
      )
      .bind(now, workspaceId, id, userId)
      .first<ApiKeyRow>();
  }
  return db
    .prepare(
      `UPDATE api_keys
       SET revoked_at = COALESCE(revoked_at, ?)
       WHERE workspace_id = ? AND id = ?
       RETURNING ${apiKeyColumns}`,
    )
    .bind(now, workspaceId, id)
    .first<ApiKeyRow>();
}

export async function touchApiKeyLastUsed(
  db: D1Queryable,
  id: string,
  now: string,
): Promise<void> {
  await db
    .prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?")
    .bind(now, id)
    .run();
}
