import type {
  BillingCycle,
  BillingProviderName,
  PlanTier,
  SubscriptionStatus,
  WorkspaceFeatureUsageSummary,
  WorkspaceSampleFeature,
} from "../../contracts/src/index";
import type { D1Queryable } from "./session";

export interface SubscriptionRow {
  id: string;
  workspace_id: string;
  provider: BillingProviderName;
  provider_customer_id: string;
  provider_sub_id: string | null;
  plan_tier: PlanTier;
  billing_cycle: BillingCycle;
  status: SubscriptionStatus;
  seat_limit: number;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: number;
  last_event_created: number;
  updated_at: string;
}

export interface BillingWebhookEventRow {
  event_id: string;
  provider: string;
  event_type: string;
  processed_at: string;
}

const subscriptionColumns =
  "id,workspace_id,provider,provider_customer_id,provider_sub_id,plan_tier,billing_cycle,status,seat_limit,current_period_start,current_period_end,cancel_at_period_end,last_event_created,updated_at";

export function getSubscriptionByWorkspace(
  db: D1Queryable,
  workspaceId: string,
) {
  return db
    .prepare(
      `SELECT ${subscriptionColumns} FROM subscriptions WHERE workspace_id = ?`,
    )
    .bind(workspaceId)
    .first<SubscriptionRow>();
}

export function getSubscriptionByProviderSubId(
  db: D1Queryable,
  provider: BillingProviderName,
  providerSubId: string,
) {
  return db
    .prepare(
      `SELECT ${subscriptionColumns} FROM subscriptions WHERE provider = ? AND provider_sub_id = ?`,
    )
    .bind(provider, providerSubId)
    .first<SubscriptionRow>();
}

export function getSubscriptionByCustomerId(
  db: D1Queryable,
  provider: BillingProviderName,
  customerId: string,
) {
  return db
    .prepare(
      `SELECT ${subscriptionColumns} FROM subscriptions WHERE provider = ? AND provider_customer_id = ? ORDER BY updated_at DESC LIMIT 1`,
    )
    .bind(provider, customerId)
    .first<SubscriptionRow>();
}

export async function hasProcessedWebhookEvent(
  db: D1Queryable,
  eventId: string,
): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 AS ok FROM billing_webhook_events WHERE event_id = ?")
    .bind(eventId)
    .first<{ ok: number }>();
  return Boolean(row);
}

/**
 * Records a webhook event as processed without mutating subscriptions
 * (used for ignored, unrecognized, or out-of-order stale events).
 * Returns false if the event was already recorded.
 */
export async function recordWebhookEventOnly(
  db: D1Queryable,
  event: BillingWebhookEventRow,
): Promise<boolean> {
  const res = await db
    .prepare(
      "INSERT OR IGNORE INTO billing_webhook_events (event_id, provider, event_type, processed_at) VALUES (?, ?, ?, ?)",
    )
    .bind(event.event_id, event.provider, event.event_type, event.processed_at)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /UNIQUE constraint failed/i.test(msg);
}

/**
 * Atomically records the webhook event ID, upserts the workspace subscription,
 * and updates `workspaces.plan_tier` in a single D1 batch transaction.
 *
 * Because `billing_webhook_events.event_id` is a PRIMARY KEY without OR IGNORE,
 * concurrent duplicate deliveries roll back atomically and return `{ duplicate: true }`.
 */
export async function applySubscriptionWebhookTransaction(
  db: D1Queryable,
  params: {
    event: BillingWebhookEventRow;
    extraEventIds?: ReadonlyArray<BillingWebhookEventRow>;
    subscription: SubscriptionRow;
    effectiveWorkspacePlanTier: PlanTier;
    now: string;
  },
): Promise<{ duplicate: boolean }> {
  const { event, extraEventIds, subscription, effectiveWorkspacePlanTier, now } =
    params;
  try {
    const statements = [
      db
        .prepare(
          "INSERT INTO billing_webhook_events (event_id, provider, event_type, processed_at) VALUES (?, ?, ?, ?)",
        )
        .bind(
          event.event_id,
          event.provider,
          event.event_type,
          event.processed_at,
        ),
      ...(extraEventIds ?? []).map((extra) =>
        db
          .prepare(
            "INSERT INTO billing_webhook_events (event_id, provider, event_type, processed_at) VALUES (?, ?, ?, ?)",
          )
          .bind(
            extra.event_id,
            extra.provider,
            extra.event_type,
            extra.processed_at,
          ),
      ),
      db
        .prepare(
          `INSERT INTO subscriptions (
            id, workspace_id, provider, provider_customer_id, provider_sub_id,
            plan_tier, billing_cycle, status, seat_limit,
            current_period_start, current_period_end, cancel_at_period_end,
            last_event_created, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(workspace_id) DO UPDATE SET
            provider = excluded.provider,
            provider_customer_id = excluded.provider_customer_id,
            provider_sub_id = excluded.provider_sub_id,
            plan_tier = excluded.plan_tier,
            billing_cycle = excluded.billing_cycle,
            status = excluded.status,
            seat_limit = excluded.seat_limit,
            current_period_start = excluded.current_period_start,
            current_period_end = excluded.current_period_end,
            cancel_at_period_end = excluded.cancel_at_period_end,
            last_event_created = excluded.last_event_created,
            updated_at = excluded.updated_at`,
        )
        .bind(
          subscription.id,
          subscription.workspace_id,
          subscription.provider,
          subscription.provider_customer_id,
          subscription.provider_sub_id,
          subscription.plan_tier,
          subscription.billing_cycle,
          subscription.status,
          subscription.seat_limit,
          subscription.current_period_start,
          subscription.current_period_end,
          subscription.cancel_at_period_end,
          subscription.last_event_created,
          subscription.updated_at,
        ),
      db
        .prepare(
          "UPDATE workspaces SET plan_tier = ?, updated_at = ? WHERE id = ?",
        )
        .bind(effectiveWorkspacePlanTier, now, subscription.workspace_id),
    ];
    await db.batch(statements);
    return { duplicate: false };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      if (await hasProcessedWebhookEvent(db, event.event_id)) {
        return { duplicate: true };
      }
      for (const extra of extraEventIds ?? []) {
        if (await hasProcessedWebhookEvent(db, extra.event_id)) {
          return { duplicate: true };
        }
      }
    }
    throw err;
  }
}

/**
 * Transitions an expired semester pass, canceled-past-period-end, or past-grace
 * subscription to `expired` and downgrades `workspaces.plan_tier` to `free`.
 */
export async function expireWorkspaceSubscription(
  db: D1Queryable,
  workspaceId: string,
  now: string,
): Promise<void> {
  await db.batch([
    db
      .prepare(
        "UPDATE subscriptions SET status = 'expired', cancel_at_period_end = 0, updated_at = ? WHERE workspace_id = ? AND status != 'expired'",
      )
      .bind(now, workspaceId),
    db
      .prepare(
        "UPDATE workspaces SET plan_tier = 'free', updated_at = ? WHERE id = ? AND plan_tier != 'free'",
      )
      .bind(now, workspaceId),
  ]);
}

export async function getWorkspaceFeatureUsage(
  db: D1Queryable,
  workspaceId: string,
): Promise<WorkspaceFeatureUsageSummary> {
  const rows = (
    await db
      .prepare(
        "SELECT feature, used_count FROM workspace_feature_usage WHERE workspace_id = ?",
      )
      .bind(workspaceId)
      .all<{ feature: WorkspaceSampleFeature; used_count: number }>()
  ).results;

  const usage: WorkspaceFeatureUsageSummary = {
    examRunsUsed: 0,
    retryDrillsUsed: 0,
    pdfExportsUsed: 0,
  };
  for (const row of rows) {
    if (row.feature === "exam_runs") {
      usage.examRunsUsed = Number(row.used_count);
    } else if (row.feature === "retry_drills") {
      usage.retryDrillsUsed = Number(row.used_count);
    } else if (row.feature === "pdf_exports") {
      usage.pdfExportsUsed = Number(row.used_count);
    }
  }
  return usage;
}

/**
 * Atomically consumes 1 allowance unit for a workspace sample feature if and only if
 * `used_count < limit`. Returns `{ allowed: true, usedCount }` on success, or
 * `{ allowed: false, usedCount: limit }` when the allowance is exhausted.
 */
export async function consumeWorkspaceFeatureUsage(
  db: D1Queryable,
  workspaceId: string,
  feature: WorkspaceSampleFeature,
  limit: number,
  now: string,
): Promise<{ allowed: boolean; usedCount: number }> {
  if (limit <= 0) {
    return { allowed: false, usedCount: 0 };
  }
  const row = await db
    .prepare(
      `INSERT INTO workspace_feature_usage (workspace_id, feature, used_count, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(workspace_id, feature) DO UPDATE SET
         used_count = used_count + 1,
         updated_at = excluded.updated_at
       WHERE workspace_feature_usage.used_count < ?
       RETURNING used_count`,
    )
    .bind(workspaceId, feature, now, limit)
    .first<{ used_count: number }>();

  if (!row) {
    return { allowed: false, usedCount: limit };
  }
  return { allowed: true, usedCount: Number(row.used_count) };
}

export async function refundWorkspaceFeatureUsage(
  db: D1Queryable,
  workspaceId: string,
  feature: WorkspaceSampleFeature,
  now: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE workspace_feature_usage
       SET used_count = MAX(0, used_count - 1), updated_at = ?
       WHERE workspace_id = ? AND feature = ?`,
    )
    .bind(now, workspaceId, feature)
    .run();
}
