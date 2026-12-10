import {
  ApiError,
  MCP_SUPPORTED_SCOPES,
  OAUTH_ACCESS_TOKEN_PREFIX,
  OAUTH_CLIENT_ID_PREFIX,
  OAUTH_REFRESH_TOKEN_PREFIX,
  type OAuthAuthorizeInfoResponse,
  type OAuthConnectedTokenList,
  type WorkspaceMembershipSummary,
} from "../../contracts/src/index";
import { hashText } from "../../contracts/src/http";
import * as store from "../../storage/src/index";
import { ROLE_PERMISSIONS, type ActorContext, type Permission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { toWorkspaceMembershipSummary } from "./workspaces";

const AUTH_CODE_TTL_SECONDS = 5 * 60; // 5 minutes
const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const PKCE_CHALLENGE_REGEX = /^[A-Za-z0-9_-]{43,128}$/;
const PKCE_VERIFIER_REGEX = /^[A-Za-z0-9._~-]{43,128}$/;

const SUPPORTED_SCOPE_SET = new Set<string>(MCP_SUPPORTED_SCOPES);
const DEFAULT_MCP_SCOPES = [
  "documents:read",
  "documents:write",
  "attempts:read",
  "attempts:write",
];

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function sha256Base64Url(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  const bytes = new Uint8Array(digest);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function timingSafeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

export function normalizeOrigin(origin: string): string {
  return origin.replace(/\/+$/, "");
}

export function mcpResourceUri(origin: string): string {
  return `${normalizeOrigin(origin)}/mcp`;
}

export function buildProtectedResourceMetadata(origin: string) {
  const base = normalizeOrigin(origin);
  return {
    resource: mcpResourceUri(base),
    authorization_servers: [base],
    scopes_supported: [...MCP_SUPPORTED_SCOPES],
    bearer_methods_supported: ["header"],
  };
}

export function buildAuthorizationServerMetadata(origin: string) {
  const base = normalizeOrigin(origin);
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: [
      "none",
      "client_secret_post",
      "client_secret_basic",
    ],
    scopes_supported: [...MCP_SUPPORTED_SCOPES],
    service_documentation: `${base}/`,
  };
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "localhost" || lower === "127.0.0.1" || lower === "[::1]";
}

function isPrivateOrLinkLocalIp(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (/^169\.254\./.test(lower)) return true;
  if (/^10\./.test(lower)) return true;
  if (/^192\.168\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;
  if (/^0\./.test(lower)) return true;
  return false;
}

/**
 * Validates OAuth 2.1 redirect URIs per RFC 8252 & OAuth 2.1 security best practices:
 * - Must be HTTPS (excluding private/link-local IPs) OR loopback HTTP (localhost/127.0.0.1/[::1]).
 * - No URL fragments, no embedded credentials, no wildcards.
 */
export function isAllowedRedirectUri(raw: string): boolean {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 1000) {
    return false;
  }
  if (raw.includes("*") || /\s/.test(raw)) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.hash || parsed.username || parsed.password) return false;
  if (parsed.protocol === "https:") {
    return Boolean(parsed.hostname) && !isPrivateOrLinkLocalIp(parsed.hostname);
  }
  if (parsed.protocol === "http:") {
    return isLoopbackHost(parsed.hostname);
  }
  return false;
}

function parseScopesString(rawScope?: string | null): string[] {
  if (!rawScope || !rawScope.trim()) {
    return [...DEFAULT_MCP_SCOPES];
  }
  const parts = Array.from(
    new Set(
      rawScope
        .trim()
        .split(/\s+/)
        .filter((scope) => Boolean(scope) && scope !== "offline_access"),
    ),
  );
  if (parts.length === 0) return [...DEFAULT_MCP_SCOPES];
  for (const scope of parts) {
    if (!SUPPORTED_SCOPE_SET.has(scope)) {
      throw new ApiError(
        400,
        "invalid_scope",
        `Unsupported OAuth scope '${scope}'. Supported scopes: ${MCP_SUPPORTED_SCOPES.join(", ")}.`,
      );
    }
  }
  return parts;
}

function validateResourceMatchesOrigin(
  rawResource: string | null | undefined,
  origin: string,
): string {
  const base = normalizeOrigin(origin);
  const expected = mcpResourceUri(base);
  if (!rawResource || !rawResource.trim()) return expected;
  const normalized = rawResource.trim().replace(/\/+$/, "");
  if (normalized !== expected && normalized !== base) {
    throw new ApiError(
      400,
      "invalid_target",
      `Requested resource must be ${expected}.`,
    );
  }
  return expected;
}

export async function registerOAuthClient(
  db: store.D1Queryable,
  input: Record<string, unknown>,
  now = new Date().toISOString(),
) {
  const clientName =
    input.client_name === undefined
      ? "MCP Client"
      : typeof input.client_name === "string"
        ? input.client_name.trim()
        : "";
  if (clientName.length < 1 || clientName.length > 120) {
    throw new ApiError(
      400,
      "invalid_client_metadata",
      "client_name must be 1 to 120 characters.",
    );
  }

  const rawRedirectUris = input.redirect_uris;
  if (
    !Array.isArray(rawRedirectUris) ||
    rawRedirectUris.length === 0 ||
    rawRedirectUris.length > 10
  ) {
    throw new ApiError(
      400,
      "invalid_redirect_uri",
      "redirect_uris must be an array of 1 to 10 valid redirect URIs.",
    );
  }
  const redirectUris: string[] = [];
  for (const uri of rawRedirectUris) {
    if (typeof uri !== "string" || !isAllowedRedirectUri(uri)) {
      throw new ApiError(
        400,
        "invalid_redirect_uri",
        `Disallowed redirect_uri '${String(uri)}'. Use https:// or loopback http://localhost.`,
      );
    }
    if (!redirectUris.includes(uri)) redirectUris.push(uri);
  }

  let authMethod: "none" | "client_secret_post" | "client_secret_basic" = "none";
  if (input.token_endpoint_auth_method !== undefined) {
    if (
      input.token_endpoint_auth_method !== "none" &&
      input.token_endpoint_auth_method !== "client_secret_post" &&
      input.token_endpoint_auth_method !== "client_secret_basic"
    ) {
      throw new ApiError(
        400,
        "invalid_client_metadata",
        "token_endpoint_auth_method must be 'none', 'client_secret_post', or 'client_secret_basic'.",
      );
    }
    authMethod = input.token_endpoint_auth_method;
  }

  let clientUri: string | null = null;
  if (input.client_uri !== undefined && input.client_uri !== null) {
    if (
      typeof input.client_uri !== "string" ||
      !isAllowedRedirectUri(input.client_uri)
    ) {
      throw new ApiError(
        400,
        "invalid_client_metadata",
        "client_uri must be a valid https:// or loopback http:// URL.",
      );
    }
    clientUri = input.client_uri;
  }

  const scopes =
    typeof input.scope === "string"
      ? parseScopesString(input.scope)
      : [...MCP_SUPPORTED_SCOPES];

  const clientId = `${OAUTH_CLIENT_ID_PREFIX}${randomBase64Url(16)}`;
  let clientSecret: string | undefined;
  let clientSecretHash: string | null = null;
  if (authMethod !== "none") {
    clientSecret = `hd_cs_${randomBase64Url(32)}`;
    clientSecretHash = await hashText(clientSecret);
  }

  await store.insertOAuthClient(db, {
    id: clientId,
    client_secret_hash: clientSecretHash,
    client_name: clientName,
    redirect_uris_json: JSON.stringify(redirectUris),
    grant_types_json: JSON.stringify(["authorization_code", "refresh_token"]),
    response_types_json: JSON.stringify(["code"]),
    token_endpoint_auth_method: authMethod,
    scopes_json: JSON.stringify(scopes),
    client_uri: clientUri,
    created_by: null,
    created_at: now,
    updated_at: now,
  });

  return {
    client_id: clientId,
    ...(clientSecret ? { client_secret: clientSecret } : {}),
    client_id_issued_at: Math.floor(Date.parse(now) / 1000),
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: authMethod,
    scope: scopes.join(" "),
    ...(clientUri ? { client_uri: clientUri } : {}),
  };
}

export interface ParsedAuthorizeParams {
  client: store.OAuthClientRow;
  redirectUri: string;
  scopes: string[];
  resource: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  state: string | null;
}

export async function validateAuthorizeParams(
  db: store.D1Queryable,
  origin: string,
  params: {
    responseType: string | null;
    clientId: string | null;
    redirectUri: string | null;
    scope: string | null;
    state: string | null;
    codeChallenge: string | null;
    codeChallengeMethod: string | null;
    resource: string | null;
  },
): Promise<ParsedAuthorizeParams> {
  if (params.responseType !== "code") {
    throw new ApiError(
      400,
      "unsupported_response_type",
      "Only response_type=code is supported.",
    );
  }
  if (!params.clientId?.trim()) {
    throw new ApiError(400, "invalid_request", "client_id is required.");
  }
  const client = await store.getOAuthClient(db, params.clientId.trim());
  if (!client) {
    throw new ApiError(400, "invalid_client", "Unknown OAuth client_id.");
  }

  let registeredRedirects: string[] = [];
  try {
    registeredRedirects = JSON.parse(client.redirect_uris_json) as string[];
  } catch {
    registeredRedirects = [];
  }

  if (
    !params.redirectUri ||
    !registeredRedirects.includes(params.redirectUri)
  ) {
    throw new ApiError(
      400,
      "invalid_redirect_uri",
      "redirect_uri does not exactly match a registered URI for this client.",
    );
  }

  if (params.codeChallengeMethod !== "S256") {
    throw new ApiError(
      400,
      "invalid_request",
      "OAuth 2.1 requires PKCE with code_challenge_method=S256.",
    );
  }
  if (
    !params.codeChallenge ||
    !PKCE_CHALLENGE_REGEX.test(params.codeChallenge)
  ) {
    throw new ApiError(
      400,
      "invalid_request",
      "Valid PKCE code_challenge (43-128 base64url chars) is required.",
    );
  }

  const scopes = parseScopesString(params.scope);
  const resource = validateResourceMatchesOrigin(params.resource, origin);

  return {
    client,
    redirectUri: params.redirectUri,
    scopes,
    resource,
    codeChallenge: params.codeChallenge,
    codeChallengeMethod: "S256",
    state: params.state?.trim() || null,
  };
}

export async function getAuthorizeConsentInfo(
  db: store.D1Queryable,
  origin: string,
  userId: string,
  params: Parameters<typeof validateAuthorizeParams>[2],
): Promise<OAuthAuthorizeInfoResponse> {
  const validated = await validateAuthorizeParams(db, origin, params);
  const wsRows = await store.listUserWorkspaces(db, userId);
  const workspaces: WorkspaceMembershipSummary[] = wsRows.map(
    toWorkspaceMembershipSummary,
  );
  return {
    clientId: validated.client.id,
    clientName: validated.client.client_name,
    clientUri: validated.client.client_uri,
    redirectUri: validated.redirectUri,
    scopes: validated.scopes,
    resource: validated.resource,
    state: validated.state,
    workspaces,
  };
}

export async function completeAuthorizeDecision(
  db: store.D1Queryable,
  origin: string,
  userId: string,
  input: {
    decision: unknown;
    workspaceId?: unknown;
    responseType: string | null;
    clientId: string | null;
    redirectUri: string | null;
    scope: string | null;
    state: string | null;
    codeChallenge: string | null;
    codeChallengeMethod: string | null;
    resource: string | null;
  },
): Promise<{ redirectTo: string }> {
  const validated = await validateAuthorizeParams(db, origin, input);
  const targetUrl = new URL(validated.redirectUri);

  if (input.decision === "deny") {
    targetUrl.searchParams.set("error", "access_denied");
    targetUrl.searchParams.set(
      "error_description",
      "The user denied the authorization request.",
    );
    if (validated.state) targetUrl.searchParams.set("state", validated.state);
    return { redirectTo: targetUrl.toString() };
  }

  if (input.decision !== "approve") {
    throw new ApiError(
      400,
      "invalid_request",
      "decision must be 'approve' or 'deny'.",
    );
  }

  const wsRows = await store.listUserWorkspaces(db, userId);
  const requestedWsId =
    typeof input.workspaceId === "string" && input.workspaceId.trim()
      ? input.workspaceId.trim()
      : wsRows[0]?.id;
  const membership = wsRows.find((w) => w.id === requestedWsId);
  if (!membership) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You do not have access to the selected workspace.",
    );
  }

  // Clamp granted scopes to the user's actual workspace role permissions.
  const rolePerms = ROLE_PERMISSIONS[membership.role];
  const grantedScopes = validated.scopes.filter((s) =>
    rolePerms.has(s as Permission),
  );
  if (grantedScopes.length === 0) {
    throw new ApiError(
      403,
      "access_denied",
      "Your workspace role does not permit any of the requested scopes.",
    );
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(
    nowMs + AUTH_CODE_TTL_SECONDS * 1000,
  ).toISOString();
  const rawCode = `hd_code_${randomBase64Url(32)}`;
  const codeHash = await hashText(rawCode);

  await store.insertOAuthAuthorizationCode(db, {
    code_hash: codeHash,
    client_id: validated.client.id,
    user_id: userId,
    workspace_id: membership.id,
    redirect_uri: validated.redirectUri,
    scope: grantedScopes.join(" "),
    resource: validated.resource,
    code_challenge: validated.codeChallenge,
    code_challenge_method: "S256",
    expires_at: expiresIso,
    used_at: null,
    created_at: nowIso,
  });

  targetUrl.searchParams.set("code", rawCode);
  if (validated.state) targetUrl.searchParams.set("state", validated.state);
  return { redirectTo: targetUrl.toString() };
}

async function verifyClientAuthentication(
  client: store.OAuthClientRow,
  providedSecret: string | null,
): Promise<void> {
  if (client.token_endpoint_auth_method === "none") return;
  if (!providedSecret || !client.client_secret_hash) {
    throw new ApiError(401, "invalid_client", "Client authentication failed.");
  }
  const hashed = await hashText(providedSecret);
  if (!timingSafeEqualString(hashed, client.client_secret_hash)) {
    throw new ApiError(401, "invalid_client", "Client authentication failed.");
  }
}

export async function exchangeOAuthToken(
  db: store.D1Queryable,
  origin: string,
  params: {
    grantType: string | null;
    code: string | null;
    redirectUri: string | null;
    clientId: string | null;
    clientSecret: string | null;
    codeVerifier: string | null;
    refreshToken: string | null;
    resource: string | null;
  },
) {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (params.grantType === "authorization_code") {
    if (!params.code || !params.clientId || !params.redirectUri) {
      throw new ApiError(
        400,
        "invalid_request",
        "code, client_id, and redirect_uri are required.",
      );
    }
    if (!params.codeVerifier || !PKCE_VERIFIER_REGEX.test(params.codeVerifier)) {
      throw new ApiError(
        400,
        "invalid_grant",
        "Valid PKCE code_verifier is required.",
      );
    }

    const client = await store.getOAuthClient(db, params.clientId.trim());
    if (!client) {
      throw new ApiError(401, "invalid_client", "Unknown OAuth client.");
    }
    await verifyClientAuthentication(client, params.clientSecret);

    const codeHash = await hashText(params.code.trim());
    const authCode = await store.getOAuthAuthorizationCode(db, codeHash);
    if (!authCode) {
      throw new ApiError(400, "invalid_grant", "Invalid authorization code.");
    }

    // OAuth 2.1 Section 4.1.2: replay of a previously used authorization code
    // MUST revoke tokens previously issued for that client/user.
    if (authCode.used_at !== null) {
      await store.revokeOAuthTokensForClientUser(
        db,
        authCode.client_id,
        authCode.user_id,
        nowIso,
      );
      throw new ApiError(
        400,
        "invalid_grant",
        "Authorization code has already been used.",
      );
    }

    if (Date.parse(authCode.expires_at) <= nowMs) {
      throw new ApiError(400, "invalid_grant", "Authorization code expired.");
    }
    if (
      authCode.client_id !== client.id ||
      authCode.redirect_uri !== params.redirectUri
    ) {
      throw new ApiError(
        400,
        "invalid_grant",
        "Authorization code does not match client_id or redirect_uri.",
      );
    }
    if (params.resource) {
      validateResourceMatchesOrigin(params.resource, origin);
    }

    const computedChallenge = await sha256Base64Url(params.codeVerifier);
    if (!timingSafeEqualString(computedChallenge, authCode.code_challenge)) {
      throw new ApiError(
        400,
        "invalid_grant",
        "PKCE code_verifier verification failed.",
      );
    }

    const consumed = await store.consumeOAuthAuthorizationCode(
      db,
      codeHash,
      nowIso,
    );
    if (!consumed) {
      await store.revokeOAuthTokensForClientUser(
        db,
        authCode.client_id,
        authCode.user_id,
        nowIso,
      );
      throw new ApiError(
        400,
        "invalid_grant",
        "Authorization code has already been used.",
      );
    }

    const accessToken = `${OAUTH_ACCESS_TOKEN_PREFIX}${randomBase64Url(32)}`;
    const refreshToken = `${OAUTH_REFRESH_TOKEN_PREFIX}${randomBase64Url(32)}`;
    const [tokenHash, refreshTokenHash] = await Promise.all([
      hashText(accessToken),
      hashText(refreshToken),
    ]);

    const tokenFamilyId = crypto.randomUUID();
    const expiresAt = new Date(
      nowMs + ACCESS_TOKEN_TTL_SECONDS * 1000,
    ).toISOString();
    const refreshExpiresAt = new Date(
      nowMs + REFRESH_TOKEN_TTL_SECONDS * 1000,
    ).toISOString();

    await store.insertOAuthToken(db, {
      id: crypto.randomUUID(),
      token_hash: tokenHash,
      refresh_token_hash: refreshTokenHash,
      token_family_id: tokenFamilyId,
      client_id: client.id,
      user_id: authCode.user_id,
      workspace_id: authCode.workspace_id,
      scope: authCode.scope,
      resource: authCode.resource,
      expires_at: expiresAt,
      refresh_expires_at: refreshExpiresAt,
      revoked_at: null,
      last_used_at: null,
      created_at: nowIso,
    });

    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
      scope: authCode.scope,
    };
  }

  if (params.grantType === "refresh_token") {
    if (!params.refreshToken || !params.clientId) {
      throw new ApiError(
        400,
        "invalid_request",
        "refresh_token and client_id are required.",
      );
    }
    const client = await store.getOAuthClient(db, params.clientId.trim());
    if (!client) {
      throw new ApiError(401, "invalid_client", "Unknown OAuth client.");
    }
    await verifyClientAuthentication(client, params.clientSecret);

    const refreshHash = await hashText(params.refreshToken.trim());
    const existing = await store.getOAuthTokenByRefreshHash(db, refreshHash);
    if (!existing || existing.client_id !== client.id) {
      throw new ApiError(400, "invalid_grant", "Invalid refresh token.");
    }

    // Refresh token rotation reuse detection: revoking the entire token family!
    if (existing.revoked_at !== null) {
      await store.revokeOAuthTokenFamily(db, existing.token_family_id, nowIso);
      throw new ApiError(
        400,
        "invalid_grant",
        "Refresh token reuse detected. Session family revoked.",
      );
    }

    if (
      existing.refresh_expires_at &&
      Date.parse(existing.refresh_expires_at) <= nowMs
    ) {
      throw new ApiError(400, "invalid_grant", "Refresh token expired.");
    }

    const membership = await store.getWorkspaceMember(
      db,
      existing.workspace_id,
      existing.user_id,
    );
    if (!membership) {
      await store.revokeOAuthTokenFamily(db, existing.token_family_id, nowIso);
      throw new ApiError(400, "invalid_grant", "Workspace access revoked.");
    }

    const accessToken = `${OAUTH_ACCESS_TOKEN_PREFIX}${randomBase64Url(32)}`;
    const nextRefreshToken = `${OAUTH_REFRESH_TOKEN_PREFIX}${randomBase64Url(32)}`;
    const [tokenHash, nextRefreshHash] = await Promise.all([
      hashText(accessToken),
      hashText(nextRefreshToken),
    ]);

    const rotated = await store.rotateOAuthToken(
      db,
      existing.id,
      {
        id: crypto.randomUUID(),
        token_hash: tokenHash,
        refresh_token_hash: nextRefreshHash,
        token_family_id: existing.token_family_id,
        client_id: existing.client_id,
        user_id: existing.user_id,
        workspace_id: existing.workspace_id,
        scope: existing.scope,
        resource: existing.resource,
        expires_at: new Date(
          nowMs + ACCESS_TOKEN_TTL_SECONDS * 1000,
        ).toISOString(),
        refresh_expires_at: new Date(
          nowMs + REFRESH_TOKEN_TTL_SECONDS * 1000,
        ).toISOString(),
        revoked_at: null,
        last_used_at: null,
        created_at: nowIso,
      },
      nowIso,
    );

    if (!rotated) {
      await store.revokeOAuthTokenFamily(db, existing.token_family_id, nowIso);
      throw new ApiError(
        400,
        "invalid_grant",
        "Refresh token reuse detected. Session family revoked.",
      );
    }

    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: nextRefreshToken,
      scope: existing.scope,
    };
  }

  throw new ApiError(
    400,
    "unsupported_grant_type",
    "Supported grant_types are 'authorization_code' and 'refresh_token'.",
  );
}

export async function revokeOAuthToken(
  db: store.D1Queryable,
  rawToken: string | null,
): Promise<void> {
  if (!rawToken?.trim()) return;
  const tokenHash = await hashText(rawToken.trim());
  const byAccess = await store.getOAuthTokenByAccessHash(db, tokenHash);
  const nowIso = new Date().toISOString();
  if (byAccess) {
    await store.revokeOAuthTokenFamily(db, byAccess.token_family_id, nowIso);
    return;
  }
  const byRefresh = await store.getOAuthTokenByRefreshHash(db, tokenHash);
  if (byRefresh) {
    await store.revokeOAuthTokenFamily(db, byRefresh.token_family_id, nowIso);
  }
}

export interface AuthenticatedOAuthToken {
  actor: ActorContext;
  workspace: store.WorkspaceRow;
  tokenId: string;
  clientId: string;
}

/**
 * Verifies an OAuth 2.1 access token (`hd_mcp_...`) for the Remote MCP endpoint.
 * Enforces SHA-256 hash lookup, non-revocation, expiration, RFC 8707 audience
 * (`resource === expectedResource`), and live workspace membership/role checks.
 */
export async function authenticateOAuthAccessToken(
  db: store.D1Queryable,
  rawToken: string,
  expectedResource: string,
  waitUntil?: (promise: Promise<unknown>) => void,
): Promise<AuthenticatedOAuthToken> {
  if (!rawToken.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)) {
    throw new ApiError(401, "INVALID_TOKEN", "Invalid OAuth access token.");
  }
  const tokenHash = await hashText(rawToken);
  const row = await store.getOAuthTokenByAccessHash(db, tokenHash);
  if (!row || row.revoked_at !== null) {
    throw new ApiError(401, "INVALID_TOKEN", "OAuth token is invalid or revoked.");
  }
  if (Date.parse(row.expires_at) <= Date.now()) {
    throw new ApiError(401, "TOKEN_EXPIRED", "OAuth access token has expired.");
  }
  if (
    row.resource.replace(/\/+$/, "") !== expectedResource.replace(/\/+$/, "")
  ) {
    throw new ApiError(
      401,
      "INVALID_TOKEN_AUDIENCE",
      "OAuth token is not valid for this resource.",
    );
  }

  const [workspace, membership] = await Promise.all([
    store.getWorkspace(db, row.workspace_id),
    store.getWorkspaceMember(db, row.workspace_id, row.user_id),
  ]);
  if (!workspace || !membership) {
    throw new ApiError(
      401,
      "INVALID_TOKEN",
      "Workspace membership is no longer valid.",
    );
  }

  const scopes = row.scope
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const now = new Date().toISOString();
  const touchPromise = store
    .touchOAuthTokenLastUsed(db, row.id, now)
    .catch(() => undefined);
  if (waitUntil) waitUntil(touchPromise);
  else await touchPromise;

  return {
    tokenId: row.id,
    clientId: row.client_id,
    workspace,
    actor: {
      userId: row.user_id,
      workspaceId: row.workspace_id,
      role: membership.role,
      authMethod: "oauth",
      scopes,
    },
  };
}

export async function listConnectedOAuthTokens(
  ctx: CoreContext,
): Promise<OAuthConnectedTokenList> {
  if (!ctx.actor.userId) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in to manage connected apps.");
  }
  const rows = await store.listActiveOAuthTokensForUser(
    ctx.db,
    ctx.actor.workspaceId,
    ctx.actor.userId,
  );
  return {
    tokens: rows.map((r) => ({
      id: r.id,
      clientId: r.client_id,
      clientName: r.client_name,
      workspaceId: r.workspace_id,
      scopes: r.scope.split(/\s+/).filter(Boolean),
      resource: r.resource,
      expiresAt: r.expires_at,
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
    })),
  };
}

export async function revokeConnectedOAuthToken(
  ctx: CoreContext,
  tokenId: string,
): Promise<{ id: string; revoked: boolean }> {
  if (!ctx.actor.userId) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in to manage connected apps.");
  }
  const revoked = await store.revokeOAuthTokenById(
    ctx.db,
    tokenId,
    ctx.actor.userId,
    ctx.actor.workspaceId,
    currentTimestamp(ctx),
  );
  if (!revoked) {
    throw new ApiError(404, "NOT_FOUND", "Connected OAuth session not found.");
  }
  return { id: tokenId, revoked: true };
}
