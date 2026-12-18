import {
  ApiError,
  type BillingCycle,
  type BillingPlanOffer,
  type BillingProviderName,
  type CheckoutPlanId,
  type PlanTier,
  type SubscriptionStatus,
} from "../../contracts/src/index";
import { timingSafeEqual } from "./password";
import { isLocalOrigin } from "./viewer-jwt";

export const DEV_ONLY_STRIPE_WEBHOOK_SECRET =
  "whsec_html_daemon_local_dev_only_secret_0123456789abcdef";

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const STRIPE_API_VERSION = "2026-11-18.endive";
export const STRIPE_WEBHOOK_TOLERANCE_SECONDS = 300;
export const SEMESTER_PASS_DURATION_MS = 120 * 24 * 60 * 60 * 1000; // 4 months (120 days)

export interface BillingEnvConfig {
  STRIPE_SECRET_KEY?: string;
  STRIPE_SECRET?: string;
  STRIPE_PUB?: string;
  STRIPE_MANAGED_PAYMENTS?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_BLOOM_MONTHLY?: string;
  STRIPE_PRICE_BLOOM_ANNUAL?: string;
  STRIPE_PRICE_BLOOM_SEMESTER_PASS?: string;
  STRIPE_PRICE_CENTRE_MONTHLY?: string;
  STRIPE_PRICE_CENTRE_ANNUAL?: string;
}

export interface CreateCheckoutInput {
  workspaceId: string;
  userId: string;
  userEmail?: string | null;
  planId: CheckoutPlanId;
  seats: number;
  currency?: "usd" | "sgd";
  existingCustomerId?: string | null;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}

export interface CreateCheckoutResult {
  url: string;
  sessionId: string;
}

export interface RetrievedCheckoutSession {
  sessionId: string;
  status: "open" | "complete" | "expired";
  mode: "subscription" | "payment";
  paymentStatus: string;
  created: number;
  workspaceId: string | null;
  providerCustomerId: string | null;
  providerSubId: string | null;
  planTier: PlanTier;
  billingCycle: BillingCycle;
  seatLimit: number;
  subscriptionStatus?: SubscriptionStatus;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
}

export interface CreatePortalInput {
  customerId: string;
  returnUrl: string;
}

export interface CreatePortalResult {
  url: string;
}

export interface NormalizedWebhookSubscriptionData {
  providerCustomerId: string;
  providerSubId: string | null;
  workspaceId: string | null;
  planTier: PlanTier;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  seatLimit: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
}

export type NormalizedBillingEvent =
  | {
      kind: "checkout_completed";
      eventId: string;
      eventType: string;
      eventCreated: number;
      provider: BillingProviderName;
      checkoutSessionId: string | null;
      mode: "subscription" | "payment";
      paymentStatus: string;
      workspaceId: string | null;
      providerCustomerId: string | null;
      providerSubId: string | null;
      planTier: PlanTier;
      billingCycle: BillingCycle;
      seatLimit: number;
      currentPeriodStart?: string;
      currentPeriodEnd?: string;
    }
  | {
      kind: "subscription_upserted";
      eventId: string;
      eventType: string;
      eventCreated: number;
      provider: BillingProviderName;
      subscription: NormalizedWebhookSubscriptionData;
    }
  | {
      kind: "subscription_deleted";
      eventId: string;
      eventType: string;
      eventCreated: number;
      provider: BillingProviderName;
      providerCustomerId: string;
      providerSubId: string;
      workspaceId: string | null;
      currentPeriodStart: string;
      currentPeriodEnd: string;
    }
  | {
      kind: "invoice_payment_failed";
      eventId: string;
      eventType: string;
      eventCreated: number;
      provider: BillingProviderName;
      providerCustomerId: string;
      providerSubId: string | null;
      workspaceId: string | null;
    }
  | {
      kind: "invoice_paid";
      eventId: string;
      eventType: string;
      eventCreated: number;
      provider: BillingProviderName;
      providerCustomerId: string;
      providerSubId: string | null;
      workspaceId: string | null;
      currentPeriodStart: string | null;
      currentPeriodEnd: string | null;
    }
  | {
      kind: "charge_refunded";
      eventId: string;
      eventType: string;
      eventCreated: number;
      provider: BillingProviderName;
      providerCustomerId: string | null;
      workspaceId: string | null;
      fullyRefunded: boolean;
    }
  | {
      kind: "ignored";
      eventId: string;
      eventType: string;
      eventCreated: number;
      provider: BillingProviderName;
    };

export interface BillingProvider {
  readonly name: BillingProviderName;
  isCheckoutConfigured(): boolean;
  getPlanOffers(): BillingPlanOffer[];
  createCheckoutSession(
    input: CreateCheckoutInput,
  ): Promise<CreateCheckoutResult>;
  retrieveCheckoutSession?(
    sessionId: string,
  ): Promise<RetrievedCheckoutSession>;
  createPortalSession(input: CreatePortalInput): Promise<CreatePortalResult>;
  cancelSubscription?(subscriptionId: string): Promise<void>;
  verifyAndParseWebhook(
    rawBody: string,
    signatureHeader: string | null,
    nowMs?: number,
  ): Promise<NormalizedBillingEvent>;
}

const PLAN_CATALOG_DEFINITIONS: ReadonlyArray<{
  id: CheckoutPlanId;
  tier: PlanTier;
  billingCycle: BillingCycle;
  name: string;
  priceCents: number;
  intervalLabel: string;
  badge?: string;
  priceEnvKey: keyof BillingEnvConfig;
  mode: "subscription" | "payment";
}> = [
  {
    id: "bloom_annual",
    tier: "bloom",
    billingCycle: "annual",
    name: "Bloom Annual",
    priceCents: 2900,
    intervalLabel: "$29 / year ($2.42/mo)",
    badge: "Best Value · Save 39%",
    priceEnvKey: "STRIPE_PRICE_BLOOM_ANNUAL",
    mode: "subscription",
  },
  {
    id: "bloom_monthly",
    tier: "bloom",
    billingCycle: "monthly",
    name: "Bloom Monthly",
    priceCents: 399,
    intervalLabel: "$3.99 / month",
    priceEnvKey: "STRIPE_PRICE_BLOOM_MONTHLY",
    mode: "subscription",
  },
  {
    id: "bloom_semester_pass",
    tier: "bloom",
    billingCycle: "semester_pass",
    name: "4-Month Semester Pass",
    priceCents: 999,
    intervalLabel: "$9.99 one-time · 4 months",
    badge: "No Auto-Renew",
    priceEnvKey: "STRIPE_PRICE_BLOOM_SEMESTER_PASS",
    mode: "payment",
  },
  {
    id: "centre_monthly",
    tier: "centre",
    billingCycle: "monthly",
    name: "Tuition Centre Monthly",
    priceCents: 2900,
    intervalLabel: "Per seat / month (Stage 5)",
    priceEnvKey: "STRIPE_PRICE_CENTRE_MONTHLY",
    mode: "subscription",
  },
  {
    id: "centre_annual",
    tier: "centre",
    billingCycle: "annual",
    name: "Tuition Centre Annual",
    priceCents: 29000,
    intervalLabel: "Per seat / year (Stage 5)",
    priceEnvKey: "STRIPE_PRICE_CENTRE_ANNUAL",
    mode: "subscription",
  },
];

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function computeHmacSha256(
  secret: string,
  payload: string,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return new Uint8Array(sig);
}

/**
 * Generates a valid Stripe `Stripe-Signature` header (`t=...,v1=...`) for a raw
 * webhook body. Useful for local testing and Stripe CLI parity tests.
 */
export async function signStripeWebhookHeader(
  rawBody: string,
  secret: string,
  timestampSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const mac = await computeHmacSha256(secret, `${timestampSeconds}.${rawBody}`);
  return `t=${timestampSeconds},v1=${bytesToHex(mac)}`;
}

export async function verifyStripeWebhookSignature(options: {
  rawBody: string;
  signatureHeader: string | null;
  secret: string;
  toleranceSeconds?: number;
  nowMs?: number;
}): Promise<{ timestampSeconds: number }> {
  const { rawBody, signatureHeader, secret } = options;
  const tolerance = options.toleranceSeconds ?? STRIPE_WEBHOOK_TOLERANCE_SECONDS;
  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);

  if (!signatureHeader || signatureHeader.trim().length === 0) {
    throw new ApiError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Missing Stripe-Signature header.",
    );
  }

  let timestampSeconds: number | null = null;
  const v1Signatures: string[] = [];

  for (const part of signatureHeader.split(",")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === "t") {
      if (!/^\d{1,12}$/.test(val)) {
        throw new ApiError(
          400,
          "INVALID_WEBHOOK_SIGNATURE",
          "Malformed webhook timestamp.",
        );
      }
      timestampSeconds = Number(val);
    } else if (key === "v1" && val.length > 0) {
      v1Signatures.push(val);
    }
  }

  if (timestampSeconds === null || v1Signatures.length === 0) {
    throw new ApiError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Stripe-Signature header missing timestamp or v1 signature.",
    );
  }

  if (Math.abs(nowSec - timestampSeconds) > tolerance) {
    throw new ApiError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Webhook timestamp outside allowed replay window.",
    );
  }

  const expectedMac = await computeHmacSha256(
    secret,
    `${timestampSeconds}.${rawBody}`,
  );

  // Check every v1 candidate (supports Stripe webhook secret rotation).
  let matched = false;
  for (const hexSig of v1Signatures) {
    const candidateBytes = hexToBytes(hexSig);
    if (candidateBytes && timingSafeEqual(candidateBytes, expectedMac)) {
      matched = true;
    }
  }

  if (!matched) {
    throw new ApiError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Stripe webhook signature verification failed.",
    );
  }

  return { timestampSeconds };
}

export function resolveStripeWebhookSecret(
  env: BillingEnvConfig,
  origin: string,
): string {
  const configured = env.STRIPE_WEBHOOK_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (isLocalOrigin(origin)) {
    return DEV_ONLY_STRIPE_WEBHOOK_SECRET;
  }
  throw new ApiError(
    500,
    "BILLING_CONFIG_ERROR",
    "STRIPE_WEBHOOK_SECRET is required outside localhost.",
  );
}

function unixSecondsToIso(value: unknown, fallbackMs: number): string {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return new Date(value * 1000).toISOString();
  }
  return new Date(fallbackMs).toISOString();
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parsePlanTier(raw: unknown, fallback: PlanTier = "bloom"): PlanTier {
  if (raw === "demon") return "bloom";
  if (raw === "free" || raw === "bloom" || raw === "centre") return raw;
  return fallback;
}

function parseBillingCycle(
  raw: unknown,
  fallback: BillingCycle = "monthly",
): BillingCycle {
  if (raw === "monthly" || raw === "annual" || raw === "semester_pass") {
    return raw;
  }
  return fallback;
}

function mapStripeSubscriptionStatus(raw: unknown): SubscriptionStatus {
  switch (raw) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
    case "unpaid":
      return "past_due";
    case "canceled":
      return "canceled";
    default:
      return "expired";
  }
}

function inferTierAndCycleFromPriceId(
  priceId: string | null,
  env: BillingEnvConfig,
  interval?: string | null,
): { tier?: PlanTier; cycle?: BillingCycle } {
  if (priceId) {
    if (priceId === env.STRIPE_PRICE_BLOOM_MONTHLY) {
      return { tier: "bloom", cycle: "monthly" };
    }
    if (priceId === env.STRIPE_PRICE_BLOOM_ANNUAL) {
      return { tier: "bloom", cycle: "annual" };
    }
    if (priceId === env.STRIPE_PRICE_BLOOM_SEMESTER_PASS) {
      return { tier: "bloom", cycle: "semester_pass" };
    }
    if (priceId === env.STRIPE_PRICE_CENTRE_MONTHLY) {
      return { tier: "centre", cycle: "monthly" };
    }
    if (priceId === env.STRIPE_PRICE_CENTRE_ANNUAL) {
      return { tier: "centre", cycle: "annual" };
    }
  }
  if (interval === "year") return { cycle: "annual" };
  if (interval === "month") return { cycle: "monthly" };
  return {};
}

export class StripeBillingProvider implements BillingProvider {
  readonly name: BillingProviderName = "stripe";

  constructor(
    private readonly env: BillingEnvConfig,
    private readonly origin: string,
    private readonly fetchImpl?: typeof fetch,
  ) {}

  private resolveSecretKey(): string | null {
    const key =
      this.env.STRIPE_SECRET_KEY?.trim() || this.env.STRIPE_SECRET?.trim();
    return key ? key : null;
  }

  private isManagedPaymentsEnabled(): boolean {
    const raw = this.env.STRIPE_MANAGED_PAYMENTS?.trim().toLowerCase();
    return raw !== "false" && raw !== "0" && raw !== "off";
  }

  isCheckoutConfigured(): boolean {
    return Boolean(this.resolveSecretKey());
  }

  getPlanOffers(): BillingPlanOffer[] {
    const hasSecret = this.isCheckoutConfigured();
    return PLAN_CATALOG_DEFINITIONS.map((def) => ({
      id: def.id,
      tier: def.tier,
      billingCycle: def.billingCycle,
      name: def.name,
      priceCents: def.priceCents,
      currency: "usd",
      intervalLabel: def.intervalLabel,
      ...(def.badge ? { badge: def.badge } : {}),
      available:
        hasSecret &&
        Boolean(this.env[def.priceEnvKey]?.trim()) &&
        def.tier === "bloom",
    }));
  }

  private requireSecretKey(): string {
    const key = this.resolveSecretKey();
    if (!key) {
      throw new ApiError(
        503,
        "BILLING_NOT_CONFIGURED",
        "Stripe checkout is not configured in this environment. Configure STRIPE_SECRET_KEY (or STRIPE_SECRET) and price IDs to enable live checkout.",
      );
    }
    return key;
  }

  private resolvePriceConfig(planId: CheckoutPlanId) {
    const def = PLAN_CATALOG_DEFINITIONS.find((item) => item.id === planId);
    if (!def) {
      throw new ApiError(400, "INVALID_PLAN", `Unsupported plan '${planId}'.`);
    }
    const priceId = this.env[def.priceEnvKey]?.trim();
    if (!priceId) {
      throw new ApiError(
        503,
        "BILLING_PRICE_NOT_CONFIGURED",
        `Stripe price ID (${def.priceEnvKey}) is not configured for ${def.name}.`,
      );
    }
    return { ...def, priceId };
  }

  private async stripeGet<T>(path: string): Promise<T> {
    const secretKey = this.requireSecretKey();
    const init: RequestInit = {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Stripe-Version": STRIPE_API_VERSION,
      },
    };
    const fetcher = this.fetchImpl;
    const res = await (fetcher
      ? fetcher(`${STRIPE_API_BASE}${path}`, init)
      : fetch(`${STRIPE_API_BASE}${path}`, init));

    const data = (await res.json().catch(() => null)) as
      | (T & { error?: { message?: string; code?: string } })
      | null;

    if (!res.ok || !data) {
      if (res.status === 404 || data?.error?.code === "resource_missing") {
        throw new ApiError(
          404,
          "CHECKOUT_SESSION_NOT_FOUND",
          "Stripe Checkout session was not found.",
        );
      }
      throw new ApiError(
        502,
        "BILLING_PROVIDER_ERROR",
        data?.error?.message
          ? `Stripe error: ${data.error.message}`
          : "Unable to communicate with Stripe billing API.",
      );
    }
    return data;
  }

  private async stripePost<T>(
    path: string,
    params: URLSearchParams,
    idempotencyKey?: string,
  ): Promise<T> {
    const secretKey = this.requireSecretKey();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": STRIPE_API_VERSION,
    };
    if (idempotencyKey) {
      headers["Idempotency-Key"] = idempotencyKey;
    }

    const init: RequestInit = {
      method: "POST",
      headers,
      body: params.toString(),
    };
    const fetcher = this.fetchImpl;
    const res = await (fetcher
      ? fetcher(`${STRIPE_API_BASE}${path}`, init)
      : fetch(`${STRIPE_API_BASE}${path}`, init));

    const data = (await res.json().catch(() => null)) as
      | (T & { error?: { message?: string; code?: string } })
      | null;

    if (!res.ok || !data) {
      throw new ApiError(
        502,
        "BILLING_PROVIDER_ERROR",
        data?.error?.message
          ? `Stripe error: ${data.error.message}`
          : "Unable to communicate with Stripe billing API.",
      );
    }
    return data;
  }

  async createCheckoutSession(
    input: CreateCheckoutInput,
  ): Promise<CreateCheckoutResult> {
    const plan = this.resolvePriceConfig(input.planId);
    const params = new URLSearchParams();
    params.set("mode", plan.mode);
    params.set("success_url", input.successUrl);
    params.set("cancel_url", input.cancelUrl);
    params.set("client_reference_id", input.workspaceId);
    params.set("line_items[0][price]", plan.priceId);
    params.set("line_items[0][quantity]", String(input.seats));
    if (input.currency) {
      params.set("currency", input.currency);
    }
    if (this.isManagedPaymentsEnabled()) {
      params.set("managed_payments[enabled]", "true");
    }
    params.set("allow_promotion_codes", "true");

    params.set("metadata[workspace_id]", input.workspaceId);
    params.set("metadata[user_id]", input.userId);
    params.set("metadata[plan_tier]", plan.tier);
    params.set("metadata[billing_cycle]", plan.billingCycle);
    params.set("metadata[seat_limit]", String(input.seats));

    if (plan.mode === "subscription") {
      params.set("subscription_data[metadata][workspace_id]", input.workspaceId);
      params.set("subscription_data[metadata][plan_tier]", plan.tier);
      params.set(
        "subscription_data[metadata][billing_cycle]",
        plan.billingCycle,
      );
      params.set("subscription_data[metadata][seat_limit]", String(input.seats));
    } else {
      // Ensure one-time Semester Pass creates a Stripe customer for receipts & future upgrades.
      if (!input.existingCustomerId) {
        params.set("customer_creation", "always");
      }
      params.set("payment_intent_data[metadata][workspace_id]", input.workspaceId);
      params.set("payment_intent_data[metadata][plan_tier]", plan.tier);
      params.set(
        "payment_intent_data[metadata][billing_cycle]",
        plan.billingCycle,
      );
    }

    if (input.existingCustomerId) {
      params.set("customer", input.existingCustomerId);
    } else if (input.userEmail) {
      params.set("customer_email", input.userEmail);
    }

    const session = await this.stripePost<{ id?: string; url?: string }>(
      "/checkout/sessions",
      params,
      input.idempotencyKey,
    );
    if (!session.id || !session.url) {
      throw new ApiError(
        502,
        "BILLING_PROVIDER_ERROR",
        "Stripe did not return a valid Checkout session URL.",
      );
    }
    return {
      sessionId: session.id,
      url: session.url,
    };
  }

  async retrieveCheckoutSession(
    sessionId: string,
  ): Promise<RetrievedCheckoutSession> {
    const raw = await this.stripeGet<Record<string, unknown>>(
      `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=subscription`,
    );

    const id = asString(raw.id) ?? sessionId;
    const rawStatus = asString(raw.status);
    const status: RetrievedCheckoutSession["status"] =
      rawStatus === "complete"
        ? "complete"
        : rawStatus === "expired"
          ? "expired"
          : "open";
    const mode: "subscription" | "payment" =
      raw.mode === "payment" ? "payment" : "subscription";
    const paymentStatus = asString(raw.payment_status) ?? "unpaid";
    const created =
      typeof raw.created === "number" && Number.isFinite(raw.created)
        ? Math.max(0, Math.floor(raw.created))
        : Math.floor(Date.now() / 1000);

    const metadata = asRecord(raw.metadata);
    const expandedSub =
      raw.subscription &&
      typeof raw.subscription === "object" &&
      !Array.isArray(raw.subscription)
        ? (raw.subscription as Record<string, unknown>)
        : null;
    const subMetadata = expandedSub ? asRecord(expandedSub.metadata) : {};

    const workspaceId =
      asString(metadata.workspace_id) ??
      asString(subMetadata.workspace_id) ??
      asString(raw.client_reference_id);

    const customerObj =
      raw.customer &&
      typeof raw.customer === "object" &&
      !Array.isArray(raw.customer)
        ? (raw.customer as Record<string, unknown>)
        : null;
    const providerCustomerId =
      asString(raw.customer) ??
      (customerObj ? asString(customerObj.id) : null) ??
      (expandedSub ? asString(expandedSub.customer) : null);

    const providerSubId =
      asString(raw.subscription) ??
      (expandedSub ? asString(expandedSub.id) : null);

    const itemsData =
      expandedSub && Array.isArray(asRecord(expandedSub.items).data)
        ? (asRecord(expandedSub.items).data as unknown[])
        : [];
    const firstItem = asRecord(itemsData[0]);
    const priceObj = asRecord(firstItem.price);
    const recurringObj = asRecord(priceObj.recurring);
    const inferred = inferTierAndCycleFromPriceId(
      asString(priceObj.id),
      this.env,
      asString(recurringObj.interval),
    );

    const planTier = parsePlanTier(
      metadata.plan_tier ?? subMetadata.plan_tier ?? inferred.tier,
      "bloom",
    );
    const billingCycle = parseBillingCycle(
      metadata.billing_cycle ?? subMetadata.billing_cycle ?? inferred.cycle,
      mode === "payment" ? "semester_pass" : "monthly",
    );

    const rawQty =
      typeof firstItem.quantity === "number" && firstItem.quantity >= 1
        ? Math.floor(firstItem.quantity)
        : Number(metadata.seat_limit ?? subMetadata.seat_limit ?? 1);
    const seatLimit =
      Number.isInteger(rawQty) && rawQty >= 1 ? rawQty : 1;

    const startMs = created * 1000;
    const defaultEndMs =
      billingCycle === "semester_pass"
        ? startMs + SEMESTER_PASS_DURATION_MS
        : billingCycle === "annual"
          ? startMs + 365 * 24 * 60 * 60 * 1000
          : startMs + 30 * 24 * 60 * 60 * 1000;

    const currentPeriodStart = unixSecondsToIso(
      firstItem.current_period_start ??
        expandedSub?.current_period_start ??
        raw.current_period_start,
      startMs,
    );
    const currentPeriodEnd = unixSecondsToIso(
      firstItem.current_period_end ??
        expandedSub?.current_period_end ??
        raw.current_period_end,
      defaultEndMs,
    );

    return {
      sessionId: id,
      status,
      mode,
      paymentStatus,
      created,
      workspaceId,
      providerCustomerId,
      providerSubId,
      planTier,
      billingCycle,
      seatLimit,
      ...(expandedSub
        ? {
            subscriptionStatus: mapStripeSubscriptionStatus(expandedSub.status),
            cancelAtPeriodEnd: Boolean(expandedSub.cancel_at_period_end),
          }
        : {}),
      currentPeriodStart,
      currentPeriodEnd,
    };
  }

  async createPortalSession(
    input: CreatePortalInput,
  ): Promise<CreatePortalResult> {
    const params = new URLSearchParams();
    params.set("customer", input.customerId);
    params.set("return_url", input.returnUrl);

    const session = await this.stripePost<{ url?: string }>(
      "/billing_portal/sessions",
      params,
    );
    if (!session.url) {
      throw new ApiError(
        502,
        "BILLING_PROVIDER_ERROR",
        "Stripe did not return a valid Customer Portal URL.",
      );
    }
    return { url: session.url };
  }

  async cancelSubscription(subscriptionId: string): Promise<void> {
    if (!this.env.STRIPE_SECRET_KEY?.trim()) return;
    const secretKey = this.requireSecretKey();
    const init: RequestInit = {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Stripe-Version": STRIPE_API_VERSION,
      },
    };
    const path = `/subscriptions/${encodeURIComponent(subscriptionId)}`;
    const fetcher = this.fetchImpl;
    const res = await (fetcher
      ? fetcher(`${STRIPE_API_BASE}${path}`, init)
      : fetch(`${STRIPE_API_BASE}${path}`, init));

    if (res.ok || res.status === 404) return;
    const data = (await res.json().catch(() => null)) as {
      error?: { message?: string; code?: string };
    } | null;
    if (data?.error?.code === "resource_missing") return;
    throw new ApiError(
      502,
      "BILLING_PROVIDER_ERROR",
      data?.error?.message
        ? `Unable to cancel active Stripe subscription: ${data.error.message}`
        : "Unable to cancel active Stripe subscription before deleting account.",
    );
  }

  async verifyAndParseWebhook(
    rawBody: string,
    signatureHeader: string | null,
    nowMs = Date.now(),
  ): Promise<NormalizedBillingEvent> {
    const secret = resolveStripeWebhookSecret(this.env, this.origin);
    await verifyStripeWebhookSignature({
      rawBody,
      signatureHeader,
      secret,
      nowMs,
    });

    let parsed: Record<string, unknown>;
    try {
      const raw = JSON.parse(rawBody);
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error("not object");
      }
      parsed = raw as Record<string, unknown>;
    } catch {
      throw new ApiError(400, "INVALID_WEBHOOK_PAYLOAD", "Invalid JSON body.");
    }

    const eventId = asString(parsed.id);
    const eventType = asString(parsed.type);
    const eventCreated =
      typeof parsed.created === "number" && Number.isFinite(parsed.created)
        ? Math.max(0, Math.floor(parsed.created))
        : Math.floor(nowMs / 1000);
    if (!eventId || !eventType) {
      throw new ApiError(
        400,
        "INVALID_WEBHOOK_PAYLOAD",
        "Webhook event missing id or type.",
      );
    }

    const dataObj = asRecord(asRecord(parsed.data).object);
    const metadata = asRecord(dataObj.metadata);

    if (
      eventType === "checkout.session.completed" ||
      eventType === "checkout.session.async_payment_succeeded"
    ) {
      const mode =
        dataObj.mode === "payment" ? "payment" : "subscription";
      const workspaceId =
        asString(metadata.workspace_id) ?? asString(dataObj.client_reference_id);
      const providerCustomerId = asString(dataObj.customer);
      const providerSubId = asString(dataObj.subscription);
      const paymentStatus = asString(dataObj.payment_status) ?? "paid";
      const planTier = parsePlanTier(metadata.plan_tier, "bloom");
      const billingCycle = parseBillingCycle(
        metadata.billing_cycle,
        mode === "payment" ? "semester_pass" : "monthly",
      );
      const seatLimitRaw = Number(metadata.seat_limit ?? 1);
      const seatLimit =
        Number.isInteger(seatLimitRaw) && seatLimitRaw >= 1 ? seatLimitRaw : 1;

      const startMs = eventCreated * 1000;
      const defaultEndMs =
        billingCycle === "semester_pass"
          ? startMs + SEMESTER_PASS_DURATION_MS
          : billingCycle === "annual"
            ? startMs + 365 * 24 * 60 * 60 * 1000
            : startMs + 30 * 24 * 60 * 60 * 1000;

      return {
        kind: "checkout_completed",
        eventId,
        eventType,
        eventCreated,
        provider: "stripe",
        checkoutSessionId: asString(dataObj.id),
        mode,
        paymentStatus,
        workspaceId,
        providerCustomerId,
        providerSubId,
        planTier,
        billingCycle,
        seatLimit,
        currentPeriodStart: unixSecondsToIso(
          dataObj.current_period_start,
          startMs,
        ),
        currentPeriodEnd: unixSecondsToIso(
          dataObj.current_period_end,
          defaultEndMs,
        ),
      };
    }

    if (
      eventType === "customer.subscription.created" ||
      eventType === "customer.subscription.updated"
    ) {
      const providerSubId = asString(dataObj.id);
      const providerCustomerId = asString(dataObj.customer);
      if (!providerSubId || !providerCustomerId) {
        throw new ApiError(
          400,
          "INVALID_WEBHOOK_PAYLOAD",
          "Subscription event missing id or customer.",
        );
      }

      const itemsData = Array.isArray(asRecord(dataObj.items).data)
        ? (asRecord(dataObj.items).data as unknown[])
        : [];
      const firstItem = asRecord(itemsData[0]);
      const priceObj = asRecord(firstItem.price);
      const recurringObj = asRecord(priceObj.recurring);
      const priceId = asString(priceObj.id);
      const interval = asString(recurringObj.interval);
      const inferred = inferTierAndCycleFromPriceId(
        priceId,
        this.env,
        interval,
      );

      const planTier = parsePlanTier(
        metadata.plan_tier ?? inferred.tier,
        "bloom",
      );
      const billingCycle = parseBillingCycle(
        metadata.billing_cycle ?? inferred.cycle,
        "monthly",
      );
      const rawQty =
        typeof firstItem.quantity === "number" && firstItem.quantity >= 1
          ? Math.floor(firstItem.quantity)
          : Number(metadata.seat_limit ?? 1);
      const seatLimit =
        Number.isInteger(rawQty) && rawQty >= 1 ? rawQty : 1;

      const startMs = eventCreated * 1000;
      const defaultEndMs =
        billingCycle === "annual"
          ? startMs + 365 * 24 * 60 * 60 * 1000
          : startMs + 30 * 24 * 60 * 60 * 1000;

      return {
        kind: "subscription_upserted",
        eventId,
        eventType,
        eventCreated,
        provider: "stripe",
        subscription: {
          providerCustomerId,
          providerSubId,
          workspaceId: asString(metadata.workspace_id),
          planTier,
          billingCycle,
          status: mapStripeSubscriptionStatus(dataObj.status),
          seatLimit,
          // Stripe API >= 2025-03-31.basil moved billing periods onto subscription items.
          currentPeriodStart: unixSecondsToIso(
            firstItem.current_period_start ?? dataObj.current_period_start,
            startMs,
          ),
          currentPeriodEnd: unixSecondsToIso(
            firstItem.current_period_end ?? dataObj.current_period_end,
            defaultEndMs,
          ),
          cancelAtPeriodEnd: Boolean(dataObj.cancel_at_period_end),
        },
      };
    }

    if (eventType === "customer.subscription.deleted") {
      const providerSubId = asString(dataObj.id);
      const providerCustomerId = asString(dataObj.customer);
      if (!providerSubId || !providerCustomerId) {
        throw new ApiError(
          400,
          "INVALID_WEBHOOK_PAYLOAD",
          "Subscription deletion event missing id or customer.",
        );
      }
      const itemsData = Array.isArray(asRecord(dataObj.items).data)
        ? (asRecord(dataObj.items).data as unknown[])
        : [];
      const firstItem = asRecord(itemsData[0]);
      const startMs = eventCreated * 1000;
      return {
        kind: "subscription_deleted",
        eventId,
        eventType,
        eventCreated,
        provider: "stripe",
        providerCustomerId,
        providerSubId,
        workspaceId: asString(metadata.workspace_id),
        currentPeriodStart: unixSecondsToIso(
          firstItem.current_period_start ?? dataObj.current_period_start,
          startMs,
        ),
        currentPeriodEnd: unixSecondsToIso(
          firstItem.current_period_end ?? dataObj.current_period_end,
          startMs,
        ),
      };
    }

    if (eventType === "invoice.payment_failed") {
      const providerCustomerId = asString(dataObj.customer);
      if (!providerCustomerId) {
        return {
          kind: "ignored",
          eventId,
          eventType,
          eventCreated,
          provider: "stripe",
        };
      }
      // Stripe API >= 2025-03-31.basil nests invoice subscription refs under `parent.subscription_details`.
      const parentSubDetails = asRecord(
        asRecord(dataObj.parent).subscription_details,
      );
      const parentSubMeta = asRecord(parentSubDetails.metadata);
      const legacySubMeta = asRecord(
        asRecord(dataObj.subscription_details).metadata,
      );
      return {
        kind: "invoice_payment_failed",
        eventId,
        eventType,
        eventCreated,
        provider: "stripe",
        providerCustomerId,
        providerSubId:
          asString(parentSubDetails.subscription) ??
          asString(dataObj.subscription),
        workspaceId:
          asString(parentSubMeta.workspace_id) ??
          asString(legacySubMeta.workspace_id) ??
          asString(metadata.workspace_id),
      };
    }

    if (
      eventType === "invoice.paid" ||
      eventType === "invoice.payment_succeeded"
    ) {
      const providerCustomerId = asString(dataObj.customer);
      if (!providerCustomerId) {
        return {
          kind: "ignored",
          eventId,
          eventType,
          eventCreated,
          provider: "stripe",
        };
      }
      const linesData = Array.isArray(asRecord(dataObj.lines).data)
        ? (asRecord(dataObj.lines).data as unknown[])
        : [];
      const firstLine = asRecord(linesData[0]);
      const linePeriod = asRecord(firstLine.period);
      const parentSubDetails = asRecord(
        asRecord(dataObj.parent).subscription_details,
      );
      const parentSubMeta = asRecord(parentSubDetails.metadata);
      const legacySubMeta = asRecord(
        asRecord(dataObj.subscription_details).metadata,
      );
      return {
        kind: "invoice_paid",
        eventId,
        eventType,
        eventCreated,
        provider: "stripe",
        providerCustomerId,
        providerSubId:
          asString(parentSubDetails.subscription) ??
          asString(dataObj.subscription),
        workspaceId:
          asString(parentSubMeta.workspace_id) ??
          asString(legacySubMeta.workspace_id) ??
          asString(metadata.workspace_id),
        currentPeriodStart:
          typeof linePeriod.start === "number"
            ? unixSecondsToIso(linePeriod.start, eventCreated * 1000)
            : typeof dataObj.period_start === "number"
              ? unixSecondsToIso(dataObj.period_start, eventCreated * 1000)
              : null,
        currentPeriodEnd:
          typeof linePeriod.end === "number"
            ? unixSecondsToIso(linePeriod.end, eventCreated * 1000)
            : typeof dataObj.period_end === "number"
              ? unixSecondsToIso(dataObj.period_end, eventCreated * 1000)
              : null,
      };
    }

    if (eventType === "charge.refunded") {
      return {
        kind: "charge_refunded",
        eventId,
        eventType,
        eventCreated,
        provider: "stripe",
        providerCustomerId: asString(dataObj.customer),
        workspaceId: asString(metadata.workspace_id),
        fullyRefunded: Boolean(dataObj.refunded),
      };
    }

    return {
      kind: "ignored",
      eventId,
      eventType,
      eventCreated,
      provider: "stripe",
    };
  }
}
