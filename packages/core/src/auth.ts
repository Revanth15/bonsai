import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import {
  API_KEY_PREFIX,
  ApiError,
  WORKSPACE_ID_HEADER,
  type AuthProvidersInfo,
  type SessionResponse,
  type UserProfile,
  type WorkspaceFeatureUsageSummary,
  type WorkspaceMembershipSummary,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import { createD1Kysely } from "../../storage/src/kysely-d1";
import { authenticateApiKey } from "./api-keys";
import type { ActorContext } from "./authz";
import {
  resolveEntitlements,
  resolveWorkspaceEntitlements,
  toEntitlementsSummary,
  type WorkspaceEntitlements,
} from "./entitlements";
import { hashPassword, verifyPassword } from "./password";
import { isLocalOrigin } from "./viewer-jwt";
import {
  ensurePersonalWorkspaceForUser,
  toWorkspaceMembershipSummary,
} from "./workspaces";

const DEV_ONLY_AUTH_SECRET =
  "html-daemon-local-dev-secret-do-not-use-in-production-0123456789abcdef";

export interface AuthEnvConfig {
  AUTH_KV?: KVNamespace;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export function resolveAuthBaseUrl(
  env: AuthEnvConfig,
  requestUrl: URL,
): string {
  const configured = env.BETTER_AUTH_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return requestUrl.origin;
}

export function resolveAuthSecret(
  env: AuthEnvConfig,
  baseUrl: string,
): string {
  const configured = env.BETTER_AUTH_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (isLocalOrigin(baseUrl)) {
    return DEV_ONLY_AUTH_SECRET;
  }
  throw new ApiError(
    500,
    "AUTH_CONFIG_ERROR",
    "BETTER_AUTH_SECRET (minimum 32 characters) is required outside localhost.",
  );
}

export function getAuthProvidersInfo(env: AuthEnvConfig): AuthProvidersInfo {
  const google = Boolean(
    env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim(),
  );
  return {
    emailPassword: true,
    google,
  };
}

export function createBetterAuth(options: {
  db: store.D1Queryable;
  env: AuthEnvConfig;
  requestUrl: URL;
  waitUntil?: (promise: Promise<unknown>) => void;
}) {
  const baseUrl = resolveAuthBaseUrl(options.env, options.requestUrl);
  const secret = resolveAuthSecret(options.env, baseUrl);
  const isHttps = baseUrl.startsWith("https://");
  const googleClientId = options.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = options.env.GOOGLE_CLIENT_SECRET?.trim();

  const trustedOrigins = new Set<string>([baseUrl, options.requestUrl.origin]);

  return betterAuth({
    appName: "HTML Daemon",
    baseURL: baseUrl,
    basePath: "/api/auth",
    secret,
    trustedOrigins: [...trustedOrigins],
    database: {
      db: createD1Kysely(options.db),
      type: "sqlite",
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      password: {
        hash: hashPassword,
        verify: verifyPassword,
      },
    },
    ...(googleClientId && googleClientSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
              prompt: "select_account",
            },
          },
        }
      : {}),
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh daily on activity
      cookieCache: {
        enabled: false,
      },
    },
    advanced: {
      useSecureCookies: isHttps,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
      crossSubDomainCookies: {
        enabled: false,
      },
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
      },
      ...(options.waitUntil
        ? {
            backgroundTasks: {
              handler: options.waitUntil,
            },
          }
        : {}),
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await ensurePersonalWorkspaceForUser(options.db, {
              id: user.id,
              name: user.name,
              email: user.email,
            });
          },
        },
      },
    },
    plugins: [
      organization(),
      jwt({
        jwks: {
          keyPairConfig: {
            alg: "EdDSA",
            crv: "Ed25519",
          },
        },
      }),
    ],
  });
}

export interface ResolvedRequestAuth {
  authenticated: boolean;
  actor: ActorContext | null;
  user: UserProfile | null;
  activeWorkspace: WorkspaceMembershipSummary | null;
  workspaces: WorkspaceMembershipSummary[];
  entitlements: WorkspaceEntitlements;
  providers: AuthProvidersInfo;
}

export async function resolveRequestAuth(options: {
  request: Request;
  db: store.D1Queryable;
  env: AuthEnvConfig;
  waitUntil?: (promise: Promise<unknown>) => void;
}): Promise<ResolvedRequestAuth> {
  const { request, db, env, waitUntil } = options;
  const providers = getAuthProvidersInfo(env);
  const authHeader = request.headers.get("authorization");

  if (authHeader !== null) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match) {
      throw new ApiError(
        401,
        "INVALID_AUTHORIZATION",
        "Use Authorization: Bearer <api_key>.",
      );
    }
    const token = match[1].trim();
    if (!token.startsWith(API_KEY_PREFIX)) {
      // Strictly reject non-API-key bearer tokens (including Viewer JWTs) on the management API.
      throw new ApiError(
        401,
        "INVALID_API_KEY",
        "Invalid API key credentials.",
      );
    }
    const authenticated = await authenticateApiKey(db, token, waitUntil);
    const activeWorkspace: WorkspaceMembershipSummary = {
      id: authenticated.workspace.id,
      type: authenticated.workspace.type,
      name: authenticated.workspace.name,
      slug: authenticated.workspace.slug,
      planTier: authenticated.workspace.plan_tier,
      storageUsedBytes: authenticated.workspace.storage_used_bytes,
      createdAt: authenticated.workspace.created_at,
      updatedAt: authenticated.workspace.updated_at,
      role: authenticated.actor.role,
    };

    const requestedWorkspaceId = request.headers
      .get(WORKSPACE_ID_HEADER)
      ?.trim();
    if (
      requestedWorkspaceId &&
      requestedWorkspaceId !== authenticated.actor.workspaceId
    ) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "API key is scoped to a different workspace.",
      );
    }

    const { entitlements } = await resolveWorkspaceEntitlements({
      db,
      kv: env.AUTH_KV,
      workspaceId: activeWorkspace.id,
      fallbackTier: activeWorkspace.planTier,
      waitUntil,
    });
    activeWorkspace.planTier = entitlements.tier;

    return {
      authenticated: true,
      actor: authenticated.actor,
      user: null,
      activeWorkspace,
      workspaces: [activeWorkspace],
      entitlements,
      providers,
    };
  }

  const requestUrl = new URL(request.url);
  const auth = createBetterAuth({ db, env, requestUrl, waitUntil });
  const sessionData = await auth.api.getSession({ headers: request.headers });
  if (!sessionData?.user || !sessionData?.session) {
    return {
      authenticated: false,
      actor: null,
      user: null,
      activeWorkspace: null,
      workspaces: [],
      entitlements: resolveEntitlements("free"),
      providers,
    };
  }

  const user: UserProfile = {
    id: sessionData.user.id,
    email: sessionData.user.email,
    name: sessionData.user.name,
    image: sessionData.user.image ?? null,
    emailVerified: Boolean(sessionData.user.emailVerified),
  };

  let workspaceRows = await store.listUserWorkspaces(db, user.id);
  if (workspaceRows.length === 0) {
    const personal = await ensurePersonalWorkspaceForUser(db, user);
    workspaceRows = [personal];
  }
  const workspaces = workspaceRows.map(toWorkspaceMembershipSummary);

  const requestedWorkspaceId = request.headers
    .get(WORKSPACE_ID_HEADER)
    ?.trim();
  let activeWorkspace: WorkspaceMembershipSummary;
  if (requestedWorkspaceId) {
    const found = workspaces.find((ws) => ws.id === requestedWorkspaceId);
    if (!found) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "You do not have access to the requested workspace.",
      );
    }
    activeWorkspace = found;
  } else {
    activeWorkspace = workspaces[0];
  }

  const actor: ActorContext = {
    userId: user.id,
    workspaceId: activeWorkspace.id,
    role: activeWorkspace.role,
    authMethod: "session",
    scopes: ["*"],
  };

  const { entitlements } = await resolveWorkspaceEntitlements({
    db,
    kv: env.AUTH_KV,
    workspaceId: activeWorkspace.id,
    fallbackTier: activeWorkspace.planTier,
    waitUntil,
  });
  activeWorkspace.planTier = entitlements.tier;

  return {
    authenticated: true,
    actor,
    user,
    activeWorkspace,
    workspaces,
    entitlements,
    providers,
  };
}

export function toSessionResponse(
  auth: ResolvedRequestAuth,
  featureUsage?: WorkspaceFeatureUsageSummary,
): SessionResponse {
  return {
    authenticated: auth.authenticated,
    user: auth.user,
    activeWorkspace: auth.activeWorkspace,
    workspaces: auth.workspaces,
    ...(auth.authenticated
      ? {
          entitlements: toEntitlementsSummary(auth.entitlements),
          ...(featureUsage ? { featureUsage } : {}),
        }
      : {}),
    providers: auth.providers,
  };
}
