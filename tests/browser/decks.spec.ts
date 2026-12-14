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
  const settingsRes = await page.request.patch("/v1/account/settings", {
    data: { onboardingCompletedAt: new Date().toISOString() },
  });
  expect(settingsRes.status()).toBe(200);
  return { email };
}

test.describe("Native Flashcard Decks Player", () => {
  test("studies a deck with keyboard flip, hint reveal, Again/Good/Easy ratings, and inline card creation", async ({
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
    await expect(page.getByText("2 cards")).toBeVisible();
    await expect(page.getByText("Card 1 of 2")).toBeVisible();
    await expect(page.getByText("What is the derivative of")).toBeVisible();

    // Toggle hint with H key
    await page.keyboard.press("h");
    await expect(page.getByText("Positive cosine!")).toBeVisible();

    // Flip card with Space key
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: /Again/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Good/ })).toBeVisible();

    // Rate Good with key "2"
    await page.keyboard.press("2");
    await expect(page.getByText("Card 2 of 2")).toBeVisible();

    // Flip second card by clicking "Reveal answer" and rate Easy with key "3"
    await page.getByRole("button", { name: "Reveal answer" }).click();
    await page.keyboard.press("3");

    // Session complete screen appears
    await expect(page.getByText("Session complete!")).toBeVisible();
    await expect(page.getByText("You reviewed 2 cards in this session.")).toBeVisible();

    // Switch to Edit view and add a new flashcard
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByRole("button", { name: "Add Card" }).click();
    await page.getByLabel(/Front/).fill("What is the derivative of $e^x$?");
    await page.getByLabel(/Back/).fill("$e^x$");
    await page.getByRole("button", { name: "Save Card" }).click();

    await expect(page.getByText("3 cards")).toBeVisible();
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
    await page.keyboard.press("2");
    await expect(page.getByText("Card 2 of 2")).toBeVisible();

    await page.keyboard.press("Space");
    await page.keyboard.press("3");
    await expect(page.getByText("Daily review complete!")).toBeVisible();
    await expect(page.getByText("You reviewed 2 cards across your decks.")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("supports animated card stack and swipe left (Again) / swipe right (Easy)", async ({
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
          title: "Swipe Stack — Algorithms",
          subject: "CS",
          cards: [
            { id: "c1", front: "Time complexity of binary search?", back: "$O(\\log n)$" },
            { id: "c2", front: "Time complexity of hash lookup?", back: "$O(1)$ average" },
            { id: "c3", front: "Time complexity of merge sort?", back: "$O(n \\log n)$" },
          ],
        },
      },
    });
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as { document: { id: string } };

    await page.goto(`/documents/${created.document.id}`);

    // Stack layers should reflect upcoming cards (2 upcoming cards => layers 0 and 1)
    await expect(page.getByTestId("flashcard-stack-layer-0")).toBeVisible();
    await expect(page.getByTestId("flashcard-stack-layer-1")).toBeVisible();
    await expect(page.getByText("Card 1 of 3")).toBeVisible();

    // Clicking the card focuses it; pressing Space immediately after should still flip it (not double-toggle)
    // and the stack's vertical position must not shift when bottom controls change on flip.
    const cardButton = page.locator(".flashcard-inner");
    const shell = page.getByTestId("flashcard-drag-shell");
    await page.waitForTimeout(400);
    const yBeforeFlip = (await shell.boundingBox())!.y;
    await cardButton.click();
    await expect(cardButton).toHaveAttribute("data-flipped", "true");
    await expect(page.getByRole("button", { name: /Easy/ })).toBeVisible();
    const yAfterFlip = (await shell.boundingBox())!.y;
    expect(Math.abs(yAfterFlip - yBeforeFlip)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Space");
    await expect(cardButton).toHaveAttribute("data-flipped", "false");

    // Flip card 1 and swipe right => Easy
    await page.keyboard.press("Space");
    await expect(cardButton).toHaveAttribute("data-flipped", "true");
    await expect(page.getByRole("button", { name: /Easy/ })).toBeVisible();
    const box1 = await shell.boundingBox();
    expect(box1).not.toBeNull();
    await page.mouse.move(box1!.x + box1!.width / 2, box1!.y + box1!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box1!.x + box1!.width / 2 + 170, box1!.y + box1!.height / 2, {
      steps: 10,
    });
    await page.mouse.up();

    // Advances to card 2
    await expect(page.getByText("Card 2 of 3")).toBeVisible();
    await expect(page.getByText("Time complexity of hash lookup?")).toBeVisible();

    // Flip card 2 and swipe left => Again (re-queues card 2 so total becomes 4)
    await page.keyboard.press("Space");
    const box2 = await shell.boundingBox();
    expect(box2).not.toBeNull();
    await page.mouse.move(box2!.x + box2!.width / 2, box2!.y + box2!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box2!.x + box2!.width / 2 - 170, box2!.y + box2!.height / 2, {
      steps: 10,
    });
    await page.mouse.up();

    // Advances to card 3 of 4 (card 2 was re-queued by Again)
    await expect(page.getByText("Card 3 of 4")).toBeVisible();
    await expect(page.getByText("Time complexity of merge sort?")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
