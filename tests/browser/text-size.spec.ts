import { test, expect, type Page } from "@playwright/test";
import path from "node:path";

async function signUpFreshUser(page: Page) {
  const email = `text-size-e2e-${Date.now()}@example.com`;
  const res = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "Alex Rivera",
      email,
      password: "text-size-password-123",
    },
  });
  expect(res.status()).toBe(200);
  const settingsRes = await page.request.patch("/v1/account/settings", {
    data: { onboardingCompletedAt: new Date().toISOString() },
  });
  expect(settingsRes.status()).toBe(200);
}

test("Appearance settings & page menu text size controls persist and scale quizzes and flashcards", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 860 });
  const screenshotDir = process.env.SCREENSHOT_DIR;

  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await signUpFreshUser(page);

  // Create a sample flashcard deck
  const deckRes = await page.request.post("/v1/decks", {
    data: {
      deck: {
        schemaVersion: 1,
        kind: "deck",
        title: "Algorithms — Big-O Essentials",
        description: "Core time complexities for common data structures.",
        subject: "Computer Science",
        cards: [
          {
            id: "c1",
            topic: "Searching",
            front:
              "What is the worst-case time complexity of **binary search** on a sorted array of $n$ elements?",
            back: "$O(\\log n)$ — the search interval halves on every comparison.",
            hint: "Think about halving the search space each step.",
          },
          {
            id: "c2",
            topic: "Sorting",
            front: "What is the average time complexity of **Merge Sort**?",
            back: "$O(n \\log n)$ in best, average, and worst cases.",
          },
        ],
      },
    },
  });
  expect(deckRes.status()).toBe(201);
  const createdDeck = (await deckRes.json()) as { document: { id: string } };

  // Create a sample quiz
  const quizRes = await page.request.post("/v1/quizzes", {
    data: {
      quiz: {
        schemaVersion: 1,
        kind: "quiz",
        title: "Cell Biology Quick Check",
        description: "Practice questions on eukaryotic cell organelles.",
        subject: "Biology",
        items: [
          {
            id: "q1",
            type: "mcq_single",
            points: 2,
            topic: "Organelles",
            prompt:
              "Which organelle is responsible for producing most of a eukaryotic cell's ATP via oxidative phosphorylation?",
            options: [
              { id: "a", text: "Mitochondria" },
              { id: "b", text: "Golgi apparatus" },
              { id: "c", text: "Lysosome" },
              { id: "d", text: "Smooth endoplasmic reticulum" },
            ],
            solution: { optionId: "a" },
          },
        ],
      },
    },
  });
  expect(quizRes.status()).toBe(201);
  const createdQuiz = (await quizRes.json()) as { document: { id: string } };

  // 1. Open Settings -> Appearance
  await page.goto("/settings/appearance");
  await expect(page.locator("#appearance-panel")).toBeVisible();
  await expect(page.getByTestId("settings-text-size-value")).toHaveText("100%");

  // Select "Large" (115%) preset
  await page.getByTestId("text-size-preset-large").click();
  await expect(page.getByTestId("settings-text-size-value")).toHaveText("115%");
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "115");

  // Wait for debounced server persistence
  await page.waitForTimeout(450);

  if (screenshotDir) {
    await page.screenshot({
      path: path.join(screenshotDir, "settings-appearance.png"),
    });
  }

  // Reload to verify persistence from D1 / localStorage
  await page.reload();
  await expect(page.locator("#appearance-panel")).toBeVisible();
  await expect(page.getByTestId("settings-text-size-value")).toHaveText("115%");
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "115");

  // 2. Open Flashcard Deck and verify page settings (⋮) menu shows Text size
  await page.goto(`/documents/${createdDeck.document.id}`);
  await expect(page.getByTestId("flashcard-drag-shell")).toBeVisible();

  await page.locator("#more-actions").click();
  await expect(page.locator("#text-size-input")).toBeVisible();
  await expect(page.locator("#text-size-input")).toHaveValue("115");

  // Increase text size from page menu to 120% -> 125% -> 130%
  await page.locator("#text-size-increase").click();
  await page.locator("#text-size-increase").click();
  await page.locator("#text-size-increase").click();
  await expect(page.locator("#text-size-input")).toHaveValue("130");
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "130");

  if (screenshotDir) {
    await page.screenshot({
      path: path.join(screenshotDir, "flashcard-page-menu.png"),
    });
  }

  // 3. Open Quiz and verify Text size scales quiz & appears in page menu
  await page.goto(`/documents/${createdQuiz.document.id}`);
  await expect(page.locator("#quiz-player")).toBeVisible();
  await page.getByRole("button", { name: /Start Practice/i }).click();
  await expect(page.getByTestId("question-q1")).toBeVisible();

  if (screenshotDir) {
    await page.screenshot({
      path: path.join(screenshotDir, "quiz-large-text.png"),
    });
  }

  // Verify Reset from page menu returns to 100%
  await page.locator("#more-actions").click();
  await page.locator("#text-size-reset").click();
  await expect(page.locator("#text-size-input")).toHaveValue("100");
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "100");

  expect(pageErrors).toEqual([]);
});
