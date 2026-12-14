import { test, expect, type Page } from "@playwright/test";

let userCounter = 0;

async function signUpFreshUser(page: Page) {
  const email = `hashtags-e2e-${Date.now()}-${++userCounter}@example.com`;
  const res = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: `Hashtag Tester ${userCounter}`,
      email,
      password: "hashtag-e2e-password-12345",
    },
  });
  expect(res.status()).toBe(200);
  const settingsRes = await page.request.patch("/v1/account/settings", {
    data: { onboardingCompletedAt: new Date().toISOString() },
  });
  expect(settingsRes.status()).toBe(200);
  return { email };
}

function attachErrorListeners(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  return { consoleErrors, pageErrors };
}

test.describe("Reusable Hashtags & Centralized Search Repository", () => {
  test("displays hashtags in the main directory, navigates to /tags from anywhere, filters files, and edits tags", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);
    await signUpFreshUser(page);

    // Create a Space
    const spaceRes = await page.request.post("/v1/folders", {
      data: { name: "CS2030S", icon: "☕" },
    });
    expect(spaceRes.status()).toBe(201);
    const space = (await spaceRes.json()) as { id: string; name: string };

    // Create 3 documents across tags #CS2030S, #NUS, #Java
    const doc1Res = await page.request.post("/v1/documents", {
      data: {
        title: "Streams & Monads Guide",
        filename: "streams.html",
        html: "<!doctype html><html><body><h1>Java Streams</h1></body></html>",
        folderId: space.id,
        tags: ["CS2030S", "NUS", "Java"],
      },
    });
    expect(doc1Res.status()).toBe(201);
    const doc1 = (await doc1Res.json()) as { id: string; title: string };

    const quizRes = await page.request.post("/v1/quizzes", {
      data: {
        folderId: space.id,
        quiz: {
          schemaVersion: 1,
          kind: "quiz",
          title: "CS2030S Immutability Quiz",
          subject: "Computer Science",
          tags: ["CS2030S", "NUS"],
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
              prompt: "Why prefer immutable objects?",
              points: 1,
              options: [
                { id: "a", text: "No accidental aliasing mutations" },
                { id: "b", text: "They require more locks" },
              ],
              solution: { optionId: "a" },
            },
          ],
        },
      },
    });
    expect(quizRes.status()).toBe(201);
    const { document: quizDoc } = (await quizRes.json()) as {
      document: { id: string; title: string };
    };

    const doc3Res = await page.request.post("/v1/documents", {
      data: {
        title: "General NUS Handbook",
        filename: "handbook.html",
        html: "<!doctype html><html><body><h1>NUS Guide</h1></body></html>",
        tags: ["NUS"],
      },
    });
    expect(doc3Res.status()).toBe(201);
    const doc3 = (await doc3Res.json()) as { id: string; title: string };

    // 1. Main directory ("Your Spaces") exposes the Hashtags button
    await page.goto("/");
    const homeOpenHashtagsBtn = page.getByTestId("home-open-hashtags-btn");
    await expect(homeOpenHashtagsBtn).toBeVisible();

    // 2. Clicking Hashtags opens the centralized Hashtag Repository, then click #CS2030S
    await homeOpenHashtagsBtn.click();
    await expect(page).toHaveURL(/\/tags$/);
    const repo = page.getByTestId("hashtag-repository-page");
    await expect(repo).toBeVisible();

    const directory = page.getByTestId("hashtag-repo-directory");
    await expect(directory.getByTestId("hashtag-chip-CS2030S")).toBeVisible();
    await expect(directory.getByTestId("hashtag-chip-NUS")).toBeVisible();
    await expect(directory.getByTestId("hashtag-chip-Java")).toBeVisible();

    await directory.getByTestId("hashtag-chip-CS2030S").click();
    await expect(page).toHaveURL(/\/tags\?tag=CS2030S/);

    // Only the 2 CS2030S files should be shown (doc1 + quizDoc, NOT doc3)
    const results = page.getByTestId("hashtag-repo-results");
    await expect(
      results.getByTestId(`hashtag-file-card-${doc1.id}`),
    ).toBeVisible();
    await expect(
      results.getByTestId(`hashtag-file-card-${quizDoc.id}`),
    ).toBeVisible();
    await expect(
      results.getByTestId(`hashtag-file-card-${doc3.id}`),
    ).toHaveCount(0);

    // 3. Clicking #Java narrows to intersection (#CS2030S + #Java -> only doc1)
    await page
      .getByTestId("hashtag-repo-directory")
      .getByTestId("hashtag-chip-Java")
      .click();
    await expect(
      results.getByTestId(`hashtag-file-card-${doc1.id}`),
    ).toBeVisible();
    await expect(
      results.getByTestId(`hashtag-file-card-${quizDoc.id}`),
    ).toHaveCount(0);

    // 4. Open the quiz from Space Drive and click its #NUS hashtag to jump back to /tags?tag=NUS
    await page.goto(`/spaces/${space.id}`);
    const driveQuizCard = page.getByTestId(`drive-file-card-${quizDoc.id}`);
    await expect(driveQuizCard).toBeVisible();
    await expect(
      driveQuizCard.getByTestId("hashtag-chip-CS2030S"),
    ).toBeVisible();

    // Open the quiz itself and click #NUS from inside the QuizPlayer
    await driveQuizCard.getByRole("heading", { name: quizDoc.title }).click();
    await expect(page.locator("#quiz-player")).toBeVisible();
    await page.locator("#quiz-player").getByTestId("hashtag-chip-NUS").click();
    await expect(page).toHaveURL(/\/tags\?tag=NUS/);

    // All 3 files have #NUS
    await expect(
      results.getByTestId(`hashtag-file-card-${doc1.id}`),
    ).toBeVisible();
    await expect(
      results.getByTestId(`hashtag-file-card-${quizDoc.id}`),
    ).toBeVisible();
    await expect(
      results.getByTestId(`hashtag-file-card-${doc3.id}`),
    ).toBeVisible();

    // 5. Search inside the repository for "Handbook" narrows to doc3
    await page.getByTestId("hashtag-repo-search").fill("Handbook");
    await expect(
      results.getByTestId(`hashtag-file-card-${doc3.id}`),
    ).toBeVisible();
    await expect(
      results.getByTestId(`hashtag-file-card-${doc1.id}`),
    ).toHaveCount(0);

    // 6. Edit hashtags on doc3 via Rename / Document Details dialog to add #OOP
    await results
      .getByTestId(`hashtag-file-card-${doc3.id}`)
      .getByRole("heading", { name: doc3.title })
      .click();
    await page.locator("#rename").click();
    await expect(page.locator("#rename-dialog")).toBeVisible();
    await page.locator("#rename-tags").fill("#OOP");
    await page.locator("#rename-tags").press("Enter");
    await page.locator("#rename-dialog button[type='submit']").click();
    await expect(page.locator("#rename-dialog")).toBeHidden();

    // Hashtags must not appear in the document top bar; open the details popover to click #OOP
    await expect(page.getByTestId("document-header-hashtags")).toHaveCount(0);
    await page.locator("#meta").click();
    await expect(page.locator("#meta-popover")).toHaveAttribute(
      "data-open",
      "true",
    );
    await page
      .locator("#meta-popover")
      .getByTestId("hashtag-chip-OOP")
      .click();
    await expect(page).toHaveURL(/\/tags\?tag=OOP/);
    await expect(
      results.getByTestId(`hashtag-file-card-${doc3.id}`),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
