import {
  ApiError,
  DEFAULT_WORKSPACE_ID,
  type WorkspaceRole,
} from "../../contracts/src/index";

export type AuthMethod =
  "anonymous" | "session" | "api_key" | "oauth" | "viewer_jwt" | "system";

export type Permission =
  | "workspace:read"
  | "workspace:manage"
  | "documents:read"
  | "documents:write"
  | "documents:delete"
  | "folders:write"
  | "states:read"
  | "states:write"
  | "states:delete"
  | "attempts:read"
  | "attempts:write"
  | "grades:write"
  | "classes:manage";

export interface ActorContext {
  userId: string | null;
  workspaceId: string;
  role: WorkspaceRole;
  authMethod: AuthMethod;
  /**
   * Token/API-key scopes. `"*"` grants all permissions permitted by `role`.
   * Stage 2 populates granular scopes for API keys and OAuth 2.1 MCP tokens.
   */
  scopes: readonly string[];
}

const ALL_PERMISSIONS: readonly Permission[] = [
  "workspace:read",
  "workspace:manage",
  "documents:read",
  "documents:write",
  "documents:delete",
  "folders:write",
  "states:read",
  "states:write",
  "states:delete",
  "attempts:read",
  "attempts:write",
  "grades:write",
  "classes:manage",
];

export const ROLE_PERMISSIONS: Record<
  WorkspaceRole,
  ReadonlySet<Permission>
> = {
  owner: new Set(ALL_PERMISSIONS),
  admin: new Set(ALL_PERMISSIONS),
  teacher: new Set<Permission>([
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
    "grades:write",
    "classes:manage",
  ]),
  student: new Set<Permission>([
    "workspace:read",
    "documents:read",
    "states:read",
    "states:write",
    "attempts:read",
    "attempts:write",
  ]),
};

/**
 * Stage 1 unauthenticated single-workspace actor.
 * Replaced in Stage 2 by Better Auth session / API key / OAuth resolution
 * without modifying any domain service signatures.
 */
export function createDefaultWorkspaceActor(
  workspaceId = DEFAULT_WORKSPACE_ID,
): ActorContext {
  return {
    userId: null,
    workspaceId,
    role: "owner",
    authMethod: "anonymous",
    scopes: ["*"],
  };
}

export function hasPermission(
  actor: ActorContext,
  permission: Permission,
): boolean {
  if (!ROLE_PERMISSIONS[actor.role]?.has(permission)) return false;
  if (actor.scopes.includes("*")) return true;
  return actor.scopes.includes(permission);
}

export function assertPermission(
  actor: ActorContext,
  permission: Permission,
): void {
  if (!hasPermission(actor, permission)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      `Missing required permission: ${permission}.`,
    );
  }
}

export function assertWorkspaceScope(
  actor: ActorContext,
  resourceWorkspaceId: string,
): void {
  if (actor.workspaceId !== resourceWorkspaceId) {
    throw new ApiError(404, "NOT_FOUND", "Resource not found.");
  }
}
