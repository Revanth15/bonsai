import { createHmac } from "node:crypto";
import { test, expect } from "@playwright/test";
import { DEV_ONLY_STRIPE_WEBHOOK_SECRET } from "../../packages/core/src/billing-provider";

function signDevStripeWebhook(rawBody: string): string {
  const ts = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", DEV_ONLY_STRIPE_WEBHOOK_SECRET)
    .update(`${ts}.${rawBody}`)
    .digest("hex");
  return `t=${ts},v1=${sig}`;
}

const sampleQuizJson = {
  schemaVersion: 1,
  kind: "quiz",
  title: "Stage 4 Passcode Quiz",
  subject: "Physics",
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
      prompt: "Which law states $F = ma$?",
      points: 2,
      topic: "Mechanics",
      options: [
        { id: "a", text: "Newton's Second Law" },
        { id: "b", text: "Ohm's Law" },
      ],
      solution: {
        optionId: "a",
        explanation: "Force equals mass times acceleration.",
      },
    },
  ],
};

test("Stage 4 E2E: Free tier gates -> Stripe webhook Bloom upgrade -> Version Restore UI -> Passcode Share Links (HTML & Quiz) -> Downgrade", async ({
  page,
  request,
  browser,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const ts = Date.now();
  const email = `stage4-e2e-${ts}@example.com`;

  // 1. Sign up as a fresh Free user
  await page.goto("/");
  await page.locator("#auth-tab-signup").click();
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-submit").click();
  await page.locator("#auth-password").fill("stage4-secret-pass-123");
  await page.locator("#auth-name").fill("Stage4 Student");
  await page.locator("#auth-submit").click();
  await page.locator('[data-testid="onboarding-next-btn"]').click();
  await page.locator('[data-testid="onboarding-skip-btn"]').click();
  await expect(page.locator("#account-menu-trigger")).toContainText(
    "Stage4 Student",
  );

  // Grab active workspace ID from session
  const sessionInfo = (await page.evaluate(async () => {
    const r = await fetch("/v1/session");
    return r.json();
  })) as { activeWorkspace: { id: string; planTier: string } };
  expect(sessionInfo.activeWorkspace.planTier).toBe("free");
  const workspaceId = sessionInfo.activeWorkspace.id;

  // 2. Open Account Menu -> Upgrade plan (opens Plan & billing settings)
  await page.locator("#account-menu-trigger").click();
  await expect(page.locator("#account-billing-btn")).toHaveText(
    "Upgrade plan",
  );
  await page.locator("#account-billing-btn").click();
  await expect(page.locator("#settings-page")).toBeVisible();
  await expect(page.locator("#billing-panel")).toBeVisible();
  await expect(page.locator('[data-testid="billing-current-tier"]')).toHaveText(
    "free",
  );
  await expect(
    page.locator('[data-testid="billing-usage-meters"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="plan-option-bloom_annual"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="plan-option-bloom_monthly"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="plan-option-bloom_semester_pass"]'),
  ).toBeVisible();
  await page.locator("#settings-back-btn").click();

  // 2b. Collapse sidebar -> hover left edge peek sidebar -> open account menu by clicking name!
  await page.locator("#toggle-sidebar").click();
  await expect(page.locator("#sidebar-peek-zone")).toBeVisible();
  await page.locator("#sidebar-peek-zone").hover();
  await expect(page.locator("#sidebar-peek")).toHaveAttribute(
    "data-open",
    "true",
  );
  await page.locator('#sidebar-peek button[aria-label="Account menu"]').click();
  await expect(
    page.locator(
      'div[role="menu"][aria-label="Account options"][data-open="true"]',
    ),
  ).toBeVisible();
  await page
    .locator(
      'div[role="menu"][aria-label="Account options"][data-open="true"] button[role="menuitem"]',
      { hasText: "Plan & billing" },
    )
    .click();
  await expect(page.locator("#settings-page")).toBeVisible();
  await expect(page.locator("#billing-panel")).toBeVisible();
  await page.locator("#toggle-sidebar").click();
  await page.locator("#settings-back-btn").click();

  // 3. Free user sees real Study Growth & Mistake Bank dashboard (not a dead-end wall!) with Free sample banner
  await page.locator("#nav-study-insights").click();
  await expect(
    page.locator('[data-testid="study-insights-free-banner"]'),
  ).toBeVisible();
  await expect(page.locator('[data-testid="growth-attempt-count"]')).toHaveText(
    "0",
  );
  await expect(page.locator('[data-testid="mistake-bank-count"]')).toHaveText(
    "0",
  );

  // 4. Create an HTML document (v1 + v2) and a Quiz via API in the same browser session
  const createdHtml = (await page.evaluate(async () => {
    const createRes = await fetch("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Stage 4 Notes",
        filename: "stage4-notes.html",
        html: "<!doctype html><html><body><h1>Notes Version ONE</h1></body></html>",
        changeSummary: "Initial v1",
      }),
    });
    const doc = await createRes.json();
    const putRes = await fetch(`/v1/documents/${doc.id}/content`, {
      method: "PUT",
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "If-Match": `"${doc.version}"`,
        "X-Change-Summary": "Updated to v2",
      },
      body: "<!doctype html><html><body><h1>Notes Version TWO</h1></body></html>",
    });
    return putRes.json();
  })) as { id: string; version: number; viewUrl: string };
  expect(createdHtml.version).toBe(2);

  const createdQuiz = (await page.evaluate(async (quiz) => {
    const r = await fetch("/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quiz }),
    });
    return (await r.json()).document;
  }, sampleQuizJson)) as { id: string; version: number };

  // 5. Verify Free user sees locked Version History Restore & locked Passcode Share UI
  await page.goto(`/documents/${createdHtml.id}`);
  await expect(page.locator("#title")).toHaveText("Stage 4 Notes");

  await page.locator("#more-actions").click();
  await page.locator("#version-history").click();
  await expect(
    page.locator('[data-testid="version-restore-upgrade-banner"]'),
  ).toBeVisible();
  await expect(page.locator('[data-testid="restore-locked-v1"]')).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator("#more-actions").click();
  await page.locator("#share-access").click();
  await expect(
    page.locator('[data-testid="share-passcode-upgrade-gate"]'),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // 6. Verify Action-Based Free "Taste" on Quiz:
  //    - Exam Mode is unlimited on both Free and Paid tiers (no lock or free-run cap)
  //    - 2 free PDF exports with subtle "Made with Bonsai" print footer -> 3rd prompts Bloom
  //    - Real weak-topic breakdown + missed-question count + 1 free Retry Missed drill -> 2nd prompts Bloom
  await page.goto(`/documents/${createdQuiz.id}`);
  await expect(
    page.locator('[data-testid="exam-mode-free-badge"]'),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-testid="exam-mode-bloom-badge"]'),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-testid="pdf-export-free-badge"]'),
  ).toHaveCount(0);
  await expect(page.locator("#print-pdf-btn")).toHaveAttribute(
    "title",
    /2 free left/,
  );

  // Verify Free print view includes subtle "Made with Bonsai" footer
  await page.emulateMedia({ media: "print" });
  await expect(
    page.locator('[data-testid="print-bonsai-footer"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="print-bonsai-footer"]'),
  ).toContainText("Made with Bonsai");
  await page.emulateMedia({ media: "screen" });

  // Stub window.print so Playwright doesn't hang on native print dialog; test 2 free PDF exports -> 3rd opens upgrade modal
  await page.evaluate(() => {
    let calls = 0;
    (window as unknown as { __printCalls?: number }).__printCalls = 0;
    window.print = () => {
      calls += 1;
      (window as unknown as { __printCalls?: number }).__printCalls = calls;
    };
  });
  await page.locator("#print-pdf-btn").click();
  await expect(page.locator("#print-pdf-btn")).toHaveAttribute(
    "title",
    /1 free left/,
  );
  await page.locator("#print-pdf-btn").click();
  await expect(
    page.locator('[data-testid="pdf-export-bloom-badge"]'),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { __printCalls?: number }).__printCalls,
    ),
  ).toBe(2);
  // 3rd PDF export click opens Plan & Billing page!
  await page.locator("#print-pdf-btn").click();
  await expect(page.locator("#billing-panel")).toBeVisible();
  await page.locator("#settings-back-btn").click();

  // Exam Mode Run #1 (answer wrong on purpose to accumulate real Mistake Bank & weak-topic data!)
  await page.locator('[data-testid="mode-exam"]').click();
  await page.locator("#start-quiz-btn").click();
  await expect(page).toHaveURL(/\/documents\/[^/]+\/attempts\/att_[0-9a-f]+$/);
  await page.locator('[data-testid="q-q1-opt-b"]').click();
  await page.locator("#submit-quiz-btn").click();
  await expect(
    page.locator('[data-testid="quiz-results-summary"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="exam-results-free-nudge"]'),
  ).toHaveCount(0);

  // Retake -> Exam Mode Run #2 succeeds with no lock or cap
  await page.getByRole("button", { name: "Retake" }).click();
  await expect(
    page.locator('[data-testid="exam-mode-free-badge"]'),
  ).toHaveCount(0);
  await page.locator('[data-testid="mode-exam"]').click();
  await page.locator("#start-quiz-btn").click();
  await page.locator('[data-testid="q-q1-opt-b"]').click();
  await page.locator("#submit-quiz-btn").click();
  await expect(
    page.locator('[data-testid="quiz-results-summary"]'),
  ).toBeVisible();

  // Retake -> Exam Mode remains unlocked (unlimited on Free)
  await page.getByRole("button", { name: "Retake" }).click();
  await expect(
    page.locator('[data-testid="exam-mode-bloom-badge"]'),
  ).toHaveCount(0);

  // 6b. Open Study Insights on Free -> sees real accumulated weak topic (Mechanics) & 1 mistake, runs 1 free Retry Missed drill -> 2nd locks to Bloom!
  await page.locator("#toggle-sidebar").click();
  await page.locator("#nav-study-insights").click();
  await expect(page.locator('[data-testid="growth-attempt-count"]')).toHaveText(
    "2",
  );
  await expect(page.locator('[data-testid="mistake-bank-count"]')).toHaveText(
    "1",
  );
  await expect(page.locator("#study-insights")).toContainText("Mechanics");
  await expect(
    page.locator('[data-testid="subject-horizontal-strip"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="topic-segment-Mechanics"]'),
  ).toBeVisible();
  await expect(page.locator('[data-testid="mistake-q1"]')).toBeVisible();
  await expect(page.locator('[data-testid="mistake-picked-q1"]')).toBeVisible();
  await expect(
    page.locator('[data-testid="mistake-correct-q1"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="retry-drill-free-badge"]'),
  ).toHaveText("1 free");

  await page.locator("#retry-missed-btn").click();
  await expect(page.locator("#quiz-player")).toBeVisible();
  await expect(page.locator("#quiz-player")).toContainText("Retry Drill:");

  // Back to /study -> Retry Missed button is now locked to Bloom and clicking it opens Billing!
  await page.locator("#nav-study-insights").click();
  await expect(
    page.locator('[data-testid="retry-drill-bloom-badge"]'),
  ).toBeVisible();
  await page.locator("#retry-missed-btn").click();
  await expect(page.locator("#billing-panel")).toBeVisible();
  await page.locator("#settings-back-btn").click();

  // Navigate back to the original quiz before upgrading to Bloom
  await page.goto(`/documents/${createdQuiz.id}`);

  // 7. Upgrade workspace to BLOOM via signed Stripe checkout.session.completed webhook!
  const upgradePayload = JSON.stringify({
    id: `evt_stage4_e2e_upgrade_${ts}`,
    type: "checkout.session.completed",
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        mode: "subscription",
        payment_status: "paid",
        customer: `cus_s4_e2e_${ts}`,
        subscription: `sub_s4_e2e_${ts}`,
        client_reference_id: workspaceId,
        metadata: {
          workspace_id: workspaceId,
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

  // Reload to hydrate Bloom entitlements
  await page.reload();
  await expect(page.locator("#quiz-player")).toBeVisible();
  await expect(
    page.locator('[data-testid="exam-mode-bloom-badge"]'),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-testid="exam-mode-free-badge"]'),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-testid="pdf-export-bloom-badge"]'),
  ).toHaveCount(0);
  await expect(page.locator('[data-testid="print-bonsai-footer"]')).toHaveCount(
    0,
  );

  // Bloom members do not see "Upgrade plan" in the account menu; Billing is still in Settings
  await page.locator("#account-menu-trigger").click();
  await expect(page.locator("#account-billing-btn")).toHaveCount(0);
  await page.locator('#account-menu [aria-label="Settings"]').click();
  await page.locator("#settings-nav-billing").click();
  await expect(page.locator('[data-testid="billing-current-tier"]')).toHaveText(
    "Bloom plan",
  );
  await page.locator("#settings-back-btn").click();

  // Study Growth & Mistake Bank has unlimited Retry Drills and no Free sample banner on Bloom!
  await page.locator("#nav-study-insights").click();
  await expect(
    page.locator('[data-testid="study-insights-free-banner"]'),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-testid="retry-drill-bloom-badge"]'),
  ).toHaveCount(0);
  await expect(page.locator('[data-testid="growth-attempt-count"]')).toHaveText(
    "2",
  );

  // 8. Bloom Version History Restore UI: restore v1 -> becomes v3!
  await page.goto(`/documents/${createdHtml.id}`);
  await expect(page.locator("#meta")).toContainText("v2");
  await page.locator("#more-actions").click();
  await page.locator("#version-history").click();
  await expect(
    page.locator('[data-testid="restore-version-v1"]'),
  ).toBeVisible();
  await page.locator('[data-testid="restore-version-v1"]').click();
  await expect(page.locator("#meta")).toContainText("v3");

  // Verify downloaded content is back to v1!
  const restoredText = await page.evaluate(async (id) => {
    const r = await fetch(`/v1/documents/${id}/content`);
    return r.text();
  }, createdHtml.id);
  expect(restoredText).toContain("Notes Version ONE");

  // 9. Bloom Share & Passcode UI on HTML document -> test incognito unlock flow!
  await page.locator("#more-actions").click();
  await page.locator("#share-access").click();
  await page.locator('[data-testid="share-visibility-unlisted"]').click();
  await page.locator("#share-passcode-input").fill("bonsai-e2e");
  await page.locator("#save-share-settings").click();
  await expect(page.locator("#share-settings-dialog")).toBeHidden();

  // Fresh incognito context visits /d/:id on content origin (8788)
  const anonContext = await browser.newContext();
  const anonPage = await anonContext.newPage();
  const gateResp = await anonPage.goto(createdHtml.viewUrl);
  expect(gateResp?.status()).toBe(401);
  await expect(anonPage.locator("body")).toContainText("Passcode protected");
  await expect(anonPage.locator("body")).not.toContainText("Notes Version ONE");

  // Wrong passcode shows alert
  await anonPage.locator("#passcode").fill("wrong-pass");
  await anonPage.locator('button[type="submit"]').click();
  await expect(anonPage.locator('[role="alert"]')).toContainText(
    "Incorrect passcode",
  );

  // Right passcode unlocks & renders full HTML document!
  await anonPage.locator("#passcode").fill("bonsai-e2e");
  await anonPage.locator('button[type="submit"]').click();
  await expect(anonPage.locator("h1")).toHaveText("Notes Version ONE");

  // 10. Bloom Share & Passcode UI on Quiz -> test incognito React passcode unlock!
  await page.goto(`/documents/${createdQuiz.id}`);
  await page.locator("#more-actions").click();
  await page.locator("#share-access").click();
  await page.locator('[data-testid="share-visibility-unlisted"]').click();
  await page.locator("#share-passcode-input").fill("quiz-e2e");
  await page.locator("#save-share-settings").click();
  await expect(page.locator("#share-settings-dialog")).toBeHidden();

  await anonPage.goto(new URL(`/q/${createdQuiz.id}`, page.url()).toString());
  await expect(anonPage.locator("#public-quiz-passcode-form")).toBeVisible();
  await anonPage.locator("#public-quiz-passcode-input").fill("bad-guess");
  await anonPage.locator("#public-quiz-unlock-submit").click();
  await expect(anonPage.locator('[role="alert"]')).toContainText(
    "Incorrect passcode",
  );
  await anonPage.locator("#public-quiz-passcode-input").fill("quiz-e2e");
  await anonPage.locator("#public-quiz-unlock-submit").click();
  await expect(anonPage.locator("#quiz-player")).toBeVisible();
  await expect(anonPage.locator("#quiz-player")).toContainText(
    "Stage 4 Passcode Quiz",
  );
  await anonContext.close();

  // 11. Downgrade back to Free via signed customer.subscription.deleted webhook -> re-locks Bloom features!
  const deletePayload = JSON.stringify({
    id: `evt_stage4_e2e_delete_${ts}`,
    type: "customer.subscription.deleted",
    created: Math.floor(Date.now() / 1000) + 10,
    data: {
      object: {
        id: `sub_s4_e2e_${ts}`,
        customer: `cus_s4_e2e_${ts}`,
        metadata: { workspace_id: workspaceId },
      },
    },
  });
  const delRes = await request.post("/v1/billing/webhooks/stripe", {
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature": signDevStripeWebhook(deletePayload),
    },
    data: deletePayload,
  });
  expect(delRes.status()).toBe(200);

  await page.goto("/study");
  await expect(
    page.locator('[data-testid="study-insights-free-banner"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="retry-drill-bloom-badge"]'),
  ).toBeVisible();
  // Real accumulated study data remains visible after downgrade!
  await expect(page.locator('[data-testid="mistake-bank-count"]')).toHaveText(
    "1",
  );

  expect(pageErrors).toEqual([]);
});
