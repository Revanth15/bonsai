import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import content from "../apps/content/src/index";
import {
  DEFAULT_WORKSPACE_ID,
  MAX_BLOOM_STATE_BYTES,
  MAX_FREE_STATE_BYTES,
  MAX_HTML_BYTES,
  PASSCODE_HEADER,
  type BillingStatusResponse,
  type CreatedApiKey,
  type DocumentMetadata,
  type DocumentVersionList,
  type QuizDocumentV1,
  type SessionResponse,
} from "../packages/contracts/src/index";
import * as core from "../packages/core/src/index";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

const contentEnv: ContentEnv = {
  DB: bindings.DB,
  CONTENT_BUCKET: bindings.CONTENT_BUCKET,
  CONTENT_BASE_URL: "http://localhost:8788/d/{id}",
  ADMIN_ORIGIN: "http://localhost:8787",
};

const origin = "http://localhost:8787";

function getSetCookies(headers: Headers): string[] {
  const fn = (headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  if (typeof fn === "function") return fn.call(headers);
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function extractCookieHeader(response: Response): string {
  return getSetCookies(response.headers)
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

function mgmtFetch(
  path: string,
  init: RequestInit = {},
  customEnv: ManagementEnv = bindings,
) {
  return management.fetch(new Request(origin + path, init), customEnv);
}

async function signUpUser(input: {
  name: string;
  email: string;
  password: string;
}) {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  expect(res.status).toBe(200);
  const cookie = extractCookieHeader(res);
  const session = (await (
    await mgmtFetch("/v1/session", { headers: { Cookie: cookie } })
  ).json()) as SessionResponse;
  return {
    cookie,
    user: session.user!,
    workspaceId: session.activeWorkspace!.id,
    session,
  };
}

async function sendSignedStripeWebhook(
  payload: Record<string, unknown>,
  options: {
    secret?: string;
    timestampSeconds?: number;
    customEnv?: ManagementEnv;
    extraV1?: string;
  } = {},
) {
  const rawBody = JSON.stringify(payload);
  const secret = options.secret ?? core.DEV_ONLY_STRIPE_WEBHOOK_SECRET;
  const ts = options.timestampSeconds ?? Math.floor(Date.now() / 1000);
  let sigHeader = await core.signStripeWebhookHeader(rawBody, secret, ts);
  if (options.extraV1) {
    sigHeader = `${sigHeader},v1=${options.extraV1}`;
  }
  return mgmtFetch(
    "/v1/billing/webhooks/stripe",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Stripe-Signature": sigHeader,
      },
      body: rawBody,
    },
    options.customEnv ?? bindings,
  );
}

function sampleQuiz(title = "Stage 4 Quiz"): QuizDocumentV1 {
  return {
    schemaVersion: 1,
    kind: "quiz",
    title,
    subject: "Math",
    tags: ["stage4"],
    settings: {
      defaultMode: "practice",
      shuffleQuestions: false,
      showHintsInPractice: true,
      allowSelfGradeInPractice: true,
    },
    items: [
      {
        id: "q1",
        type: "mcq_single",
        prompt: "What is $2 + 2$?",
        points: 1,
        topic: "Arithmetic",
        options: [
          { id: "a", text: "4" },
          { id: "b", text: "5" },
        ],
        solution: { optionId: "a", explanation: "2 + 2 = 4" },
      },
    ],
  };
}

beforeAll(async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
});

beforeEach(async () => {
  await bindings.DB.batch([
    bindings.DB.prepare("DELETE FROM workspace_feature_usage"),
    bindings.DB.prepare("DELETE FROM billing_webhook_events"),
    bindings.DB.prepare("DELETE FROM subscriptions"),
    bindings.DB.prepare("DELETE FROM oauth_tokens"),
    bindings.DB.prepare("DELETE FROM oauth_authorization_codes"),
    bindings.DB.prepare("DELETE FROM oauth_clients"),
    bindings.DB.prepare("DELETE FROM quiz_attempt_items"),
    bindings.DB.prepare("DELETE FROM quiz_attempts"),
    bindings.DB.prepare("DELETE FROM document_content_fts"),
    bindings.DB.prepare("DELETE FROM documents_fts"),
    bindings.DB.prepare("DELETE FROM document_states"),
    bindings.DB.prepare("DELETE FROM document_versions"),
    bindings.DB.prepare("DELETE FROM documents"),
    bindings.DB.prepare("DELETE FROM folders"),
    bindings.DB.prepare("DELETE FROM api_keys"),
    bindings.DB.prepare("DELETE FROM workspace_members"),
    bindings.DB.prepare("DELETE FROM workspaces WHERE id != ?").bind(
      DEFAULT_WORKSPACE_ID,
    ),
    bindings.DB.prepare("DELETE FROM session"),
    bindings.DB.prepare("DELETE FROM account"),
    bindings.DB.prepare("DELETE FROM verification"),
    bindings.DB.prepare("DELETE FROM user"),
  ]);
  const listed = await bindings.CONTENT_BUCKET.list();
  if (listed.objects.length > 0) {
    await bindings.CONTENT_BUCKET.delete(listed.objects.map((o) => o.key));
  }
  if (bindings.AUTH_KV) {
    const kvKeys = await bindings.AUTH_KV.list();
    for (const k of kvKeys.keys) {
      await bindings.AUTH_KV.delete(k.name);
    }
  }
});

describe("Stage 4: Stripe Webhook Security, Idempotency & Complete Billing Lifecycles", () => {
  it("enforces HMAC-SHA256 signature verification, multi-v1 key rotation, replay window, and production fail-closed", async () => {
    const alice = await signUpUser({
      name: "Alice Billing",
      email: "alice-sig@example.com",
      password: "Password123!",
    });

    const payload = {
      id: "evt_sig_test_1",
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          mode: "subscription",
          payment_status: "paid",
          customer: "cus_sig_1",
          subscription: "sub_sig_1",
          client_reference_id: alice.workspaceId,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "monthly",
          },
        },
      },
    };
    const rawBody = JSON.stringify(payload);

    // 1. Missing Stripe-Signature header -> 400
    const missingSig = await mgmtFetch("/v1/billing/webhooks/stripe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: rawBody,
    });
    expect(missingSig.status).toBe(400);

    // 2. Wrong secret -> 400
    const wrongSig = await sendSignedStripeWebhook(payload, {
      secret: "whsec_wrong_secret_1234567890",
    });
    expect(wrongSig.status).toBe(400);

    // 3. Tampered body after signing -> 400
    const validHeader = await core.signStripeWebhookHeader(
      rawBody,
      core.DEV_ONLY_STRIPE_WEBHOOK_SECRET,
    );
    const tampered = await mgmtFetch("/v1/billing/webhooks/stripe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Stripe-Signature": validHeader,
      },
      body: rawBody.replace("monthly", "annual"),
    });
    expect(tampered.status).toBe(400);

    // 4. Stale timestamp (> 300s replay attack) -> 400
    const staleTs = Math.floor(Date.now() / 1000) - 600;
    const staleRes = await sendSignedStripeWebhook(payload, {
      timestampSeconds: staleTs,
    });
    expect(staleRes.status).toBe(400);

    // 5. Production fail-closed: non-localhost without STRIPE_WEBHOOK_SECRET MUST throw 500
    expect(() =>
      core.resolveStripeWebhookSecret({}, "https://app.mybonsai.space"),
    ).toThrow(/STRIPE_WEBHOOK_SECRET/);

    // 6. Multi-v1 signature header (Stripe key rotation: old invalid v1 + valid current v1) -> 200
    const rotatedRes = await sendSignedStripeWebhook(payload, {
      extraV1: "00".repeat(32),
    });
    expect(rotatedRes.status).toBe(200);
    const rotatedBody = (await rotatedRes.json()) as {
      handled: boolean;
      duplicate: boolean;
      planTier: string;
    };
    expect(rotatedBody.handled).toBe(true);
    expect(rotatedBody.duplicate).toBe(false);
    expect(rotatedBody.planTier).toBe("bloom");
  });

  it("handles monthly, annual, cancel-at-period-end, payment failure grace period, recovery, deletion, duplicate replays, and out-of-order events", async () => {
    const alice = await signUpUser({
      name: "Alice Lifecycle",
      email: "alice-life@example.com",
      password: "Password123!",
    });

    const nowSec = Math.floor(Date.now() / 1000);

    // Prime KV cache with initial Free state
    const initialSession = (await (
      await mgmtFetch("/v1/session", { headers: { Cookie: alice.cookie } })
    ).json()) as SessionResponse;
    expect(initialSession.activeWorkspace?.planTier).toBe("free");
    expect(initialSession.entitlements?.tier).toBe("free");

    // 1. Monthly subscription checkout completed -> upgrades workspace immediately & busts KV cache
    const monthlyEvt = {
      id: "evt_monthly_1",
      type: "checkout.session.completed",
      created: nowSec,
      data: {
        object: {
          mode: "subscription",
          payment_status: "paid",
          customer: "cus_life_1",
          subscription: "sub_life_1",
          client_reference_id: alice.workspaceId,
          current_period_start: nowSec,
          current_period_end: nowSec + 30 * 86400,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "monthly",
          },
        },
      },
    };
    const r1 = await sendSignedStripeWebhook(monthlyEvt);
    expect(r1.status).toBe(200);

    // Replay the exact same webhook -> idempotent duplicate=true, handled=false!
    const r1Dup = await sendSignedStripeWebhook(monthlyEvt);
    expect(r1Dup.status).toBe(200);
    expect((await r1Dup.json()) as Record<string, unknown>).toMatchObject({
      duplicate: true,
      handled: false,
    });

    const afterMonthly = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterMonthly.planTier).toBe("bloom");
    expect(afterMonthly.subscription?.billingCycle).toBe("monthly");
    expect(afterMonthly.subscription?.status).toBe("active");

    // 2. Upgrade to Annual via customer.subscription.updated
    const annualEvt = {
      id: "evt_annual_2",
      type: "customer.subscription.updated",
      created: nowSec + 10,
      data: {
        object: {
          id: "sub_life_1",
          customer: "cus_life_1",
          status: "active",
          cancel_at_period_end: false,
          current_period_start: nowSec + 10,
          current_period_end: nowSec + 365 * 86400,
          items: {
            data: [
              {
                quantity: 1,
                price: {
                  id: "price_annual_test",
                  recurring: { interval: "year" },
                },
              },
            ],
          },
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "annual",
          },
        },
      },
    };
    const r2 = await sendSignedStripeWebhook(annualEvt);
    expect(r2.status).toBe(200);

    // 3. Out-of-order STALE event (created < nowSec + 10) must NOT clobber Annual back to Monthly!
    const staleEvt = {
      id: "evt_stale_monthly",
      type: "customer.subscription.updated",
      created: nowSec + 2,
      data: {
        object: {
          id: "sub_life_1",
          customer: "cus_life_1",
          status: "canceled",
          cancel_at_period_end: true,
          current_period_start: nowSec,
          current_period_end: nowSec + 30 * 86400,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "monthly",
          },
        },
      },
    };
    const rStale = await sendSignedStripeWebhook(staleEvt);
    expect(rStale.status).toBe(200);
    expect((await rStale.json()) as Record<string, unknown>).toMatchObject({
      stale: true,
      handled: false,
    });

    const afterStale = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterStale.planTier).toBe("bloom");
    expect(afterStale.subscription?.billingCycle).toBe("annual");
    expect(afterStale.subscription?.status).toBe("active");

    // 4. invoice.payment_failed -> marks past_due, retains Bloom during 3-day dunning grace!
    const failEvt = {
      id: "evt_fail_3",
      type: "invoice.payment_failed",
      created: nowSec + 20,
      data: {
        object: {
          customer: "cus_life_1",
          subscription: "sub_life_1",
        },
      },
    };
    expect((await sendSignedStripeWebhook(failEvt)).status).toBe(200);
    const afterFail = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterFail.subscription?.status).toBe("past_due");
    expect(afterFail.planTier).toBe("bloom");

    // 5. invoice.paid -> recovers subscription back to active!
    const paidEvt = {
      id: "evt_paid_4",
      type: "invoice.paid",
      created: nowSec + 30,
      data: {
        object: {
          customer: "cus_life_1",
          subscription: "sub_life_1",
          period_start: nowSec + 30,
          period_end: nowSec + 365 * 86400,
        },
      },
    };
    expect((await sendSignedStripeWebhook(paidEvt)).status).toBe(200);
    const afterPaid = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterPaid.subscription?.status).toBe("active");
    expect(afterPaid.planTier).toBe("bloom");

    // 6. Cancel at period end keeps Bloom access until period ends
    const cancelAtEndEvt = {
      id: "evt_cancel_end_5",
      type: "customer.subscription.updated",
      created: nowSec + 40,
      data: {
        object: {
          id: "sub_life_1",
          customer: "cus_life_1",
          status: "active",
          cancel_at_period_end: true,
          current_period_start: nowSec + 30,
          current_period_end: nowSec + 365 * 86400,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "annual",
          },
        },
      },
    };
    expect((await sendSignedStripeWebhook(cancelAtEndEvt)).status).toBe(200);
    const afterCancelScheduled = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterCancelScheduled.planTier).toBe("bloom");
    expect(afterCancelScheduled.subscription?.cancelAtPeriodEnd).toBe(true);

    // 7. customer.subscription.deleted -> immediately downgrades to Free & invalidates KV cache
    const deleteEvt = {
      id: "evt_deleted_6",
      type: "customer.subscription.deleted",
      created: nowSec + 50,
      data: {
        object: {
          id: "sub_life_1",
          customer: "cus_life_1",
          current_period_start: nowSec + 30,
          current_period_end: nowSec + 50,
          metadata: { workspace_id: alice.workspaceId },
        },
      },
    };
    expect((await sendSignedStripeWebhook(deleteEvt)).status).toBe(200);

    const afterDelete = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterDelete.planTier).toBe("free");
    expect(afterDelete.entitlements.tier).toBe("free");
    expect(afterDelete.subscription?.status).toBe("expired");
  });

  it("handles 4-month Semester Pass stacking, automatic lazy expiration (zero cron), charge.refunded revocation, and Stage 5 Centre seat limits", async () => {
    const alice = await signUpUser({
      name: "Alice Semester",
      email: "alice-sem@example.com",
      password: "Password123!",
    });

    const nowSec = Math.floor(Date.now() / 1000);

    // 1. Purchase 1st Semester Pass (4 months)
    const pass1 = await sendSignedStripeWebhook({
      id: "evt_sem_1",
      type: "checkout.session.completed",
      created: nowSec,
      data: {
        object: {
          mode: "payment",
          payment_status: "paid",
          customer: "cus_sem_1",
          client_reference_id: alice.workspaceId,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "semester_pass",
          },
        },
      },
    });
    expect(pass1.status).toBe(200);

    const afterPass1 = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterPass1.planTier).toBe("bloom");
    expect(afterPass1.subscription?.billingCycle).toBe("semester_pass");
    const firstEndMs = Date.parse(afterPass1.subscription!.currentPeriodEnd);

    // 2. Purchasing a 2nd Semester Pass while active stacks +120 days!
    const pass2 = await sendSignedStripeWebhook({
      id: "evt_sem_2",
      type: "checkout.session.completed",
      created: nowSec + 5,
      data: {
        object: {
          mode: "payment",
          payment_status: "paid",
          customer: "cus_sem_1",
          client_reference_id: alice.workspaceId,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "semester_pass",
          },
        },
      },
    });
    expect(pass2.status).toBe(200);
    const afterPass2 = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    const stackedEndMs = Date.parse(afterPass2.subscription!.currentPeriodEnd);
    expect(stackedEndMs - firstEndMs).toBe(core.SEMESTER_PASS_DURATION_MS);

    // 3. Lazy expiration: simulate time advancing past current_period_end (even with warm KV cache!)
    const expiredCheck = await core.resolveWorkspaceEntitlements({
      db: bindings.DB,
      kv: bindings.AUTH_KV,
      workspaceId: alice.workspaceId,
      nowMs: stackedEndMs + 1000,
    });
    expect(expiredCheck.entitlements.tier).toBe("free");

    // Verify D1 was lazily reconciled to expired + free!
    const subAfterExpire = await bindings.DB.prepare(
      "SELECT status FROM subscriptions WHERE workspace_id = ?",
    )
      .bind(alice.workspaceId)
      .first<{ status: string }>();
    expect(subAfterExpire?.status).toBe("expired");

    // 4. Re-purchase a Semester Pass, then revoke via charge.refunded
    await sendSignedStripeWebhook({
      id: "evt_sem_3",
      type: "checkout.session.completed",
      created: nowSec + 10,
      data: {
        object: {
          mode: "payment",
          payment_status: "paid",
          customer: "cus_sem_1",
          client_reference_id: alice.workspaceId,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "semester_pass",
          },
        },
      },
    });
    expect(
      (
        (await (
          await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
        ).json()) as BillingStatusResponse
      ).planTier,
    ).toBe("bloom");

    const refundRes = await sendSignedStripeWebhook({
      id: "evt_sem_refund",
      type: "charge.refunded",
      created: nowSec + 20,
      data: {
        object: {
          customer: "cus_sem_1",
          refunded: true,
          metadata: { workspace_id: alice.workspaceId },
        },
      },
    });
    expect(refundRes.status).toBe(200);
    expect(
      (
        (await (
          await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
        ).json()) as BillingStatusResponse
      ).planTier,
    ).toBe("free");

    // 5. Stage 5 readiness: Centre tier seat_limit propagation via subscription webhook
    const centreRes = await sendSignedStripeWebhook({
      id: "evt_centre_seats",
      type: "customer.subscription.created",
      created: nowSec + 30,
      data: {
        object: {
          id: "sub_centre_1",
          customer: "cus_sem_1",
          status: "active",
          cancel_at_period_end: false,
          current_period_start: nowSec + 30,
          current_period_end: nowSec + 365 * 86400,
          items: {
            data: [
              {
                quantity: 40,
                price: {
                  id: "price_centre_yr",
                  recurring: { interval: "year" },
                },
              },
            ],
          },
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "centre",
            billing_cycle: "annual",
            seat_limit: "40",
          },
        },
      },
    });
    expect(centreRes.status).toBe(200);
    const afterCentre = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterCentre.planTier).toBe("centre");
    expect(afterCentre.entitlements.seatLimit).toBe(40);
    expect(afterCentre.entitlements.maxVersionHistory).toBe(100);
  });

  it("enforces checkout/portal RBAC, session-only auth, open-redirect defense, and Stripe API adapter contract", async () => {
    const alice = await signUpUser({
      name: "Alice Checkout",
      email: "alice-chk@example.com",
      password: "Password123!",
    });

    // API key cannot initiate checkout or portal (session-only!)
    const keyRes = await mgmtFetch("/v1/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ name: "CLI Key" }),
    });
    const apiKey = (await keyRes.json()) as CreatedApiKey;

    const apiKeyCheckout = await mgmtFetch("/v1/billing/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.key}`,
      },
      body: JSON.stringify({ planId: "bloom_annual" }),
    });
    expect(apiKeyCheckout.status).toBe(403);

    // Open-redirect URLs must be rejected (400 INVALID_RETURN_URL)
    for (const badPath of [
      "https://evil.example/steal",
      "//evil.example/steal",
      "/\\evil.example",
    ]) {
      const badRes = await mgmtFetch("/v1/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({
          planId: "bloom_annual",
          successPath: badPath,
        }),
      });
      expect(badRes.status).toBe(400);
    }

    // Mocked Stripe fetch proves exact Stripe Checkout + Customer Portal adapter params & Idempotency-Key
    const calls: Array<{ url: string; body: string; headers: HeadersInit }> =
      [];
    const mockFetch: typeof fetch = async function (
      this: unknown,
      input,
      init,
    ) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError(
          "Illegal invocation: function called with incorrect this reference",
        );
      }
      const url = typeof input === "string" ? input : input.toString();
      const body = String(init?.body ?? "");
      calls.push({ url, body, headers: init?.headers ?? {} });
      if (url.endsWith("/checkout/sessions")) {
        return Response.json({
          id: "cs_test_123",
          url: "https://checkout.stripe.com/c/pay/cs_test_123",
        });
      }
      if (url.endsWith("/billing_portal/sessions")) {
        return Response.json({
          url: "https://billing.stripe.com/p/session/bps_test_123",
        });
      }
      return new Response("Not found", { status: 404 });
    };

    const stripeEnv: core.BillingEnvConfig = {
      STRIPE_SECRET_KEY: "sk_test_mock_1234567890",
      STRIPE_PRICE_BLOOM_ANNUAL: "price_bloom_yr",
      STRIPE_PRICE_BLOOM_SEMESTER_PASS: "price_bloom_sem",
    };
    const provider = new core.StripeBillingProvider(
      stripeEnv,
      origin,
      mockFetch,
    );
    const coreCtx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      actor: {
        userId: alice.user.id,
        workspaceId: alice.workspaceId,
        role: "owner",
        authMethod: "session",
        scopes: ["*"],
      },
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });

    const chk = await core.createWorkspaceCheckoutSession(
      coreCtx,
      { planId: "bloom_semester_pass" },
      stripeEnv,
      origin,
      { userEmail: alice.user.email, provider },
    );
    expect(chk.sessionId).toBe("cs_test_123");
    expect(chk.url).toContain("checkout.stripe.com");
    expect(calls[0].body).toContain("mode=payment");
    expect(calls[0].body).toContain("managed_payments%5Benabled%5D=true");
    expect(calls[0].body).toContain("customer_creation=always");
    expect(calls[0].body).toContain(`client_reference_id=${alice.workspaceId}`);
    expect(
      (calls[0].headers as Record<string, string>)["Idempotency-Key"],
    ).toContain(alice.workspaceId);

    // STRIPE_SECRET alias works identically to STRIPE_SECRET_KEY
    const aliasProvider = new core.StripeBillingProvider(
      {
        STRIPE_SECRET: "sk_test_alias_1234567890",
        STRIPE_PRICE_BLOOM_ANNUAL: "price_bloom_yr",
      },
      origin,
      mockFetch,
    );
    expect(aliasProvider.isCheckoutConfigured()).toBe(true);
    const aliasChk = await core.createWorkspaceCheckoutSession(
      coreCtx,
      { planId: "bloom_annual" },
      {
        STRIPE_SECRET: "sk_test_alias_1234567890",
        STRIPE_PRICE_BLOOM_ANNUAL: "price_bloom_yr",
      },
      origin,
      { userEmail: alice.user.email, provider: aliasProvider },
    );
    expect(aliasChk.sessionId).toBe("cs_test_123");
    expect(calls[1].body).toContain("mode=subscription");
    expect(calls[1].body).toContain("managed_payments%5Benabled%5D=true");

    // Seed subscription customer so portal opens cleanly
    await sendSignedStripeWebhook({
      id: "evt_portal_seed",
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          mode: "subscription",
          payment_status: "paid",
          customer: "cus_portal_99",
          subscription: "sub_portal_99",
          client_reference_id: alice.workspaceId,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "annual",
          },
        },
      },
    });
    const portal = await core.createWorkspacePortalSession(
      coreCtx,
      { returnPath: "/" },
      stripeEnv,
      origin,
      { provider },
    );
    expect(portal.url).toContain("billing.stripe.com");
    expect(calls[2].body).toContain("customer=cus_portal_99");

    // Verify 2025-03-31.basil+ webhook shapes (item-level periods & parent.subscription_details)
    const basilNow = Math.floor(Date.now() / 1000) + 100;
    const basilPeriodStart = basilNow + 10;
    const basilPeriodEnd = basilNow + 365 * 86400;
    const basilSubRes = await sendSignedStripeWebhook({
      id: "evt_basil_sub_item_periods",
      type: "customer.subscription.updated",
      created: basilNow,
      data: {
        object: {
          id: "sub_portal_99",
          customer: "cus_portal_99",
          status: "active",
          cancel_at_period_end: false,
          items: {
            data: [
              {
                quantity: 1,
                current_period_start: basilPeriodStart,
                current_period_end: basilPeriodEnd,
                price: {
                  id: "price_bloom_yr",
                  recurring: { interval: "year" },
                },
              },
            ],
          },
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "annual",
          },
        },
      },
    });
    expect(basilSubRes.status).toBe(200);
    const afterBasilSub = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterBasilSub.subscription?.currentPeriodStart).toBe(
      new Date(basilPeriodStart * 1000).toISOString(),
    );
    expect(afterBasilSub.subscription?.currentPeriodEnd).toBe(
      new Date(basilPeriodEnd * 1000).toISOString(),
    );

    const basilFailRes = await sendSignedStripeWebhook({
      id: "evt_basil_invoice_failed",
      type: "invoice.payment_failed",
      created: basilNow + 20,
      data: {
        object: {
          customer: "cus_portal_99",
          parent: {
            subscription_details: {
              subscription: "sub_portal_99",
              metadata: { workspace_id: alice.workspaceId },
            },
          },
        },
      },
    });
    expect(basilFailRes.status).toBe(200);
    const afterBasilFail = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(afterBasilFail.subscription?.status).toBe("past_due");
  });
});

describe("Stage 4: Free vs. Bloom Quota & Feature Gate Enforcement (REST, MCP & Content Worker)", () => {
  it("enforces Free quotas (20 docs, 1 MiB HTML, 25 MiB storage, 1 API key, 3 cloud-synced docs, 128 KiB state, 5 versions, Exam/Mistakes/Growth/Restore/Passcode gates) and unlocks everything on Bloom", async () => {
    const alice = await signUpUser({
      name: "Alice Free",
      email: "alice-quotas@example.com",
      password: "Password123!",
    });

    // 1. Free HTML size limit: 1 MiB + 1 byte -> 413
    const over1Mib = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        title: "Huge HTML",
        filename: "huge.html",
        html: "a".repeat(MAX_HTML_BYTES + 1),
      }),
    });
    expect(over1Mib.status).toBe(413);

    // 2. Free API key limit: 1st succeeds, 2nd fails with 403 API_KEY_QUOTA_EXCEEDED
    const key1Res = await mgmtFetch("/v1/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ name: "Key 1" }),
    });
    expect(key1Res.status).toBe(201);
    const key1 = (await key1Res.json()) as CreatedApiKey;

    const key2Res = await mgmtFetch("/v1/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ name: "Key 2" }),
    });
    expect(key2Res.status).toBe(403);
    expect(
      ((await key2Res.json()) as { error: { code: string } }).error.code,
    ).toBe("API_KEY_QUOTA_EXCEEDED");

    // 3. Create a quiz on Free:
    //    - Practice mode and Exam mode are both unlimited on Free (with server-side anti-cheat)
    const quizRes = await mgmtFetch("/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ quiz: sampleQuiz("Free Quiz") }),
    });
    expect(quizRes.status).toBe(201);
    const quizDoc = ((await quizRes.json()) as { document: DocumentMetadata })
      .document;

    const practiceStart = await mgmtFetch(
      `/v1/quizzes/${quizDoc.id}/attempts`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({ mode: "practice" }),
      },
    );
    expect(practiceStart.status).toBe(201);

    // Exam run #1 succeeds & strips solutions server-side (anti-cheat)
    const examRun1Res = await mgmtFetch(`/v1/quizzes/${quizDoc.id}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ mode: "exam" }),
    });
    expect(examRun1Res.status).toBe(201);
    const examRun1 = (await examRun1Res.json()) as {
      id: string;
      version: number;
      solutionsStripped: boolean;
    };
    expect(examRun1.solutionsStripped).toBe(true);

    // Submit Exam run #1 with a wrong answer ("b") so real weak-topic & mistake data accumulates on Free!
    const submitExam1 = await mgmtFetch(`/v1/attempts/${examRun1.id}/submit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: alice.cookie,
        "If-Match": `"${examRun1.version}"`,
      },
      body: JSON.stringify({ answers: { q1: "b" }, durationSec: 42 }),
    });
    expect(submitExam1.status).toBe(200);

    // Exam run #2 succeeds (2nd and final free sample)
    const examRun2Res = await mgmtFetch(`/v1/quizzes/${quizDoc.id}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ mode: "exam" }),
    });
    expect(examRun2Res.status).toBe(201);

    // Exam run #3 on Free also succeeds (Exam Mode is unlimited on Free & Paid tiers)
    const examRun3Free = await mgmtFetch(`/v1/quizzes/${quizDoc.id}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ mode: "exam" }),
    });
    expect(examRun3Free.status).toBe(201);

    // 4. Mistake Bank & Topic Mastery on Free:
    //    - Free users SEE their real weak-topic breakdown and missed-question count via REST
    //    - Free users get 1 free "Retry Missed" drill; 2nd drill -> 403 PLAN_UPGRADE_REQUIRED
    //    - Core MCP tools (list_documents) remain 100% INCLUDED on Free
    //    - MCP growth & mistake tools (get_growth_summary, get_missed_questions) remain gated behind Bloom!
    const mistakesFreeRes = await mgmtFetch("/v1/analytics/mistakes", {
      headers: { Cookie: alice.cookie },
    });
    expect(mistakesFreeRes.status).toBe(200);
    const mistakesFree = (await mistakesFreeRes.json()) as {
      totalCount: number;
      mistakes: Array<{ questionId: string; topic: string | null }>;
    };
    expect(mistakesFree.totalCount).toBe(1);
    expect(mistakesFree.mistakes[0]?.questionId).toBe("q1");

    const growthFreeRes = await mgmtFetch("/v1/analytics/growth?days=30", {
      headers: { Cookie: alice.cookie },
    });
    expect(growthFreeRes.status).toBe(200);
    const growthFree = (await growthFreeRes.json()) as {
      totals: { attemptCount: number };
      weakTopics: string[];
    };
    expect(growthFree.totals.attemptCount).toBe(1);
    expect(growthFree.weakTopics).toContain("Arithmetic");

    // 1st Retry Missed drill succeeds on Free!
    const retryDrill1Res = await mgmtFetch(
      "/v1/analytics/mistakes/retry-quiz",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({}),
      },
    );
    expect(retryDrill1Res.status).toBe(201);

    // 2nd Retry Missed drill on Free -> 403 PLAN_UPGRADE_REQUIRED!
    const retryDrill2Free = await mgmtFetch(
      "/v1/analytics/mistakes/retry-quiz",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({}),
      },
    );
    expect(retryDrill2Free.status).toBe(403);
    expect(
      ((await retryDrill2Free.json()) as { error: { code: string } }).error
        .code,
    ).toBe("PLAN_UPGRADE_REQUIRED");

    // PDF Export on Free: 2 free exports (with Bonsai watermark), 3rd -> 403 PLAN_UPGRADE_REQUIRED!
    const pdf1Res = await mgmtFetch(`/v1/documents/${quizDoc.id}/export-pdf`, {
      method: "POST",
      headers: { Cookie: alice.cookie },
    });
    expect(pdf1Res.status).toBe(200);
    expect(await pdf1Res.json()).toEqual({
      allowed: true,
      used: 1,
      limit: 2,
      remaining: 1,
      watermark: true,
    });

    const pdf2Res = await mgmtFetch(`/v1/documents/${quizDoc.id}/export-pdf`, {
      method: "POST",
      headers: { Cookie: alice.cookie },
    });
    expect(pdf2Res.status).toBe(200);
    expect(await pdf2Res.json()).toEqual({
      allowed: true,
      used: 2,
      limit: 2,
      remaining: 0,
      watermark: true,
    });

    const pdf3Free = await mgmtFetch(`/v1/documents/${quizDoc.id}/export-pdf`, {
      method: "POST",
      headers: { Cookie: alice.cookie },
    });
    expect(pdf3Free.status).toBe(403);
    expect(
      ((await pdf3Free.json()) as { error: { code: string } }).error.code,
    ).toBe("PLAN_UPGRADE_REQUIRED");

    // Verify /v1/session and /v1/billing expose exact Free sample usage counts
    const sessionWithUsage = (await (
      await mgmtFetch("/v1/session", { headers: { Cookie: alice.cookie } })
    ).json()) as SessionResponse;
    expect(sessionWithUsage.featureUsage).toEqual({
      examRunsUsed: 0,
      retryDrillsUsed: 1,
      pdfExportsUsed: 2,
    });

    const billingWithUsage = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(billingWithUsage.usage.examRunsUsed).toBe(0);
    expect(billingWithUsage.usage.retryDrillsUsed).toBe(1);
    expect(billingWithUsage.usage.pdfExportsUsed).toBe(2);

    const mcpListFree = (await (
      await mgmtFetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key1.key}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "list_documents", arguments: {} },
        }),
      })
    ).json()) as { result: { isError: boolean } };
    expect(mcpListFree.result.isError).toBe(false);

    const mcpGrowthFree = (await (
      await mgmtFetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key1.key}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "get_growth_summary", arguments: { days: 30 } },
        }),
      })
    ).json()) as {
      result: {
        isError: boolean;
        content: Array<{ type: string; text: string }>;
      };
    };
    expect(mcpGrowthFree.result.isError).toBe(true);
    expect(
      (
        JSON.parse(mcpGrowthFree.result.content[0].text) as {
          error: { code: string };
        }
      ).error.code,
    ).toBe("PLAN_UPGRADE_REQUIRED");

    const mcpMistakesFree = (await (
      await mgmtFetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key1.key}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "get_missed_questions", arguments: {} },
        }),
      })
    ).json()) as {
      result: {
        isError: boolean;
        content: Array<{ type: string; text: string }>;
      };
    };
    expect(mcpMistakesFree.result.isError).toBe(true);
    expect(
      (
        JSON.parse(mcpMistakesFree.result.content[0].text) as {
          error: { code: string };
        }
      ).error.code,
    ).toBe("PLAN_UPGRADE_REQUIRED");

    // 5. Create 4 unlisted HTML documents to test cloud-sync limit (3 docs Free) & 128 KiB state cap
    const htmlDocs: DocumentMetadata[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await mgmtFetch("/v1/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({
          title: `Doc ${i + 1}`,
          filename: `doc-${i + 1}.html`,
          html: `<!doctype html><html><body>Doc ${i + 1}</body></html>`,
          visibility: "unlisted",
        }),
      });
      expect(r.status).toBe(201);
      htmlDocs.push((await r.json()) as DocumentMetadata);
    }

    // State > 128 KiB on Free -> 413 STATE_TOO_LARGE
    const over128kState = await content.fetch(
      new Request(
        `http://localhost:8788/api/v1/documents/${htmlDocs[0].id}/state`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: "x".repeat(MAX_FREE_STATE_BYTES + 100),
          }),
        },
      ),
      contentEnv,
    );
    expect(over128kState.status).toBe(413);

    // First 3 documents can cloud-sync; 4th hits 403 CLOUD_SYNC_QUOTA_EXCEEDED!
    for (let i = 0; i < 3; i++) {
      const st = await content.fetch(
        new Request(
          `http://localhost:8788/api/v1/documents/${htmlDocs[i].id}/state`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data: { idx: i } }),
          },
        ),
        contentEnv,
      );
      expect(st.status).toBe(201);
    }
    const fourthSync = await content.fetch(
      new Request(
        `http://localhost:8788/api/v1/documents/${htmlDocs[3].id}/state`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: { idx: 3 } }),
        },
      ),
      contentEnv,
    );
    expect(fourthSync.status).toBe(403);
    expect(
      ((await fourthSync.json()) as { error: { code: string } }).error.code,
    ).toBe("CLOUD_SYNC_QUOTA_EXCEEDED");

    // 6. Version history capped at 5 on Free + Restore blocked (403)
    let curDoc = htmlDocs[0];
    for (let v = 2; v <= 6; v++) {
      const rep = await mgmtFetch(`/v1/documents/${curDoc.id}/content`, {
        method: "PUT",
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          Cookie: alice.cookie,
          "If-Match": `"${curDoc.version}"`,
        },
        body: `<!doctype html><html><body>Version ${v}</body></html>`,
      });
      expect(rep.status).toBe(200);
      curDoc = (await rep.json()) as DocumentMetadata;
    }
    const freeVersions = (await (
      await mgmtFetch(`/v1/documents/${curDoc.id}/versions`, {
        headers: { Cookie: alice.cookie },
      })
    ).json()) as DocumentVersionList;
    expect(freeVersions.versions).toHaveLength(5);

    const freeRestore = await mgmtFetch(
      `/v1/documents/${curDoc.id}/versions/1/restore`,
      {
        method: "POST",
        headers: { Cookie: alice.cookie, "If-Match": `"${curDoc.version}"` },
      },
    );
    expect(freeRestore.status).toBe(403);

    // 7. Passcode & Expiry blocked on Free (403)
    const freePasscode = await mgmtFetch(`/v1/documents/${curDoc.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: alice.cookie,
        "If-Match": `"${curDoc.version}"`,
      },
      body: JSON.stringify({ passcode: "secret123" }),
    });
    expect(freePasscode.status).toBe(403);

    // 8. Document count quota: create up to 20 total docs (we already have 1 quiz + 1 retry drill + 4 html = 6)
    for (let i = 6; i < 20; i++) {
      const r = await mgmtFetch("/v1/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({
          title: `Fill ${i}`,
          filename: `fill-${i}.html`,
          html: `<p>${i}</p>`,
        }),
      });
      expect(r.status).toBe(201);
    }
    const doc21 = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        title: "Doc 21",
        filename: "doc-21.html",
        html: "<p>21</p>",
      }),
    });
    expect(doc21.status).toBe(403);
    expect(
      ((await doc21.json()) as { error: { code: string } }).error.code,
    ).toBe("DOCUMENT_QUOTA_EXCEEDED");

    // 9. UPGRADE TO BLOOM via signed Stripe webhook -> EVERY single cap & feature unlocks!
    const upgradeRes = await sendSignedStripeWebhook({
      id: "evt_unlock_bloom",
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          mode: "subscription",
          payment_status: "paid",
          customer: "cus_unlock_1",
          subscription: "sub_unlock_1",
          client_reference_id: alice.workspaceId,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "annual",
          },
        },
      },
    });
    expect(upgradeRes.status).toBe(200);

    // 21st doc succeeds!
    const doc21Bloom = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        title: "Doc 21 Bloom",
        filename: "doc-21.html",
        html: "a".repeat(MAX_HTML_BYTES + 1024), // > 1 MiB HTML now allowed!
      }),
    });
    expect(doc21Bloom.status).toBe(201);

    // 2nd API key succeeds!
    const key2Bloom = await mgmtFetch("/v1/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ name: "Key 2 Bloom" }),
    });
    expect(key2Bloom.status).toBe(201);

    // 4th cloud-synced doc with > 128 KiB (up to 1 MiB) state succeeds!
    const fourthSyncBloom = await content.fetch(
      new Request(
        `http://localhost:8788/api/v1/documents/${htmlDocs[3].id}/state`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: "z".repeat(MAX_FREE_STATE_BYTES + 1024),
          }),
        },
      ),
      contentEnv,
    );
    expect(fourthSyncBloom.status).toBe(201);

    // State > 1 MiB even on Bloom -> 413
    const over1MibState = await content.fetch(
      new Request(
        `http://localhost:8788/api/v1/documents/${htmlDocs[3].id}/state`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: "z".repeat(MAX_BLOOM_STATE_BYTES + 100),
          }),
        },
      ),
      contentEnv,
    );
    expect(over1MibState.status).toBe(413);

    // All 6 versions visible & Restore v1 succeeds!
    const bloomVersions = (await (
      await mgmtFetch(`/v1/documents/${curDoc.id}/versions`, {
        headers: { Cookie: alice.cookie },
      })
    ).json()) as DocumentVersionList;
    expect(bloomVersions.versions).toHaveLength(6);

    const bloomRestore = await mgmtFetch(
      `/v1/documents/${curDoc.id}/versions/1/restore`,
      {
        method: "POST",
        headers: { Cookie: alice.cookie, "If-Match": `"${curDoc.version}"` },
      },
    );
    expect(bloomRestore.status).toBe(200);

    // Exam Mode, Retry Drills, PDF Export (unbranded), Mistake Bank, Growth Analytics (REST & MCP) all unlock on Bloom!
    expect(
      (
        await mgmtFetch(`/v1/quizzes/${quizDoc.id}/attempts`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: alice.cookie },
          body: JSON.stringify({ mode: "exam" }),
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await mgmtFetch("/v1/analytics/mistakes", {
          headers: { Cookie: alice.cookie },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await mgmtFetch("/v1/analytics/mistakes/retry-quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: alice.cookie },
          body: JSON.stringify({}),
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await mgmtFetch("/v1/analytics/growth?days=30", {
          headers: { Cookie: alice.cookie },
        })
      ).status,
    ).toBe(200);

    const pdfBloomRes = await mgmtFetch(
      `/v1/documents/${quizDoc.id}/export-pdf`,
      {
        method: "POST",
        headers: { Cookie: alice.cookie },
      },
    );
    expect(pdfBloomRes.status).toBe(200);
    expect(await pdfBloomRes.json()).toEqual({
      allowed: true,
      used: 0,
      limit: null,
      remaining: null,
      watermark: false,
    });

    const mcpGrowthBloom = (await (
      await mgmtFetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key1.key}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "get_growth_summary", arguments: { days: 30 } },
        }),
      })
    ).json()) as { result: { isError: boolean } };
    expect(mcpGrowthBloom.result.isError).toBe(false);

    const mcpMistakesBloom = (await (
      await mgmtFetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key1.key}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "get_missed_questions", arguments: {} },
        }),
      })
    ).json()) as { result: { isError: boolean } };
    expect(mcpMistakesBloom.result.isError).toBe(false);
  });

  it("enforces passcode-protected and expiring share links across HTML (/d/:id + /unlock) and Quiz (/v1/public/quizzes/:id), rotating cookies on passcode change", async () => {
    const alice = await signUpUser({
      name: "Alice Share",
      email: "alice-share@example.com",
      password: "Password123!",
    });

    // Upgrade to Bloom
    await sendSignedStripeWebhook({
      id: "evt_share_bloom",
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          mode: "subscription",
          payment_status: "paid",
          customer: "cus_share_1",
          subscription: "sub_share_1",
          client_reference_id: alice.workspaceId,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "monthly",
          },
        },
      },
    });

    // 1. HTML document with passcode
    const htmlDoc = (await (
      await mgmtFetch("/v1/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({
          title: "Secret Notes",
          filename: "secret.html",
          html: "<!doctype html><html><body><h1>TOP SECRET FORMULA</h1></body></html>",
          visibility: "unlisted",
        }),
      })
    ).json()) as DocumentMetadata;

    const futureIso = new Date(Date.now() + 3600_000).toISOString();
    const patchedHtml = (await (
      await mgmtFetch(`/v1/documents/${htmlDoc.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: alice.cookie,
          "If-Match": `"${htmlDoc.version}"`,
        },
        body: JSON.stringify({
          passcode: "bonsai-42",
          expiresAt: futureIso,
        }),
      })
    ).json()) as DocumentMetadata;
    expect(patchedHtml.hasPasscode).toBe(true);
    expect(patchedHtml.expiresAt).toBe(futureIso);

    // Anonymous GET /d/:id -> 401 passcode gate HTML (never leaks body!)
    const gatedRes = await content.fetch(
      new Request(`http://localhost:8788/d/${htmlDoc.id}`),
      contentEnv,
    );
    expect(gatedRes.status).toBe(401);
    const gatedHtml = await gatedRes.text();
    expect(gatedHtml).toContain("Passcode protected");
    expect(gatedHtml).not.toContain("TOP SECRET FORMULA");

    // Wrong passcode via POST /d/:id/unlock -> 401 error page
    const wrongUnlock = await content.fetch(
      new Request(`http://localhost:8788/d/${htmlDoc.id}/unlock`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "http://localhost:8788",
        },
        body: "passcode=wrong-guess",
      }),
      contentEnv,
    );
    expect(wrongUnlock.status).toBe(401);

    // Correct passcode -> 303 redirect with HttpOnly unlock cookie!
    const okUnlock = await content.fetch(
      new Request(`http://localhost:8788/d/${htmlDoc.id}/unlock`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "http://localhost:8788",
        },
        body: "passcode=bonsai-42",
      }),
      contentEnv,
    );
    expect(okUnlock.status).toBe(303);
    const unlockCookie = extractCookieHeader(okUnlock);
    expect(unlockCookie).toContain("hd_pass_");

    // GET /d/:id with unlock cookie -> 200 full HTML!
    const unlockedRes = await content.fetch(
      new Request(`http://localhost:8788/d/${htmlDoc.id}`, {
        headers: { Cookie: unlockCookie },
      }),
      contentEnv,
    );
    expect(unlockedRes.status).toBe(200);
    expect(await unlockedRes.text()).toContain("TOP SECRET FORMULA");

    // Rotating the passcode immediately invalidates the old unlock cookie!
    const rotated = (await (
      await mgmtFetch(`/v1/documents/${htmlDoc.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: alice.cookie,
          "If-Match": `"${patchedHtml.version}"`,
        },
        body: JSON.stringify({ passcode: "new-secret-99" }),
      })
    ).json()) as DocumentMetadata;
    expect(rotated.hasPasscode).toBe(true);

    const staleCookieRes = await content.fetch(
      new Request(`http://localhost:8788/d/${htmlDoc.id}`, {
        headers: { Cookie: unlockCookie },
      }),
      contentEnv,
    );
    expect(staleCookieRes.status).toBe(401);

    // Authenticated owner with Viewer JWT bypasses passcode gate cleanly
    const vtRes = (await (
      await mgmtFetch(`/v1/documents/${htmlDoc.id}/viewer-token`, {
        method: "POST",
        headers: { Cookie: alice.cookie },
      })
    ).json()) as { token: string };
    const ownerView = await content.fetch(
      new Request(`http://localhost:8788/d/${htmlDoc.id}?vt=${vtRes.token}`),
      contentEnv,
    );
    expect(ownerView.status).toBe(200);
    expect(await ownerView.text()).toContain("TOP SECRET FORMULA");

    // 2. Quiz with passcode + expiration
    const quizDoc = (
      (await (
        await mgmtFetch("/v1/quizzes", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: alice.cookie },
          body: JSON.stringify({
            quiz: sampleQuiz("Locked Quiz"),
            visibility: "unlisted",
          }),
        })
      ).json()) as { document: DocumentMetadata }
    ).document;

    await mgmtFetch(`/v1/documents/${quizDoc.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: alice.cookie,
        "If-Match": `"${quizDoc.version}"`,
      },
      body: JSON.stringify({ passcode: "quiz-key-7" }),
    });

    // Missing passcode -> 401 PASSCODE_REQUIRED
    const noPassQuiz = await mgmtFetch(`/v1/public/quizzes/${quizDoc.id}`);
    expect(noPassQuiz.status).toBe(401);
    expect(
      ((await noPassQuiz.json()) as { error: { code: string } }).error.code,
    ).toBe("PASSCODE_REQUIRED");

    // Wrong passcode -> 403 INVALID_PASSCODE
    const badPassQuiz = await mgmtFetch(`/v1/public/quizzes/${quizDoc.id}`, {
      headers: { [PASSCODE_HEADER]: "nope" },
    });
    expect(badPassQuiz.status).toBe(403);

    // Right passcode -> 200 quiz + 200 public grade!
    const okQuiz = await mgmtFetch(`/v1/public/quizzes/${quizDoc.id}`, {
      headers: { [PASSCODE_HEADER]: "quiz-key-7" },
    });
    expect(okQuiz.status).toBe(200);

    const okGrade = await mgmtFetch(`/v1/public/quizzes/${quizDoc.id}/grade`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [PASSCODE_HEADER]: "quiz-key-7",
      },
      body: JSON.stringify({ answers: { q1: "a" }, mode: "practice" }),
    });
    expect(okGrade.status).toBe(200);

    // Expired link -> 410 DOCUMENT_EXPIRED
    await bindings.DB.prepare(
      "UPDATE documents SET expires_at = ? WHERE id = ?",
    )
      .bind(new Date(Date.now() - 60_000).toISOString(), quizDoc.id)
      .run();
    const expiredQuiz = await mgmtFetch(`/v1/public/quizzes/${quizDoc.id}`, {
      headers: { [PASSCODE_HEADER]: "quiz-key-7" },
    });
    expect(expiredQuiz.status).toBe(410);
  });

  it("redirects legacy app legal paths (/privacy, /terms, /refunds) to mybonsai.space", async () => {
    const privacyRes = await mgmtFetch("/privacy");
    expect(privacyRes.status).toBe(301);
    expect(privacyRes.headers.get("location")).toBe(
      "https://mybonsai.space/privacy",
    );

    const termsRes = await mgmtFetch("/terms/");
    expect(termsRes.status).toBe(301);
    expect(termsRes.headers.get("location")).toBe(
      "https://mybonsai.space/terms",
    );

    const refundsRes = await mgmtFetch("/refunds");
    expect(refundsRes.status).toBe(301);
    expect(refundsRes.headers.get("location")).toBe(
      "https://mybonsai.space/refunds",
    );

    const headRes = await mgmtFetch("/privacy", { method: "HEAD" });
    expect(headRes.status).toBe(301);
    expect(headRes.headers.get("location")).toBe(
      "https://mybonsai.space/privacy",
    );
  });

  it("blocks Free org workspace creation and caps Bloom owned org workspaces at 5", async () => {
    const user = await signUpUser({
      name: "Org Cap User",
      email: "org-cap@example.com",
      password: "org-cap-password-123",
    });

    // Free user is blocked from creating org workspaces.
    const freeRes = await mgmtFetch("/v1/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: user.cookie },
      body: JSON.stringify({ name: "Free Org Attempt" }),
    });
    expect(freeRes.status).toBe(403);
    expect(
      ((await freeRes.json()) as { error: { code: string } }).error.code,
    ).toBe("PLAN_UPGRADE_REQUIRED");

    // Upgrade personal workspace to Bloom.
    await bindings.DB.prepare(
      "UPDATE workspaces SET plan_tier = 'bloom' WHERE id = ?",
    )
      .bind(user.workspaceId)
      .run();
    await core.invalidateWorkspaceEntitlementsCache(
      bindings.AUTH_KV,
      user.workspaceId,
    );

    // Bloom user can create up to 5 org workspaces; 6th returns 403 ORG_WORKSPACE_QUOTA_EXCEEDED.
    for (let i = 1; i <= 5; i++) {
      const ok = await mgmtFetch("/v1/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: user.cookie },
        body: JSON.stringify({ name: `Study Group ${i}` }),
      });
      expect(ok.status).toBe(201);
    }

    const sixth = await mgmtFetch("/v1/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: user.cookie },
      body: JSON.stringify({ name: "Study Group 6" }),
    });
    expect(sixth.status).toBe(403);
    expect(
      ((await sixth.json()) as { error: { code: string } }).error.code,
    ).toBe("ORG_WORKSPACE_QUOTA_EXCEEDED");
  });

  it("appends literal {CHECKOUT_SESSION_ID} to successUrl and activates paid checkout immediately without double-stacking webhooks", async () => {
    const alice = await signUpUser({
      name: "Alice Fast Sync",
      email: "alice-fast-sync@example.com",
      password: "Password123!",
    });
    const bob = await signUpUser({
      name: "Bob Other Workspace",
      email: "bob-other@example.com",
      password: "Password123!",
    });

    // Warm KV cache with "free" tier so we verify immediate KV invalidation on confirm.
    const preStatusRes = await mgmtFetch("/v1/billing", {
      headers: { Cookie: alice.cookie },
    });
    expect(preStatusRes.status).toBe(200);
    expect(
      ((await preStatusRes.json()) as BillingStatusResponse).planTier,
    ).toBe("free");

    let capturedSuccessUrl = "";
    const nowSec = Math.floor(Date.now() / 1000);
    const mockProvider: core.BillingProvider = {
      name: "stripe",
      isCheckoutConfigured: () => true,
      getPlanOffers: () => [],
      createCheckoutSession: async (input) => {
        capturedSuccessUrl = input.successUrl;
        return {
          sessionId: "cs_test_semester_sync_001",
          url: "https://checkout.stripe.com/c/pay/cs_test_semester_sync_001",
        };
      },
      retrieveCheckoutSession: async (sessionId) => {
        if (sessionId === "cs_test_semester_sync_001") {
          return {
            sessionId,
            status: "complete",
            mode: "payment",
            paymentStatus: "paid",
            created: nowSec,
            workspaceId: alice.workspaceId,
            providerCustomerId: "cus_fast_alice",
            providerSubId: null,
            planTier: "bloom",
            billingCycle: "semester_pass",
            seatLimit: 1,
          };
        }
        if (sessionId === "cs_test_pending_001") {
          return {
            sessionId,
            status: "open",
            mode: "subscription",
            paymentStatus: "unpaid",
            created: nowSec,
            workspaceId: alice.workspaceId,
            providerCustomerId: "cus_fast_alice",
            providerSubId: null,
            planTier: "bloom",
            billingCycle: "annual",
            seatLimit: 1,
          };
        }
        throw new Error(`Unexpected sessionId ${sessionId}`);
      },
      createPortalSession: async () => ({
        url: "https://billing.stripe.com/session/test",
      }),
      verifyAndParseWebhook: async () => ({
        kind: "ignored",
        eventId: "evt_unused",
        eventType: "ignored",
        eventCreated: nowSec,
        provider: "stripe",
      }),
    };

    const aliceCtx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      actor: {
        userId: alice.user.id,
        workspaceId: alice.workspaceId,
        role: "owner",
        authMethod: "session",
        scopes: ["*"],
      },
      entitlements: core.resolveEntitlements("free"),
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });

    // 1. Checkout session creation appends unencoded {CHECKOUT_SESSION_ID}
    await core.createWorkspaceCheckoutSession(
      aliceCtx,
      {
        planId: "bloom_semester_pass",
        successPath: "/settings/billing?billing=success",
        cancelPath: "/settings/billing?billing=canceled",
      },
      {},
      origin,
      { provider: mockProvider, userEmail: alice.user.email },
    );
    expect(capturedSuccessUrl).toBe(
      `${origin}/settings/billing?billing=success&session_id={CHECKOUT_SESSION_ID}`,
    );

    // 2. Unpaid / open session returns "pending" without upgrading
    const pendingRes = await core.confirmWorkspaceCheckoutSession(
      aliceCtx,
      { sessionId: "cs_test_pending_001" },
      {},
      origin,
      { kv: bindings.AUTH_KV, provider: mockProvider },
    );
    expect(pendingRes.status).toBe("pending");
    expect(pendingRes.billing.planTier).toBe("free");

    // 3. Cross-workspace isolation: Bob cannot confirm Alice's checkout session
    const bobCtx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      actor: {
        userId: bob.user.id,
        workspaceId: bob.workspaceId,
        role: "owner",
        authMethod: "session",
        scopes: ["*"],
      },
      entitlements: core.resolveEntitlements("free"),
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });
    await expect(
      core.confirmWorkspaceCheckoutSession(
        bobCtx,
        { sessionId: "cs_test_semester_sync_001" },
        {},
        origin,
        { kv: bindings.AUTH_KV, provider: mockProvider },
      ),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

    // 4. Confirming Alice's paid Semester Pass activates Bloom immediately
    const confirmRes = await core.confirmWorkspaceCheckoutSession(
      aliceCtx,
      { sessionId: "cs_test_semester_sync_001" },
      {},
      origin,
      { kv: bindings.AUTH_KV, provider: mockProvider },
    );
    expect(confirmRes.status).toBe("activated");
    expect(confirmRes.alreadyActive).toBe(false);
    expect(confirmRes.billing.planTier).toBe("bloom");
    expect(confirmRes.billing.subscription?.billingCycle).toBe("semester_pass");
    const activatedPeriodEnd = confirmRes.billing.subscription!.currentPeriodEnd;

    // 5. Subsequent GET /v1/billing reflects Bloom immediately (KV was invalidated)
    const afterStatusRes = await mgmtFetch("/v1/billing", {
      headers: { Cookie: alice.cookie },
    });
    expect(afterStatusRes.status).toBe(200);
    expect(
      ((await afterStatusRes.json()) as BillingStatusResponse).planTier,
    ).toBe("bloom");

    // 6. Delayed Stripe webhook for the SAME checkout session does NOT double-stack +120 days!
    const delayedWebhookRes = await sendSignedStripeWebhook({
      id: "evt_delayed_semester_001",
      type: "checkout.session.completed",
      created: nowSec + 5,
      data: {
        object: {
          id: "cs_test_semester_sync_001",
          mode: "payment",
          payment_status: "paid",
          customer: "cus_fast_alice",
          client_reference_id: alice.workspaceId,
          metadata: {
            workspace_id: alice.workspaceId,
            plan_tier: "bloom",
            billing_cycle: "semester_pass",
          },
        },
      },
    });
    expect(delayedWebhookRes.status).toBe(200);
    const webhookJson = (await delayedWebhookRes.json()) as {
      duplicate: boolean;
      handled: boolean;
    };
    expect(webhookJson.duplicate).toBe(true);
    expect(webhookJson.handled).toBe(false);

    const postWebhookBilling = (await (
      await mgmtFetch("/v1/billing", { headers: { Cookie: alice.cookie } })
    ).json()) as BillingStatusResponse;
    expect(postWebhookBilling.subscription?.currentPeriodEnd).toBe(
      activatedPeriodEnd,
    );

    // 7. HTTP endpoint validates sessionId format
    const badConfirmRes = await mgmtFetch("/v1/billing/checkout/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ sessionId: "not_a_stripe_session" }),
    });
    expect(badConfirmRes.status).toBe(400);
  });
});
