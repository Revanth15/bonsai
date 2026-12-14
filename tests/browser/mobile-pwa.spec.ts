import { test, expect, type Page } from "@playwright/test";

// Minimal valid 1x1 PNG buffer for fast, deterministic camera snap uploads
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

let userCounter = 0;

async function signUpFreshUser(page: Page) {
  const email = `mobile-pwa-${Date.now()}-${++userCounter}@example.com`;
  const res = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: `Mobile Student ${userCounter}`,
      email,
      password: "mobile-pwa-password-12345",
    },
  });
  expect(res.status()).toBe(200);
  const settingsRes = await page.request.patch("/v1/account/settings", {
    data: { onboardingCompletedAt: new Date().toISOString() },
  });
  expect(settingsRes.status()).toBe(200);
  return { email };
}

test.describe("BON-30: Mobile PWA, Thumb Flashcard Swipes & Quick Camera Snap", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("serves polished PWA manifest, service worker, mobile viewport meta, and synced theme-color", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);

    const manifestRes = await page.request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      display: string;
      shortcuts: Array<{ url: string }>;
      icons: Array<{ purpose?: string; sizes: string }>;
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.shortcuts.some((s) => s.url === "/?action=snap")).toBe(
      true,
    );
    expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);

    const swRes = await page.request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    expect(swRes.headers()["service-worker-allowed"]).toBe("/");

    await page.goto("/");
    await expect(page.getByTestId("home-folders-showcase")).toBeVisible();

    // Check mobile viewport & PWA meta tags
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      "content",
      /viewport-fit=cover/,
    );
    await expect(
      page.locator('meta[name="apple-mobile-web-app-capable"]'),
    ).toHaveAttribute("content", "yes");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      "content",
      "#0f0f0f",
    );

    // Toggling theme updates theme-color meta tag in sync
    await page.locator("#toggle-theme").click();
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      "content",
      "#f5f5f5",
    );

    // Ensure no horizontal viewport overflow on mobile
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("supports thumb-friendly 3-way flashcard swipe gestures (Right=Easy, Up=Good, Left=Again)", async ({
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
          title: "Mobile Swipes — Linear Algebra",
          subject: "Math",
          cards: [
            { id: "c1", front: "Determinant of $I_n$?", back: "$1$" },
            {
              id: "c2",
              front: "Trace of a matrix $A$?",
              back: "Sum of diagonal entries",
            },
            {
              id: "c3",
              front: "Rank-nullity theorem?",
              back: "$\\operatorname{rank}(A) + \\operatorname{nullity}(A) = n$",
            },
            {
              id: "c4",
              front: "Orthogonal matrix property?",
              back: "$Q^T Q = I$",
            },
          ],
        },
      },
    });
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as { document: { id: string } };

    await page.goto(`/documents/${created.document.id}`);
    await expect(page.getByText("Card 1 of 4")).toBeVisible();
    await expect(page.getByText("Tap card to flip")).toBeVisible();

    const cardButton = page.locator(".flashcard-inner");
    const shell = page.getByTestId("flashcard-drag-shell");
    await page.waitForTimeout(380);

    // 1. Tap to flip card 1, verify live Easy stamp, and swipe right => Easy
    await cardButton.click();
    await expect(cardButton).toHaveAttribute("data-flipped", "true");
    const box1 = (await shell.boundingBox())!;
    const cx1 = box1.x + box1.width / 2;
    const cy1 = box1.y + box1.height / 2;
    await page.mouse.move(cx1, cy1);
    await page.mouse.down();
    await page.mouse.move(cx1 + 120, cy1, { steps: 8 });
    await expect(page.getByTestId("flashcard-swipe-badge")).toHaveAttribute(
      "data-rating",
      "easy",
    );
    await page.mouse.up();

    await expect(page.getByText("Card 2 of 4")).toBeVisible();
    await expect(page.getByText("Trace of a matrix")).toBeVisible();

    // 2. Flip card 2, verify live Good stamp, and swipe UP => Good
    await cardButton.click();
    await expect(cardButton).toHaveAttribute("data-flipped", "true");
    const box2 = (await shell.boundingBox())!;
    const cx2 = box2.x + box2.width / 2;
    const cy2 = box2.y + box2.height / 2;
    await page.mouse.move(cx2, cy2);
    await page.mouse.down();
    await page.mouse.move(cx2, cy2 - 125, { steps: 8 });
    await expect(page.getByTestId("flashcard-swipe-badge")).toHaveAttribute(
      "data-rating",
      "good",
    );
    await page.mouse.up();

    await expect(page.getByText("Card 3 of 4")).toBeVisible();
    await expect(page.getByText("Rank-nullity theorem?")).toBeVisible();

    // 3. Flip card 3, verify live Again stamp, and swipe LEFT => Again (re-queues to 5 total)
    await cardButton.click();
    await expect(cardButton).toHaveAttribute("data-flipped", "true");
    const box3 = (await shell.boundingBox())!;
    const cx3 = box3.x + box3.width / 2;
    const cy3 = box3.y + box3.height / 2;
    await page.mouse.move(cx3, cy3);
    await page.mouse.down();
    await page.mouse.move(cx3 - 120, cy3, { steps: 8 });
    await expect(page.getByTestId("flashcard-swipe-badge")).toHaveAttribute(
      "data-rating",
      "again",
    );
    await page.mouse.up();

    await expect(page.getByText("Card 4 of 5")).toBeVisible();
    await expect(page.getByText("Orthogonal matrix property?")).toBeVisible();

    // Ensure swipes caused no horizontal page overflow
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("snaps multi-page handwritten tutorial photos straight into a Space and supports /?action=snap shortcut", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);

    // Create a Space via API
    const spaceRes = await page.request.post("/v1/folders", {
      data: { name: "Calculus II", icon: "📐" },
    });
    expect(spaceRes.status()).toBe(201);
    const space = (await spaceRes.json()) as { id: string; name: string };

    // Open Space Drive on mobile viewport and launch Quick Camera Snap
    await page.goto(`/spaces/${space.id}`);
    await expect(page.getByTestId("space-drive-view")).toBeVisible();

    await page.getByTestId("drive-new-btn").click();
    await page.getByTestId("drive-new-menu-camera-snap").click();
    const dialog = page.getByTestId("quick-camera-snap-dialog");
    await expect(dialog).toBeVisible();

    // Current Space should be pre-selected
    await expect(page.getByTestId("camera-snap-space-select")).toHaveValue(
      space.id,
    );

    // Rear camera input must specify capture="environment" for mobile browsers
    await expect(page.getByTestId("camera-capture-input")).toHaveAttribute(
      "capture",
      "environment",
    );

    // Attach 2 handwritten tutorial photos (1 via camera input, 1 via gallery input)
    await page.getByTestId("camera-capture-input").setInputFiles({
      name: "IMG_1001.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await expect(page.getByTestId("camera-snap-preview-0")).toBeVisible();

    await page.getByTestId("camera-gallery-input").setInputFiles({
      name: "IMG_1002.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await expect(page.getByTestId("camera-snap-preview-1")).toBeVisible();

    // Rotate page 1 by 90 degrees
    await page.getByRole("button", { name: "Rotate page 1" }).click();

    // Fill tutorial title and AI note
    await page
      .getByTestId("camera-snap-title-input")
      .fill("Week 5 Integration Tutorial");
    await page
      .getByTestId("camera-snap-note-input")
      .fill("Check my working on Q3b");

    await page.getByTestId("camera-snap-submit-btn").click();

    // Dialog closes and both pages show up in the Space Drive
    await expect(dialog).toBeHidden({ timeout: 10000 });
    const driveView = page.getByTestId("space-drive-view");
    await expect(
      driveView.getByText("Week 5 Integration Tutorial (Page 1)"),
    ).toBeVisible();
    await expect(
      driveView.getByText("Week 5 Integration Tutorial (Page 2)"),
    ).toBeVisible();

    // Verify metadata via API (folderId, tags, description)
    const docsRes = await page.request.get(
      `/v1/documents?folderId=${encodeURIComponent(space.id)}`,
    );
    expect(docsRes.status()).toBe(200);
    const docsPayload = (await docsRes.json()) as {
      documents: Array<{
        title: string;
        folderId: string | null;
        tags: string[];
        description: string | null;
        mimeType: string | null;
      }>;
    };
    expect(docsPayload.documents.length).toBe(2);
    for (const doc of docsPayload.documents) {
      expect(doc.folderId).toBe(space.id);
      expect(doc.tags).toEqual(
        expect.arrayContaining(["handwritten", "camera-snap"]),
      );
      expect(doc.description).toBe("Check my working on Q3b");
      expect(doc.mimeType?.startsWith("image/")).toBe(true);
    }

    // Verify PWA manifest shortcut /?action=snap opens Quick Camera Snap automatically
    await page.goto("/?action=snap");
    await expect(page.getByTestId("quick-camera-snap-dialog")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("action")).toBeNull();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
