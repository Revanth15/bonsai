import { createHash, createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import { DEV_ONLY_STRIPE_WEBHOOK_SECRET } from "../../packages/core/src/billing-provider";

function signDevStripeWebhook(rawBody: string): string {
  const ts = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", DEV_ONLY_STRIPE_WEBHOOK_SECRET)
    .update(`${ts}.${rawBody}`)
    .digest("hex");
  return `t=${ts},v1=${sig}`;
}

function sha256Base64Url(input: string): string {
  return createHash("sha256")
    .update(input)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const stage3QuizPayload = {
  schemaVersion: 1,
  kind: "quiz",
  title: "Stage 3 E2E Physics & Math Quiz",
  description:
    "Verify **KaTeX** ($E = mc^2$), sanitized SVG, and all 9 Tier-1 types.",
  subject: "Physics",
  tags: ["stage3", "e2e"],
  settings: {
    defaultMode: "practice",
    timeLimitSec: 900,
    shuffleQuestions: false,
    showHintsInPractice: true,
    allowSelfGradeInPractice: true,
  },
  items: [
    {
      id: "q_mcq1",
      type: "mcq_single",
      prompt: "What is $\\frac{d}{dx}(x^2)$?",
      code: {
        language: "python",
        filename: "derivative.py",
        content: "def d_dx_square(x: float) -> float:\n    return 2 * x",
      },
      points: 2,
      topic: "Calculus",
      difficulty: "easy",
      hint: "Bring down the exponent 2.",
      options: [
        { id: "a", text: "$2x$" },
        { id: "b", text: "$x$" },
      ],
      solution: { optionId: "a", explanation: "Power rule gives $2x$." },
    },
    {
      id: "q_mcqm",
      type: "mcq_multi",
      prompt: "Select all prime numbers.",
      points: 2,
      topic: "Number Theory",
      scoring: "partial",
      options: [
        { id: "p2", text: "2" },
        { id: "p4", text: "4" },
        { id: "p5", text: "5" },
      ],
      solution: { optionIds: ["p2", "p5"] },
    },
    {
      id: "q_tf",
      type: "true_false",
      prompt: "Water boils at 100°C at 1 atm.",
      points: 1,
      topic: "Chemistry",
      allowNotGiven: true,
      solution: { answer: "true" },
    },
    {
      id: "q_fb",
      type: "fill_blank",
      prompt: "Complete the sentence.",
      points: 2,
      topic: "Biology",
      template: "The {{b1}} is the powerhouse of the {{b2}}.",
      blanks: [
        { id: "b1", mode: "text" },
        { id: "b2", mode: "select", options: ["cell", "nucleus"] },
      ],
      solution: { answers: { b1: "mitochondria", b2: "cell" } },
    },
    {
      id: "q_sa",
      type: "short_answer",
      prompt: "Chemical symbol for Gold?",
      points: 1,
      topic: "Chemistry",
      grading: "auto",
      solution: { acceptedAnswers: ["Au"] },
    },
    {
      id: "q_num",
      type: "numeric",
      prompt: "Enter three quarters as a fraction or decimal.",
      points: 2,
      topic: "Arithmetic",
      unit: "m",
      allowFractions: true,
      solution: { value: 0.75, tolerance: 0.01, toleranceType: "abs" },
    },
    {
      id: "q_match",
      type: "matching",
      prompt: "Match each unit.",
      points: 2,
      topic: "Kinematics",
      left: [
        { id: "l1", text: "Newton" },
        { id: "l2", text: "Joule" },
      ],
      right: [
        { id: "r1", text: "Force" },
        { id: "r2", text: "Energy" },
      ],
      solution: { pairs: { l1: "r1", l2: "r2" } },
    },
    {
      id: "q_ord",
      type: "ordering",
      prompt: "Order ascending.",
      points: 2,
      topic: "Arithmetic",
      items: [
        { id: "i2", text: "Second (2)" },
        { id: "i1", text: "First (1)" },
      ],
      solution: { correctOrder: ["i1", "i2"] },
    },
    {
      id: "sg_1",
      type: "stimulus_group",
      title: "Motion Diagram",
      topic: "Kinematics",
      stimulus: {
        markdown: "Velocity starts at $v_0 = 10\\text{ m/s}$.",
        // Include a deliberate XSS attempt inside SVG to prove allowlist sanitization strips it!
        svg: '<svg viewBox="0 0 120 40" onload="window.__svgXss=true"><script>window.__svgXss=true</script><circle cx="20" cy="20" r="10" fill="#2ea06a" /></svg>',
      },
      questions: [
        {
          id: "q_fr",
          type: "free_response",
          prompt:
            "Explain why mechanical energy is conserved in a frictionless system.",
          points: 4,
          solution: {
            modelAnswer:
              "Without friction or external work, kinetic and potential energy transform into each other while their sum stays constant.",
            rubric: [
              { criterion: "Mentions KE <-> PE transformation", points: 2 },
              { criterion: "States total energy remains constant", points: 2 },
            ],
          },
        },
      ],
    },
  ],
};

test("Stage 3 E2E: OAuth 2.1 consent + MCP create_quiz -> React Quiz Player (9 types, KaTeX, SVG XSS defense) -> auto-grade + MCP save_attempt_feedback + Mistake Bank + Growth Summary + CLI", async ({
  browser,
  page,
  request,
}) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  const ts = Date.now();
  const email = `stage3-e2e-${ts}@example.com`;

  // 1. Sign up in the browser UI
  await page.goto("/");
  await page.locator("#auth-tab-signup").click();
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-submit").click();
  await page.locator("#auth-password").fill("stage3-secret-pass-123");
  await page.locator("#auth-name").fill("Stage3 Student");
  await page.locator("#auth-submit").click();
  await page.locator('[data-testid="onboarding-next-btn"]').click();
  await page.locator('[data-testid="onboarding-skip-btn"]').click();
  await expect(page.locator("#account-menu-trigger")).toContainText(
    "Stage3 Student",
  );

  // Stage 3 E2E exercises Bloom-tier Study Growth, Mistake Bank & Retry Drill:
  // upgrade this test workspace via a signed Stripe checkout.session.completed webhook.
  const sessionData = (await page.evaluate(async () => {
    const r = await fetch("/v1/session");
    return r.json();
  })) as { activeWorkspace: { id: string } };
  const upgradePayload = JSON.stringify({
    id: `evt_stage3_e2e_${ts}`,
    type: "checkout.session.completed",
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        mode: "subscription",
        payment_status: "paid",
        customer: `cus_stage3_${ts}`,
        subscription: `sub_stage3_${ts}`,
        client_reference_id: sessionData.activeWorkspace.id,
        metadata: {
          workspace_id: sessionData.activeWorkspace.id,
          plan_tier: "bloom",
          billing_cycle: "annual",
        },
      },
    },
  });
  const webhookRes = await request.post("/v1/billing/webhooks/stripe", {
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature": signDevStripeWebhook(upgradePayload),
    },
    data: upgradePayload,
  });
  expect(webhookRes.status()).toBe(200);
  await page.reload();
  await expect(page.locator("#account-menu-trigger")).toContainText(
    "Stage3 Student",
  );

  // 2. Register a Dynamic OAuth 2.1 MCP Client and complete interactive Consent UI!
  const redirectUri = "http://localhost:8787/health";
  const regRes = await request.post("/oauth/register", {
    data: {
      client_name: "Playwright MCP Tutor",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
    },
  });
  expect(regRes.status()).toBe(201);
  const { client_id: clientId } = (await regRes.json()) as {
    client_id: string;
  };

  const codeVerifier =
    "stage3-playwright-pkce-code-verifier-secret-value-0123456789abcdef";
  const codeChallenge = sha256Base64Url(codeVerifier);
  const authorizeParams = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope:
      "documents:read documents:write documents:delete attempts:read attempts:write",
    state: "pw_state_99",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    resource: "http://localhost:8787/mcp",
  });

  const originalViewport = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.setViewportSize({ width: 375, height: 420 });
  await page.goto(`/oauth/authorize?${authorizeParams.toString()}`);
  await expect(page.locator("#oauth-consent-card")).toBeVisible();
  await expect(page.locator("#oauth-consent-card")).toContainText(
    "Playwright MCP Tutor",
  );
  // On a compact screen, #oauth-consent-card itself must be scrollable so Approve is reachable
  const scrollMetrics = await page
    .locator("#oauth-consent-card")
    .evaluate((el) => {
      const before = el.scrollTop;
      el.scrollTop = el.scrollHeight;
      return {
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        before,
        after: el.scrollTop,
      };
    });
  expect(scrollMetrics.scrollHeight).toBeGreaterThan(
    scrollMetrics.clientHeight,
  );
  expect(scrollMetrics.after).toBeGreaterThan(scrollMetrics.before);
  await page.locator("#oauth-approve-btn").scrollIntoViewIfNeeded();
  await page.locator("#oauth-approve-btn").click();
  await page.waitForURL((u) => u.pathname === "/health");
  await page.setViewportSize(originalViewport);

  const redirectedUrl = new URL(page.url());
  expect(redirectedUrl.searchParams.get("state")).toBe("pw_state_99");
  const authCode = redirectedUrl.searchParams.get("code")!;
  expect(authCode).toBeTruthy();

  const tokenRes = await request.post("/oauth/token", {
    form: {
      grant_type: "authorization_code",
      code: authCode,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: codeVerifier,
      resource: "http://localhost:8787/mcp",
    },
  });
  expect(tokenRes.status()).toBe(200);
  const { access_token: mcpToken } = (await tokenRes.json()) as {
    access_token: string;
  };

  // 3. Create the 9-type quiz via Remote MCP (/mcp) using the OAuth 2.1 access token!
  const mcpCreateRes = await request.post("/mcp", {
    headers: {
      Authorization: `Bearer ${mcpToken}`,
      "Content-Type": "application/json",
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "create_quiz",
        arguments: { quiz: stage3QuizPayload },
      },
    },
  });
  expect(mcpCreateRes.status()).toBe(200);
  const mcpCreateBody = (await mcpCreateRes.json()) as {
    result: { isError: boolean };
  };
  expect(mcpCreateBody.result.isError).toBe(false);

  // 4. Open library in browser -> click the newly created quiz -> take it in the first-party Quiz Player!
  await page.goto("/");
  const quizNavBtn = page.getByRole("button", {
    name: /Stage 3 E2E Physics & Math Quiz/,
  });
  await expect(quizNavBtn).toBeVisible();
  await quizNavBtn.click();

  await expect(page.locator("#quiz-player")).toBeVisible();
  await expect(page).toHaveURL(/\/documents\/[^/]+$/);
  const quizDocId = /\/documents\/([^/]+)$/.exec(page.url())![1];
  await page.reload();
  await expect(page.locator("#quiz-player")).toBeVisible();
  await expect(page.locator("#start-quiz-btn")).toBeVisible();

  // Verify Print / PDF from the quiz landing page renders all quiz questions while hiding the launcher UI.
  await expect(page.locator(".quiz-question-card").first()).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#start-quiz-btn")).toBeHidden();
  await expect(page.locator(".quiz-question-card")).toHaveCount(9);
  await expect(page.locator(".quiz-question-card").first()).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await expect(page.locator("#start-quiz-btn")).toBeVisible();
  await expect(page.locator(".quiz-question-card").first()).toBeHidden();

  // Verify enabling unlisted link allows an unauthenticated (incognito) visitor to open /d/:id -> /q/:id and submit!
  await page.locator("#more-actions").click();
  await page.locator("#toggle-visibility").click();
  await expect(page.locator("#open")).toBeVisible();

  const incognitoContext = await browser.newContext();
  try {
    const anonPage = await incognitoContext.newPage();
    await anonPage.goto(`http://localhost:8788/d/${quizDocId}`);
    await expect(anonPage).toHaveURL(new RegExp(`/q/${quizDocId}$`));
    await expect(anonPage.locator("#quiz-player")).toBeVisible();
    await anonPage.locator("#start-quiz-btn").click();
    await anonPage.locator('[data-testid="q-q_mcq1-opt-a"]').click();
    await anonPage.locator("#submit-quiz-btn").click();
    await expect(
      anonPage.locator("#confirm-blank-submit-dialog"),
    ).toBeVisible();
    await anonPage.locator("#confirm-submit-quiz-btn").click();
    await expect(
      anonPage.locator('[data-testid="quiz-results-summary"]'),
    ).toBeVisible();
    await expect(
      anonPage.locator('[data-testid="quiz-final-score"]'),
    ).toContainText("2 / 18");
  } finally {
    await incognitoContext.close();
  }

  await page.locator("#start-quiz-btn").click();
  await expect(page).toHaveURL(/\/documents\/[^/]+\/attempts\/att_[0-9a-f]+$/);

  // Starting a quiz automatically collapses the sidebar and hides optional buttons like Flag by default.
  await expect(page.locator("#toggle-sidebar")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.locator('[data-testid="flag-q-q_mcq1"]')).toHaveCount(0);

  // Quizzes default to One-by-one mode: only Q1 is shown until navigating or toggling to All.
  await expect(
    page.locator('[data-testid="view-mode-single"]'),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator('[data-testid="quiz-question-counter"]'),
  ).toHaveText("Question 1 of 9");
  await expect(page.locator('[data-testid="question-q_mcq1"]')).toBeVisible();
  await expect(page.locator('[data-testid="question-q_mcqm"]')).toBeHidden();
  await expect(
    page.locator('[data-testid="stimulus-group-sg_1"]'),
  ).toBeHidden();

  // Verify KaTeX rendered, syntax highlighting works, Question mini-map works, and SVG XSS script was stripped!
  await expect(page.locator(".katex").first()).toBeVisible();
  await expect(
    page
      .locator(
        '[data-testid="question-q_mcq1"] [data-testid="code-block"][data-language="python"] .hljs-keyword',
      )
      .first(),
  ).toBeVisible();
  await expect(
    page.locator(
      '[data-testid="question-minimap-rail"] [data-testid="minimap-tile-q_mcq1"]',
    ),
  ).toContainText("--");

  // Clicking a Question mini-map tile switches directly to that question (including its stimulus group).
  await page
    .locator(
      '[data-testid="question-minimap-rail"] [data-testid="minimap-tile-q_fr"]',
    )
    .click();
  await expect(
    page.locator('[data-testid="quiz-question-counter"]'),
  ).toHaveText("Question 9 of 9");
  await expect(page.locator('[data-testid="question-q_mcq1"]')).toBeHidden();
  const svgXss = await page.evaluate(
    () => (window as unknown as { __svgXss?: boolean }).__svgXss,
  );
  expect(svgXss).toBeUndefined();
  await expect(
    page.locator(
      '[data-testid="stimulus-group-sg_1"] svg circle[fill="#2ea06a"]',
    ),
  ).toBeVisible();

  // Navigate back to Q1 via minimap and test Next / Previous buttons.
  await page
    .locator(
      '[data-testid="question-minimap-rail"] [data-testid="minimap-tile-q_mcq1"]',
    )
    .click();
  await expect(page.locator('[data-testid="question-q_mcq1"]')).toBeVisible();
  await page.locator('[data-testid="quiz-next-btn"]').click();
  await expect(page.locator('[data-testid="question-q_mcqm"]')).toBeVisible();
  await expect(page.locator('[data-testid="question-q_mcq1"]')).toBeHidden();
  await page.locator('[data-testid="quiz-prev-btn"]').click();
  await expect(page.locator('[data-testid="question-q_mcq1"]')).toBeVisible();

  // Answer all 9 question types (intentionally miss q_sa so it appears in Mistake Bank!)
  const savePatchPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/v1/attempts/") &&
      res.request().method() === "PATCH" &&
      res.status() === 200,
  );
  await page.locator('[data-testid="q-q_mcq1-opt-a"]').click();
  await expect(
    page.locator(
      '[data-testid="question-minimap-rail"] [data-testid="minimap-tile-q_mcq1"] [aria-label="Answered"]',
    ),
  ).toBeVisible();
  // Verify refreshing mid-attempt keeps us in the same attempt with saved answers restored.
  await savePatchPromise;
  await page.reload();
  await expect(page).toHaveURL(/\/documents\/[^/]+\/attempts\/att_[0-9a-f]+$/);
  await expect(
    page.locator(
      '[data-testid="question-minimap-rail"] [data-testid="minimap-tile-q_mcq1"] [aria-label="Answered"]',
    ),
  ).toBeVisible();

  // Toggle to "All" view mode and verify all questions render together without the question count.
  await page.locator('[data-testid="view-mode-all"]').click();
  await expect(page.locator('[data-testid="view-mode-all"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.locator('[data-testid="quiz-question-counter"]'),
  ).toHaveCount(0);
  await expect(page.locator('[data-testid="question-q_mcq1"]')).toBeVisible();
  await expect(page.locator('[data-testid="question-q_mcqm"]')).toBeVisible();
  await expect(
    page.locator('[data-testid="stimulus-group-sg_1"]'),
  ).toBeVisible();

  await page.locator('[data-testid="q-q_mcqm-opt-p2"]').click();
  await page.locator('[data-testid="q-q_mcqm-opt-p5"]').click();
  await page.locator('[data-testid="q-q_tf-tf-true"]').click();
  await page.locator('[data-testid="q-q_fb-blank-b1"]').fill("mitochondria");
  await page.locator('[data-testid="q-q_fb-blank-b2"]').selectOption("cell");
  await page.locator('[data-testid="q-q_sa-input"]').fill("Ag"); // intentionally wrong!
  await page.locator('[data-testid="q-q_num-input"]').fill("3/4");
  await page.locator('[data-testid="q-q_match-match-l1"]').selectOption("r1");
  await page.locator('[data-testid="q-q_match-match-l2"]').selectOption("r2");
  // Move "First (1)" up to index 0
  await page
    .locator('[data-testid="q-q_ord-order-i1"]')
    .getByRole("button", { name: /Move .* up/ })
    .click();
  await page
    .locator('[data-testid="q-q_fr-textarea"]')
    .fill(
      "Kinetic energy converts into potential energy while total mechanical energy stays constant.",
    );

  // Submit & verify deterministic auto-grade + 1-click Claude/ChatGPT prefill links!
  await page.locator("#submit-quiz-btn").click();
  await expect(
    page.locator('[data-testid="quiz-results-summary"]'),
  ).toBeVisible();
  await expect(page.locator('[data-testid="quiz-final-score"]')).toContainText(
    "13 / 18",
  );

  const claudeHref = await page
    .locator('[data-testid="deeplink-claude"]')
    .getAttribute("href");
  const chatgptHref = await page
    .locator('[data-testid="deeplink-chatgpt"]')
    .getAttribute("href");
  expect(claudeHref).toMatch(/^https:\/\/claude\.ai\/new\?q=/);
  expect(chatgptHref).toMatch(/^https:\/\/chatgpt\.com\/\?q=/);

  const attemptIdMatch = /att_[0-9a-f]{16,32}/.exec(
    decodeURIComponent(claudeHref!),
  );
  expect(attemptIdMatch).toBeTruthy();
  const attemptId = attemptIdMatch![0];

  // 5. Simulate Claude/ChatGPT calling Remote MCP `save_attempt_feedback` for that attempt!
  const mcpFeedbackRes = await request.post("/mcp", {
    headers: {
      Authorization: `Bearer ${mcpToken}`,
      "Content-Type": "application/json",
    },
    data: {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "save_attempt_feedback",
        arguments: {
          attemptId,
          overallFeedback:
            "Great job on energy conservation! Brush up on periodic table symbols (Gold = Au).",
          items: [
            {
              questionId: "q_fr",
              pointsAwarded: 4,
              feedback: "Clear explanation covering both rubric criteria.",
            },
          ],
        },
      },
    },
  });
  expect(mcpFeedbackRes.status()).toBe(200);
  expect(
    ((await mcpFeedbackRes.json()) as { result: { isError: boolean } }).result
      .isError,
  ).toBe(false);

  // Click Refresh feedback -> verify UI updates to 17 / 18 with AI coaching feedback!
  await page.locator("#refresh-attempt-feedback").click();
  await expect(page.locator('[data-testid="quiz-final-score"]')).toContainText(
    "17 / 18",
  );
  await expect(
    page.locator('[data-testid="attempt-overall-feedback"]'),
  ).toContainText("Brush up on periodic table symbols");
  await expect(page.locator('[data-testid="feedback-q_fr"]')).toContainText(
    "Clear explanation covering both rubric criteria.",
  );

  // 6. Open Study & Growth view -> verify URL updates to /study, survives reload, and shows q_sa!
  await page.locator("#toggle-sidebar").click();
  await page.locator("#nav-study-insights").click();
  await expect(page).toHaveURL(/\/study$/);
  await expect(page.locator("#study-insights")).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/study$/);
  await expect(page.locator("#study-insights")).toBeVisible();
  await expect(page.locator('[data-testid="growth-attempt-count"]')).toHaveText(
    "1",
  );
  await expect(page.locator('[data-testid="mistake-q_sa"]')).toBeVisible();

  // 7. Create an API key via Account Settings and verify the Public Python CLI skill end-to-end!
  await page.locator("#account-menu-trigger").click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.locator("#settings-nav-integrations").click();
  await page.locator("#open-new-token-btn").click();
  await page.locator("#new-api-key-name").fill("Stage3 CLI");
  await page.locator("#create-api-key-submit").click();
  const revealedKey = (
    await page.locator("#revealed-api-key code").textContent()
  )?.trim();
  expect(revealedKey).toMatch(/^hd_live_/);

  const tmpDir = mkdtempSync(join(tmpdir(), "hd-cli-test-"));
  try {
    const quizFile = join(tmpDir, "cli-test.quiz.json");
    writeFileSync(
      quizFile,
      JSON.stringify({
        schemaVersion: 1,
        title: "CLI Uploaded Quiz",
        items: [
          {
            id: "q1",
            type: "true_false",
            prompt: "The CLI works.",
            solution: { answer: "true" },
          },
        ],
      }),
    );

    const cliScript = join(
      process.cwd(),
      "skills/html-daemon/scripts/html_daemon.py",
    );
    const cliEnv = {
      ...process.env,
      HTML_DAEMON_URL: "http://localhost:8787",
      HTML_DAEMON_API_KEY: revealedKey!,
    };

    const valOut = execFileSync(
      "python3",
      [cliScript, "validate-quiz", quizFile],
      { env: cliEnv, encoding: "utf8" },
    );
    expect(JSON.parse(valOut).valid).toBe(true);

    const upOut = execFileSync(
      "python3",
      [cliScript, "upload-quiz", quizFile],
      { env: cliEnv, encoding: "utf8" },
    );
    expect(JSON.parse(upOut).document.title).toBe("CLI Uploaded Quiz");

    const growthOut = execFileSync("python3", [cliScript, "growth"], {
      env: cliEnv,
      encoding: "utf8",
    });
    expect(JSON.parse(growthOut).totals.attemptCount).toBe(1);

    const mistakesOut = execFileSync("python3", [cliScript, "mistakes"], {
      env: cliEnv,
      encoding: "utf8",
    });
    expect(JSON.parse(mistakesOut).totalCount).toBe(1);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }

  expect(consoleErrors).toEqual([]);
});
