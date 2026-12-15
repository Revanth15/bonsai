import { betterAuth } from "better-auth";
import { emailOTP, jwt, organization } from "better-auth/plugins";
import {
  API_KEY_PREFIX,
  ApiError,
  WORKSPACE_ID_HEADER,
  type AuthProvidersInfo,
  type SessionResponse,
  type UserProfile,
  type UserSettings,
  type WorkspaceFeatureUsageSummary,
  type WorkspaceMembershipSummary,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import { createD1Kysely } from "../../storage/src/kysely-d1";
import { seedNewUserOnboardingSettings } from "./account";
import { authenticateApiKey } from "./api-keys";
import type { ActorContext } from "./authz";
import { isRevmailConfigured, sendBonsaiOtpEmail } from "./email";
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
  REVMAIL_URL?: string;
  REVMAIL_API_KEY?: string;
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
  const emailDelivery = isRevmailConfigured(env);
  return {
    emailPassword: true,
    google,
    emailVerification: emailDelivery,
    passwordReset: emailDelivery,
  };
}

const SESSION_EXPIRES_IN_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_UPDATE_AGE_MS = 24 * 60 * 60 * 1000;

const sessionHmacKeyCache = new Map<string, Promise<CryptoKey>>();

function getSessionHmacKey(secret: string): Promise<CryptoKey> {
  let cached = sessionHmacKeyCache.get(secret);
  if (!cached) {
    cached = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    sessionHmacKeyCache.set(secret, cached);
  }
  return cached;
}

function parseCookieMap(cookieHeader: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key && !out.has(key)) out.set(key, val);
  }
  return out;
}

/**
 * Verifies Better Auth's signed `session_token` cookie (`encodeURIComponent(token + "." + base64Hmac)`)
 * using WebCrypto HMAC-SHA256 without instantiating Better Auth or Kysely on hot API paths.
 */
async function extractVerifiedSessionToken(
  request: Request,
  secret: string,
  isHttps: boolean,
): Promise<string | null> {
  const cookies = parseCookieMap(request.headers.get("cookie"));
  const rawValue = isHttps
    ? (cookies.get("__Secure-better-auth.session_token") ??
      cookies.get("better-auth.session_token"))
    : (cookies.get("better-auth.session_token") ??
      cookies.get("__Secure-better-auth.session_token"));
  if (!rawValue) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawValue);
  } catch {
    return null;
  }

  const lastDot = decoded.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === decoded.length - 1) return null;
  const token = decoded.slice(0, lastDot);
  const base64Sig = decoded.slice(lastDot + 1);
  if (base64Sig.length !== 44 || !base64Sig.endsWith("=")) return null;

  try {
    const binStr = atob(base64Sig);
    const sigBytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i += 1) {
      sigBytes[i] = binStr.charCodeAt(i);
    }
    const key = await getSessionHmacKey(secret);
    const valid = await crypto.subtle.verify(
      { name: "HMAC", hash: "SHA-256" },
      key,
      sigBytes,
      new TextEncoder().encode(token),
    );
    return valid ? token : null;
  } catch {
    return null;
  }
}

function parseTimestampMs(raw: string | number): number {
  if (typeof raw === "number") return raw;
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) return parsed;
  const asNum = Number(raw);
  return Number.isFinite(asNum) ? asNum : NaN;
}

export function createBetterAuth(options: {
  db: store.D1Queryable;
  env: AuthEnvConfig;
  requestUrl: URL;
  waitUntil?: (promise: Promise<unknown>) => void;
  includeJwt?: boolean;
}) {
  const baseUrl = resolveAuthBaseUrl(options.env, options.requestUrl);
  const secret = resolveAuthSecret(options.env, baseUrl);
  const isHttps = baseUrl.startsWith("https://");
  const googleClientId = options.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = options.env.GOOGLE_CLIENT_SECRET?.trim();
  const emailDeliveryEnabled = isRevmailConfigured(options.env);
  const includeJwt = options.includeJwt ?? true;

  const trustedOrigins = new Set<string>([baseUrl, options.requestUrl.origin]);

  return betterAuth({
    appName: "Bonsai",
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
      requireEmailVerification: emailDeliveryEnabled,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      password: {
        hash: hashPassword,
        verify: verifyPassword,
      },
    },
    ...(emailDeliveryEnabled
      ? {
          emailVerification: {
            sendOnSignUp: true,
            sendOnSignIn: true,
            autoSignInAfterVerification: true,
          },
        }
      : {}),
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
      database: {
        validateSchema: false,
      },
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
            await seedNewUserOnboardingSettings(options.db, user.id);
          },
        },
      },
    },
    plugins: [
      organization(),
      ...(emailDeliveryEnabled
        ? [
            emailOTP({
              otpLength: 6,
              expiresIn: 600,
              allowedAttempts: 5,
              disableSignUp: true,
              overrideDefaultEmailVerification: true,
              sendVerificationOTP: async ({ email, otp, type }) => {
                if (
                  type !== "email-verification" &&
                  type !== "forget-password"
                ) {
                  return;
                }
                try {
                  await sendBonsaiOtpEmail(options.env, {
                    to: email,
                    otp,
                    kind: type,
                    expiresInMinutes: 10,
                  });
                } catch (err) {
                  console.error(
                    `[bonsai:email] failed to send ${type} OTP:`,
                    err instanceof Error ? err.message : String(err),
                  );
                  throw err;
                }
              },
            }),
          ]
        : []),
      ...(includeJwt
        ? [
            jwt({
              jwks: {
                keyPairConfig: {
                  alg: "EdDSA",
                  crv: "Ed25519",
                },
              },
            }),
          ]
        : []),
    ],
  });
}

export interface ResolvedRequestAuth {
  authenticated: boolean;
  sessionId?: string;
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
  skipEntitlements?: boolean;
}): Promise<ResolvedRequestAuth> {
  const {
    request,
    db,
    env,
    waitUntil,
    skipEntitlements = false,
  } = options;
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

    const entitlements = skipEntitlements
      ? resolveEntitlements(activeWorkspace.planTier)
      : (
          await resolveWorkspaceEntitlements({
            db,
            kv: env.AUTH_KV,
            workspaceId: activeWorkspace.id,
            fallbackTier: activeWorkspace.planTier,
            waitUntil,
          })
        ).entitlements;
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
  const baseUrl = resolveAuthBaseUrl(env, requestUrl);
  const secret = resolveAuthSecret(env, baseUrl);
  const isHttps = baseUrl.startsWith("https://");

  const verifiedToken = await extractVerifiedSessionToken(
    request,
    secret,
    isHttps,
  );
  if (!verifiedToken) {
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

  const requestedWorkspaceId = request.headers
    .get(WORKSPACE_ID_HEADER)
    ?.trim();

  // Overlap single-batch session+user+workspaces D1 read with KV entitlements
  // when X-Workspace-Id is provided and entitlements are required.
  const prefetchedEntitlementsPromise =
    !skipEntitlements && requestedWorkspaceId
      ? resolveWorkspaceEntitlements({
          db,
          kv: env.AUTH_KV,
          workspaceId: requestedWorkspaceId,
          waitUntil,
        })
      : null;

  const { session: sessionRow, workspaces: initialWorkspaceRows } =
    await store.getSessionUserAndWorkspacesByToken(db, verifiedToken);

  const nowMs = Date.now();
  if (
    !sessionRow ||
    !Number.isFinite(parseTimestampMs(sessionRow.expires_at)) ||
    parseTimestampMs(sessionRow.expires_at) <= nowMs
  ) {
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

  // Rolling 24h session refresh in the background so hot reads stay zero-write.
  const updatedMs = parseTimestampMs(sessionRow.updated_at);
  if (
    Number.isFinite(updatedMs) &&
    nowMs - updatedMs >= SESSION_UPDATE_AGE_MS
  ) {
    const refreshWork = store
      .touchSessionExpiry(
        db,
        sessionRow.session_id,
        new Date(nowMs + SESSION_EXPIRES_IN_MS).toISOString(),
        new Date(nowMs).toISOString(),
      )
      .catch(() => undefined);
    if (waitUntil) {
      waitUntil(refreshWork);
    } else {
      await refreshWork;
    }
  }

  const user: UserProfile = {
    id: sessionRow.user_id,
    email: sessionRow.email,
    name: sessionRow.name,
    image: sessionRow.image ?? null,
    emailVerified: Boolean(sessionRow.email_verified),
    hasPassword: Boolean(sessionRow.has_password),
  };

  let workspaceRows = initialWorkspaceRows;
  if (workspaceRows.length === 0) {
    const personal = await ensurePersonalWorkspaceForUser(db, user);
    workspaceRows = [personal];
  }
  const workspaces = workspaceRows.map(toWorkspaceMembershipSummary);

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

  const entitlements = skipEntitlements
    ? resolveEntitlements(activeWorkspace.planTier)
    : prefetchedEntitlementsPromise
      ? (await prefetchedEntitlementsPromise).entitlements
      : (
          await resolveWorkspaceEntitlements({
            db,
            kv: env.AUTH_KV,
            workspaceId: activeWorkspace.id,
            fallbackTier: activeWorkspace.planTier,
            waitUntil,
          })
        ).entitlements;
  activeWorkspace.planTier = entitlements.tier;

  return {
    authenticated: true,
    sessionId: sessionRow.session_id,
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
  settings?: UserSettings,
): SessionResponse {
  return {
    authenticated: auth.authenticated,
    user: auth.user,
    ...(auth.authenticated && settings ? { settings } : {}),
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
