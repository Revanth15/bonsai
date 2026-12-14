import { test, expect, type Page } from "@playwright/test";

let userCounter = 0;

async function signUpFreshUser(page: Page) {
  const email = `folder-showcase-${Date.now()}-${++userCounter}@example.com`;
  const res = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: `Showcase User ${userCounter}`,
      email,
      password: "showcase-password-12345",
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

test.describe("Home Folder Showcase on /", () => {
  test("empty workspace state transitions immediately after creating a Space", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);
    await signUpFreshUser(page);

    await page.goto("/");

    const showcase = page.getByTestId("home-folders-showcase");
    await expect(showcase).toBeVisible();

    const emptyState = page.getByTestId("folder-empty-state");
    await expect(emptyState).toBeVisible();
    await expect(
      emptyState.getByTestId("empty-bonsai-illustration"),
    ).toBeVisible();

    await emptyState.getByTestId("home-empty-new-btn").click();
    await page.getByTestId("home-empty-new-menu-new-space").click();

    const dialog = page.locator("#create-space-dialog");
    await expect(dialog).toBeVisible();

    await dialog.locator("#create-space-name").fill("Physics");
    await dialog.getByRole("button", { name: "Choose space icon" }).click();
    await dialog.getByRole("button", { name: "Select ⚛️" }).click();
    await dialog.locator("#create-space-submit").click();

    await expect(dialog).toBeHidden();
    await expect(emptyState).toBeHidden();

    const createdCard = showcase.locator('[data-testid^="folder-card-"]');
    await expect(createdCard).toHaveCount(1);
    await expect(createdCard).toContainText("Physics");
    await expect(createdCard).not.toContainText("Empty");
    await expect(
      createdCard.locator('[data-testid^="folder-cobwebs-"]'),
    ).toBeVisible();
    await expect(createdCard).not.toHaveAttribute(
      "data-testid",
      /__optimistic_space_/,
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("populated folders, miniature HTML & Quiz previews, hover lift, space selection, and document navigation", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);
    await signUpFreshUser(page);

    // Folder A: empty Biology Lab
    const bioRes = await page.request.post("/v1/folders", {
      data: { name: "Biology Lab", icon: "🧬" },
    });
    expect(bioRes.status()).toBe(201);
    const biologyFolder = (await bioRes.json()) as { id: string; name: string };

    // Folder B: Physics Notes with 1 HTML document and 1 Quiz document
    const physRes = await page.request.post("/v1/folders", {
      data: { name: "Physics Notes", icon: "⚛️" },
    });
    expect(physRes.status()).toBe(201);
    const physicsFolder = (await physRes.json()) as {
      id: string;
      name: string;
    };

    const htmlHeading = "Wave Optics Summary";
    const sampleHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body {
        margin: 0;
        padding: 32px;
        background: rgb(254, 243, 199);
        color: #111827;
        font-family: system-ui, sans-serif;
      }
    </style>
  </head>
  <body>
    <h1>${htmlHeading}</h1>
    <p>Interference and diffraction fringes.</p>
  </body>
</html>`;

    const htmlDocRes = await page.request.post("/v1/documents", {
      data: {
        title: "Wave Optics Sheet",
        filename: "wave-optics.html",
        folderId: physicsFolder.id,
        html: sampleHtml,
      },
    });
    expect(htmlDocRes.status()).toBe(201);
    const htmlDoc = (await htmlDocRes.json()) as { id: string; title: string };

    const quizPayload = {
      schemaVersion: 1,
      kind: "quiz",
      title: "Kinematics Drill",
      subject: "Physics",
      tags: ["kinematics"],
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
          prompt: "What is the SI unit of velocity?",
          points: 1,
          options: [
            { id: "a", text: "m/s" },
            { id: "b", text: "m/s^2" },
          ],
          solution: { optionId: "a" },
        },
        {
          id: "q2",
          type: "true_false",
          prompt: "Acceleration is the time derivative of velocity.",
          points: 1,
          solution: { answer: "true" },
        },
      ],
    };

    const quizRes = await page.request.post("/v1/quizzes", {
      data: {
        folderId: physicsFolder.id,
        quiz: quizPayload,
      },
    });
    expect(quizRes.status()).toBe(201);
    const createdQuiz = (await quizRes.json()) as {
      document: { id: string; title: string };
    };
    const quizDoc = createdQuiz.document;

    await page.goto("/");

    const showcase = page.getByTestId("home-folders-showcase");
    await expect(showcase).toBeVisible();

    const biologyCard = page.getByTestId(`folder-card-${biologyFolder.id}`);
    const physicsCard = page.getByTestId(`folder-card-${physicsFolder.id}`);

    await expect(biologyCard).toBeVisible();
    await expect(physicsCard).toBeVisible();

    // Biology Lab: Empty with 0 sheets (no "Empty" label), renders interior cobwebs
    await expect(biologyCard).toContainText("Biology Lab");
    await expect(biologyCard).not.toContainText("Empty");
    await expect(
      biologyCard.locator('[data-testid^="folder-sheet-"]'),
    ).toHaveCount(0);
    await expect(
      biologyCard.getByTestId(`folder-cobwebs-${biologyFolder.id}`),
    ).toBeVisible();

    // Physics Notes: "2 files" with both HTML and Quiz sheets, no cobwebs
    await expect(physicsCard).toContainText("Physics Notes");
    await expect(physicsCard).toContainText("2 files");
    await expect(
      physicsCard.getByTestId(`folder-cobwebs-${physicsFolder.id}`),
    ).toHaveCount(0);

    const htmlSheet = physicsCard.getByTestId(`folder-sheet-${htmlDoc.id}`);
    const quizSheet = physicsCard.getByTestId(`folder-sheet-${quizDoc.id}`);
    await expect(htmlSheet).toBeVisible();
    await expect(quizSheet).toBeVisible();

    // HTML miniature preview renders sandboxed iframe and loads the HTML heading
    const htmlIframe = htmlSheet.locator("iframe");
    await expect(htmlIframe).toHaveAttribute(
      "sandbox",
      "allow-scripts allow-same-origin",
    );
    await expect(htmlIframe).toHaveAttribute(
      "src",
      new RegExp(`/d/${htmlDoc.id}\\?vt=`),
    );

    const htmlFrame = htmlSheet.frameLocator("iframe");
    await expect(
      htmlFrame.getByRole("heading", { name: htmlHeading }),
    ).toBeVisible();
    await expect(htmlFrame.locator("body")).toHaveCSS(
      "background-color",
      "rgb(254, 243, 199)",
    );

    // Quiz miniature preview shows Quiz badge, title, and question count
    await expect(quizSheet).toContainText("Quiz");
    await expect(quizSheet).toContainText("Kinematics Drill");
    await expect(quizSheet).toContainText("2 questions");

    // Hover lift animation moves sheet upward by > 8px
    await page.mouse.move(0, 0);
    const beforeBox = await quizSheet.boundingBox();
    expect(beforeBox).not.toBeNull();

    await physicsCard.locator(".folder-front-flap").hover();
    await expect
      .poll(async () => {
        const box = await quizSheet.boundingBox();
        return box?.y ?? Infinity;
      })
      .toBeLessThan(beforeBox!.y - 8);

    // Clicking Biology Lab folder flap selects that Space in the sidebar
    await biologyCard
      .getByRole("button", { name: "Open Biology Lab space" })
      .click();
    await expect(page.getByTestId("active-space-name")).toHaveText(
      "Biology Lab",
    );

    // Clicking the HTML sheet navigates directly to /documents/{htmlDocId} and opens it
    await htmlSheet.click({ position: { x: 54, y: 20 } });
    await expect(page).toHaveURL(new RegExp(`/documents/${htmlDoc.id}$`));
    await expect(page.locator("#title")).toHaveText(htmlDoc.title);
    await expect(
      page.frameLocator("#preview").getByRole("heading", { name: htmlHeading }),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("renders distinct cobweb variants across multiple empty folders", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);
    await signUpFreshUser(page);

    const folders: Array<{ id: string }> = [];
    for (const space of [
      { name: "Empty A", icon: "🧬" },
      { name: "Empty B", icon: "🧪" },
      { name: "Empty C", icon: "📐" },
    ]) {
      const res = await page.request.post("/v1/folders", { data: space });
      expect(res.status()).toBe(201);
      folders.push((await res.json()) as { id: string });
    }

    await page.goto("/");

    const variants: Array<string | null> = [];
    for (const folder of folders) {
      const cobwebs = page.getByTestId(`folder-cobwebs-${folder.id}`);
      await expect(cobwebs).toBeVisible();
      variants.push(await cobwebs.getAttribute("data-cobweb-variant"));
    }

    expect(new Set(variants).size).toBe(3);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
