import { test, expect, type Page } from "@playwright/test";

let userCounter = 0;

async function signUpFreshUser(page: Page) {
  const email = `drive-e2e-${Date.now()}-${++userCounter}@example.com`;
  const res = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: `Drive Student ${userCounter}`,
      email,
      password: "drive-password-12345",
    },
  });
  expect(res.status()).toBe(200);
  return { email };
}

test.describe("Digital Study Drive: Hierarchical Folders, Drag & Drop & R2 Previews", () => {
  test("creates nested folders inside a Space, drag-and-drop uploads rubric & PDF, navigates breadcrumbs, and previews study files", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);

    // Create a top-level Space "Physics"
    const spaceRes = await page.request.post("/v1/folders", {
      data: { name: "Physics", icon: "⚛️" },
    });
    expect(spaceRes.status()).toBe(201);
    const physicsSpace = (await spaceRes.json()) as { id: string; name: string };

    // Navigate directly to the Space Drive view
    await page.goto(`/spaces/${physicsSpace.id}`);

    const driveView = page.getByTestId("space-drive-view");
    await expect(driveView).toBeVisible();
    await expect(driveView).toContainText("Physics");

    // 1. Click starter subfolder chip "+ Past Year Papers"
    await driveView.getByRole("button", { name: /Past Year Papers/ }).click();
    await expect(driveView).toContainText("Past Year Papers");

    // 2. Create another subfolder "Grading Rubrics" via New Folder dialog
    await page.getByTestId("drive-new-folder-btn").click();
    const subfolderDialog = page.locator("#create-subfolder-dialog");
    await expect(subfolderDialog).toBeVisible();
    await subfolderDialog.locator("#create-subfolder-name").fill("Grading Rubrics");
    await subfolderDialog.locator("#create-subfolder-submit").click();
    await expect(subfolderDialog).toBeHidden();
    await expect(driveView).toContainText("Grading Rubrics");

    // 2b. Verify Google Drive-style folder 3-dot menu opens with Open / Rename / Delete
    const rubricsFolderTile = driveView.locator(
      '[data-testid^="drive-subfolder-"]',
      { hasText: "Grading Rubrics" },
    );
    await rubricsFolderTile
      .getByRole("button", { name: "Folder actions for Grading Rubrics" })
      .click();
    await expect(
      rubricsFolderTile.getByRole("menuitem", { name: "Open" }),
    ).toBeVisible();
    await expect(
      rubricsFolderTile.getByRole("menuitem", { name: "Rename" }),
    ).toBeVisible();
    await expect(
      rubricsFolderTile.getByRole("menuitem", { name: "Delete" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      rubricsFolderTile.getByRole("menuitem", { name: "Rename" }),
    ).toBeHidden();

    // 3. Drill into "Past Year Papers" subfolder
    await driveView
      .locator('[data-testid^="drive-subfolder-"]', {
        hasText: "Past Year Papers",
      })
      .getByRole("button", { name: /Past Year Papers/ })
      .first()
      .click();

    await expect(page).toHaveURL(
      new RegExp(`/spaces/${physicsSpace.id}/folders/`),
    );
    const breadcrumbs = page.getByTestId("drive-breadcrumbs");
    await expect(breadcrumbs).toContainText("Physics");
    await expect(breadcrumbs).toContainText("Past Year Papers");

    // 4. Drag-and-drop a Markdown rubric & a PDF past paper directly onto the Drive canvas
    await page.evaluate(() => {
      const target = document.querySelector('[data-testid="space-drive-view"]');
      if (!target) throw new Error("Drive view not found");

      const mdFile = new File(
        [
          "# 2024 Physics Paper 2 Markscheme\n\n- **Q1 (3 pts):** State conservation of momentum.\n- **Q2 (2 pts):** Derive $v = \\sqrt{2g h}$.",
        ],
        "2024-markscheme.md",
        { type: "text/markdown" },
      );

      const pdfBody = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj
4 0 obj << /Length 49 >>
stream
BT /F1 12 Tf 72 720 Td (Physics 2024 Exam Q1) Tj ET
endstream
endobj
%%EOF`;
      const pdfFile = new File([pdfBody], "2024-exam-paper.pdf", {
        type: "application/pdf",
      });

      const dt = new DataTransfer();
      dt.items.add(mdFile);
      dt.items.add(pdfFile);

      target.dispatchEvent(
        new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      target.dispatchEvent(
        new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      target.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
    });

    // Both dropped files appear in the Drive grid
    await expect(driveView).toContainText("2024-markscheme");
    await expect(driveView).toContainText("2024-exam-paper");
    await expect(driveView).toContainText("MD");
    await expect(driveView).toContainText("PDF");

    // 4b. Dragging a non-leftmost file card uses an isolated drag preview ghost
    //     so Chromium/WebKit never snapshots the adjacent card to the left.
    const dragCheck = await driveView.evaluate(async (root) => {
      const cards = Array.from(
        root.querySelectorAll<HTMLElement>('[data-testid^="drive-file-card-"]'),
      );
      if (cards.length < 2) {
        return { cardCount: cards.length, called: false, ghostText: "", leftoverGhosts: 0 };
      }
      const secondCard = cards[1];
      const expectedTitle = secondCard.querySelector("h3")?.textContent?.trim() ?? "";
      const leftTitle = cards[0].querySelector("h3")?.textContent?.trim() ?? "";

      const dt = new DataTransfer();
      let ghostText = "";
      let ghostIsIsolated = false;
      dt.setDragImage = (el: Element) => {
        ghostText = el.textContent?.trim() ?? "";
        ghostIsIsolated =
          el.getAttribute("data-drag-preview-ghost") === "true" &&
          el.parentElement === document.body;
      };

      secondCard.dispatchEvent(
        new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }),
      );

      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

      return {
        cardCount: cards.length,
        called: ghostText.length > 0,
        ghostIsIsolated,
        ghostText,
        expectedTitle,
        leftTitle,
        leftoverGhosts: document.querySelectorAll('[data-drag-preview-ghost="true"]').length,
      };
    });

    expect(dragCheck.cardCount).toBeGreaterThanOrEqual(2);
    expect(dragCheck.called).toBe(true);
    expect(dragCheck.ghostIsIsolated).toBe(true);
    expect(dragCheck.ghostText).toContain(dragCheck.expectedTitle);
    expect(dragCheck.ghostText).not.toContain(dragCheck.leftTitle);
    expect(dragCheck.leftoverGhosts).toBe(0);

    // 5. Open the Markdown markscheme and verify FilePreviewStage renders it with AI Ready badge
    await driveView
      .locator('[data-testid^="drive-file-card-"]', {
        hasText: "2024-markscheme",
      })
      .click();

    const previewStage = page.getByTestId("file-preview-stage");
    await expect(previewStage).toBeVisible();
    await expect(previewStage).toContainText("2024 Physics Paper 2 Markscheme");
    await expect(previewStage).toContainText("State conservation of momentum.");

    // 6. Click breadcrumb "Past Year Papers" in FilePreviewStage to return to the folder, then open the PDF and check AI Extracted Text tab
    await previewStage
      .getByRole("button", { name: "Past Year Papers" })
      .click();
    await expect(page.getByTestId("space-drive-view")).toBeVisible();

    await page
      .getByTestId("space-drive-view")
      .locator('[data-testid^="drive-file-card-"]', {
        hasText: "2024-exam-paper",
      })
      .click();

    await expect(page.getByTestId("file-preview-stage")).toBeVisible();
    await page
      .getByTestId("file-preview-stage")
      .getByRole("button", { name: "Extracted Text" })
      .click();
    await expect(page.getByTestId("file-preview-stage")).toContainText(
      "Physics 2024 Exam Q1",
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("places compact Add Exam button at top right of Space and hides empty Exams banner", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);

    const spaceRes = await page.request.post("/v1/folders", {
      data: { name: "Chemistry", icon: "🧪" },
    });
    expect(spaceRes.status()).toBe(201);
    const chemSpace = (await spaceRes.json()) as { id: string; name: string };

    await page.goto(`/spaces/${chemSpace.id}`);

    const driveView = page.getByTestId("space-drive-view");
    await expect(driveView).toBeVisible();

    // Empty exams banner should not take up vertical space before any exam is added
    await expect(page.getByTestId("space-exams-panel")).toHaveCount(0);

    // Add Exam button is compact and aligned in the top-right action row with New Folder & Upload
    const addExamBtn = page.getByTestId("add-exam-btn");
    const newFolderBtn = page.getByTestId("drive-new-folder-btn");
    await expect(addExamBtn).toBeVisible();
    const [addExamBox, newFolderBox] = await Promise.all([
      addExamBtn.boundingBox(),
      newFolderBtn.boundingBox(),
    ]);
    expect(addExamBox).not.toBeNull();
    expect(newFolderBox).not.toBeNull();
    expect(Math.abs(addExamBox!.y - newFolderBox!.y)).toBeLessThan(8);
    expect(addExamBox!.x).toBeLessThan(newFolderBox!.x);

    await addExamBtn.click();
    await page.getByTestId("exam-title-input").fill("Midterm 1");
    await page.getByTestId("save-exam-btn").click();

    await expect(page.getByTestId("space-exams-panel")).toBeVisible();
    await expect(page.getByTestId("space-exams-panel")).toContainText("Midterm 1");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("sidebar subfolder count does not overlap hover action buttons", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);

    const spaceRes = await page.request.post("/v1/folders", {
      data: { name: "Physics", icon: "⚛️" },
    });
    expect(spaceRes.status()).toBe(201);
    const space = (await spaceRes.json()) as { id: string };

    const subRes = await page.request.post("/v1/folders", {
      data: { name: "Lecture Notes", icon: "📚", parentId: space.id },
    });
    expect(subRes.status()).toBe(201);
    const subfolder = (await subRes.json()) as { id: string; name: string };

    const docRes = await page.request.post("/v1/documents", {
      data: {
        title: "Kinematics Notes",
        filename: "kinematics.html",
        folderId: subfolder.id,
        html: "<!doctype html><html><body><h1>Kinematics</h1></body></html>",
      },
    });
    expect(docRes.status()).toBe(201);

    await page.goto(`/spaces/${space.id}`);

    const sidebarRow = page.getByTestId(`sidebar-folder-${subfolder.id}`);
    await expect(sidebarRow).toBeVisible();

    await sidebarRow.hover();

    const countBadge = page.getByTestId(`sidebar-folder-count-${subfolder.id}`);
    const newSubBtn = sidebarRow.getByRole("button", {
      name: `New subfolder in ${subfolder.name}`,
    });
    await expect(countBadge).toBeVisible();
    await expect(newSubBtn).toBeVisible();

    const [countBox, btnBox] = await Promise.all([
      countBadge.boundingBox(),
      newSubBtn.boundingBox(),
    ]);
    expect(countBox).not.toBeNull();
    expect(btnBox).not.toBeNull();
    expect(countBox!.x + countBox!.width).toBeLessThanOrEqual(btnBox!.x + 0.5);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("swiping through spaces in sidebar navigates between space views when looking at a space, but stays on root when in root", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);

    const createdSpaces: Array<{ id: string; name: string }> = [];
    for (const space of [
      { name: "Alpha Space", icon: "⚛️" },
      { name: "Beta Space", icon: "🧬" },
      { name: "Gamma Space", icon: "🧪" },
    ]) {
      const res = await page.request.post("/v1/folders", { data: space });
      expect(res.status()).toBe(201);
      createdSpaces.push((await res.json()) as { id: string; name: string });
    }
    const [alpha, beta, gamma] = createdSpaces;

    const swipeCarouselStep = async (direction: -1 | 1) => {
      await page.evaluate((dir) => {
        const track = document.querySelector<HTMLElement>(
          '[data-testid="space-carousel"]',
        );
        if (!track) throw new Error("space-carousel not found");
        const width = track.clientWidth;
        const currentSlot = Math.round(track.scrollLeft / width);
        const targetSlot = Math.max(
          0,
          Math.min(track.children.length - 1, currentSlot + dir),
        );
        const pane = track.children[targetSlot] as HTMLElement | undefined;
        if (!pane) throw new Error(`slot ${targetSlot} not found`);
        track.scrollTo({ left: pane.offsetLeft, behavior: "instant" });
      }, direction);
    };

    const getCarouselWindowStats = async () =>
      page.evaluate(() => {
        const track = document.querySelector<HTMLElement>(
          '[data-testid="space-carousel"]',
        );
        if (!track) throw new Error("space-carousel not found");
        const width = track.clientWidth;
        return {
          paneCount: track.children.length,
          slotIndex: Math.round(track.scrollLeft / width),
          scrollLeft: track.scrollLeft,
          maxScrollLeft: track.scrollWidth - width,
        };
      });

    // 1. In the root (/): swiping through spaces updates sidebar without leaving /
    await page.goto("/");
    const showcase = page.getByTestId("home-folders-showcase");
    await expect(showcase).toBeVisible();
    await expect(page.getByTestId("space-carousel")).toBeVisible();
    await expect(page.getByTestId(`space-dot-${gamma.id}`)).toBeVisible();

    // At leftmost pane (Documents): only [Documents, Alpha Space] exist (cannot swipe left)
    await expect.poll(getCarouselWindowStats).toMatchObject({
      paneCount: 2,
      slotIndex: 0,
    });

    await swipeCarouselStep(1);
    await expect(page.getByTestId("active-space-name")).toHaveText(
      "Alpha Space",
    );
    await expect(page).toHaveURL(/\/$/);
    await expect(showcase).toBeVisible();
    await expect.poll(getCarouselWindowStats).toMatchObject({
      paneCount: 3,
      slotIndex: 1,
    });

    await swipeCarouselStep(1);
    await expect(page.getByTestId("active-space-name")).toHaveText("Beta Space");
    await expect(page).toHaveURL(/\/$/);
    await expect(showcase).toBeVisible();

    // 2. Looking at a space (/spaces/:id): swiping through spaces brings user to those space views
    await page.goto(`/spaces/${alpha.id}`);
    const driveView = page.getByTestId("space-drive-view");
    await expect(driveView).toBeVisible();
    await expect(driveView).toContainText("Alpha Space");
    await expect(page.getByTestId("active-space-name")).toHaveText(
      "Alpha Space",
    );
    await expect(page.getByTestId(`space-dot-${gamma.id}`)).toBeVisible();

    // Even attempting to scroll far past the right edge is physically clamped to 1 space (Beta)
    await page.evaluate(() => {
      const track = document.querySelector<HTMLElement>(
        '[data-testid="space-carousel"]',
      );
      if (!track) throw new Error("space-carousel not found");
      track.scrollTo({ left: track.scrollWidth * 3, behavior: "instant" });
    });
    await expect(page).toHaveURL(new RegExp(`/spaces/${beta.id}$`));
    await expect(driveView).toContainText("Beta Space");
    await expect(page.getByTestId("active-space-name")).toHaveText("Beta Space");

    await swipeCarouselStep(1);
    await expect(page).toHaveURL(new RegExp(`/spaces/${gamma.id}$`));
    await expect(driveView).toContainText("Gamma Space");
    await expect(page.getByTestId("active-space-name")).toHaveText(
      "Gamma Space",
    );

    // At rightmost space (Gamma): only [Beta Space, Gamma Space] exist (cannot swipe right)
    await expect.poll(getCarouselWindowStats).toMatchObject({
      paneCount: 2,
      slotIndex: 1,
    });

    // Swiping left steps 1 space at a time: Gamma -> Beta -> Alpha -> All Documents (/)
    await swipeCarouselStep(-1);
    await expect(page).toHaveURL(new RegExp(`/spaces/${beta.id}$`));
    await expect(page.getByTestId("active-space-name")).toHaveText("Beta Space");

    await swipeCarouselStep(-1);
    await expect(page).toHaveURL(new RegExp(`/spaces/${alpha.id}$`));
    await expect(page.getByTestId("active-space-name")).toHaveText(
      "Alpha Space",
    );

    await swipeCarouselStep(-1);
    await expect(page).toHaveURL(/\/$/);
    await expect(showcase).toBeVisible();
    await expect(page.getByTestId("active-space-name")).toHaveText("Documents");

    // Browser Back returns to Alpha space view and re-syncs the sidebar
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/spaces/${alpha.id}$`));
    await expect(driveView).toContainText("Alpha Space");
    await expect(page.getByTestId("active-space-name")).toHaveText(
      "Alpha Space",
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
