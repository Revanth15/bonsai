import {
  ApiError,
  MAX_DEMON_HTML_BYTES,
  MAX_DEMON_STATE_BYTES,
  MAX_HTML_BYTES,
  MAX_STATE_BYTES,
  type PlanTier,
} from "../../contracts/src/index";

export interface WorkspaceEntitlements {
  tier: PlanTier;
  maxDocuments: number;
  maxHtmlBytes: number;
  maxStorageBytes: number;
  maxStateBytes: number;
  maxCloudSyncedDocs: number | null;
  maxVersionHistory: number;
  canRestoreVersions: boolean;
  canUsePasscodeLinks: boolean;
  maxApiKeys: number;
  /**
   * Stage 4 flips quota enforcement on once billing & plan upgrades are active.
   * Per-document payload size caps (`maxHtmlBytes` / `maxStateBytes`) are always enforced.
   */
  enforceQuotas: boolean;
}

export const PLAN_ENTITLEMENTS: Record<
  PlanTier,
  Omit<WorkspaceEntitlements, "enforceQuotas">
> = {
  free: {
    tier: "free",
    maxDocuments: 20,
    maxHtmlBytes: MAX_HTML_BYTES, // 1 MiB
    maxStorageBytes: 25 * 1024 * 1024, // 25 MiB
    maxStateBytes: MAX_STATE_BYTES, // 512 KiB (Stage 4 can refine to 128 KiB if desired)
    maxCloudSyncedDocs: 3,
    maxVersionHistory: 5,
    canRestoreVersions: false,
    canUsePasscodeLinks: false,
    maxApiKeys: 1,
  },
  demon: {
    tier: "demon",
    maxDocuments: 2000,
    maxHtmlBytes: MAX_DEMON_HTML_BYTES, // 10 MiB
    maxStorageBytes: 5 * 1024 * 1024 * 1024, // 5 GiB
    maxStateBytes: MAX_DEMON_STATE_BYTES, // 1 MiB
    maxCloudSyncedDocs: null,
    maxVersionHistory: 30,
    canRestoreVersions: true,
    canUsePasscodeLinks: true,
    maxApiKeys: 10,
  },
  centre: {
    tier: "centre",
    maxDocuments: 10000,
    maxHtmlBytes: MAX_DEMON_HTML_BYTES, // 10 MiB
    maxStorageBytes: 50 * 1024 * 1024 * 1024, // 50 GiB
    maxStateBytes: MAX_DEMON_STATE_BYTES, // 1 MiB
    maxCloudSyncedDocs: null,
    maxVersionHistory: 100,
    canRestoreVersions: true,
    canUsePasscodeLinks: true,
    maxApiKeys: 50,
  },
};

export function resolveEntitlements(
  tier: PlanTier,
  options: { enforceQuotas?: boolean } = {},
): WorkspaceEntitlements {
  return {
    ...PLAN_ENTITLEMENTS[tier],
    enforceQuotas: options.enforceQuotas ?? false,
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
      `HTML exceeds the ${mib} MiB limit.`,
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
      `Plan limit of ${entitlements.maxDocuments} documents reached. Upgrade to continue.`,
      {
        tier: entitlements.tier,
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
      "Workspace storage limit reached. Delete unused files or upgrade your plan.",
      {
        tier: entitlements.tier,
        maxStorageBytes: entitlements.maxStorageBytes,
      },
    );
  }
}
