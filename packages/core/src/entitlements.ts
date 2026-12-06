import {
  ApiError,
  MAX_BLOOM_FILE_BYTES,
  MAX_BLOOM_HTML_BYTES,
  MAX_BLOOM_STATE_BYTES,
  MAX_FILE_BYTES,
  MAX_FREE_STATE_BYTES,
  MAX_HTML_BYTES,
  type BillingCycle,
  type PlanTier,
  type SubscriptionStatus,
  type WorkspaceEntitlementsSummary,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";

export const ENTITLEMENTS_KV_PREFIX = "ent:v1:";
export const ENTITLEMENTS_KV_TTL_SECONDS = 300;
/**
 * 3-day dunning grace period for `past_due` subscriptions so transient card
 * payment retries never lock out a student mid-study session.
 */
export const PAST_DUE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

export type GatedFeature =
  | "version_restore"
  | "passcode_links"
  | "exam_mode"
  | "mistake_bank"
  | "growth_analytics"
  | "pdf_export";

export interface WorkspaceEntitlements extends WorkspaceEntitlementsSummary {
  /**
   * Stage 4 flips quota & feature enforcement ON by default.
   * Per-document payload size caps (`maxHtmlBytes` / `maxStateBytes`) are always enforced.
   */
  enforceQuotas: boolean;
}

export const PLAN_ENTITLEMENTS: Record<PlanTier, WorkspaceEntitlementsSummary> =
  {
    free: {
      tier: "free",
      maxDocuments: 20,
      maxHtmlBytes: MAX_HTML_BYTES, // 1 MiB
      maxFileBytes: MAX_FILE_BYTES, // 10 MiB
      maxStorageBytes: 25 * 1024 * 1024, // 25 MiB
      maxStateBytes: MAX_FREE_STATE_BYTES, // 128 KiB
      maxCloudSyncedDocs: 3,
      maxVersionHistory: 5,
      canRestoreVersions: false,
      canUsePasscodeLinks: false,
      canUseExamMode: true,
      maxExamRuns: null,
      canUseMistakeBank: true,
      maxRetryDrills: 1,
      canUseGrowthAnalytics: true,
      canUseMcpGrowthTools: false,
      canExportPdf: true,
      maxPdfExports: 2,
      pdfExportWatermark: true,
      maxApiKeys: 1,
      seatLimit: 1,
    },
    bloom: {
      tier: "bloom",
      maxDocuments: 2000,
      maxHtmlBytes: MAX_BLOOM_HTML_BYTES, // 10 MiB
      maxFileBytes: MAX_BLOOM_FILE_BYTES, // 25 MiB
      maxStorageBytes: 5 * 1024 * 1024 * 1024, // 5 GiB
      maxStateBytes: MAX_BLOOM_STATE_BYTES, // 1 MiB
      maxCloudSyncedDocs: null,
      maxVersionHistory: 30,
      canRestoreVersions: true,
      canUsePasscodeLinks: true,
      canUseExamMode: true,
      maxExamRuns: null,
      canUseMistakeBank: true,
      maxRetryDrills: null,
      canUseGrowthAnalytics: true,
      canUseMcpGrowthTools: true,
      canExportPdf: true,
      maxPdfExports: null,
      pdfExportWatermark: false,
      maxApiKeys: 10,
      seatLimit: 1,
    },
    centre: {
      tier: "centre",
      maxDocuments: 10000,
      maxHtmlBytes: MAX_BLOOM_HTML_BYTES, // 10 MiB
      maxFileBytes: MAX_BLOOM_FILE_BYTES, // 25 MiB
      maxStorageBytes: 50 * 1024 * 1024 * 1024, // 50 GiB
      maxStateBytes: MAX_BLOOM_STATE_BYTES, // 1 MiB
      maxCloudSyncedDocs: null,
      maxVersionHistory: 100,
      canRestoreVersions: true,
      canUsePasscodeLinks: true,
      canUseExamMode: true,
      maxExamRuns: null,
      canUseMistakeBank: true,
      maxRetryDrills: null,
      canUseGrowthAnalytics: true,
      canUseMcpGrowthTools: true,
      canExportPdf: true,
      maxPdfExports: null,
      pdfExportWatermark: false,
      maxApiKeys: 50,
      seatLimit: 25,
    },
  };

export function resolveEntitlements(
  tier: PlanTier,
  options: { enforceQuotas?: boolean; seatLimit?: number } = {},
): WorkspaceEntitlements {
  const base = PLAN_ENTITLEMENTS[tier] ?? PLAN_ENTITLEMENTS.free;
  return {
    ...base,
    seatLimit:
      options.seatLimit !== undefined && options.seatLimit >= 1
        ? options.seatLimit
        : base.seatLimit,
    enforceQuotas: options.enforceQuotas ?? true,
  };
}

export function toEntitlementsSummary(
  entitlements: WorkspaceEntitlements,
): WorkspaceEntitlementsSummary {
  const { enforceQuotas: _omit, ...summary } = entitlements;
  return summary;
}

export interface CachedWorkspacePlan {
  v: 1;
  tier: PlanTier;
  seatLimit: number;
  /**
   * ISO-8601 timestamp after which this entitlement expires unless renewed.
   * Always set for `semester_pass`, `canceled`, and `past_due` (period end + grace).
   */
  effectiveUntil: string | null;
  subscriptionStatus: SubscriptionStatus | null;
  billingCycle: BillingCycle | null;
  cachedAt: number;
}

function entitlementsKvKey(workspaceId: string): string {
  return `${ENTITLEMENTS_KV_PREFIX}${workspaceId}`;
}

export function evaluateSubscriptionState(
  sub: store.SubscriptionRow,
  nowMs: number,
): {
  effectiveTier: PlanTier;
  effectiveUntil: string | null;
  seatLimit: number;
  needsExpiration: boolean;
} {
  const periodEndMs = Date.parse(sub.current_period_end);
  const validPeriodEnd = Number.isFinite(periodEndMs);

  if (sub.status === "expired") {
    return {
      effectiveTier: "free",
      effectiveUntil: null,
      seatLimit: 1,
      needsExpiration: false,
    };
  }

  if (sub.status === "active" || sub.status === "trialing") {
    if (sub.billing_cycle === "semester_pass") {
      if (validPeriodEnd && periodEndMs <= nowMs) {
        return {
          effectiveTier: "free",
          effectiveUntil: null,
          seatLimit: 1,
          needsExpiration: true,
        };
      }
      return {
        effectiveTier: sub.plan_tier,
        effectiveUntil: validPeriodEnd ? sub.current_period_end : null,
        seatLimit: sub.seat_limit,
        needsExpiration: false,
      };
    }
    return {
      effectiveTier: sub.plan_tier,
      effectiveUntil: null,
      seatLimit: sub.seat_limit,
      needsExpiration: false,
    };
  }

  if (sub.status === "past_due") {
    const graceEndMs = validPeriodEnd ? periodEndMs + PAST_DUE_GRACE_MS : 0;
    if (graceEndMs > nowMs) {
      return {
        effectiveTier: sub.plan_tier,
        effectiveUntil: new Date(graceEndMs).toISOString(),
        seatLimit: sub.seat_limit,
        needsExpiration: false,
      };
    }
    return {
      effectiveTier: "free",
      effectiveUntil: null,
      seatLimit: 1,
      needsExpiration: true,
    };
  }

  // status === "canceled": honor paid access until `current_period_end`.
  if (validPeriodEnd && periodEndMs > nowMs) {
    return {
      effectiveTier: sub.plan_tier,
      effectiveUntil: sub.current_period_end,
      seatLimit: sub.seat_limit,
      needsExpiration: false,
    };
  }
  return {
    effectiveTier: "free",
    effectiveUntil: null,
    seatLimit: 1,
    needsExpiration: true,
  };
}

function isCachedPlanExpired(
  cached: CachedWorkspacePlan,
  nowMs: number,
): boolean {
  if (!cached.effectiveUntil) return false;
  const endMs = Date.parse(cached.effectiveUntil);
  return Number.isFinite(endMs) && endMs <= nowMs;
}

export async function invalidateWorkspaceEntitlementsCache(
  kv: KVNamespace | undefined,
  workspaceId: string,
): Promise<void> {
  if (!kv) return;
  try {
    await kv.delete(entitlementsKvKey(workspaceId));
  } catch {
    // Best-effort cache invalidation; D1 remains source of truth.
  }
}

export async function writeWorkspaceEntitlementsCache(
  kv: KVNamespace | undefined,
  workspaceId: string,
  payload: CachedWorkspacePlan,
  nowMs = Date.now(),
): Promise<void> {
  if (!kv) return;
  let ttl = ENTITLEMENTS_KV_TTL_SECONDS;
  if (payload.effectiveUntil) {
    const remainingSec = Math.floor(
      (Date.parse(payload.effectiveUntil) - nowMs) / 1000,
    );
    if (remainingSec > 0) {
      ttl = Math.max(60, Math.min(ENTITLEMENTS_KV_TTL_SECONDS, remainingSec));
    }
  }
  try {
    await kv.put(entitlementsKvKey(workspaceId), JSON.stringify(payload), {
      expirationTtl: ttl,
    });
  } catch {
    // Non-fatal; next request reads D1.
  }
}

/**
 * Resolves effective `WorkspaceEntitlements` from KV cache -> D1 subscription/workspace.
 * Never calls Stripe on hot request paths. Lazily expires elapsed Semester Passes,
 * canceled subscriptions past period end, and past-due subscriptions past grace period.
 */
export async function resolveWorkspaceEntitlements(options: {
  db: store.D1Queryable;
  kv?: KVNamespace;
  workspaceId: string;
  fallbackTier?: PlanTier;
  enforceQuotas?: boolean;
  nowMs?: number;
  waitUntil?: (promise: Promise<unknown>) => void;
}): Promise<{ entitlements: WorkspaceEntitlements; source: "kv" | "d1" }> {
  const { db, kv, workspaceId, waitUntil } = options;
  const enforceQuotas = options.enforceQuotas ?? true;
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const key = entitlementsKvKey(workspaceId);

  if (kv) {
    try {
      const cached = await kv.get<CachedWorkspacePlan>(key, "json");
      if (cached && cached.v === 1) {
        if (isCachedPlanExpired(cached, nowMs)) {
          const expireWork = store
            .expireWorkspaceSubscription(db, workspaceId, nowIso)
            .then(() => invalidateWorkspaceEntitlementsCache(kv, workspaceId))
            .catch(() => undefined);
          if (waitUntil) {
            waitUntil(expireWork);
          } else {
            await expireWork;
          }
          return {
            entitlements: resolveEntitlements("free", { enforceQuotas }),
            source: "kv",
          };
        }
        return {
          entitlements: resolveEntitlements(cached.tier, {
            enforceQuotas,
            seatLimit: cached.seatLimit,
          }),
          source: "kv",
        };
      }
    } catch {
      // Fall through to D1 if KV is transiently unavailable.
    }
  }

  const [workspace, subscription] = await Promise.all([
    store.getWorkspace(db, workspaceId),
    store.getSubscriptionByWorkspace(db, workspaceId),
  ]);

  let effectiveTier: PlanTier =
    workspace?.plan_tier ?? options.fallbackTier ?? "free";
  let effectiveUntil: string | null = null;
  let seatLimit = PLAN_ENTITLEMENTS[effectiveTier].seatLimit;

  if (subscription) {
    const evaluated = evaluateSubscriptionState(subscription, nowMs);
    effectiveTier = evaluated.effectiveTier;
    effectiveUntil = evaluated.effectiveUntil;
    seatLimit = evaluated.seatLimit;

    if (evaluated.needsExpiration) {
      const expireWork = store
        .expireWorkspaceSubscription(db, workspaceId, nowIso)
        .then(() => invalidateWorkspaceEntitlementsCache(kv, workspaceId))
        .catch(() => undefined);
      if (waitUntil) {
        waitUntil(expireWork);
      } else {
        await expireWork;
      }
    }
  }

  const cachePayload: CachedWorkspacePlan = {
    v: 1,
    tier: effectiveTier,
    seatLimit,
    effectiveUntil,
    subscriptionStatus: subscription?.status ?? null,
    billingCycle: subscription?.billing_cycle ?? null,
    cachedAt: nowMs,
  };

  if (kv) {
    const putWork = writeWorkspaceEntitlementsCache(
      kv,
      workspaceId,
      cachePayload,
      nowMs,
    );
    if (waitUntil) {
      waitUntil(putWork);
    } else {
      await putWork;
    }
  }

  return {
    entitlements: resolveEntitlements(effectiveTier, {
      enforceQuotas,
      seatLimit,
    }),
    source: "d1",
  };
}

export function assertHtmlWithinLimit(
  sizeBytes: number,
  entitlements: WorkspaceEntitlements,
): void {
  if (sizeBytes > entitlements.maxHtmlBytes) {
    const mib = Math.round(entitlements.maxHtmlBytes / (1024 * 1024));
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      `HTML exceeds the ${mib} MiB limit for the ${entitlements.tier} plan.`,
      {
        tier: entitlements.tier,
        maxHtmlBytes: entitlements.maxHtmlBytes,
      },
    );
  }
}

export function assertFileWithinLimit(
  sizeBytes: number,
  entitlements: WorkspaceEntitlements,
): void {
  if (sizeBytes > entitlements.maxFileBytes) {
    const mib = Math.round(entitlements.maxFileBytes / (1024 * 1024));
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      `File exceeds the ${mib} MiB limit for the ${entitlements.tier} plan.`,
      {
        tier: entitlements.tier,
        maxFileBytes: entitlements.maxFileBytes,
      },
    );
  }
}

export function assertDocumentCountWithinQuota(
  currentDocumentCount: number,
  entitlements: WorkspaceEntitlements,
): void {
  if (!entitlements.enforceQuotas) return;
  if (currentDocumentCount >= entitlements.maxDocuments) {
    throw new ApiError(
      403,
      "DOCUMENT_QUOTA_EXCEEDED",
      `Plan limit of ${entitlements.maxDocuments} documents reached. Upgrade to Bloom for unlimited documents.`,
      {
        tier: entitlements.tier,
        requiredTier: "bloom",
        maxDocuments: entitlements.maxDocuments,
      },
    );
  }
}

export function assertStorageWithinQuota(
  currentStorageBytes: number,
  addedBytes: number,
  entitlements: WorkspaceEntitlements,
): void {
  if (!entitlements.enforceQuotas) return;
  if (currentStorageBytes + addedBytes > entitlements.maxStorageBytes) {
    throw new ApiError(
      403,
      "STORAGE_QUOTA_EXCEEDED",
      "Workspace storage limit reached. Delete unused files or upgrade to Bloom for 5 GiB of storage.",
      {
        tier: entitlements.tier,
        requiredTier: "bloom",
        maxStorageBytes: entitlements.maxStorageBytes,
      },
    );
  }
}

export function assertApiKeyWithinQuota(
  activeKeyCount: number,
  entitlements: WorkspaceEntitlements,
): void {
  if (!entitlements.enforceQuotas) return;
  if (activeKeyCount >= entitlements.maxApiKeys) {
    throw new ApiError(
      403,
      "API_KEY_QUOTA_EXCEEDED",
      `Plan limit of ${entitlements.maxApiKeys} active API key${entitlements.maxApiKeys === 1 ? "" : "s"} reached. Revoke an existing key or upgrade to Bloom.`,
      {
        tier: entitlements.tier,
        requiredTier: "bloom",
        maxApiKeys: entitlements.maxApiKeys,
      },
    );
  }
}

export function assertCloudSyncWithinQuota(
  syncedDocumentCount: number,
  entitlements: WorkspaceEntitlements,
): void {
  if (!entitlements.enforceQuotas) return;
  if (entitlements.maxCloudSyncedDocs === null) return;
  if (syncedDocumentCount >= entitlements.maxCloudSyncedDocs) {
    throw new ApiError(
      403,
      "CLOUD_SYNC_QUOTA_EXCEEDED",
      `Free plan supports cloud sync on up to ${entitlements.maxCloudSyncedDocs} documents. Upgrade to Bloom for unlimited cloud sync.`,
      {
        tier: entitlements.tier,
        requiredTier: "bloom",
        maxCloudSyncedDocs: entitlements.maxCloudSyncedDocs,
      },
    );
  }
}

export function assertFeatureEnabled(
  enabled: boolean,
  feature: GatedFeature,
  message: string,
  entitlements: WorkspaceEntitlements,
): void {
  if (!entitlements.enforceQuotas) return;
  if (!enabled) {
    throw new ApiError(403, "PLAN_UPGRADE_REQUIRED", message, {
      feature,
      tier: entitlements.tier,
      requiredTier: "bloom",
    });
  }
}
