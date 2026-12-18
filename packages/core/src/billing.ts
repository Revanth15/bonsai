import {
  ApiError,
  type BillingStatusResponse,
  type CheckoutPlanId,
  type CheckoutSessionResponse,
  type ConfirmCheckoutResponse,
  type PlanTier,
  type PortalSessionResponse,
  type SubscriptionSummary,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import { assertPermission, hasPermission } from "./authz";
import {
  SEMESTER_PASS_DURATION_MS,
  StripeBillingProvider,
  type BillingEnvConfig,
  type BillingProvider,
  type NormalizedBillingEvent,
} from "./billing-provider";
import { currentTimestamp, type CoreContext } from "./context";
import {
  evaluateSubscriptionState,
  invalidateWorkspaceEntitlementsCache,
  resolveWorkspaceEntitlements,
  toEntitlementsSummary,
} from "./entitlements";

const VALID_CHECKOUT_PLANS = new Set<CheckoutPlanId>([
  "bloom_monthly",
  "bloom_annual",
  "bloom_semester_pass",
  "centre_monthly",
  "centre_annual",
]);

const CHECKOUT_SESSION_ID_REGEX = /^cs_(test_|live_)?[A-Za-z0-9_]{8,128}$/;

function checkoutSessionDedupEventId(sessionId: string): string {
  return `checkout_session:${sessionId}`;
}

/**
 * Appends `session_id={CHECKOUT_SESSION_ID}` to a validated success URL while
 * preserving the literal `{CHECKOUT_SESSION_ID}` placeholder required by Stripe
 * (which `new URL()` would otherwise percent-encode).
 */
function appendCheckoutSessionIdPlaceholder(url: string): string {
  if (url.includes("{CHECKOUT_SESSION_ID}")) return url;
  const parsed = new URL(url);
  if (parsed.searchParams.has("session_id")) return url;
  const hashIdx = url.indexOf("#");
  const base = hashIdx === -1 ? url : url.slice(0, hashIdx);
  const hash = hashIdx === -1 ? "" : url.slice(hashIdx);
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}session_id={CHECKOUT_SESSION_ID}${hash}`;
}

export function toSubscriptionSummary(
  row: store.SubscriptionRow,
): SubscriptionSummary {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    provider: row.provider,
    planTier: row.plan_tier,
    billingCycle: row.billing_cycle,
    status: row.status,
    seatLimit: row.seat_limit,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end === 1,
    updatedAt: row.updated_at,
  };
}

/**
 * Validates that a caller-supplied return/success/cancel path is strictly a
 * relative app path (never an external URL or protocol-relative `//evil.com`)
 * to prevent open-redirect vulnerabilities in Stripe Checkout & Portal flows.
 */
function resolveSafeReturnUrl(
  baseOrigin: string,
  pathInput: unknown,
  defaultPath: string,
): string {
  if (pathInput === undefined || pathInput === null || pathInput === "") {
    return `${baseOrigin}${defaultPath}`;
  }
  if (typeof pathInput !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "Return path must be a string.");
  }
  const trimmed = pathInput.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed) ||
    trimmed.length > 512
  ) {
    throw new ApiError(
      400,
      "INVALID_RETURN_URL",
      "Return path must be a safe relative path starting with '/'.",
    );
  }
  const resolved = new URL(trimmed, baseOrigin);
  if (resolved.origin !== new URL(baseOrigin).origin) {
    throw new ApiError(
      400,
      "INVALID_RETURN_URL",
      "Cross-origin billing redirect URLs are not permitted.",
    );
  }
  return resolved.toString();
}

export async function getWorkspaceBillingStatus(
  ctx: CoreContext,
  env: BillingEnvConfig,
  origin: string,
  provider?: BillingProvider,
): Promise<BillingStatusResponse> {
  assertPermission(ctx.actor, "workspace:read");
  const billingProvider = provider ?? new StripeBillingProvider(env, origin);

  const [
    workspace,
    subscription,
    documentCount,
    cloudSyncedDocCount,
    activeApiKeyCount,
    featureUsage,
  ] = await Promise.all([
    store.getWorkspace(ctx.db, ctx.actor.workspaceId),
    store.getSubscriptionByWorkspace(ctx.db, ctx.actor.workspaceId),
    store.countWorkspaceDocuments(ctx.db, ctx.actor.workspaceId),
    store.countWorkspaceCloudSyncedDocuments(ctx.db, ctx.actor.workspaceId),
    store.countActiveWorkspaceApiKeys(ctx.db, ctx.actor.workspaceId),
    store.getWorkspaceFeatureUsage(ctx.db, ctx.actor.workspaceId),
  ]);

  if (!workspace) {
    throw new ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  }

  return {
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    workspaceType: workspace.type,
    planTier: ctx.entitlements.tier,
    entitlements: toEntitlementsSummary(ctx.entitlements),
    usage: {
      documentCount,
      storageUsedBytes: workspace.storage_used_bytes,
      cloudSyncedDocCount,
      activeApiKeyCount,
      ...featureUsage,
    },
    subscription: subscription ? toSubscriptionSummary(subscription) : null,
    stripeConfigured: billingProvider.isCheckoutConfigured(),
    canManageBilling:
      ctx.actor.authMethod === "session" &&
      hasPermission(ctx.actor, "workspace:manage"),
    offers: billingProvider.getPlanOffers(),
  };
}

export interface CreateCheckoutSessionRequest {
  planId: unknown;
  seats?: unknown;
  successPath?: unknown;
  cancelPath?: unknown;
}

export async function createWorkspaceCheckoutSession(
  ctx: CoreContext,
  input: CreateCheckoutSessionRequest,
  env: BillingEnvConfig,
  baseOrigin: string,
  options: {
    userEmail?: string | null;
    currency?: "usd" | "sgd";
    provider?: BillingProvider;
  } = {},
): Promise<CheckoutSessionResponse> {
  if (!ctx.actor.userId || ctx.actor.authMethod !== "session") {
    throw new ApiError(
      403,
      "SESSION_REQUIRED",
      "Billing checkout can only be started from a signed-in browser session.",
    );
  }
  assertPermission(ctx.actor, "workspace:manage");

  if (
    typeof input.planId !== "string" ||
    !VALID_CHECKOUT_PLANS.has(input.planId as CheckoutPlanId)
  ) {
    throw new ApiError(
      400,
      "INVALID_PLAN",
      "planId must be one of: bloom_monthly, bloom_annual, bloom_semester_pass, centre_monthly, centre_annual.",
    );
  }
  const planId = input.planId as CheckoutPlanId;

  let seats = 1;
  if (input.seats !== undefined && input.seats !== null) {
    if (
      typeof input.seats !== "number" ||
      !Number.isInteger(input.seats) ||
      input.seats < 1 ||
      input.seats > 500
    ) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        "seats must be an integer between 1 and 500.",
      );
    }
    seats = input.seats;
  }
  if (planId.startsWith("bloom_") && seats !== 1) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Bloom plans are single-seat. Use a Centre plan for multi-seat workspaces.",
    );
  }

  const workspace = await store.getWorkspace(ctx.db, ctx.actor.workspaceId);
  if (!workspace) {
    throw new ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  }

  const existingSub = await store.getSubscriptionByWorkspace(
    ctx.db,
    workspace.id,
  );
  const successUrl = appendCheckoutSessionIdPlaceholder(
    resolveSafeReturnUrl(
      baseOrigin,
      input.successPath,
      "/settings/billing?billing=success",
    ),
  );
  const cancelUrl = resolveSafeReturnUrl(
    baseOrigin,
    input.cancelPath,
    "/settings/billing?billing=canceled",
  );

  const billingProvider =
    options.provider ?? new StripeBillingProvider(env, baseOrigin);

  // Scoped idempotency key prevents accidental duplicate Stripe sessions on rapid double-clicks
  // while allowing intentional retries in new 10-second windows.
  const bucket = Math.floor(Date.now() / 10_000);
  const currency =
    options.currency === "sgd" && planId.startsWith("bloom_")
      ? "sgd"
      : undefined;
  const idempotencyKey = `chk_${workspace.id}_${planId}_${seats}_${currency ?? "usd"}_${bucket}`;

  return billingProvider.createCheckoutSession({
    workspaceId: workspace.id,
    userId: ctx.actor.userId,
    userEmail: options.userEmail ?? null,
    planId,
    seats,
    currency,
    existingCustomerId: existingSub?.provider_customer_id ?? null,
    successUrl,
    cancelUrl,
    idempotencyKey,
  });
}

/**
 * Directly verifies a Stripe Checkout Session upon return to the app so paid
 * upgrades activate immediately without waiting for asynchronous webhook delivery.
 * Uses the same deterministic `checkout_session:<id>` deduplication key as
 * `handleBillingWebhook` so subsequent webhooks never double-apply Semester Passes.
 */
export async function confirmWorkspaceCheckoutSession(
  ctx: CoreContext,
  input: { sessionId: unknown },
  env: BillingEnvConfig,
  baseOrigin: string,
  options: {
    kv?: KVNamespace;
    provider?: BillingProvider;
    nowMs?: number;
  } = {},
): Promise<ConfirmCheckoutResponse> {
  if (!ctx.actor.userId || ctx.actor.authMethod !== "session") {
    throw new ApiError(
      403,
      "SESSION_REQUIRED",
      "Billing checkout confirmation requires a signed-in browser session.",
    );
  }
  assertPermission(ctx.actor, "workspace:manage");

  if (
    typeof input.sessionId !== "string" ||
    !CHECKOUT_SESSION_ID_REGEX.test(input.sessionId.trim())
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "A valid Stripe Checkout session ID is required.",
    );
  }
  const sessionId = input.sessionId.trim();
  const workspaceId = ctx.actor.workspaceId;
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const billingProvider =
    options.provider ?? new StripeBillingProvider(env, baseOrigin);

  const buildFreshBillingStatus = async (): Promise<BillingStatusResponse> => {
    const resolved = await resolveWorkspaceEntitlements({
      db: ctx.db,
      kv: options.kv,
      workspaceId,
      enforceQuotas: ctx.entitlements.enforceQuotas,
      nowMs,
      waitUntil: ctx.waitUntil,
    });
    return getWorkspaceBillingStatus(
      { ...ctx, entitlements: resolved.entitlements },
      env,
      baseOrigin,
      billingProvider,
    );
  };

  const dedupEventId = checkoutSessionDedupEventId(sessionId);
  if (await store.hasProcessedWebhookEvent(ctx.db, dedupEventId)) {
    await invalidateWorkspaceEntitlementsCache(options.kv, workspaceId);
    const billing = await buildFreshBillingStatus();
    return {
      status: "activated",
      alreadyActive: true,
      billing,
    };
  }

  if (!billingProvider.retrieveCheckoutSession) {
    throw new ApiError(
      503,
      "BILLING_NOT_CONFIGURED",
      "Checkout session verification is not supported by this billing provider.",
    );
  }

  const session = await billingProvider.retrieveCheckoutSession(sessionId);

  if (session.workspaceId && session.workspaceId !== workspaceId) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "This checkout session does not belong to the active workspace.",
    );
  }
  if (!session.workspaceId) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Checkout session is missing workspace metadata.",
    );
  }

  if (session.status === "expired") {
    const billing = await buildFreshBillingStatus();
    return { status: "expired", alreadyActive: false, billing };
  }

  const isPaid =
    session.paymentStatus === "paid" ||
    session.paymentStatus === "no_payment_required";
  if (session.status !== "complete" || !isPaid) {
    const billing = await buildFreshBillingStatus();
    return { status: "pending", alreadyActive: false, billing };
  }

  // If Stripe hasn't finalized the expanded subscription to active/trialing yet,
  // keep polling instead of persisting a transient incomplete status.
  if (
    session.mode === "subscription" &&
    session.subscriptionStatus !== undefined &&
    session.subscriptionStatus !== "active" &&
    session.subscriptionStatus !== "trialing"
  ) {
    const billing = await buildFreshBillingStatus();
    return { status: "pending", alreadyActive: false, billing };
  }

  const existing = await store.getSubscriptionByWorkspace(ctx.db, workspaceId);

  let nextSub: store.SubscriptionRow;
  if (session.mode === "payment") {
    const startMs = session.created * 1000;
    const existingEndMs =
      existing &&
      existing.billing_cycle === "semester_pass" &&
      existing.status === "active"
        ? Date.parse(existing.current_period_end)
        : 0;
    const baseEndMs =
      Number.isFinite(existingEndMs) && existingEndMs > startMs
        ? existingEndMs
        : startMs;
    const periodStart =
      existing && existingEndMs > startMs
        ? existing.current_period_start
        : new Date(startMs).toISOString();
    const periodEnd = new Date(
      baseEndMs + SEMESTER_PASS_DURATION_MS,
    ).toISOString();

    nextSub = {
      id: existing?.id ?? `sub_${crypto.randomUUID()}`,
      workspace_id: workspaceId,
      provider: billingProvider.name,
      provider_customer_id:
        session.providerCustomerId ??
        existing?.provider_customer_id ??
        `cus_pass_${workspaceId}`,
      provider_sub_id: null,
      plan_tier: session.planTier,
      billing_cycle: "semester_pass",
      status: "active",
      seat_limit: session.seatLimit,
      current_period_start: periodStart,
      current_period_end: periodEnd,
      cancel_at_period_end: 0,
      last_event_created: Math.max(
        existing?.last_event_created ?? 0,
        session.created,
      ),
      updated_at: nowIso,
    };
  } else {
    nextSub = {
      id: existing?.id ?? `sub_${crypto.randomUUID()}`,
      workspace_id: workspaceId,
      provider: billingProvider.name,
      provider_customer_id:
        session.providerCustomerId ??
        existing?.provider_customer_id ??
        `cus_${workspaceId}`,
      provider_sub_id:
        session.providerSubId ?? existing?.provider_sub_id ?? null,
      plan_tier: session.planTier,
      billing_cycle: session.billingCycle,
      status: session.subscriptionStatus ?? "active",
      seat_limit: session.seatLimit,
      current_period_start:
        session.currentPeriodStart ??
        existing?.current_period_start ??
        nowIso,
      current_period_end:
        session.currentPeriodEnd ??
        existing?.current_period_end ??
        new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString(),
      cancel_at_period_end: session.cancelAtPeriodEnd ? 1 : 0,
      last_event_created: Math.max(
        existing?.last_event_created ?? 0,
        session.created,
      ),
      updated_at: nowIso,
    };
  }

  const effectiveTier = evaluateSubscriptionState(nextSub, nowMs).effectiveTier;
  const txResult = await store.applySubscriptionWebhookTransaction(ctx.db, {
    event: {
      event_id: dedupEventId,
      provider: billingProvider.name,
      event_type: "checkout.session.confirm",
      processed_at: nowIso,
    },
    subscription: nextSub,
    effectiveWorkspacePlanTier: effectiveTier,
    now: nowIso,
  });

  await invalidateWorkspaceEntitlementsCache(options.kv, workspaceId);
  const billing = await buildFreshBillingStatus();

  return {
    status: "activated",
    alreadyActive: txResult.duplicate,
    billing,
  };
}

export async function createWorkspacePortalSession(
  ctx: CoreContext,
  input: { returnPath?: unknown },
  env: BillingEnvConfig,
  baseOrigin: string,
  options: { provider?: BillingProvider } = {},
): Promise<PortalSessionResponse> {
  if (!ctx.actor.userId || ctx.actor.authMethod !== "session") {
    throw new ApiError(
      403,
      "SESSION_REQUIRED",
      "Billing portal can only be opened from a signed-in browser session.",
    );
  }
  assertPermission(ctx.actor, "workspace:manage");

  const existingSub = await store.getSubscriptionByWorkspace(
    ctx.db,
    ctx.actor.workspaceId,
  );
  if (!existingSub?.provider_customer_id) {
    throw new ApiError(
      404,
      "NO_BILLING_CUSTOMER",
      "No active billing profile found for this workspace yet.",
    );
  }

  const returnUrl = resolveSafeReturnUrl(
    baseOrigin,
    input.returnPath,
    "/?billing=portal_return",
  );
  const billingProvider =
    options.provider ?? new StripeBillingProvider(env, baseOrigin);

  return billingProvider.createPortalSession({
    customerId: existingSub.provider_customer_id,
    returnUrl,
  });
}

export interface ProcessWebhookResult {
  received: true;
  eventId: string;
  eventType: string;
  duplicate: boolean;
  stale: boolean;
  handled: boolean;
  workspaceId: string | null;
  planTier: PlanTier | null;
}

async function resolveExistingSubscriptionForEvent(
  db: store.D1Queryable,
  event: NormalizedBillingEvent,
): Promise<{
  workspaceId: string | null;
  existing: store.SubscriptionRow | null;
}> {
  let workspaceId: string | null = null;
  let providerSubId: string | null = null;
  let providerCustomerId: string | null = null;

  switch (event.kind) {
    case "checkout_completed":
      workspaceId = event.workspaceId;
      providerSubId = event.providerSubId;
      providerCustomerId = event.providerCustomerId;
      break;
    case "subscription_upserted":
      workspaceId = event.subscription.workspaceId;
      providerSubId = event.subscription.providerSubId;
      providerCustomerId = event.subscription.providerCustomerId;
      break;
    case "subscription_deleted":
      workspaceId = event.workspaceId;
      providerSubId = event.providerSubId;
      providerCustomerId = event.providerCustomerId;
      break;
    case "invoice_payment_failed":
    case "invoice_paid":
      workspaceId = event.workspaceId;
      providerSubId = event.providerSubId;
      providerCustomerId = event.providerCustomerId;
      break;
    case "charge_refunded":
      workspaceId = event.workspaceId;
      providerCustomerId = event.providerCustomerId;
      break;
    case "ignored":
      return { workspaceId: null, existing: null };
  }

  let existing: store.SubscriptionRow | null = null;
  if (workspaceId) {
    existing = await store.getSubscriptionByWorkspace(db, workspaceId);
  }
  if (!existing && providerSubId) {
    existing = await store.getSubscriptionByProviderSubId(
      db,
      event.provider,
      providerSubId,
    );
  }
  if (!existing && providerCustomerId) {
    existing = await store.getSubscriptionByCustomerId(
      db,
      event.provider,
      providerCustomerId,
    );
  }
  return {
    workspaceId: workspaceId ?? existing?.workspace_id ?? null,
    existing,
  };
}

/**
 * Verifies, deduplicates, and atomically applies a billing provider webhook.
 * Guarantees exact-once processing, out-of-order protection, and immediate
 * KV entitlement cache invalidation.
 */
export async function handleBillingWebhook(options: {
  db: store.D1Queryable;
  kv?: KVNamespace;
  env: BillingEnvConfig;
  origin: string;
  rawBody: string;
  signatureHeader: string | null;
  provider?: BillingProvider;
  nowMs?: number;
}): Promise<ProcessWebhookResult> {
  const { db, kv, env, origin, rawBody, signatureHeader } = options;
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const billingProvider =
    options.provider ?? new StripeBillingProvider(env, origin);

  const event = await billingProvider.verifyAndParseWebhook(
    rawBody,
    signatureHeader,
    nowMs,
  );

  // Fast idempotency check before doing any business queries.
  if (await store.hasProcessedWebhookEvent(db, event.eventId)) {
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      duplicate: true,
      stale: false,
      handled: false,
      workspaceId: null,
      planTier: null,
    };
  }

  const webhookRow: store.BillingWebhookEventRow = {
    event_id: event.eventId,
    provider: event.provider,
    event_type: event.eventType,
    processed_at: nowIso,
  };

  if (event.kind === "ignored") {
    const inserted = await store.recordWebhookEventOnly(db, webhookRow);
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      duplicate: !inserted,
      stale: false,
      handled: false,
      workspaceId: null,
      planTier: null,
    };
  }

  const { workspaceId, existing } = await resolveExistingSubscriptionForEvent(
    db,
    event,
  );
  if (!workspaceId) {
    const inserted = await store.recordWebhookEventOnly(db, webhookRow);
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      duplicate: !inserted,
      stale: false,
      handled: false,
      workspaceId: null,
      planTier: null,
    };
  }

  const workspace = await store.getWorkspace(db, workspaceId);
  if (!workspace) {
    const inserted = await store.recordWebhookEventOnly(db, webhookRow);
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      duplicate: !inserted,
      stale: false,
      handled: false,
      workspaceId: null,
      planTier: null,
    };
  }

  // Out-of-order protection: ignore events older than the latest already applied
  // for this workspace's subscription, while still recording the event ID.
  if (existing && event.eventCreated < existing.last_event_created) {
    const inserted = await store.recordWebhookEventOnly(db, webhookRow);
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      duplicate: !inserted,
      stale: true,
      handled: false,
      workspaceId,
      planTier: workspace.plan_tier,
    };
  }

  let nextSub: store.SubscriptionRow | null = null;
  let effectiveTier: PlanTier = workspace.plan_tier;
  let extraEventIds: store.BillingWebhookEventRow[] | undefined;

  if (event.kind === "checkout_completed") {
    if (event.checkoutSessionId) {
      const sessionDedupId = checkoutSessionDedupEventId(
        event.checkoutSessionId,
      );
      if (await store.hasProcessedWebhookEvent(db, sessionDedupId)) {
        await store.recordWebhookEventOnly(db, webhookRow);
        return {
          received: true,
          eventId: event.eventId,
          eventType: event.eventType,
          duplicate: true,
          stale: false,
          handled: false,
          workspaceId,
          planTier: workspace.plan_tier,
        };
      }
      extraEventIds = [
        {
          event_id: sessionDedupId,
          provider: event.provider,
          event_type: "checkout.session.webhook_sync",
          processed_at: nowIso,
        },
      ];
    }
    if (event.mode === "payment") {
      // Wait for `checkout.session.async_payment_succeeded` if payment isn't settled yet (e.g. bank/SEPA).
      if (event.paymentStatus !== "paid") {
        const inserted = await store.recordWebhookEventOnly(db, webhookRow);
        return {
          received: true,
          eventId: event.eventId,
          eventType: event.eventType,
          duplicate: !inserted,
          stale: false,
          handled: false,
          workspaceId,
          planTier: workspace.plan_tier,
        };
      }

      // One-time 4-month Semester Pass: stack onto existing active pass if still valid!
      const startMs = event.eventCreated * 1000;
      const existingEndMs =
        existing &&
        existing.billing_cycle === "semester_pass" &&
        existing.status === "active"
          ? Date.parse(existing.current_period_end)
          : 0;
      const baseEndMs =
        Number.isFinite(existingEndMs) && existingEndMs > startMs
          ? existingEndMs
          : startMs;
      const periodStart =
        existing && existingEndMs > startMs
          ? existing.current_period_start
          : new Date(startMs).toISOString();
      const periodEnd = new Date(
        baseEndMs + SEMESTER_PASS_DURATION_MS,
      ).toISOString();

      nextSub = {
        id: existing?.id ?? `sub_${crypto.randomUUID()}`,
        workspace_id: workspaceId,
        provider: event.provider,
        provider_customer_id:
          event.providerCustomerId ??
          existing?.provider_customer_id ??
          `cus_pass_${workspaceId}`,
        provider_sub_id: null,
        plan_tier: event.planTier,
        billing_cycle: "semester_pass",
        status: "active",
        seat_limit: event.seatLimit,
        current_period_start: periodStart,
        current_period_end: periodEnd,
        cancel_at_period_end: 0,
        last_event_created: event.eventCreated,
        updated_at: nowIso,
      };
      effectiveTier = evaluateSubscriptionState(nextSub, nowMs).effectiveTier;
    } else {
      // Recurring subscription checkout completed.
      nextSub = {
        id: existing?.id ?? `sub_${crypto.randomUUID()}`,
        workspace_id: workspaceId,
        provider: event.provider,
        provider_customer_id:
          event.providerCustomerId ??
          existing?.provider_customer_id ??
          `cus_${workspaceId}`,
        provider_sub_id: event.providerSubId ?? existing?.provider_sub_id ?? null,
        plan_tier: event.planTier,
        billing_cycle: event.billingCycle,
        status: "active",
        seat_limit: event.seatLimit,
        current_period_start:
          event.currentPeriodStart ??
          existing?.current_period_start ??
          nowIso,
        current_period_end:
          event.currentPeriodEnd ??
          existing?.current_period_end ??
          new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString(),
        cancel_at_period_end: 0,
        last_event_created: event.eventCreated,
        updated_at: nowIso,
      };
      effectiveTier = evaluateSubscriptionState(nextSub, nowMs).effectiveTier;
    }
  } else if (event.kind === "subscription_upserted") {
    const s = event.subscription;
    nextSub = {
      id: existing?.id ?? `sub_${crypto.randomUUID()}`,
      workspace_id: workspaceId,
      provider: event.provider,
      provider_customer_id: s.providerCustomerId,
      provider_sub_id: s.providerSubId,
      plan_tier: s.planTier,
      billing_cycle: s.billingCycle,
      status: s.status,
      seat_limit: s.seatLimit,
      current_period_start: s.currentPeriodStart,
      current_period_end: s.currentPeriodEnd,
      cancel_at_period_end: s.cancelAtPeriodEnd ? 1 : 0,
      last_event_created: event.eventCreated,
      updated_at: nowIso,
    };
    effectiveTier = evaluateSubscriptionState(nextSub, nowMs).effectiveTier;
  } else if (event.kind === "subscription_deleted") {
    // Only process deletion if it matches the workspace's active provider_sub_id
    // (or if there is no different newer subscription replacing it).
    if (
      existing?.provider_sub_id &&
      existing.provider_sub_id !== event.providerSubId
    ) {
      const inserted = await store.recordWebhookEventOnly(db, webhookRow);
      return {
        received: true,
        eventId: event.eventId,
        eventType: event.eventType,
        duplicate: !inserted,
        stale: true,
        handled: false,
        workspaceId,
        planTier: workspace.plan_tier,
      };
    }

    nextSub = {
      id: existing?.id ?? `sub_${crypto.randomUUID()}`,
      workspace_id: workspaceId,
      provider: event.provider,
      provider_customer_id:
        event.providerCustomerId ??
        existing?.provider_customer_id ??
        `cus_${workspaceId}`,
      provider_sub_id: event.providerSubId,
      plan_tier: existing?.plan_tier ?? "bloom",
      billing_cycle: existing?.billing_cycle ?? "monthly",
      status: "expired",
      seat_limit: 1,
      current_period_start:
        existing?.current_period_start ?? event.currentPeriodStart,
      current_period_end: nowIso,
      cancel_at_period_end: 0,
      last_event_created: event.eventCreated,
      updated_at: nowIso,
    };
    effectiveTier = "free";
  } else if (event.kind === "invoice_payment_failed") {
    if (!existing) {
      const inserted = await store.recordWebhookEventOnly(db, webhookRow);
      return {
        received: true,
        eventId: event.eventId,
        eventType: event.eventType,
        duplicate: !inserted,
        stale: false,
        handled: false,
        workspaceId,
        planTier: workspace.plan_tier,
      };
    }
    nextSub = {
      ...existing,
      status: "past_due",
      last_event_created: event.eventCreated,
      updated_at: nowIso,
    };
    effectiveTier = evaluateSubscriptionState(nextSub, nowMs).effectiveTier;
  } else if (event.kind === "invoice_paid") {
    if (!existing) {
      const inserted = await store.recordWebhookEventOnly(db, webhookRow);
      return {
        received: true,
        eventId: event.eventId,
        eventType: event.eventType,
        duplicate: !inserted,
        stale: false,
        handled: false,
        workspaceId,
        planTier: workspace.plan_tier,
      };
    }
    nextSub = {
      ...existing,
      status: "active",
      current_period_start:
        event.currentPeriodStart ?? existing.current_period_start,
      current_period_end: event.currentPeriodEnd ?? existing.current_period_end,
      last_event_created: event.eventCreated,
      updated_at: nowIso,
    };
    effectiveTier = evaluateSubscriptionState(nextSub, nowMs).effectiveTier;
  } else if (event.kind === "charge_refunded") {
    if (!existing || !event.fullyRefunded) {
      const inserted = await store.recordWebhookEventOnly(db, webhookRow);
      return {
        received: true,
        eventId: event.eventId,
        eventType: event.eventType,
        duplicate: !inserted,
        stale: false,
        handled: false,
        workspaceId,
        planTier: workspace.plan_tier,
      };
    }
    nextSub = {
      ...existing,
      status: "expired",
      cancel_at_period_end: 0,
      current_period_end: nowIso,
      last_event_created: event.eventCreated,
      updated_at: nowIso,
    };
    effectiveTier = "free";
  }

  if (!nextSub) {
    const inserted = await store.recordWebhookEventOnly(db, webhookRow);
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      duplicate: !inserted,
      stale: false,
      handled: false,
      workspaceId,
      planTier: workspace.plan_tier,
    };
  }

  const txResult = await store.applySubscriptionWebhookTransaction(db, {
    event: webhookRow,
    extraEventIds,
    subscription: nextSub,
    effectiveWorkspacePlanTier: effectiveTier,
    now: nowIso,
  });

  if (txResult.duplicate) {
    await store.recordWebhookEventOnly(db, webhookRow);
    return {
      received: true,
      eventId: event.eventId,
      eventType: event.eventType,
      duplicate: true,
      stale: false,
      handled: false,
      workspaceId,
      planTier: workspace.plan_tier,
    };
  }

  // Immediately invalidate cached KV entitlements so upgrades & downgrades take effect right away.
  await invalidateWorkspaceEntitlementsCache(kv, workspaceId);

  return {
    received: true,
    eventId: event.eventId,
    eventType: event.eventType,
    duplicate: false,
    stale: false,
    handled: true,
    workspaceId,
    planTier: effectiveTier,
  };
}
