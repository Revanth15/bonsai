import {
  ApiError,
  DEFAULT_TEXT_SIZE,
  DEFAULT_USER_SETTINGS,
  isAiProviderId,
  isStudyMethodId,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  type AuthIdentifyResponse,
  type ChangePasswordResponse,
  type DeleteAccountResponse,
  type UpdateProfileResponse,
  type UserProfile,
  type UserSettings,
  type UserSettingsResponse,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import {
  StripeBillingProvider,
  type BillingEnvConfig,
  type BillingProvider,
} from "./billing-provider";
import { currentTimestamp, type CoreContext } from "./context";
import { invalidateWorkspaceEntitlementsCache } from "./entitlements";
import { hashPassword, verifyPassword } from "./password";

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

function requireSignedInSession(ctx: CoreContext): string {
  if (!ctx.actor.userId || ctx.actor.authMethod !== "session") {
    throw new ApiError(
      403,
      "SESSION_REQUIRED",
      "Account settings can only be changed from a signed-in browser session.",
    );
  }
  return ctx.actor.userId;
}

function toUserProfile(row: store.UserAccountRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    image: row.image ?? null,
    emailVerified: Boolean(row.email_verified),
    hasPassword: Boolean(row.has_password),
  };
}

export async function updateAccountProfile(
  ctx: CoreContext,
  input: { name: unknown },
): Promise<UpdateProfileResponse> {
  const userId = requireSignedInSession(ctx);

  if (typeof input.name !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "Display name must be a string.");
  }
  const name = input.name.trim();
  if (
    name.length < 1 ||
    name.length > 120 ||
    !name.isWellFormed() ||
    /[\u0000-\u001f\u007f]/.test(name)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Display name must be 1–120 valid characters.",
    );
  }

  const updated = await store.updateUserDisplayName(
    ctx.db,
    userId,
    name,
    currentTimestamp(ctx),
  );
  if (!updated) {
    throw new ApiError(404, "USER_NOT_FOUND", "Account not found.");
  }
  return { user: toUserProfile(updated) };
}

export async function changeAccountPassword(
  ctx: CoreContext,
  input: {
    currentPassword?: unknown;
    newPassword: unknown;
    revokeOtherSessions?: unknown;
  },
  options: { currentSessionId?: string } = {},
): Promise<ChangePasswordResponse> {
  const userId = requireSignedInSession(ctx);

  if (typeof input.newPassword !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "New password must be a string.");
  }
  if (
    input.newPassword.length < MIN_PASSWORD_LENGTH ||
    input.newPassword.length > MAX_PASSWORD_LENGTH
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `New password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
    );
  }

  let revokeOtherSessions = true;
  if (input.revokeOtherSessions !== undefined) {
    if (typeof input.revokeOtherSessions !== "boolean") {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "revokeOtherSessions must be a boolean.",
      );
    }
    revokeOtherSessions = input.revokeOtherSessions;
  }

  const existingCredential = await store.getCredentialAccountByUserId(
    ctx.db,
    userId,
  );
  const now = currentTimestamp(ctx);

  if (existingCredential?.password) {
    if (
      typeof input.currentPassword !== "string" ||
      input.currentPassword.length === 0
    ) {
      throw new ApiError(
        400,
        "INVALID_PASSWORD",
        "Enter your current password to set a new one.",
      );
    }
    const valid = await verifyPassword({
      hash: existingCredential.password,
      password: input.currentPassword,
    });
    if (!valid) {
      throw new ApiError(
        400,
        "INVALID_PASSWORD",
        "Current password is incorrect.",
      );
    }
    if (input.currentPassword === input.newPassword) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "New password must be different from your current password.",
      );
    }
    const nextHash = await hashPassword(input.newPassword);
    await store.updateCredentialPassword(
      ctx.db,
      existingCredential.id,
      nextHash,
      now,
    );
  } else {
    const nextHash = await hashPassword(input.newPassword);
    if (existingCredential) {
      await store.updateCredentialPassword(
        ctx.db,
        existingCredential.id,
        nextHash,
        now,
      );
    } else {
      await store.insertCredentialAccount(ctx.db, {
        id: crypto.randomUUID(),
        userId,
        passwordHash: nextHash,
        now,
      });
    }
  }

  if (revokeOtherSessions && options.currentSessionId) {
    await store.deleteOtherUserSessions(
      ctx.db,
      userId,
      options.currentSessionId,
    );
  }

  return { updated: true, hasPassword: true };
}

export async function deleteAccount(
  ctx: CoreContext,
  input: {
    confirmation: unknown;
    password?: unknown;
  },
  env: { AUTH_KV?: KVNamespace } & BillingEnvConfig,
  baseOrigin: string,
  options: { billingProvider?: BillingProvider } = {},
): Promise<DeleteAccountResponse> {
  const userId = requireSignedInSession(ctx);

  const confirmation =
    typeof input.confirmation === "string" ? input.confirmation.trim() : "";
  if (confirmation !== "CONFIRM" && confirmation !== "DELETE") {
    throw new ApiError(
      400,
      "CONFIRMATION_REQUIRED",
      'Type "CONFIRM" to permanently delete your account.',
    );
  }

  const [userRow, credentialAccount, userWorkspaces] = await Promise.all([
    store.getUserById(ctx.db, userId),
    store.getCredentialAccountByUserId(ctx.db, userId),
    store.listUserWorkspaces(ctx.db, userId),
  ]);

  if (!userRow) {
    throw new ApiError(404, "USER_NOT_FOUND", "Account not found.");
  }

  if (credentialAccount?.password) {
    if (typeof input.password !== "string" || input.password.length === 0) {
      throw new ApiError(
        400,
        "INVALID_PASSWORD",
        "Enter your current password to permanently delete your account.",
      );
    }
    const valid = await verifyPassword({
      hash: credentialAccount.password,
      password: input.password,
    });
    if (!valid) {
      throw new ApiError(400, "INVALID_PASSWORD", "Password is incorrect.");
    }
  }

  // Determine which workspaces belong exclusively to this user and will be wiped.
  const workspacesToDelete: store.UserWorkspaceRow[] = [];
  for (const ws of userWorkspaces) {
    if (ws.type === "personal") {
      workspacesToDelete.push(ws);
      continue;
    }
    const members = await store.listWorkspaceMembers(ctx.db, ws.id);
    const otherMembers = members.filter((m) => m.user_id !== userId);
    if (otherMembers.length === 0) {
      workspacesToDelete.push(ws);
      continue;
    }
    const otherOwners = otherMembers.filter((m) => m.role === "owner");
    if (ws.role === "owner" && otherOwners.length === 0) {
      throw new ApiError(
        409,
        "LAST_WORKSPACE_OWNER",
        `Transfer ownership of "${ws.name}" to another member before deleting your account.`,
        { workspaceId: ws.id, workspaceName: ws.name },
      );
    }
  }

  // Cancel any active recurring Stripe subscriptions on deleted workspaces so
  // the user is never billed after deleting their account.
  const billingProvider =
    options.billingProvider ?? new StripeBillingProvider(env, baseOrigin);
  for (const ws of workspacesToDelete) {
    const sub = await store.getSubscriptionByWorkspace(ctx.db, ws.id);
    if (
      sub &&
      sub.provider === "stripe" &&
      sub.provider_sub_id &&
      sub.billing_cycle !== "semester_pass" &&
      (sub.status === "active" ||
        sub.status === "trialing" ||
        sub.status === "past_due") &&
      billingProvider.cancelSubscription
    ) {
      await billingProvider.cancelSubscription(sub.provider_sub_id);
    }
  }

  // Collect every R2 object key across all workspaces being deleted (both D1
  // records and a full R2 prefix scan of `w/<workspaceId>/` so uploaded PDFs,
  // images, HTML docs, versions, extracted texts, and handwritten work photos
  // are all completely purged).
  const r2Keys = new Set<string>();
  for (const ws of workspacesToDelete) {
    const [dbKeys, prefixKeys] = await Promise.all([
      store.listWorkspaceR2Keys(ctx.db, ws.id),
      store.listBlobKeysByPrefix(ctx.bucket, `w/${ws.id}/`),
    ]);
    for (const key of dbKeys) r2Keys.add(key);
    for (const key of prefixKeys) r2Keys.add(key);
  }

  // Atomically delete FTS5 rows, workspaces (cascading docs/versions/states/
  // attempts/reviews/exams/annotations/API keys/OAuth/subscriptions),
  // verification entries, and the user record (cascading sessions & accounts).
  await store.deleteUserAndWorkspacesAtomic(ctx.db, {
    userId,
    userEmail: userRow.email,
    workspaceIds: workspacesToDelete.map((ws) => ws.id),
  });

  // Purge all R2 blobs, edge cache entries, and KV entitlement cache entries.
  const keysToDelete = Array.from(r2Keys);
  if (keysToDelete.length > 0) {
    await store.deleteBlobs(ctx.bucket, keysToDelete);
    if (ctx.cache) {
      await Promise.allSettled(
        keysToDelete.map((key) =>
          ctx.cache!.delete(store.rawBlobCacheKey(key)),
        ),
      );
    }
  }
  await Promise.allSettled(
    workspacesToDelete.map((ws) =>
      invalidateWorkspaceEntitlementsCache(env.AUTH_KV, ws.id),
    ),
  );

  return {
    deleted: true,
    deletedWorkspaces: workspacesToDelete.length,
    deletedBlobs: keysToDelete.length,
  };
}

// --- Auth Email Identification ---

export async function identifyAuthEmail(
  db: store.D1Queryable,
  emailInput: unknown,
): Promise<AuthIdentifyResponse> {
  if (typeof emailInput !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "Enter a valid email address.");
  }
  const email = emailInput.trim().toLowerCase();
  if (
    email.length < 3 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new ApiError(400, "INVALID_FIELD", "Enter a valid email address.");
  }

  const row = await store.getAuthMethodsByEmail(db, email);
  if (!row) {
    return {
      exists: false,
      methods: { password: false, google: false },
    };
  }
  return {
    exists: true,
    methods: {
      password: Boolean(row.has_password),
      google: Boolean(row.has_google),
    },
  };
}

// --- User Settings (Cloudflare D1 JSON store) ---

const REFERRAL_SOURCE_PATTERN = /^[a-z0-9_-]{1,40}$/;

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 10 || value.length > 64) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}

function isValidTextSize(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= MIN_TEXT_SIZE &&
    value <= MAX_TEXT_SIZE
  );
}

function normalizeUserSettings(raw: unknown): UserSettings {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const out: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    ...(isAiProviderId(obj.preferredAiProvider)
      ? { preferredAiProvider: obj.preferredAiProvider }
      : {}),
    ...(isStudyMethodId(obj.preferredStudyMethod)
      ? { preferredStudyMethod: obj.preferredStudyMethod }
      : {}),
    textSize: isValidTextSize(obj.textSize) ? obj.textSize : DEFAULT_TEXT_SIZE,
  };

  if (typeof obj.quizShowFlag === "boolean") {
    out.quizShowFlag = obj.quizShowFlag;
  }

  if (typeof obj.quizShowConfidence === "boolean") {
    out.quizShowConfidence = obj.quizShowConfidence;
  }

  if (obj.onboardingCompletedAt === null) {
    out.onboardingCompletedAt = null;
  } else if (isValidIsoTimestamp(obj.onboardingCompletedAt)) {
    out.onboardingCompletedAt = obj.onboardingCompletedAt;
  }

  if (obj.referralSource === null) {
    out.referralSource = null;
  } else if (
    typeof obj.referralSource === "string" &&
    REFERRAL_SOURCE_PATTERN.test(obj.referralSource)
  ) {
    out.referralSource = obj.referralSource;
  }

  return out;
}

export async function seedNewUserOnboardingSettings(
  db: store.D1Queryable,
  userId: string,
): Promise<void> {
  const now = new Date().toISOString();
  const initial: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    onboardingCompletedAt: null,
  };
  await store.insertUserSettingsIfAbsent(db, {
    userId,
    settingsJson: JSON.stringify(initial),
    updatedAt: now,
  });
}

function parseSettingsJson(jsonText: string | null | undefined): UserSettings {
  if (!jsonText) return { ...DEFAULT_USER_SETTINGS };
  try {
    return normalizeUserSettings(JSON.parse(jsonText));
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export async function getUserSettingsForUserId(
  db: store.D1Queryable,
  userId: string,
): Promise<UserSettingsResponse> {
  const row = await store.getUserSettingsRow(db, userId);
  return {
    settings: parseSettingsJson(row?.settings_json),
    updatedAt: row?.updated_at ?? null,
  };
}

export async function getAccountSettings(
  ctx: CoreContext,
): Promise<UserSettingsResponse> {
  if (!ctx.actor.userId) {
    throw new ApiError(401, "UNAUTHORIZED", "Authentication required.");
  }
  return getUserSettingsForUserId(ctx.db, ctx.actor.userId);
}

export async function updateAccountSettings(
  ctx: CoreContext,
  input: Record<string, unknown>,
): Promise<UserSettingsResponse> {
  const userId = requireSignedInSession(ctx);

  const existing = await getUserSettingsForUserId(ctx.db, userId);
  const next: UserSettings = { ...existing.settings };

  if ("preferredAiProvider" in input && input.preferredAiProvider !== undefined) {
    if (!isAiProviderId(input.preferredAiProvider)) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "preferredAiProvider must be 'claude', 'chatgpt', or 'gemini'.",
      );
    }
    next.preferredAiProvider = input.preferredAiProvider;
  }

  if (
    "preferredStudyMethod" in input &&
    input.preferredStudyMethod !== undefined
  ) {
    if (!isStudyMethodId(input.preferredStudyMethod)) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "preferredStudyMethod must be 'quizzes', 'flashcards', 'notes', or 'all'.",
      );
    }
    next.preferredStudyMethod = input.preferredStudyMethod;
  }

  if ("textSize" in input && input.textSize !== undefined) {
    if (!isValidTextSize(input.textSize)) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        `textSize must be an integer between ${MIN_TEXT_SIZE} and ${MAX_TEXT_SIZE}.`,
      );
    }
    next.textSize = input.textSize;
  }

  if ("quizShowFlag" in input && input.quizShowFlag !== undefined) {
    if (typeof input.quizShowFlag !== "boolean") {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "quizShowFlag must be a boolean.",
      );
    }
    next.quizShowFlag = input.quizShowFlag;
  }

  if ("quizShowConfidence" in input && input.quizShowConfidence !== undefined) {
    if (typeof input.quizShowConfidence !== "boolean") {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "quizShowConfidence must be a boolean.",
      );
    }
    next.quizShowConfidence = input.quizShowConfidence;
  }

  if ("onboardingCompletedAt" in input && input.onboardingCompletedAt !== undefined) {
    if (input.onboardingCompletedAt === null) {
      next.onboardingCompletedAt = null;
    } else if (isValidIsoTimestamp(input.onboardingCompletedAt)) {
      next.onboardingCompletedAt = new Date(
        Date.parse(input.onboardingCompletedAt),
      ).toISOString();
    } else {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "onboardingCompletedAt must be an ISO timestamp or null.",
      );
    }
  }

  if ("referralSource" in input && input.referralSource !== undefined) {
    if (input.referralSource === null) {
      next.referralSource = null;
    } else if (
      typeof input.referralSource === "string" &&
      REFERRAL_SOURCE_PATTERN.test(input.referralSource.trim().toLowerCase())
    ) {
      next.referralSource = input.referralSource.trim().toLowerCase();
    } else {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "referralSource must be a short identifier string or null.",
      );
    }
  }

  const now = currentTimestamp(ctx);
  await store.upsertUserSettingsRow(ctx.db, {
    userId,
    settingsJson: JSON.stringify(next),
    updatedAt: now,
  });

  return {
    settings: next,
    updatedAt: now,
  };
}
