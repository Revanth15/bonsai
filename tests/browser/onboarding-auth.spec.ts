import { test, expect } from "@playwright/test";

test.describe("Hybrid Dia-style Auth + Redesigned First-Run Onboarding Flow", () => {
  test("email -> password -> live onboarding (no referral upfront, verified MCP OAuth, seeded starter kit, referral after first value)", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const ts = Date.now();
    const email = `dia-onboard-${ts}@example.com`;
    const password = "dia-super-secret-123";

    // Stub window.open so external agent CTA does not open a stray tab in tests
    await page.addInitScript(() => {
      window.open = () => null;
    });

    // Mock /v1/oauth/tokens so we can prove Step 5 verifies REAL OAuth status
    let oauthTokensPayload: {
      tokens: Array<{
        id: string;
        clientId: string;
        clientName: string;
        workspaceId: string;
        scopes: string[];
        resource: string;
        expiresAt: string;
        lastUsedAt: string | null;
        createdAt: string;
      }>;
    } = { tokens: [] };

    await page.route("**/v1/oauth/tokens", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(oauthTokensPayload),
      });
    });

    // 1. Navigate to /sign-up -> Dia Step 1 ("What's your email?")
    await page.goto("/sign-up");
    await expect(
      page.getByRole("heading", { name: "What's your email?" }),
    ).toBeVisible();
    await expect(page.locator("#auth-email")).toBeVisible();
    await expect(page.locator("#auth-password")).toHaveCount(0);

    // Invalid email highlights the field red & renders inline error text
    await page.locator("#auth-email").fill("not-an-email");
    await page.locator('[data-testid="auth-email-next"]').click();
    await expect(page.locator("#auth-error")).toContainText(
      "Enter a valid email address.",
    );
    await expect(page.locator("#auth-email")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    await page.locator("#auth-email").fill(email);
    await expect(page.locator("#auth-error")).toHaveCount(0);
    await page.locator('[data-testid="auth-email-next"]').click();

    // 2. Step 2 ("Set a password") with password-manager read-only email field
    await expect(
      page.getByRole("heading", { name: "Set a password" }),
    ).toBeVisible();
    const pairedEmail = page.locator(
      'form input[type="email"][autocomplete="username"][readonly]',
    );
    await expect(pairedEmail).toHaveCount(1);
    await expect(pairedEmail).toHaveValue(email);
    await expect(page.locator("#auth-password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );

    await page.locator("#auth-password").fill(password);
    await page.locator("#auth-name").fill("Revanth Student");
    await page.locator("#auth-submit").click();

    // 3. Account created -> Onboarding Step 1 goes STRAIGHT to Space creation (no referral question!)
    await expect(page.locator('[data-testid="onboarding-modal"]')).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "What are you studying?" }),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="onboarding-modal"]').getByText("Welcome, Revanth"),
    ).toBeVisible();
    await expect(
      page.getByText("How did you hear about us?"),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid="onboarding-skip-btn"]'),
    ).toBeVisible();

    await page.locator("#onboarding-space-name").fill("Organic Chemistry");
    await page.locator('[data-testid="onboarding-next-btn"]').click();

    // 4. Step 2: Choose folders to include
    await expect(
      page.getByRole("heading", { name: "Choose folders to include" }),
    ).toBeVisible();
    await page.locator('[data-testid="onboarding-next-btn"]').click();

    // 5. Step 3: Add files to Organic Chemistry
    await expect(
      page.getByRole("heading", { name: "Add files to Organic Chemistry" }),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="onboarding-load-samples-btn"]'),
    ).toHaveCount(0);

    await page
      .locator('[data-testid="onboarding-modal"] input[type="file"]')
      .setInputFiles({
        name: "week1-notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Alkanes, alkenes, and reaction mechanisms."),
      });
    await expect(
      page
        .locator('[data-testid="onboarding-modal"]')
        .getByText("week1-notes.txt")
        .first(),
    ).toBeVisible();
    await page.locator('[data-testid="onboarding-next-btn"]').click();

    // 6. Step 4: How do you study? (single-select preference)
    await expect(
      page.getByRole("heading", { name: "How do you study?" }),
    ).toBeVisible();
    await page.locator('[data-testid="onboarding-study-method-quizzes"]').click();
    await expect(
      page.locator('[data-testid="onboarding-study-method-quizzes"]'),
    ).toHaveAttribute("aria-checked", "true");
    await page.locator('[data-testid="onboarding-study-method-all"]').click();
    await expect(
      page.locator('[data-testid="onboarding-study-method-all"]'),
    ).toHaveAttribute("aria-checked", "true");
    await expect(
      page.locator('[data-testid="onboarding-study-method-quizzes"]'),
    ).toHaveAttribute("aria-checked", "false");
    await page.locator('[data-testid="onboarding-next-btn"]').click();

    // 7. Step 5: Connect agent — MUST verify real MCP OAuth status (no optimistic flip!)
    await expect(
      page.getByRole("heading", { name: "Let your agent study with you" }),
    ).toBeVisible();
    const mcpStatus = page.locator('[data-testid="onboarding-mcp-status"]');
    await expect(mcpStatus).toHaveAttribute(
      "data-connection-state",
      "disconnected",
    );

    // Click Continue to ChatGPT -> still NOT connected when /v1/oauth/tokens is empty!
    await page.locator('[data-testid="onboarding-agent-cta"]').click();
    await expect(mcpStatus).toHaveAttribute("data-connection-state", "waiting");
    await expect(mcpStatus).toContainText(
      "Waiting for ChatGPT OAuth confirmation",
    );
    await expect(
      page.locator('[data-testid="onboarding-modal"] [data-step-done="true"]'),
    ).toHaveCount(0);

    // Manually clicking Check while still unauthenticated keeps status in waiting state
    await page.locator('[data-testid="onboarding-check-connection-btn"]').click();
    await expect(mcpStatus).toHaveAttribute("data-connection-state", "waiting");
    await expect(
      page.locator('[data-testid="onboarding-modal"] [data-step-done="true"]'),
    ).toHaveCount(0);

    // Simulate real OAuth token issued on server + returning focus to the tab -> verifies actual connection!
    oauthTokensPayload = {
      tokens: [
        {
          id: "tok_chatgpt_verified",
          clientId: "mcp_cli_chatgpt",
          clientName: "ChatGPT",
          workspaceId: "ws_test",
          scopes: ["documents:read", "documents:write"],
          resource: "https://app.mybonsai.space/mcp",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          lastUsedAt: null,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(mcpStatus).toHaveAttribute(
      "data-connection-state",
      "connected",
      { timeout: 10_000 },
    );
    await expect(mcpStatus).toContainText("Verified OAuth · ChatGPT");
    await expect(
      page.locator('[data-testid="onboarding-modal"] [data-step-done="true"]'),
    ).toHaveCount(1);

    await page.locator('[data-testid="onboarding-finish-btn"]').click();

    // 8. Lands directly in Organic Chemistry with starter folders, uploaded file, AND 1-minute starter quiz + deck!
    await expect(page).toHaveURL(/\/spaces\/[0-9a-f-]{36}$/, {
      timeout: 15_000,
    });
    await expect(page.locator("#account-menu-trigger")).toContainText(
      "Revanth Student",
    );
    await expect(page.getByText("Past Year Papers").first()).toBeVisible();
    await expect(page.getByText("Grading Rubrics").first()).toBeVisible();
    await expect(page.getByText("Lecture Notes").first()).toBeVisible();
    await expect(
      page.getByText("1-Minute Active Recall Warm-Up").first(),
    ).toBeVisible();
    await expect(
      page.getByText("1-Minute Spaced Repetition Starter").first(),
    ).toBeVisible();

    // Referral prompt MUST NOT appear yet before first value!
    await expect(
      page.locator('[data-testid="post-value-referral-prompt"]'),
    ).toHaveCount(0);

    const sessionBeforeValue = (await page.evaluate(async () => {
      const r = await fetch("/v1/session");
      return r.json();
    })) as {
      settings?: {
        onboardingCompletedAt?: string | null;
        preferredStudyMethod?: string;
        referralSource?: string | null;
      };
    };
    expect(sessionBeforeValue.settings?.onboardingCompletedAt).toBeTruthy();
    expect(sessionBeforeValue.settings?.preferredStudyMethod).toBe("all");
    expect(sessionBeforeValue.settings?.referralSource).toBeUndefined();

    // 9. Experience FIRST VALUE: open the seeded 1-minute flashcard deck and review a card!
    await page
      .getByTestId("space-drive-view")
      .getByRole("heading", { name: "1-Minute Spaced Repetition Starter" })
      .click();
    const cardButton = page.locator(".flashcard-inner");
    await expect(cardButton).toBeVisible({ timeout: 15_000 });
    await cardButton.click();
    await expect(cardButton).toHaveAttribute("data-flipped", "true");
    await page.getByRole("button", { name: /Good/ }).click();

    // Now the lightweight referral prompt appears strictly AFTER first value!
    const referralPrompt = page.locator(
      '[data-testid="post-value-referral-prompt"]',
    );
    await expect(referralPrompt).toBeVisible({ timeout: 10_000 });
    await referralPrompt.getByRole("radio", { name: "Reddit" }).click();
    await expect(referralPrompt).toHaveCount(0);

    // Verify referralSource persisted in /v1/session
    const sessionAfterValue = (await page.evaluate(async () => {
      const r = await fetch("/v1/session");
      return r.json();
    })) as {
      settings?: {
        onboardingCompletedAt?: string | null;
        referralSource?: string | null;
      };
    };
    expect(sessionAfterValue.settings?.onboardingCompletedAt).toBeTruthy();
    expect(sessionAfterValue.settings?.referralSource).toBe("reddit");

    // 10. Reloading stays in workspace (never re-opens onboarding or referral prompt)
    await page.reload();
    await expect(page.locator("#account-menu-trigger")).toContainText(
      "Revanth Student",
    );
    await expect(page.locator('[data-testid="onboarding-modal"]')).toHaveCount(
      0,
    );
    await expect(referralPrompt).toHaveCount(0);

    // 11. Sign out -> revisit /signup with the SAME email -> smart-routes to "Welcome back" password step!
    await page.locator("#account-menu-trigger").click();
    await page.locator("#sign-out").click();
    await expect(page.locator("#auth-email")).toBeVisible();

    await page.goto("/signup");
    await page.locator("#auth-email").fill(email);
    await page.locator('[data-testid="auth-email-next"]').click();

    await expect(
      page.getByRole("heading", { name: "Welcome back" }),
    ).toBeVisible();
    await expect(page.locator("#auth-password")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
    await page.locator("#auth-password").fill(password);
    await page.locator("#auth-submit").click();

    // Returning user skips onboarding and lands directly in workspace
    await expect(page.locator("#account-menu-trigger")).toContainText(
      "Revanth Student",
    );
    await expect(page.locator('[data-testid="onboarding-modal"]')).toHaveCount(
      0,
    );

    expect(pageErrors).toEqual([]);
  });

  test("selecting Doing practice quizzes in Step 4 tailors landing directly into the starter quiz", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const ts = Date.now();
    const email = `dia-quiz-tailor-${ts}@example.com`;

    await page.goto("/signup");
    await page.locator("#auth-email").fill(email);
    await page.locator('[data-testid="auth-email-next"]').click();
    await page.locator("#auth-password").fill("tailor-quiz-secret-123");
    await page.locator("#auth-submit").click();

    await expect(page.locator('[data-testid="onboarding-modal"]')).toBeVisible();
    await page.locator('[data-testid="onboarding-next-btn"]').click(); // Step 2
    await page.locator('[data-testid="onboarding-next-btn"]').click(); // Step 3
    await page.locator('[data-testid="onboarding-next-btn"]').click(); // Step 4

    await expect(
      page.getByRole("heading", { name: "How do you study?" }),
    ).toBeVisible();
    await page
      .locator('[data-testid="onboarding-study-method-quizzes"]')
      .click();
    await page.locator('[data-testid="onboarding-next-btn"]').click(); // Step 5
    await page.locator('[data-testid="onboarding-finish-btn"]').click();

    // Lands directly in the seeded interactive starter quiz!
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}$/, {
      timeout: 15_000,
    });
    await expect(
      page.getByText("1-Minute Active Recall Warm-Up").first(),
    ).toBeVisible({ timeout: 15_000 });

    expect(pageErrors).toEqual([]);
  });

  test("skipping onboarding still seeds the 1-minute interactive Quick Start Space so nobody lands on an empty screen", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const ts = Date.now();
    const email = `dia-skip-${ts}@example.com`;

    await page.goto("/signup");
    await page.locator("#auth-email").fill(email);
    await page.locator('[data-testid="auth-email-next"]').click();
    await page.locator("#auth-password").fill("skip-starter-secret-123");
    await page.locator("#auth-submit").click();

    // Click Skip for now right on Step 1
    await expect(page.locator('[data-testid="onboarding-modal"]')).toBeVisible();
    await page.locator('[data-testid="onboarding-skip-btn"]').click();

    // Lands directly in the seeded Quick Start Space with playable starter quiz + deck (never empty!)
    await expect(page).toHaveURL(/\/spaces\/[0-9a-f-]{36}$/, {
      timeout: 15_000,
    });
    await expect(page.getByText("Quick Start").first()).toBeVisible();
    await expect(
      page.getByText("1-Minute Active Recall Warm-Up").first(),
    ).toBeVisible();
    await expect(
      page.getByText("1-Minute Spaced Repetition Starter").first(),
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test("refreshing mid-onboarding keeps the user in onboarding and restores draft progress", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const ts = Date.now();
    const email = `dia-refresh-${ts}@example.com`;

    await page.goto("/signup");
    await page.locator("#auth-email").fill(email);
    await page.locator('[data-testid="auth-email-next"]').click();

    // Password-only signup (Name omitted -> derived from email)
    await page.locator("#auth-password").fill("refresh-secret-123");
    await page.locator("#auth-submit").click();

    // Step 1 ("What are you studying?") -> type a Space name
    await expect(page.locator('[data-testid="onboarding-modal"]')).toBeVisible();
    await expect(page.locator("#onboarding-space-name")).toBeVisible();
    await page.locator("#onboarding-space-name").fill("Linear Algebra");

    // Reload mid-onboarding -> user stays in onboarding with draft restored!
    await page.reload();
    await expect(page.locator('[data-testid="onboarding-modal"]')).toBeVisible();
    await expect(page.locator("#onboarding-space-name")).toHaveValue(
      "Linear Algebra",
    );

    expect(pageErrors).toEqual([]);
  });

  test("email verification OTP step on signup and forgot/reset password OTP flow work smoothly in AuthScreen", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const email = `otp-flow-${Date.now()}@example.com`;
    let verified = false;
    let resetPayload: { email?: string; otp?: string; password?: string } | null =
      null;

    // Simulate an environment with RevMail emailVerification + passwordReset enabled
    await page.route("**/v1/session", async (route) => {
      if (!verified) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            authenticated: false,
            user: null,
            activeWorkspace: null,
            workspaces: [],
            providers: {
              emailPassword: true,
              google: false,
              emailVerification: true,
              passwordReset: true,
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.route("**/api/auth/sign-up/email", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          token: null,
          user: { id: "u_otp", email, name: "OTP User", emailVerified: false },
        }),
      });
    });

    await page.route("**/api/auth/email-otp/verify-email", async (route) => {
      const body = route.request().postDataJSON() as { otp?: string };
      if (body.otp !== "482916") {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            code: "INVALID_OTP",
            message: "Invalid OTP",
          }),
        });
        return;
      }
      verified = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: true,
          token: "tok_verified",
          user: { id: "u_otp", email, name: "OTP User", emailVerified: true },
        }),
      });
    });

    await page.route(
      "**/api/auth/email-otp/request-password-reset",
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: true }),
        });
      },
    );

    await page.route(
      "**/api/auth/email-otp/check-verification-otp",
      async (route) => {
        const body = route.request().postDataJSON() as { otp?: string };
        if (body.otp !== "739204") {
          await route.fulfill({
            status: 400,
            contentType: "application/json",
            body: JSON.stringify({
              code: "INVALID_OTP",
              message: "Invalid OTP",
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: true }),
        });
      },
    );

    await page.route("**/api/auth/email-otp/reset-password", async (route) => {
      resetPayload = route.request().postDataJSON() as {
        email?: string;
        otp?: string;
        password?: string;
      };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true }),
      });
    });

    // 1. Signup -> Email -> Password -> Check your email (Step 3 of 8)
    await page.goto("/signup");
    await page.locator("#auth-email").fill(email);
    await page.locator('[data-testid="auth-email-next"]').click();
    await page.locator("#auth-password").fill("secret-password-123");
    await page.locator("#auth-submit").click();

    await expect(
      page.getByRole("heading", { name: "Check your email" }),
    ).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute(
      "aria-valuemax",
      "8",
    );
    await expect(page.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "3",
    );

    // Wrong 6-digit OTP auto-submits and displays friendly inline error
    await page.locator("#auth-otp-0").fill("111111");
    await expect(page.locator("#auth-error")).toContainText(
      "That code doesn't match.",
    );

    // Correct 6-digit OTP auto-submits and verifies
    await page.locator("#auth-otp-0").fill("482916");
    await expect(page.locator("#auth-error")).toHaveCount(0);

    // 2. Forgot password flow from /login
    verified = false;
    await page.goto("/login");
    await expect(page.locator("#auth-forgot-password")).toBeVisible();
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-forgot-password").click();

    await expect(
      page.getByRole("heading", { name: "Reset your password" }),
    ).toBeVisible();
    await expect(page.locator("#auth-reset-email")).toHaveValue(email);
    await page.locator("#auth-forgot-submit").click();

    await expect(
      page.getByRole("heading", { name: "Enter reset code" }),
    ).toBeVisible();
    // New password input must stay hidden until reset code is verified
    await expect(page.locator("#auth-new-password")).toHaveCount(0);

    // Wrong reset code recoils with error and keeps New password hidden
    await page.locator("#auth-reset-otp-0").fill("111111");
    await expect(page.locator("#auth-error")).toContainText(
      "That code doesn't match.",
    );
    await expect(page.locator("#auth-new-password")).toHaveCount(0);

    // Valid reset code verifies, shows Verified badge, and reveals New password input
    await page.locator("#auth-reset-otp-0").fill("739204");
    await expect(
      page.locator('[data-testid="reset-code-verified-badge"]'),
    ).toBeVisible();
    await expect(page.locator("#auth-new-password")).toBeVisible();
    await page.locator("#auth-new-password").fill("brand-new-password-456");

    // Mock sign-in after password reset
    await page.route("**/api/auth/sign-in/email", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ user: { id: "u_otp", email }, token: "tok" }),
      });
    });

    await page.locator("#auth-reset-submit").click();
    await expect.poll(() => resetPayload).toEqual({
      email,
      otp: "739204",
      password: "brand-new-password-456",
    });

    expect(pageErrors).toEqual([]);
  });
});
