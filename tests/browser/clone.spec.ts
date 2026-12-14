import { test, expect } from "@playwright/test";

const sharedQuizJson = {
  schemaVersion: 1,
  kind: "quiz",
  title: "Shared Calculus Drill",
  subject: "Calculus",
  tags: ["derivatives"],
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
      prompt: "What is the derivative of $x^2$?",
      points: 1,
      topic: "Derivatives",
      options: [
        { id: "a", text: "$2x$" },
        { id: "b", text: "$x$" },
      ],
      solution: {
        optionId: "a",
        explanation: "By the power rule, $\\frac{d}{dx} x^2 = 2x$.",
      },
    },
  ],
};

test("Clone to my Space E2E: unauthenticated student signs up from shared quiz, creates Space inline, clones quiz & shared HTML guide", async ({
  page,
  browser,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const ts = Date.now();
  const authorEmail = `clone-author-${ts}@example.com`;
  const studentEmail = `clone-student-${ts}@example.com`;

  // 1. Author signs up and creates an unlisted quiz + unlisted HTML guide
  await page.goto("/");
  await page.locator("#auth-tab-signup").click();
  await page.locator("#auth-email").fill(authorEmail);
  await page.locator("#auth-submit").click();
  await page.locator("#auth-password").fill("author-secret-pass-123");
  await page.locator("#auth-name").fill("Author Teacher");
  await page.locator("#auth-submit").click();
  await page.locator('[data-testid="onboarding-next-btn"]').click();
  await page.locator('[data-testid="onboarding-skip-btn"]').click();
  await expect(page.locator("#account-menu-trigger")).toContainText(
    "Author Teacher",
  );

  const createdQuiz = (await page.evaluate(async (quiz) => {
    const r = await fetch("/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quiz, visibility: "unlisted" }),
    });
    const body = (await r.json()) as { document: { id: string } };
    return body.document;
  }, sharedQuizJson)) as { id: string };

  const createdHtml = (await page.evaluate(async () => {
    const r = await fetch("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Derivative Rules Sheet",
        filename: "derivatives.html",
        html: "<!doctype html><html><body><h1>Power Rule Cheat Sheet</h1></body></html>",
        subject: "Calculus",
        visibility: "unlisted",
      }),
    });
    return (await r.json()) as { id: string };
  })) as { id: string };

  // 2. Fresh student opens /q/<quizId> without signing in
  const studentContext = await browser.newContext();
  const studentPage = await studentContext.newPage();
  const studentErrors: string[] = [];
  studentPage.on("pageerror", (err) => studentErrors.push(err.message));

  try {
    await studentPage.goto(new URL(`/q/${createdQuiz.id}`, page.url()).toString());
    await expect(studentPage.getByText("Shared Calculus Drill").first()).toBeVisible();

    // Click "Clone to my Space" -> redirects to /login?next=...
    await studentPage.locator('[data-testid="clone-to-space-button"]').click();
    await expect(studentPage).toHaveURL(/\/login\?next=/);

    // Student signs up -> returns automatically to /q/<quizId> with Clone dialog open!
    await studentPage.locator("#auth-tab-signup").click();
    await studentPage.locator("#auth-email").fill(studentEmail);
    await studentPage.locator("#auth-submit").click();
    await studentPage.locator("#auth-password").fill("student-secret-pass-123");
    await studentPage.locator("#auth-name").fill("New Student");
    await studentPage.locator("#auth-submit").click();

    await expect(studentPage.locator("#clone-to-space-dialog")).toBeVisible({
      timeout: 15_000,
    });

    // Create a new Space inline inside the clone dialog
    await studentPage.locator('[data-testid="clone-new-space-toggle"]').click();
    await studentPage.locator("#clone-new-space-input").fill("Calculus 101");
    await studentPage.locator('[data-testid="clone-new-space-create"]').click();
    await expect(
      studentPage.getByRole("radio", { name: "Calculus 101" }),
    ).toBeVisible();

    // Confirm clone -> navigates to /documents/<clonedId> in student's own Library
    await studentPage.locator("#confirm-clone-to-space").click();
    await expect(studentPage).toHaveURL(/\/documents\/[0-9a-f-]{36}$/, {
      timeout: 15_000,
    });
    expect(studentPage.url()).not.toContain(createdQuiz.id);
    await expect(studentPage.getByText("Shared Calculus Drill").first()).toBeVisible();

    // 3. Now student opens the shared HTML page at /s/<htmlId> and clones it into Calculus 101
    await studentPage.goto(new URL(`/s/${createdHtml.id}`, page.url()).toString());
    await expect(studentPage.getByText("Derivative Rules Sheet").first()).toBeVisible();
    await studentPage.locator('[data-testid="clone-to-space-button"]').click();
    await expect(studentPage.locator("#clone-to-space-dialog")).toBeVisible();
    await studentPage.getByRole("radio", { name: "Calculus 101" }).click();
    await studentPage.locator("#confirm-clone-to-space").click();

    await expect(studentPage).toHaveURL(/\/documents\/[0-9a-f-]{36}$/, {
      timeout: 15_000,
    });
    expect(studentPage.url()).not.toContain(createdHtml.id);
    await expect(studentPage.getByText("Derivative Rules Sheet").first()).toBeVisible();

    expect(studentErrors).toEqual([]);
  } finally {
    await studentContext.close();
  }

  expect(pageErrors).toEqual([]);
});
