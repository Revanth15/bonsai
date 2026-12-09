import { test, expect } from "@playwright/test";

const syncQuizHtml = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<h1>Stage 2 Sync Quiz</h1>
<input id="note" type="text" />
<script>
const KEY = 'stage2-answer';
const input = document.querySelector('#note');
input.value = localStorage.getItem(KEY) || '';
input.oninput = () => localStorage.setItem(KEY, input.value);
</script></body></html>`;

test("Stage 2 auth UI: Email+Password sign-up/sign-out, Continue with Google button, multi-user isolation, and zero content-origin cookie leakage", async ({
  browser,
}) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const ts = Date.now();
  const aliceEmail = `alice-ui-${ts}@example.com`;
  const bobEmail = `bob-ui-${ts}@example.com`;

  try {
    const pageA = await ctxA.newPage();
    await pageA.goto("/");

    // Unauthenticated visitors see the auth screen with BOTH Google and Email+Password.
    await expect(pageA.locator("#auth-google")).toBeVisible();
    await expect(pageA.locator("#auth-google")).toContainText(
      "Continue with Google",
    );
    await expect(pageA.locator("#auth-email")).toBeVisible();
    await expect(pageA.locator("#auth-password")).toBeVisible();

    // Switch to Create account tab and register Alice.
    await pageA.locator("#auth-tab-signup").click();
    await pageA.locator("#auth-name").fill("Alice UI");
    await pageA.locator("#auth-email").fill(aliceEmail);
    await pageA.locator("#auth-password").fill("alice-secret-pass-123");
    await pageA.locator("#auth-submit").click();

    // Alice lands in her personal workspace.
    await expect(
      pageA.getByRole("button", { name: /Upload HTML/ }),
    ).toBeVisible();
    await expect(pageA.locator("#account-menu-trigger")).toContainText(
      "Alice UI",
    );

    // Upload a private document as Alice.
    await pageA.locator("#upload-file").setInputFiles({
      name: "alice-private.html",
      mimeType: "text/html",
      buffer: Buffer.from(syncQuizHtml),
    });
    await expect(
      pageA.locator("[data-sonner-toast]", { hasText: "Document saved." }),
    ).toBeVisible();

    const frame = pageA.frameLocator("#preview");
    await expect(
      frame.getByRole("heading", { name: "Stage 2 Sync Quiz" }),
    ).toBeVisible();

    // Verify private document is NOT accessible without Viewer JWT.
    const openHref = await pageA.locator("#open").getAttribute("href");
    expect(openHref).toContain("?vt=");
    const strippedUrl = `${new URL(openHref!).origin}${new URL(openHref!).pathname}`;
    const anonFetch = await ctxB.request.get(strippedUrl);
    expect(anonFetch.status()).toBe(404);

    // Verify Guardrail #1: host-only auth cookies on management origin, ZERO cookies on content origin!
    const mgmtCookies = await ctxA.cookies("http://localhost:8787");
    expect(mgmtCookies.length).toBeGreaterThan(0);
    for (const c of mgmtCookies) {
      expect(c.httpOnly).toBe(true);
      expect(c.domain).toBe("localhost");
    }
    const contentDocCookies = await frame
      .locator("body")
      .evaluate(() => document.cookie);
    expect(contentDocCookies).toBe("");

    // Verify Account Cloud Sync: edit inside preview iframe -> flush -> persists into Alice's account on another device!
    await frame.locator("#note").fill("Alice Account Progress");
    await frame.getByRole("button", { name: "Bonsai storage" }).click();
    await expect(frame.getByText("Unsynced changes")).toBeVisible();
    await frame.getByRole("button", { name: "Sync now" }).click();
    await expect(frame.getByText("Account synced")).toBeVisible();

    // Open in a completely separate browser context signed in as Alice -> edge-injected hydration shows value immediately!
    const ctxA2 = await browser.newContext();
    try {
      const pageA2 = await ctxA2.newPage();
      await pageA2.goto("/");
      await pageA2.locator("#auth-email").fill(aliceEmail);
      await pageA2.locator("#auth-password").fill("alice-secret-pass-123");
      await pageA2.locator("#auth-submit").click();
      await expect(
        pageA2.getByRole("button", { name: "alice-private", exact: false }),
      ).toBeVisible();
      await pageA2
        .getByRole("button", { name: "alice-private", exact: false })
        .click();
      const frameA2 = pageA2.frameLocator("#preview");
      await expect(frameA2.locator("#note")).toHaveValue(
        "Alice Account Progress",
      );
    } finally {
      await ctxA2.close();
    }

    // Sign out Alice from the Account Menu -> "Last used" pill appears on the Email login button.
    await pageA.locator("#account-menu-trigger").click();
    await pageA.locator("#sign-out").click();
    await expect(pageA.locator("#auth-submit")).toBeVisible();
    await expect(pageA.locator('[data-last-used="email"]')).toBeVisible();

    // Sign up Bob in ctxB -> Bob sees an empty library (strict multi-user isolation).
    const pageB = await ctxB.newPage();
    await pageB.goto("/");
    await pageB.locator("#auth-tab-signup").click();
    await pageB.locator("#auth-name").fill("Bob UI");
    await pageB.locator("#auth-email").fill(bobEmail);
    await pageB.locator("#auth-password").fill("bob-secret-pass-123");
    await pageB.locator("#auth-submit").click();
    await expect(pageB.locator("#account-menu-trigger")).toContainText(
      "Bob UI",
    );
    await expect(pageB.locator("#documents")).toContainText(
      "Your library is ready.",
    );
    await expect(
      pageB.getByRole("button", { name: "alice-private", exact: false }),
    ).toHaveCount(0);
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});

test("Stage 2 UI: API key lifecycle and legacy #s= link claim into account", async ({
  browser,
}) => {
  const ctxUser = await browser.newContext();
  const ctxAnon = await browser.newContext();
  const ts = Date.now();
  const email = `claim-ui-${ts}@example.com`;

  try {
    const page = await ctxUser.newPage();
    await page.request.post("/api/auth/sign-up/email", {
      data: {
        name: "Claim Tester",
        email,
        password: "claim-password-12345",
      },
    });

    // Create an unlisted doc so an anonymous user can create a legacy #s= link state.
    const created = await (
      await page.request.post("/v1/documents", {
        data: {
          title: "Legacy Claim Doc",
          filename: "legacy-claim.html",
          html: syncQuizHtml,
          visibility: "unlisted",
        },
      })
    ).json();

    // Anonymous user saves progress into a legacy #s= link.
    const anonPage = await ctxAnon.newPage();
    await anonPage.goto(created.viewUrl);
    await anonPage.locator("#note").fill("Legacy Progress From #s");
    await anonPage.getByRole("button", { name: "Bonsai storage" }).click();
    await anonPage.getByRole("button", { name: "Sync to cloud" }).click();
    await expect(anonPage).toHaveURL(/#s=[A-Za-z0-9_-]{32,}/);
    const legacySyncUrl = anonPage.url();

    // Signed-in user opens management UI, creates & tests & revokes an API key, then claims the #s= link.
    await page.goto("/");
    await page.locator("#account-menu-trigger").click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await expect(page.locator("#settings-page")).toBeVisible();
    await page.locator("#settings-nav-integrations").click();

    await page.locator("#open-new-token-btn").click();
    await page.locator("#new-api-key-name").fill("Playwright CLI Key");
    await page.locator("#create-api-key-submit").click();
    await expect(page.locator("#revealed-api-key")).toBeVisible();
    const rawKey = (
      await page.locator("#revealed-api-key code").textContent()
    )?.trim();
    expect(rawKey).toMatch(/^hd_live_/);

    // Verify API key works against /v1/documents without any cookies!
    const apiCheck = await ctxAnon.request.get(
      "http://localhost:8787/v1/documents",
      { headers: { Authorization: `Bearer ${rawKey}` } },
    );
    expect(apiCheck.status()).toBe(200);

    // Revoke key in UI -> subsequent API call returns 401.
    await page
      .getByRole("button", { name: "Revoke Playwright CLI Key" })
      .click();
    await expect(
      page.locator("[data-sonner-toast]", { hasText: "API key revoked." }),
    ).toBeVisible();
    const afterRevoke = await ctxAnon.request.get(
      "http://localhost:8787/v1/documents",
      { headers: { Authorization: `Bearer ${rawKey}` } },
    );
    expect(afterRevoke.status()).toBe(401);

    // Switch to Workspaces section, expand Advanced disclosure, and claim the legacy URL.
    await page.locator("#settings-nav-workspace").click();
    await page.locator("#legacy-claim-section summary").click();
    await page.locator("#claim-link-input").fill(legacySyncUrl);
    await page.locator("#claim-link-submit").click();
    await expect(
      page.locator("[data-sonner-toast]", {
        hasText: "Legacy cloud state claimed into your account.",
      }),
    ).toBeVisible();

    // Close dialog, open the document -> edge-hydrated account state shows the claimed value!
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Legacy Claim Doc", exact: false })
      .click();
    await expect(page.frameLocator("#preview").locator("#note")).toHaveValue(
      "Legacy Progress From #s",
    );
  } finally {
    await ctxUser.close();
    await ctxAnon.close();
  }
});
