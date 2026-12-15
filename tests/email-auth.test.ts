import { env, applyD1Migrations } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import management from "../apps/management/src/index";
import type { SessionResponse } from "../packages/contracts/src/index";
import {
  renderBonsaiOtpEmail,
  sendBonsaiOtpEmail,
} from "../packages/core/src/email";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

const origin = "http://localhost:8787";
const revmailEnv: Partial<ManagementEnv> = {
  REVMAIL_URL: "https://revmail.test",
  REVMAIL_API_KEY: "rm_test_secret_key",
};

interface CapturedRevmailCall {
  url: string;
  headers: Record<string, string>;
  body: {
    to: string;
    subject: string;
    html?: string;
    text?: string;
    from?: string;
    replyTo?: string;
    priority?: string;
    tags?: Record<string, string>;
  };
}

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

function mockRevmailFetch(captured: CapturedRevmailCall[]) {
  const realFetch = globalThis.fetch;
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.startsWith("https://revmail.test/")) {
        const headersObj: Record<string, string> = {};
        const h = new Headers(init?.headers);
        h.forEach((v, k) => {
          headersObj[k.toLowerCase()] = v;
        });
        const rawBody =
          typeof init?.body === "string"
            ? init.body
            : init?.body
              ? String(init.body)
              : "{}";
        captured.push({
          url,
          headers: headersObj,
          body: JSON.parse(rawBody),
        });
        return new Response(
          JSON.stringify({
            job_id: `job_test_${captured.length}`,
            status: "queued",
            suppressed_recipients: [],
          }),
          {
            status: 202,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      return realFetch(input, init);
    });
}

function extractOtpFromSubject(subject: string): string {
  const match = /\b(\d{6})\b/.exec(subject);
  if (!match) {
    throw new Error(`No 6-digit OTP found in subject: ${subject}`);
  }
  return match[1];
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
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Bonsai custom OTP email templates & RevMail client", () => {
  it("renders clean image-free HTML with Bricolage Grotesque wordmark and no hidden preheader", () => {
    const verify = renderBonsaiOtpEmail({
      kind: "email-verification",
      otp: "482916",
      expiresInMinutes: 10,
    });
    expect(verify.subject).toBe("Bonsai verification code: 482916");
    expect(verify.html).toContain("Confirm your email address");
    expect(verify.html).toContain("Bricolage Grotesque");
    expect(verify.html).toContain(">482916<");
    expect(verify.html).not.toContain("<img");
    expect(verify.html).not.toContain("display:none");
    expect(verify.text).toContain("Confirm your email address");
    expect(verify.text).toContain("482916");

    const reset = renderBonsaiOtpEmail({
      kind: "forget-password",
      otp: "739204",
      expiresInMinutes: 10,
    });
    expect(reset.subject).toBe("Bonsai password reset code: 739204");
    expect(reset.html).toContain("Reset your password");
    expect(reset.html).toContain(">739204<");
    expect(reset.html).not.toContain("<img");
    expect(reset.text).toContain("Reset your password");
    expect(reset.text).toContain("739204");
  });

  it("posts to RevMail /v1/send with Bearer auth, Idempotency-Key, high priority, and omits default from/replyTo", async () => {
    const captured: CapturedRevmailCall[] = [];
    mockRevmailFetch(captured);

    const result = await sendBonsaiOtpEmail(revmailEnv, {
      to: "Student@Example.com",
      otp: "123456",
      kind: "email-verification",
    });

    expect(result.status).toBe("queued");
    expect(captured).toHaveLength(1);
    expect(captured[0].url).toBe("https://revmail.test/v1/send");
    expect(captured[0].headers["authorization"]).toBe(
      "Bearer rm_test_secret_key",
    );
    expect(captured[0].headers["idempotency-key"]).toMatch(
      /^bonsai-email-verification-[0-9a-f]{28}$/,
    );
    expect(captured[0].body.to).toBe("student@example.com");
    expect(captured[0].body.priority).toBe("high");
    expect(captured[0].body.from).toBeUndefined();
    expect(captured[0].body.replyTo).toBeUndefined();
    expect(captured[0].body.subject).toBe(
      "Bonsai verification code: 123456",
    );
  });
});

describe("Email verification & password reset OTP auth flows", () => {
  it("reports emailVerification and passwordReset provider flags based on RevMail config", async () => {
    const offRes = await mgmtFetch("/v1/session");
    const offSession = (await offRes.json()) as SessionResponse;
    expect(offSession.providers.emailVerification).toBe(false);
    expect(offSession.providers.passwordReset).toBe(false);

    const onRes = await mgmtFetch("/v1/session", {}, revmailEnv);
    const onSession = (await onRes.json()) as SessionResponse;
    expect(onSession.providers.emailVerification).toBe(true);
    expect(onSession.providers.passwordReset).toBe(true);
  });

  it("creates email signup unverified, blocks login until verified, verifies with 6-digit OTP, and auto-signs in", async () => {
    const captured: CapturedRevmailCall[] = [];
    mockRevmailFetch(captured);

    // 1. Sign up with email/password -> created with emailVerified: false, no session cookie, OTP sent
    const signUpRes = await mgmtFetch(
      "/api/auth/sign-up/email",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
        },
        body: JSON.stringify({
          name: "Aanya Student",
          email: "aanya@example.com",
          password: "super-secret-password-123",
        }),
      },
      revmailEnv,
    );
    expect(signUpRes.status).toBe(200);
    const signUpJson = (await signUpRes.json()) as {
      token: string | null;
      user: { email: string; emailVerified: boolean };
    };
    expect(signUpJson.token).toBeNull();
    expect(signUpJson.user.email).toBe("aanya@example.com");
    expect(signUpJson.user.emailVerified).toBe(false);
    expect(extractCookieHeader(signUpRes)).toBe("");

    // Wait briefly in case background hook settled
    expect(captured).toHaveLength(1);
    expect(captured[0].body.to).toBe("aanya@example.com");
    const firstOtp = extractOtpFromSubject(captured[0].body.subject);

    // 2. Trying to sign in while unverified fails with 403 EMAIL_NOT_VERIFIED and sends a fresh OTP
    const blockedLogin = await mgmtFetch(
      "/api/auth/sign-in/email",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
        },
        body: JSON.stringify({
          email: "aanya@example.com",
          password: "super-secret-password-123",
        }),
      },
      revmailEnv,
    );
    expect(blockedLogin.status).toBe(403);
    const blockedJson = (await blockedLogin.json()) as { code?: string };
    expect(blockedJson.code).toBe("EMAIL_NOT_VERIFIED");
    expect(captured).toHaveLength(2);
    const latestOtp = extractOtpFromSubject(captured[1].body.subject);
    expect(latestOtp).toMatch(/^\d{6}$/);
    expect(firstOtp).toMatch(/^\d{6}$/);

    // 3. Wrong OTP is rejected with 400 INVALID_OTP
    const wrongOtpRes = await mgmtFetch(
      "/api/auth/email-otp/verify-email",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
        },
        body: JSON.stringify({
          email: "aanya@example.com",
          otp: latestOtp === "000000" ? "111111" : "000000",
        }),
      },
      revmailEnv,
    );
    expect(wrongOtpRes.status).toBe(400);
    const wrongOtpJson = (await wrongOtpRes.json()) as { code?: string };
    expect(wrongOtpJson.code).toBe("INVALID_OTP");

    // 4. Correct OTP verifies email, creates session, and returns session cookie
    const verifyRes = await mgmtFetch(
      "/api/auth/email-otp/verify-email",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
        },
        body: JSON.stringify({
          email: "aanya@example.com",
          otp: latestOtp,
        }),
      },
      revmailEnv,
    );
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      status: boolean;
      token: string | null;
      user: { emailVerified: boolean };
    };
    expect(verifyJson.status).toBe(true);
    expect(verifyJson.token).toBeTruthy();
    expect(verifyJson.user.emailVerified).toBe(true);

    const cookie = extractCookieHeader(verifyRes);
    expect(cookie).toContain("better-auth.session_token=");

    // 5. Session endpoint now reflects authenticated + verified user
    const sessionRes = await mgmtFetch(
      "/v1/session",
      { headers: { Cookie: cookie } },
      revmailEnv,
    );
    const session = (await sessionRes.json()) as SessionResponse;
    expect(session.authenticated).toBe(true);
    expect(session.user?.emailVerified).toBe(true);
    expect(session.settings?.onboardingCompletedAt).toBeNull();
  });

  it("resets a forgotten password via 6-digit OTP and verifies email", async () => {
    const captured: CapturedRevmailCall[] = [];
    mockRevmailFetch(captured);

    // Sign up user (leaves emailVerified = false)
    const signUpRes = await mgmtFetch(
      "/api/auth/sign-up/email",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({
          name: "Leo Reset",
          email: "leo@example.com",
          password: "old-password-1234",
        }),
      },
      revmailEnv,
    );
    expect(signUpRes.status).toBe(200);
    expect(captured).toHaveLength(1);

    // Non-existent email request returns 200 without sending email
    const ghostReq = await mgmtFetch(
      "/api/auth/email-otp/request-password-reset",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ email: "nobody@example.com" }),
      },
      revmailEnv,
    );
    expect(ghostReq.status).toBe(200);
    expect(captured).toHaveLength(1);

    // Request password reset for Leo
    const resetReq = await mgmtFetch(
      "/api/auth/email-otp/request-password-reset",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ email: "leo@example.com" }),
      },
      revmailEnv,
    );
    expect(resetReq.status).toBe(200);
    expect(captured).toHaveLength(2);
    expect(captured[1].body.tags?.flow).toBe("forget-password");
    const resetOtp = extractOtpFromSubject(captured[1].body.subject);

    // Preflight check with wrong OTP fails with INVALID_OTP
    const badCheck = await mgmtFetch(
      "/api/auth/email-otp/check-verification-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({
          email: "leo@example.com",
          type: "forget-password",
          otp: resetOtp === "999999" ? "888888" : "999999",
        }),
      },
      revmailEnv,
    );
    expect(badCheck.status).toBe(400);

    // Preflight check with valid OTP succeeds and preserves OTP for reset-password
    const goodCheck = await mgmtFetch(
      "/api/auth/email-otp/check-verification-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({
          email: "leo@example.com",
          type: "forget-password",
          otp: resetOtp,
        }),
      },
      revmailEnv,
    );
    expect(goodCheck.status).toBe(200);

    // Valid OTP resets password
    const goodReset = await mgmtFetch(
      "/api/auth/email-otp/reset-password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({
          email: "leo@example.com",
          otp: resetOtp,
          password: "new-password-5678",
        }),
      },
      revmailEnv,
    );
    expect(goodReset.status).toBe(200);

    // Old password rejected
    const oldLogin = await mgmtFetch(
      "/api/auth/sign-in/email",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({
          email: "leo@example.com",
          password: "old-password-1234",
        }),
      },
      revmailEnv,
    );
    expect(oldLogin.status).toBe(401);

    // New password succeeds (and emailVerified is now true!)
    const newLogin = await mgmtFetch(
      "/api/auth/sign-in/email",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({
          email: "leo@example.com",
          password: "new-password-5678",
        }),
      },
      revmailEnv,
    );
    expect(newLogin.status).toBe(200);
    const cookie = extractCookieHeader(newLogin);
    const sessionRes = await mgmtFetch(
      "/v1/session",
      { headers: { Cookie: cookie } },
      revmailEnv,
    );
    const session = (await sessionRes.json()) as SessionResponse;
    expect(session.authenticated).toBe(true);
    expect(session.user?.emailVerified).toBe(true);
  });
});
