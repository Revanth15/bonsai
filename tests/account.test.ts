import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import {
  type ChangePasswordResponse,
  type CreatedApiKey,
  type DeleteAccountResponse,
  type DocumentMetadata,
  type SeedStarterSpaceResponse,
  type SessionResponse,
  type UpdateProfileResponse,
  type UserSettingsResponse,
} from "../packages/contracts/src/index";
import * as core from "../packages/core/src/index";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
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
  envOverride: Partial<ManagementEnv> = {},
) {
  return management.fetch(new Request(origin + path, init), {
    ...bindings,
    ...envOverride,
  });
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
  const sessionRes = await mgmtFetch("/v1/session", {
    headers: { Cookie: cookie },
  });
  const session = (await sessionRes.json()) as SessionResponse;
  expect(session.authenticated).toBe(true);
  return {
    cookie,
    userId: session.user!.id,
    workspaceId: session.activeWorkspace!.id,
    session,
  };
}

async function signInUser(email: string, password: string) {
  return mgmtFetch("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

beforeAll(async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
});

beforeEach(async () => {
  const tables = [
    "file_annotations",
    "exam_syllabus_topics",
    "space_exams",
    "flashcard_review_logs",
    "flashcard_reviews",
    "quiz_attempt_items",
    "quiz_attempts",
    "oauth_tokens",
    "oauth_authorization_codes",
    "oauth_clients",
    "api_keys",
    "subscriptions",
    "workspace_feature_usage",
    "document_states",
    "document_versions",
    "documents",
    "documents_fts",
    "document_content_fts",
    "folders",
    "workspace_members",
    "workspaces",
    "session",
    "account",
    "verification",
    "user_settings",
    "user",
  ];
  for (const t of tables) {
    await bindings.DB.prepare(`DELETE FROM ${t}`).run();
  }
  const listing = await bindings.CONTENT_BUCKET.list();
  if (listing.objects.length > 0) {
    await bindings.CONTENT_BUCKET.delete(listing.objects.map((o) => o.key));
  }
});

describe("BON-6: Account Lifecycle (Profile, Password, Self-Serve Deletion & R2 Cleanup)", () => {
  it("edits display name, rejects invalid values & API-key auth, and reflects in /v1/session", async () => {
    const alice = await signUpUser({
      name: "Alice Original",
      email: "alice-profile@example.com",
      password: "initial-password-123",
    });

    expect(alice.session.user?.hasPassword).toBe(true);

    // Reject empty name
    const badRes = await mgmtFetch("/v1/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ name: "   " }),
    });
    expect(badRes.status).toBe(400);

    // Reject API key auth
    const apiKey = (await (
      await mgmtFetch("/v1/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({ name: "CLI" }),
      })
    ).json()) as CreatedApiKey;

    const apiKeyProfileRes = await mgmtFetch("/v1/account/profile", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.key}`,
      },
      body: JSON.stringify({ name: "Via API Key" }),
    });
    expect(apiKeyProfileRes.status).toBe(403);

    // Update display name via session
    const okRes = await mgmtFetch("/v1/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ name: "Alice Renamed" }),
    });
    expect(okRes.status).toBe(200);
    const updated = (await okRes.json()) as UpdateProfileResponse;
    expect(updated.user.name).toBe("Alice Renamed");

    // Verify /v1/session reflects updated name
    const afterSession = (await (
      await mgmtFetch("/v1/session", { headers: { Cookie: alice.cookie } })
    ).json()) as SessionResponse;
    expect(afterSession.user?.name).toBe("Alice Renamed");
  });

  it("changes password, revokes other active sessions, and allows OAuth-only users to set a password", async () => {
    const email = "alice-pass@example.com";
    const alice = await signUpUser({
      name: "Alice Pass",
      email,
      password: "old-password-123",
    });

    // Open a second device session
    const secondLogin = await signInUser(email, "old-password-123");
    expect(secondLogin.status).toBe(200);
    const secondCookie = extractCookieHeader(secondLogin);

    // Reject wrong current password
    const wrongCurrent = await mgmtFetch("/v1/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        currentPassword: "wrong-password-123",
        newPassword: "new-password-456",
      }),
    });
    expect(wrongCurrent.status).toBe(400);
    expect(
      ((await wrongCurrent.json()) as { error: { code: string } }).error.code,
    ).toBe("INVALID_PASSWORD");

    // Reject short password
    const shortNew = await mgmtFetch("/v1/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        currentPassword: "old-password-123",
        newPassword: "short",
      }),
    });
    expect(shortNew.status).toBe(400);

    // Change password cleanly
    const changeRes = await mgmtFetch("/v1/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        currentPassword: "old-password-123",
        newPassword: "new-password-456",
      }),
    });
    expect(changeRes.status).toBe(200);
    const changeData = (await changeRes.json()) as ChangePasswordResponse;
    expect(changeData.updated).toBe(true);
    expect(changeData.hasPassword).toBe(true);

    // Current session stays valid; second device session is revoked
    const currentSess = (await (
      await mgmtFetch("/v1/session", { headers: { Cookie: alice.cookie } })
    ).json()) as SessionResponse;
    expect(currentSess.authenticated).toBe(true);

    const revokedSess = (await (
      await mgmtFetch("/v1/session", { headers: { Cookie: secondCookie } })
    ).json()) as SessionResponse;
    expect(revokedSess.authenticated).toBe(false);

    // Old password rejected, new password accepted
    expect((await signInUser(email, "old-password-123")).status).not.toBe(200);
    expect((await signInUser(email, "new-password-456")).status).toBe(200);

    // Simulate OAuth-only user (no credential account row) setting a password
    await bindings.DB.prepare(
      "DELETE FROM account WHERE userId = ? AND providerId = 'credential'",
    )
      .bind(alice.userId)
      .run();

    const oauthSess = (await (
      await mgmtFetch("/v1/session", { headers: { Cookie: alice.cookie } })
    ).json()) as SessionResponse;
    expect(oauthSess.user?.hasPassword).toBe(false);

    const setRes = await mgmtFetch("/v1/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({ newPassword: "oauth-set-password-789" }),
    });
    expect(setRes.status).toBe(200);
    expect((await signInUser(email, "oauth-set-password-789")).status).toBe(
      200,
    );
  });

  it("permanently deletes account, workspaces, D1/FTS rows, API keys, and all R2 blobs while leaving other users untouched", async () => {
    const alice = await signUpUser({
      name: "Alice Delete",
      email: "alice-delete@example.com",
      password: "delete-secret-123",
    });
    const bob = await signUpUser({
      name: "Bob Keep",
      email: "bob-keep@example.com",
      password: "bob-secret-123",
    });

    // Alice creates an HTML doc (v1 + v2), a file upload, a flashcard deck, and an API key
    const docRes = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        title: "Alice Chemistry Notes",
        filename: "chem.html",
        html: "<!doctype html><html><body><h1>Organic Chem</h1></body></html>",
      }),
    });
    expect(docRes.status).toBe(201);
    const aliceDoc = (await docRes.json()) as DocumentMetadata;

    const putV2 = await mgmtFetch(`/v1/documents/${aliceDoc.id}/content`, {
      method: "PUT",
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "If-Match": '"1"',
        Cookie: alice.cookie,
      },
      body: "<!doctype html><html><body><h1>Organic Chem v2</h1></body></html>",
    });
    expect(putV2.status).toBe(200);

    const deckRes = await mgmtFetch("/v1/decks", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        deck: {
          schemaVersion: 1,
          kind: "deck",
          title: "Alice Chem Deck",
          cards: [{ id: "c1", front: "SN1", back: "Carbocation intermediate" }],
        },
      }),
    });
    expect(deckRes.status).toBe(201);

    // Put an extra attachment-style blob under Alice's workspace prefix to verify prefix purge
    await bindings.CONTENT_BUCKET.put(
      `w/${alice.workspaceId}/a/att_deadbeef12345678/photo.png`,
      new Uint8Array([137, 80, 78, 71]),
    );

    const aliceKey = (await (
      await mgmtFetch("/v1/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: alice.cookie },
        body: JSON.stringify({ name: "Alice CLI" }),
      })
    ).json()) as CreatedApiKey;

    // Bob also creates a document so we verify strict isolation
    const bobDocRes = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: bob.cookie },
      body: JSON.stringify({
        title: "Bob Safe Notes",
        filename: "bob.html",
        html: "<!doctype html><html><body><h1>Bob</h1></body></html>",
      }),
    });
    expect(bobDocRes.status).toBe(201);

    const preDeleteBlobs = await bindings.CONTENT_BUCKET.list({
      prefix: `w/${alice.workspaceId}/`,
    });
    expect(preDeleteBlobs.objects.length).toBeGreaterThanOrEqual(4);

    // Reject missing confirmation
    const badConfirm = await mgmtFetch("/v1/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        confirmation: "confirm",
        password: "delete-secret-123",
      }),
    });
    expect(badConfirm.status).toBe(400);

    // Reject wrong password
    const badPass = await mgmtFetch("/v1/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        confirmation: "CONFIRM",
        password: "wrong-password",
      }),
    });
    expect(badPass.status).toBe(400);

    // Reject API key auth
    const apiKeyDelete = await mgmtFetch("/v1/account/delete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${aliceKey.key}`,
      },
      body: JSON.stringify({
        confirmation: "CONFIRM",
        password: "delete-secret-123",
      }),
    });
    expect(apiKeyDelete.status).toBe(403);

    // Permanently delete Alice's account
    const delRes = await mgmtFetch("/v1/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: alice.cookie },
      body: JSON.stringify({
        confirmation: "CONFIRM",
        password: "delete-secret-123",
      }),
    });
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as DeleteAccountResponse;
    expect(delBody.deleted).toBe(true);
    expect(delBody.deletedWorkspaces).toBe(1);
    expect(delBody.deletedBlobs).toBeGreaterThanOrEqual(4);

    // Cookie cleared in response
    expect(
      getSetCookies(delRes.headers).some((c) => c.includes("Max-Age=0")),
    ).toBe(true);

    // Session, API key, and login are all immediately dead
    const afterSession = (await (
      await mgmtFetch("/v1/session", { headers: { Cookie: alice.cookie } })
    ).json()) as SessionResponse;
    expect(afterSession.authenticated).toBe(false);

    const afterApiKey = await mgmtFetch("/v1/documents", {
      headers: { Authorization: `Bearer ${aliceKey.key}` },
    });
    expect(afterApiKey.status).toBe(401);

    expect(
      (await signInUser("alice-delete@example.com", "delete-secret-123"))
        .status,
    ).not.toBe(200);

    // Zero D1 & FTS rows remain for Alice or her workspace
    const remainingUser = await bindings.DB.prepare(
      "SELECT COUNT(*) AS c FROM user WHERE id = ?",
    )
      .bind(alice.userId)
      .first<{ c: number }>();
    const remainingWs = await bindings.DB.prepare(
      "SELECT COUNT(*) AS c FROM workspaces WHERE id = ?",
    )
      .bind(alice.workspaceId)
      .first<{ c: number }>();
    const remainingDocs = await bindings.DB.prepare(
      "SELECT COUNT(*) AS c FROM documents WHERE workspace_id = ?",
    )
      .bind(alice.workspaceId)
      .first<{ c: number }>();
    const remainingFts = await bindings.DB.prepare(
      "SELECT COUNT(*) AS c FROM documents_fts WHERE workspace_id = ?",
    )
      .bind(alice.workspaceId)
      .first<{ c: number }>();
    const remainingContentFts = await bindings.DB.prepare(
      "SELECT COUNT(*) AS c FROM document_content_fts WHERE workspace_id = ?",
    )
      .bind(alice.workspaceId)
      .first<{ c: number }>();
    expect(remainingUser?.c).toBe(0);
    expect(remainingWs?.c).toBe(0);
    expect(remainingDocs?.c).toBe(0);
    expect(remainingFts?.c).toBe(0);
    expect(remainingContentFts?.c).toBe(0);

    // Zero R2 objects remain under Alice's workspace prefix
    const postDeleteBlobs = await bindings.CONTENT_BUCKET.list({
      prefix: `w/${alice.workspaceId}/`,
    });
    expect(postDeleteBlobs.objects.length).toBe(0);

    // Bob's workspace, document, and R2 blobs remain completely intact
    const bobBlobs = await bindings.CONTENT_BUCKET.list({
      prefix: `w/${bob.workspaceId}/`,
    });
    expect(bobBlobs.objects.length).toBeGreaterThanOrEqual(1);
    const bobSess = (await (
      await mgmtFetch("/v1/session", { headers: { Cookie: bob.cookie } })
    ).json()) as SessionResponse;
    expect(bobSess.authenticated).toBe(true);
  });

  it("cancels active recurring Stripe subscription when deleting account", async () => {
    const alice = await signUpUser({
      name: "Alice Stripe",
      email: "alice-stripe-del@example.com",
      password: "stripe-delete-123",
    });

    const now = new Date().toISOString();
    await bindings.DB.prepare(
      `INSERT INTO subscriptions (id, workspace_id, provider, provider_customer_id, provider_sub_id, plan_tier, billing_cycle, status, seat_limit, current_period_start, current_period_end, cancel_at_period_end, last_event_created, updated_at)
       VALUES (?, ?, 'stripe', 'cus_test_123', 'sub_test_cancel_me', 'bloom', 'monthly', 'active', 1, ?, ?, 0, 1000, ?)`,
    )
      .bind(
        "subrow_1",
        alice.workspaceId,
        now,
        new Date(Date.now() + 86_400_000 * 30).toISOString(),
        now,
      )
      .run();

    const canceledSubIds: string[] = [];
    const ctx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      actor: {
        userId: alice.userId,
        workspaceId: alice.workspaceId,
        role: "owner",
        authMethod: "session",
        scopes: ["*"],
      },
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });

    const res = await core.deleteAccount(
      ctx,
      { confirmation: "CONFIRM", password: "stripe-delete-123" },
      bindings,
      origin,
      {
        billingProvider: {
          name: "stripe",
          isCheckoutConfigured: () => true,
          getPlanOffers: () => [],
          createCheckoutSession: async () => {
            throw new Error("unused");
          },
          createPortalSession: async () => {
            throw new Error("unused");
          },
          cancelSubscription: async (subId: string) => {
            canceledSubIds.push(subId);
          },
          verifyAndParseWebhook: async () => {
            throw new Error("unused");
          },
        },
      },
    );

    expect(res.deleted).toBe(true);
    expect(canceledSubIds).toEqual(["sub_test_cancel_me"]);
  });

  it("persists extensible user settings in D1, hydrates /v1/session, and rejects invalid values", async () => {
    const alice = await signUpUser({
      name: "Alice Settings",
      email: "alice-settings@example.com",
      password: "settings-pass-123",
    });

    // Newly signed-up accounts start with onboardingCompletedAt: null in /v1/session
    expect(alice.session.settings).toEqual({
      preferredAiProvider: "claude",
      textSize: 100,
      onboardingCompletedAt: null,
    });

    // GET /v1/account/settings returns the seeded row with onboardingCompletedAt: null
    const initialRes = await mgmtFetch("/v1/account/settings", {
      headers: { Cookie: alice.cookie },
    });
    expect(initialRes.status).toBe(200);
    const initialBody = (await initialRes.json()) as UserSettingsResponse;
    expect(initialBody.settings).toEqual({
      preferredAiProvider: "claude",
      textSize: 100,
      onboardingCompletedAt: null,
    });
    expect(initialBody.updatedAt).toBeTruthy();

    // PATCH persists to D1 while preserving onboardingCompletedAt
    const completedAt = "2026-12-15T01:30:00.000Z";
    const patchRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        preferredAiProvider: "gemini",
        preferredStudyMethod: "quizzes",
        textSize: 125,
        quizShowFlag: true,
        quizShowConfidence: true,
        onboardingCompletedAt: completedAt,
        referralSource: "reddit",
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as UserSettingsResponse;
    expect(patched.settings).toEqual({
      preferredAiProvider: "gemini",
      preferredStudyMethod: "quizzes",
      textSize: 125,
      quizShowFlag: true,
      quizShowConfidence: true,
      onboardingCompletedAt: completedAt,
      referralSource: "reddit",
    });
    expect(patched.updatedAt).toBeTruthy();

    // Subsequent /v1/session reflects the persisted D1 values
    const sessionRes = await mgmtFetch("/v1/session", {
      headers: { Cookie: alice.cookie },
    });
    const session = (await sessionRes.json()) as SessionResponse;
    expect(session.settings).toEqual({
      preferredAiProvider: "gemini",
      preferredStudyMethod: "quizzes",
      textSize: 125,
      quizShowFlag: true,
      quizShowConfidence: true,
      onboardingCompletedAt: completedAt,
      referralSource: "reddit",
    });

    // Rejects invalid quizShowFlag / quizShowConfidence values
    const badQuizFlagRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ quizShowFlag: "yes" }),
    });
    expect(badQuizFlagRes.status).toBe(400);

    const badQuizConfidenceRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ quizShowConfidence: 1 }),
    });
    expect(badQuizConfidenceRes.status).toBe(400);

    // Rejects invalid textSize values
    const badTextSizeRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ textSize: 500 }),
    });
    expect(badTextSizeRes.status).toBe(400);

    // Rejects invalid onboardingCompletedAt & referralSource values
    const badOnboardingRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ onboardingCompletedAt: "not-a-timestamp" }),
    });
    expect(badOnboardingRes.status).toBe(400);

    const badReferralRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ referralSource: "bad value with spaces!" }),
    });
    expect(badReferralRes.status).toBe(400);

    const badStudyMethodRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ preferredStudyMethod: "cramming" }),
    });
    expect(badStudyMethodRes.status).toBe(400);

    // Rejects invalid provider value
    const invalidRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ preferredAiProvider: "unknown-llm" }),
    });
    expect(invalidRes.status).toBe(400);

    // Rejects null provider value
    const nullRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ preferredAiProvider: null }),
    });
    expect(nullRes.status).toBe(400);

    // Rejects unknown fields
    const unknownFieldRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ nonExistentKey: true }),
    });
    expect(unknownFieldRes.status).toBe(400);

    // Rejects API-key mutations (session-only, consistent with other /v1/account/* routes)
    const keyRes = await mgmtFetch("/v1/api-keys", {
      method: "POST",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Settings Test Key" }),
    });
    expect(keyRes.status).toBe(201);
    const createdKey = (await keyRes.json()) as CreatedApiKey;
    const apiKeyPatchRes = await mgmtFetch("/v1/account/settings", {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${createdKey.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ preferredAiProvider: "chatgpt" }),
    });
    expect(apiKeyPatchRes.status).toBe(403);

    // Deleting the account cascades user_settings rows cleanly
    const delRes = await mgmtFetch("/v1/account/delete", {
      method: "POST",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        confirmation: "CONFIRM",
        password: "settings-pass-123",
      }),
    });
    expect(delRes.status).toBe(200);
    const remainingSettings = await bindings.DB.prepare(
      "SELECT COUNT(*) AS c FROM user_settings WHERE user_id = ?",
    )
      .bind(alice.session.user!.id)
      .first<{ c: number }>();
    expect(remainingSettings?.c).toBe(0);
  });

  it("identifies auth methods by email via POST /v1/auth/identify for new, password, and Google-only accounts", async () => {
    // 1. Unknown email -> exists: false
    const unknownRes = await mgmtFetch("/v1/auth/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "brand-new@example.com" }),
    });
    expect(unknownRes.status).toBe(200);
    expect(await unknownRes.json()).toEqual({
      exists: false,
      methods: { password: false, google: false },
    });

    // 2. Password account (case-insensitive lookup)
    await signUpUser({
      name: "Identify User",
      email: "identify-pw@example.com",
      password: "identify-pass-123",
    });
    const pwRes = await mgmtFetch("/v1/auth/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "  IDENTIFY-PW@Example.COM " }),
    });
    expect(pwRes.status).toBe(200);
    expect(await pwRes.json()).toEqual({
      exists: true,
      methods: { password: true, google: false },
    });

    // 3. Google-only account (no credential password)
    const now = new Date().toISOString();
    const googleUserId = "google-only-identify-user";
    await bindings.DB.prepare(
      `INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt)
       VALUES (?, 'Google Student', 'google-only@example.com', 1, ?, ?)`,
    )
      .bind(googleUserId, now, now)
      .run();
    await bindings.DB.prepare(
      `INSERT INTO account (id, accountId, providerId, userId, createdAt, updatedAt)
       VALUES ('acc-google-only', 'sub-google-123', 'google', ?, ?, ?)`,
    )
      .bind(googleUserId, now, now)
      .run();

    const googleRes = await mgmtFetch("/v1/auth/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "google-only@example.com" }),
    });
    expect(googleRes.status).toBe(200);
    expect(await googleRes.json()).toEqual({
      exists: true,
      methods: { password: false, google: true },
    });

    // 4. Rejects malformed email
    const invalidRes = await mgmtFetch("/v1/auth/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email" }),
    });
    expect(invalidRes.status).toBe(400);
  });

  it("idempotently seeds a 1-minute interactive Starter Space (quiz + flashcard deck) for real signups", async () => {
    const alice = await signUpUser({
      name: "Starter Alice",
      email: "starter-alice@example.com",
      password: "starter-pass-123",
    });

    // 1. Default seed creates a "Quick Start" Space with 1 playable quiz + 1 SM-2 flashcard deck
    const seedRes1 = await mgmtFetch("/v1/onboarding/seed-starter", {
      method: "POST",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(seedRes1.status).toBe(200);
    const seeded1 = (await seedRes1.json()) as SeedStarterSpaceResponse;
    expect(seeded1.spaceId).toBeTruthy();
    expect(seeded1.spaceName).toBe("Quick Start");
    expect(seeded1.quizId).toBeTruthy();
    expect(seeded1.deckId).toBeTruthy();
    expect(seeded1.alreadySeeded).toBe(false);

    // Verify starter quiz is genuinely playable via /v1/quizzes/:id
    const quizRes = await mgmtFetch(`/v1/quizzes/${seeded1.quizId}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(quizRes.status).toBe(200);
    const quizBody = (await quizRes.json()) as {
      document: DocumentMetadata;
      quiz: { title: string; items: unknown[] };
    };
    expect(quizBody.document.folderId).toBe(seeded1.spaceId);
    expect(quizBody.quiz.title).toContain("1-Minute Active Recall");
    expect(quizBody.quiz.items).toHaveLength(4);

    // Verify starter deck is genuinely playable via /v1/decks/:id
    const deckRes = await mgmtFetch(`/v1/decks/${seeded1.deckId}`, {
      headers: { Cookie: alice.cookie },
    });
    expect(deckRes.status).toBe(200);
    const deckBody = (await deckRes.json()) as {
      document: DocumentMetadata;
      deck: { title: string; cards: unknown[] };
    };
    expect(deckBody.document.folderId).toBe(seeded1.spaceId);
    expect(deckBody.deck.title).toContain("1-Minute Spaced Repetition");
    expect(deckBody.deck.cards).toHaveLength(4);

    // 2. Re-calling seed-starter is strictly idempotent (no duplicate Spaces or docs)
    const seedRes2 = await mgmtFetch("/v1/onboarding/seed-starter", {
      method: "POST",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(seedRes2.status).toBe(200);
    const seeded2 = (await seedRes2.json()) as SeedStarterSpaceResponse;
    expect(seeded2).toEqual({
      ...seeded1,
      alreadySeeded: true,
    });

    // 3. Another user can seed directly into their own named Space (workspace isolation)
    const bob = await signUpUser({
      name: "Starter Bob",
      email: "starter-bob@example.com",
      password: "starter-pass-456",
    });
    const spaceRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: {
        Cookie: bob.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Organic Chemistry", icon: "🧪" }),
    });
    expect(spaceRes.status).toBe(201);
    const bobSpace = (await spaceRes.json()) as { id: string; name: string };

    const bobSeedRes = await mgmtFetch("/v1/onboarding/seed-starter", {
      method: "POST",
      headers: {
        Cookie: bob.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ spaceId: bobSpace.id }),
    });
    expect(bobSeedRes.status).toBe(200);
    const bobSeeded = (await bobSeedRes.json()) as SeedStarterSpaceResponse;
    expect(bobSeeded.spaceId).toBe(bobSpace.id);
    expect(bobSeeded.spaceName).toBe("Organic Chemistry");
    expect(bobSeeded.alreadySeeded).toBe(false);
    expect(bobSeeded.quizId).not.toBe(seeded1.quizId);
    expect(bobSeeded.deckId).not.toBe(seeded1.deckId);

    // Cross-workspace spaceId is rejected with 404
    const crossWsRes = await mgmtFetch("/v1/onboarding/seed-starter", {
      method: "POST",
      headers: {
        Cookie: alice.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ spaceId: bobSpace.id }),
    });
    expect(crossWsRes.status).toBe(404);
  });
});
