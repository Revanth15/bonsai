import type { D1Queryable } from "./session";

export interface OAuthClientRow {
  id: string;
  client_secret_hash: string | null;
  client_name: string;
  redirect_uris_json: string;
  grant_types_json: string;
  response_types_json: string;
  token_endpoint_auth_method:
    | "none"
    | "client_secret_post"
    | "client_secret_basic";
  scopes_json: string;
  client_uri: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface OAuthAuthorizationCodeRow {
  code_hash: string;
  client_id: string;
  user_id: string;
  workspace_id: string;
  redirect_uri: string;
  scope: string;
  resource: string;
  code_challenge: string;
  code_challenge_method: "S256";
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface OAuthTokenRow {
  id: string;
  token_hash: string;
  refresh_token_hash: string | null;
  token_family_id: string;
  client_id: string;
  user_id: string;
  workspace_id: string;
  scope: string;
  resource: string;
  expires_at: string;
  refresh_expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface OAuthTokenWithClientRow extends OAuthTokenRow {
  client_name: string;
}

export async function insertOAuthClient(
  db: D1Queryable,
  row: OAuthClientRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO oauth_clients (
        id,client_secret_hash,client_name,redirect_uris_json,grant_types_json,
        response_types_json,token_endpoint_auth_method,scopes_json,client_uri,
        created_by,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      row.id,
      row.client_secret_hash,
      row.client_name,
      row.redirect_uris_json,
      row.grant_types_json,
      row.response_types_json,
      row.token_endpoint_auth_method,
      row.scopes_json,
      row.client_uri,
      row.created_by,
      row.created_at,
      row.updated_at,
    )
    .run();
}

export function getOAuthClient(
  db: D1Queryable,
  clientId: string,
): Promise<OAuthClientRow | null> {
  return db
    .prepare(
      `SELECT id,client_secret_hash,client_name,redirect_uris_json,grant_types_json,
              response_types_json,token_endpoint_auth_method,scopes_json,client_uri,
              created_by,created_at,updated_at
       FROM oauth_clients
       WHERE id = ?`,
    )
    .bind(clientId)
    .first<OAuthClientRow>();
}

export async function insertOAuthAuthorizationCode(
  db: D1Queryable,
  row: OAuthAuthorizationCodeRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO oauth_authorization_codes (
        code_hash,client_id,user_id,workspace_id,redirect_uri,scope,resource,
        code_challenge,code_challenge_method,expires_at,used_at,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      row.code_hash,
      row.client_id,
      row.user_id,
      row.workspace_id,
      row.redirect_uri,
      row.scope,
      row.resource,
      row.code_challenge,
      row.code_challenge_method,
      row.expires_at,
      row.used_at,
      row.created_at,
    )
    .run();
}

export function getOAuthAuthorizationCode(
  db: D1Queryable,
  codeHash: string,
): Promise<OAuthAuthorizationCodeRow | null> {
  return db
    .prepare(
      `SELECT code_hash,client_id,user_id,workspace_id,redirect_uri,scope,resource,
              code_challenge,code_challenge_method,expires_at,used_at,created_at
       FROM oauth_authorization_codes
       WHERE code_hash = ?`,
    )
    .bind(codeHash)
    .first<OAuthAuthorizationCodeRow>();
}

/**
 * Atomically marks an unused authorization code as consumed.
 * Returns true if this call claimed it, false if already used (replay).
 */
export async function consumeOAuthAuthorizationCode(
  db: D1Queryable,
  codeHash: string,
  usedAt: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      `UPDATE oauth_authorization_codes
       SET used_at = ?
       WHERE code_hash = ? AND used_at IS NULL
       RETURNING code_hash`,
    )
    .bind(usedAt, codeHash)
    .first<{ code_hash: string }>();
  return Boolean(row);
}

export async function insertOAuthToken(
  db: D1Queryable,
  row: OAuthTokenRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO oauth_tokens (
        id,token_hash,refresh_token_hash,token_family_id,client_id,user_id,
        workspace_id,scope,resource,expires_at,refresh_expires_at,revoked_at,
        last_used_at,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      row.id,
      row.token_hash,
      row.refresh_token_hash,
      row.token_family_id,
      row.client_id,
      row.user_id,
      row.workspace_id,
      row.scope,
      row.resource,
      row.expires_at,
      row.refresh_expires_at,
      row.revoked_at,
      row.last_used_at,
      row.created_at,
    )
    .run();
}

export function getOAuthTokenByAccessHash(
  db: D1Queryable,
  tokenHash: string,
): Promise<OAuthTokenRow | null> {
  return db
    .prepare(
      `SELECT id,token_hash,refresh_token_hash,token_family_id,client_id,user_id,
              workspace_id,scope,resource,expires_at,refresh_expires_at,revoked_at,
              last_used_at,created_at
       FROM oauth_tokens
       WHERE token_hash = ?`,
    )
    .bind(tokenHash)
    .first<OAuthTokenRow>();
}

export function getOAuthTokenByRefreshHash(
  db: D1Queryable,
  refreshTokenHash: string,
): Promise<OAuthTokenRow | null> {
  return db
    .prepare(
      `SELECT id,token_hash,refresh_token_hash,token_family_id,client_id,user_id,
              workspace_id,scope,resource,expires_at,refresh_expires_at,revoked_at,
              last_used_at,created_at
       FROM oauth_tokens
       WHERE refresh_token_hash = ?`,
    )
    .bind(refreshTokenHash)
    .first<OAuthTokenRow>();
}

export async function rotateOAuthToken(
  db: D1Queryable,
  oldTokenId: string,
  newToken: OAuthTokenRow,
  revokedAt: string,
): Promise<boolean> {
  const results = await db.batch([
    db
      .prepare(
        `UPDATE oauth_tokens
         SET revoked_at = ?
         WHERE id = ? AND revoked_at IS NULL
         RETURNING id`,
      )
      .bind(revokedAt, oldTokenId),
    db
      .prepare(
        `INSERT INTO oauth_tokens (
          id,token_hash,refresh_token_hash,token_family_id,client_id,user_id,
          workspace_id,scope,resource,expires_at,refresh_expires_at,revoked_at,
          last_used_at,created_at
        )
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE EXISTS (
          SELECT 1 FROM oauth_tokens WHERE id = ? AND revoked_at = ?
        )`,
      )
      .bind(
        newToken.id,
        newToken.token_hash,
        newToken.refresh_token_hash,
        newToken.token_family_id,
        newToken.client_id,
        newToken.user_id,
        newToken.workspace_id,
        newToken.scope,
        newToken.resource,
        newToken.expires_at,
        newToken.refresh_expires_at,
        newToken.revoked_at,
        newToken.last_used_at,
        newToken.created_at,
        oldTokenId,
        revokedAt,
      ),
  ]);
  return (results[0]?.results?.length ?? 0) > 0;
}

export async function revokeOAuthTokenFamily(
  db: D1Queryable,
  tokenFamilyId: string,
  revokedAt: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE oauth_tokens
       SET revoked_at = COALESCE(revoked_at, ?)
       WHERE token_family_id = ?`,
    )
    .bind(revokedAt, tokenFamilyId)
    .run();
}

export async function revokeOAuthTokensForClientUser(
  db: D1Queryable,
  clientId: string,
  userId: string,
  revokedAt: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE oauth_tokens
       SET revoked_at = COALESCE(revoked_at, ?)
       WHERE client_id = ? AND user_id = ?`,
    )
    .bind(revokedAt, clientId, userId)
    .run();
}

export async function revokeOAuthTokenById(
  db: D1Queryable,
  tokenId: string,
  userId: string,
  workspaceId: string,
  revokedAt: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT token_family_id
       FROM oauth_tokens
       WHERE id = ? AND user_id = ? AND workspace_id = ?`,
    )
    .bind(tokenId, userId, workspaceId)
    .first<{ token_family_id: string }>();
  if (!row) return false;
  await revokeOAuthTokenFamily(db, row.token_family_id, revokedAt);
  return true;
}

export async function touchOAuthTokenLastUsed(
  db: D1Queryable,
  tokenId: string,
  now: string,
): Promise<void> {
  await db
    .prepare("UPDATE oauth_tokens SET last_used_at = ? WHERE id = ?")
    .bind(now, tokenId)
    .run();
}

export async function listActiveOAuthTokensForUser(
  db: D1Queryable,
  workspaceId: string,
  userId: string,
): Promise<OAuthTokenWithClientRow[]> {
  return (
    await db
      .prepare(
        `SELECT t.id,t.token_hash,t.refresh_token_hash,t.token_family_id,t.client_id,
                t.user_id,t.workspace_id,t.scope,t.resource,t.expires_at,t.refresh_expires_at,
                t.revoked_at,t.last_used_at,t.created_at,c.client_name
         FROM oauth_tokens t
         JOIN oauth_clients c ON c.id = t.client_id
         WHERE t.workspace_id = ? AND t.user_id = ? AND t.revoked_at IS NULL
         ORDER BY t.created_at DESC
         LIMIT 50`,
      )
      .bind(workspaceId, userId)
      .all<OAuthTokenWithClientRow>()
  ).results;
}
