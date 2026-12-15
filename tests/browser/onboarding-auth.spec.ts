import { test, expect } from "@playwright/test";

test.describe("Hybrid Dia-style Auth + Persistent Onboarding Flow", () => {
  test("email -> password -> live onboarding creates real Space, starter folders, uploads file, and persists onboardingCompletedAt", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const ts = Date.now();
    const email = `dia-onboard-${ts}@example.com`;
    const password = "dia-super-secret-123";

    // 1. Navigate to /sign-up (hyphen alias) -> Dia Step 1 ("What's your email?")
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

    // 3. Account is created at Step 2 -> seamlessly transitions into live Onboarding Step 1 (3/7)
    await expect(page.locator('[data-testid="onboarding-modal"]')).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Welcome, Revanth" }),
    ).toBeVisible();
    // Skip for now should NOT be shown on Step 1 (referral)
    await expect(page.locator('[data-testid="onboarding-skip-btn"]')).toHaveCount(0);

    // Select referral source and press Enter -> advances directly to Step 2 (instead of toggling Reddit off)
    await page.getByRole("radio", { name: "Reddit" }).click();
    await page.keyboard.press("Enter");

    // 4. Step 2: Name your first Space (Skip for now IS available here)
    await expect(
      page.getByRole("heading", { name: "What are you studying?" }),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="onboarding-skip-btn"]'),
    ).toBeVisible();
    await page.locator("#onboarding-space-name").fill("Organic Chemistry");
    await page.locator('[data-testid="onboarding-next-btn"]').click();

    // 5. Step 3: Choose folders (default Exam Prep has Past Year Papers, Grading Rubrics, Lecture Notes)
    await expect(
      page.getByRole("heading", { name: "Choose folders to include" }),
    ).toBeVisible();
    await page.locator('[data-testid="onboarding-next-btn"]').click();

    // 6. Step 4: Upload a real study file into the first dropzone
    await expect(
      page.getByRole("heading", { name: "Add files to Organic Chemistry" }),
    ).toBeVisible();
    // Live onboarding should NOT show sample placeholder button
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
      page.locator('[data-testid="onboarding-modal"]').getByText("week1-notes.txt").first(),
    ).toBeVisible();
    await page.locator('[data-testid="onboarding-next-btn"]').click();

    // 7. Step 5: Connect agent -> Finish setup
    await expect(
      page.getByRole("heading", { name: "Let your agent study with you" }),
    ).toBeVisible();
    await page.locator('[data-testid="onboarding-finish-btn"]').click();

    // 8. Lands directly in the newly created Space with real folders and uploaded file!
    await expect(page).toHaveURL(/\/spaces\/[0-9a-f-]{36}$/, {
      timeout: 15_000,
    });
    await expect(page.locator("#account-menu-trigger")).toContainText(
      "Revanth Student",
    );
    await expect(page.getByText("Past Year Papers").first()).toBeVisible();
    await expect(page.getByText("Grading Rubrics").first()).toBeVisible();
    await expect(page.getByText("Lecture Notes").first()).toBeVisible();

    // Verify onboardingCompletedAt & referralSource persisted in /v1/session
    const session = (await page.evaluate(async () => {
      const r = await fetch("/v1/session");
      return r.json();
    })) as {
      settings?: {
        onboardingCompletedAt?: string | null;
        referralSource?: string | null;
      };
    };
    expect(session.settings?.onboardingCompletedAt).toBeTruthy();
    expect(session.settings?.referralSource).toBe("reddit");

    // 9. Reloading stays in workspace (never re-opens onboarding)
    await page.reload();
    await expect(page.locator("#account-menu-trigger")).toContainText(
      "Revanth Student",
    );
    await expect(page.locator('[data-testid="onboarding-modal"]')).toHaveCount(
      0,
    );

    // 10. Sign out -> revisit /signup with the SAME email -> smart-routes to "Welcome back" password step!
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

    // Advance to Step 2 ("What are you studying?") and type a Space name
    await expect(page.locator('[data-testid="onboarding-modal"]')).toBeVisible();
    await page.locator('[data-testid="onboarding-next-btn"]').click();
    await expect(page.locator("#onboarding-space-name")).toBeVisible();
    await page.locator("#onboarding-space-name").fill("Linear Algebra");

    // Reload mid-onboarding -> user stays in onboarding and resumes at Step 2 with draft restored!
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
