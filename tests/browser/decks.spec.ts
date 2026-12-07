import { test, expect, type Page } from "@playwright/test";

let userCounter = 0;

async function signUpFreshUser(page: Page) {
  const email = `deck-e2e-${Date.now()}-${++userCounter}@example.com`;
  const res = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: `Deck Student ${userCounter}`,
      email,
      password: "deck-password-12345",
    },
  });
  expect(res.status()).toBe(200);
  return { email };
}

test.describe("Native Flashcard Decks Player", () => {
  test("studies a deck with keyboard flip, hint reveal, Again/Hard/Good/Easy ratings, and inline card creation", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);

    const createRes = await page.request.post("/v1/decks", {
      data: {
        deck: {
          schemaVersion: 1,
          kind: "deck",
          title: "Calculus — Core Derivatives",
          description: "Fast recall of essential differentiation rules.",
          subject: "Calculus",
          cards: [
            {
              id: "c1",
              topic: "Power & Chain",
              front: "What is the derivative of $\\sin(x)$?",
              back: "$\\cos(x)$",
              hint: "Positive cosine!",
            },
            {
              id: "c2",
              topic: "Exponentials",
              front: "What is the derivative of $\\ln(x)$?",
              back: "$\\frac{1}{x}$ for $x > 0$",
            },
          ],
        },
      },
    });
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as {
      document: { id: string };
    };

    await page.goto(`/documents/${created.document.id}`);

    // Verify deck header & first card
    await expect(page.getByText("FLASHCARDS")).toBeVisible();
    await expect(page.getByText("Card 1 of 2")).toBeVisible();
    await expect(page.getByText("What is the derivative of")).toBeVisible();

    // Toggle hint with H key
    await page.keyboard.press("h");
    await expect(page.getByText("Positive cosine!")).toBeVisible();

    // Flip card with Space key
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: /Again/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Good/ })).toBeVisible();

    // Rate Good with key "3"
    await page.keyboard.press("3");
    await expect(page.getByText("Card 2 of 2")).toBeVisible();

    // Flip second card by clicking "Show Answer" and rate Easy with key "4"
    await page.getByRole("button", { name: "Show Answer" }).click();
    await page.keyboard.press("4");

    // Session complete screen appears
    await expect(page.getByText("Session complete!")).toBeVisible();
    await expect(page.getByText("You reviewed 2 cards in this session.")).toBeVisible();

    // Switch to All Cards tab and add a new card inline
    await page.getByRole("tab", { name: /All Cards/ }).click();
    await page.getByRole("button", { name: "Add Card" }).click();
    await page.getByLabel(/Front/).fill("What is the derivative of $e^x$?");
    await page.getByLabel(/^Back$/).fill("$e^x$");
    await page.getByRole("button", { name: "Save Card" }).click();

    await expect(page.getByRole("tab", { name: "All Cards (3)" })).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("aggregates due cards across multiple decks via Home Review Due (N) into Daily Review", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);

    for (const [title, subject, front, back] of [
      ["Physics — Kinematics", "Physics", "Formula for velocity under constant acceleration?", "$v = u + at$"],
      ["Chemistry — Acids", "Chemistry", "What is the pH of a neutral solution at 25°C?", "7"],
    ]) {
      const res = await page.request.post("/v1/decks", {
        data: {
          deck: {
            schemaVersion: 1,
            kind: "deck",
            title,
            subject,
            cards: [{ id: "c1", front, back }],
          },
        },
      });
      expect(res.status()).toBe(201);
    }

    await page.goto("/");
    const reviewBtn = page.getByTestId("home-review-due-btn");
    await expect(reviewBtn).toBeVisible();
    await expect(reviewBtn).toContainText("Review Due (2)");

    await reviewBtn.click();
    await expect(page.getByTestId("due-review-session")).toBeVisible();
    await expect(page.getByText("DAILY REVIEW")).toBeVisible();
    await expect(page.getByText("Card 1 of 2")).toBeVisible();

    // Flip and rate both cards across the two decks
    await page.keyboard.press("Space");
    await page.keyboard.press("3");
    await expect(page.getByText("Card 2 of 2")).toBeVisible();

    await page.keyboard.press("Space");
    await page.keyboard.press("4");
    await expect(page.getByText("Daily review complete!")).toBeVisible();
    await expect(page.getByText("You reviewed 2 cards across your decks.")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
