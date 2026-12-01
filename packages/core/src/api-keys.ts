import {
  ALL_SCOPES,
  API_KEY_PREFIX,
  ApiError,
  MAX_API_KEY_NAME_LENGTH,
  type ApiKeyList,
  type ApiKeySummary,
  type CreatedApiKey,
  type Scope,
} from "../../contracts/src/index";
import { hashText } from "../../contracts/src/http";
import * as store from "../../storage/src/index";
import {
  assertPermission,
  hasPermission,
  type ActorContext,
  type Permission,
} from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { validateUuid } from "./validation";

const VALID_SCOPE_SET = new Set<string>(ALL_SCOPES);
const DEFAULT_API_KEY_SCOPES: readonly Scope[] = [
  "workspace:read",
  "documents:read",
  "documents:write",
  "documents:delete",
  "folders:write",
  "states:read",
  "states:write",
  "states:delete",
  "attempts:read",
  "attempts:write",
];

function parseScopesJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === "string");
  } catch {
    return [];
  }
}

function toApiKeySummary(row: store.ApiKeyRow): ApiKeySummary {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    name: row.name,
    keyPrefix: row.key_prefix,
    scopes: parseScopesJson(row.scopes_json),
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

function generateRawApiKey(): { rawKey: string; prefix: string } {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const secret = btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const rawKey = `${API_KEY_PREFIX}${secret}`;
  const prefix = rawKey.slice(0, API_KEY_PREFIX.length + 8);
  return { rawKey, prefix };
}

function validateApiKeyName(value: unknown): string {
  if (typeof value !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "API key name must be a string.");
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_API_KEY_NAME_LENGTH) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `API key name must be 1–${MAX_API_KEY_NAME_LENGTH} characters.`,
    );
  }
  return trimmed;
}

function validateRequestedScopes(
  value: unknown,
  actor: ActorContext,
): string[] {
  if (value === undefined) {
    return DEFAULT_API_KEY_SCOPES.filter((scope) =>
      hasPermission(actor, scope as Permission),
    );
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new ApiError(
      400,
      "INVALID_SCOPES",
      "scopes must be a non-empty array of valid permission scopes.",
    );
  }
  const unique = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !VALID_SCOPE_SET.has(item)) {
      throw new ApiError(
        400,
        "INVALID_SCOPES",
        `Unsupported scope: ${String(item)}.`,
      );
    }
    if (!hasPermission(actor, item as Permission)) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        `Cannot grant scope '${item}' beyond your own permissions.`,
      );
    }
    unique.add(item);
  }
  return [...unique];
}

function validateExpiresAt(value: unknown, nowIso: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "expiresAt must be an ISO-8601 timestamp string.",
    );
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || parsed <= Date.parse(nowIso)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "expiresAt must be a valid future timestamp.",
    );
  }
  return new Date(parsed).toISOString();
}

export interface CreateApiKeyInput {
  name: unknown;
  scopes?: unknown;
  expiresAt?: unknown;
}

export async function createApiKey(
  ctx: CoreContext,
  input: CreateApiKeyInput,
): Promise<CreatedApiKey> {
  if (!ctx.actor.userId || ctx.actor.authMethod !== "session") {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "API keys can only be created from an authenticated user session.",
    );
  }
  assertPermission(ctx.actor, "workspace:read");

  const name = validateApiKeyName(input.name);
  const scopes = validateRequestedScopes(input.scopes, ctx.actor);
  const now = currentTimestamp(ctx);
  const expiresAt = validateExpiresAt(input.expiresAt, now);

  if (ctx.entitlements.enforceQuotas) {
    const activeCount = await store.countActiveWorkspaceApiKeys(
      ctx.db,
      ctx.actor.workspaceId,
    );
    if (activeCount >= ctx.entitlements.maxApiKeys) {
      throw new ApiError(
        403,
        "API_KEY_QUOTA_EXCEEDED",
        `Plan limit of ${ctx.entitlements.maxApiKeys} active API keys reached.`,
        { tier: ctx.entitlements.tier, maxApiKeys: ctx.entitlements.maxApiKeys },
      );
    }
  }

  const { rawKey, prefix } = generateRawApiKey();
  const keyHash = await hashText(rawKey);

  const row: store.ApiKeyRow = {
    id: crypto.randomUUID(),
    workspace_id: ctx.actor.workspaceId,
    user_id: ctx.actor.userId,
    name,
    key_prefix: prefix,
    key_hash: keyHash,
    scopes_json: JSON.stringify(scopes),
    last_used_at: null,
    expires_at: expiresAt,
    revoked_at: null,
    created_at: now,
  };
  await store.insertApiKey(ctx.db, row);

  return {
    ...toApiKeySummary(row),
    key: rawKey,
  };
}

export async function listApiKeys(ctx: CoreContext): Promise<ApiKeyList> {
  if (!ctx.actor.userId) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in to manage API keys.");
  }
  assertPermission(ctx.actor, "workspace:read");

  const filterUserId =
    ctx.actor.role === "owner" || ctx.actor.role === "admin"
      ? undefined
      : ctx.actor.userId;
  const rows = await store.listWorkspaceApiKeys(
    ctx.db,
    ctx.actor.workspaceId,
    filterUserId,
  );
  return {
    apiKeys: rows.map(toApiKeySummary),
  };
}

export async function revokeApiKey(
  ctx: CoreContext,
  keyIdInput: string,
): Promise<ApiKeySummary> {
  if (!ctx.actor.userId) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in to revoke API keys.");
  }
  assertPermission(ctx.actor, "workspace:read");
  const keyId = validateUuid(keyIdInput, "INVALID_API_KEY_ID", "API key ID");
  const filterUserId =
    ctx.actor.role === "owner" || ctx.actor.role === "admin"
      ? undefined
      : ctx.actor.userId;

  const updated = await store.revokeApiKey(
    ctx.db,
    ctx.actor.workspaceId,
    keyId,
    currentTimestamp(ctx),
    filterUserId,
  );
  if (!updated) {
    throw new ApiError(404, "NOT_FOUND", "API key not found.");
  }
  return toApiKeySummary(updated);
}

export interface AuthenticatedApiKey {
  actor: ActorContext;
  workspace: store.WorkspaceRow;
  keyId: string;
}

export async function authenticateApiKey(
  db: store.D1Queryable,
  rawKey: string,
  waitUntil?: (promise: Promise<unknown>) => void,
): Promise<AuthenticatedApiKey> {
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith(API_KEY_PREFIX) || trimmed.length < 32) {
    throw new ApiError(401, "INVALID_API_KEY", "Invalid API key.");
  }

  const keyHash = await hashText(trimmed);
  const row = await store.getApiKeyByHash(db, keyHash);
  if (!row || row.revoked_at !== null) {
    throw new ApiError(401, "INVALID_API_KEY", "Invalid or revoked API key.");
  }
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    throw new ApiError(401, "API_KEY_EXPIRED", "API key has expired.");
  }

  const [membership, workspace] = await Promise.all([
    store.getWorkspaceMember(db, row.workspace_id, row.user_id),
    store.getWorkspace(db, row.workspace_id),
  ]);
  if (!membership || !workspace) {
    throw new ApiError(
      401,
      "INVALID_API_KEY",
      "API key workspace membership is no longer active.",
    );
  }

  const scopes = parseScopesJson(row.scopes_json);
  const touchPromise = store
    .touchApiKeyLastUsed(db, row.id, new Date().toISOString())
    .catch(() => undefined);
  if (waitUntil) {
    waitUntil(touchPromise);
  } else {
    await touchPromise;
  }

  return {
    keyId: row.id,
    workspace,
    actor: {
      userId: row.user_id,
      workspaceId: row.workspace_id,
      role: membership.role,
      authMethod: "api_key",
      scopes,
    },
  };
}
