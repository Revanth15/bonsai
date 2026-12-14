import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import initSqlJs from "sql.js";
import { zipSync } from "fflate";

let userCounter = 0;

async function signUpFreshUser(page: Page) {
  const email = `import-e2e-${Date.now()}-${++userCounter}@example.com`;
  const res = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: `Import Student ${userCounter}`,
      email,
      password: "import-password-12345",
    },
  });
  expect(res.status()).toBe(200);
  const settingsRes = await page.request.patch("/v1/account/settings", {
    data: { onboardingCompletedAt: new Date().toISOString() },
  });
  expect(settingsRes.status()).toBe(200);
  return { email };
}

/**
 * Builds a real SQLite `.apkg` archive (Schema v11 + Cloze + Reversed templates + MathJax)
 * using sql.js WASM so browser E2E tests exercise the exact client-side WASM pipeline under CSP.
 */
async function buildRealTestApkg(): Promise<Buffer> {
  const wasmPath = resolve(
    process.cwd(),
    "node_modules/sql.js/dist/sql-wasm.wasm",
  );
  const wasmBinary = readFileSync(wasmPath);
  const SQL = await initSqlJs({ wasmBinary: wasmBinary.buffer as ArrayBuffer });
  const db = new SQL.Database();

  db.exec(`
    CREATE TABLE col (
      id integer primary key,
      models text not null,
      decks text not null
    );
    CREATE TABLE notes (
      id integer primary key,
      mid integer not null,
      tags text not null,
      flds text not null
    );
    CREATE TABLE cards (
      id integer primary key,
      nid integer not null,
      did integer not null,
      ord integer not null,
      reps integer not null,
      lapses integer not null
    );
  `);

  const models = {
    "1001": {
      id: 1001,
      name: "Basic (and reversed card)",
      type: 0,
      flds: [
        { name: "Front", ord: 0 },
        { name: "Back", ord: 1 },
      ],
      tmpls: [
        {
          name: "Card 1",
          ord: 0,
          qfmt: "{{Front}}",
          afmt: "{{FrontSide}}<hr id=answer>{{Back}}",
        },
        {
          name: "Card 2",
          ord: 1,
          qfmt: "{{Back}}",
          afmt: "{{FrontSide}}<hr id=answer>{{Front}}",
        },
      ],
    },
    "1002": {
      id: 1002,
      name: "Cloze",
      type: 1,
      flds: [
        { name: "Text", ord: 0 },
        { name: "Extra", ord: 1 },
      ],
      tmpls: [
        {
          name: "Cloze",
          ord: 0,
          qfmt: "{{cloze:Text}}",
          afmt: "{{cloze:Text}}<br>{{Extra}}",
        },
      ],
    },
  };

  const decks = {
    "2001": { id: 2001, name: "Organic Chem::Functional Groups" },
  };

  db.run("INSERT INTO col (id, models, decks) VALUES (1, ?, ?)", [
    JSON.stringify(models),
    JSON.stringify(decks),
  ]);

  db.run("INSERT INTO notes (id, mid, tags, flds) VALUES (?, ?, ?, ?)", [
    3001,
    1001,
    " orgo midterm ",
    "<b>Carboxylic acid</b> pKa\x1fTypically \\(pK_a \\approx 4\\text{--}5\\)",
  ]);
  db.run("INSERT INTO notes (id, mid, tags, flds) VALUES (?, ?, ?, ?)", [
    3002,
    1002,
    " orgo cloze ",
    "The {{c1::carbonyl::C=O}} group is electrophilic.\x1fFound in aldehydes &amp; ketones.",
  ]);

  db.run(
    "INSERT INTO cards (id, nid, did, ord, reps, lapses) VALUES (4001, 3001, 2001, 0, 3, 0)",
  );
  db.run(
    "INSERT INTO cards (id, nid, did, ord, reps, lapses) VALUES (4002, 3001, 2001, 1, 1, 0)",
  );
  db.run(
    "INSERT INTO cards (id, nid, did, ord, reps, lapses) VALUES (4003, 3002, 2001, 0, 0, 0)",
  );

  const sqliteBytes = db.export();
  db.close();

  const zipped = zipSync({
    "collection.anki21": sqliteBytes,
    media: new TextEncoder().encode("{}"),
  });
  return Buffer.from(zipped);
}

test.describe("Anki (.apkg), Quizlet, CSV & Direct Clone Flashcard Importer", () => {
  test("imports a real Anki .apkg archive in-browser via SQLite WASM into a new Space", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);
    const apkgBuffer = await buildRealTestApkg();

    await page.goto("/");
    await page.getByTestId("sidebar-new-btn").click();
    await page.getByTestId("sidebar-new-menu-import-flashcards").click();

    await expect(page.getByTestId("import-flashcards-dialog")).toBeVisible();

    await page.getByTestId("anki-file-input").setInputFiles({
      name: "organic-chem.apkg",
      mimeType: "application/octet-stream",
      buffer: apkgBuffer,
    });

    // Wait for WASM SQLite parse & live preview (3 cards: forward, reversed, cloze)
    await expect(page.getByTestId("import-preview-table")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByTestId("import-preview-table").getByText("3 cards"),
    ).toBeVisible();
    await expect(page.getByText("[C=O]")).toBeVisible();

    // Save directly into Library root
    await page.getByTestId("import-flashcards-submit").click();

    // Lands directly in the newly created deck player
    await expect(page).toHaveURL(/\/documents\//, { timeout: 15_000 });
    await expect(page.getByText("3 cards", { exact: true })).toBeVisible();
    await expect(page.getByText("Card 1 of 3")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("imports Quizlet tab-separated paste and RFC-4180 CSV file via the importer dialog", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);
    await page.goto("/");

    // 1. Quizlet paste import
    await page.getByTestId("sidebar-new-btn").click();
    await page.getByTestId("sidebar-new-menu-import-flashcards").click();
    await page.getByTestId("import-tab-quizlet").click();

    await page.getByTestId("quizlet-deck-title-input").fill("Quizlet Cell Bio");
    await page
      .getByTestId("quizlet-paste-textarea")
      .fill(
        'Mitosis\tCell division producing 2 identical daughter cells\n"12" ruler"\t30.48 cm\nMeiosis\tCell division producing 4 haploid gametes',
      );

    await expect(page.getByTestId("import-preview-table")).toBeVisible();
    await expect(
      page.getByTestId("import-preview-table").getByText("3 cards"),
    ).toBeVisible();

    await page.getByTestId("import-flashcards-submit").click();
    await expect(page).toHaveURL(/\/documents\//, { timeout: 15_000 });
    await expect(page.getByText("Quizlet Cell Bio").first()).toBeVisible();
    await expect(page.getByText("3 cards", { exact: true })).toBeVisible();

    // 2. RFC-4180 CSV file upload
    await page.getByTestId("sidebar-new-btn").click();
    await page.getByTestId("sidebar-new-menu-import-flashcards").click();
    await page.getByTestId("import-tab-csv").click();

    const csvBytes = Buffer.from(
      '\uFEFF"Front","Back","Hint","Tags"\r\n' +
        '"What is ""GDP""?","Gross Domestic Product,\r\ntotal market value of goods.","Macro metric","econ, macro"\r\n' +
        '"Define CPI","Consumer Price Index","Inflation basket","econ"\r\n',
      "utf8",
    );

    await page.getByTestId("csv-file-input").setInputFiles({
      name: "econ-midterm.csv",
      mimeType: "text/csv",
      buffer: csvBytes,
    });

    await expect(page.getByTestId("import-preview-table")).toBeVisible();
    await expect(
      page.getByTestId("import-preview-table").getByText("2 cards"),
    ).toBeVisible();

    await page.getByTestId("import-flashcards-submit").click();
    await expect(page.getByTestId("import-flashcards-dialog")).toBeHidden({
      timeout: 15_000,
    });
    await expect(page.getByText("econ-midterm").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("2 cards", { exact: true })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("opens the flashcard importer automatically when an .apkg file is dropped onto the app window", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signUpFreshUser(page);
    const apkgBuffer = await buildRealTestApkg();
    await page.goto("/");
    // Wait until authenticated workspace state has hydrated and window drop listeners are active
    await expect(page.getByTestId("folder-empty-state")).toBeVisible({
      timeout: 15_000,
    });

    // Simulate OS drag-and-drop of an .apkg onto the window
    const apkgBase64 = apkgBuffer.toString("base64");
    await page.evaluate((b64) => {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const file = new File([bytes], "dropped-orgo.apkg", {
        type: "application/octet-stream",
      });
      const dt = new DataTransfer();
      dt.items.add(file);
      document.body.dispatchEvent(
        new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      document.body.dispatchEvent(
        new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      document.body.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
    }, apkgBase64);

    // Dialog opens automatically with the dropped .apkg parsed via SQLite WASM
    await expect(page.getByTestId("import-flashcards-dialog")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("import-preview-table")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByTestId("import-preview-table").getByText("3 cards"),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("preserves /import/deck?token=... across signup and clones staged marketing deck straight into a Space", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Stage a deck just like the marketing site's "Clone to My Bonsai Space" CTA
    const stageRes = await page.request.post("/v1/public/deck-imports", {
      headers: {
        Origin: "https://mybonsai.space",
        "Content-Type": "application/json",
      },
      data: {
        source: "anki-viewer",
        sourceFileName: "neuro-sample.apkg",
        decks: [
          {
            schemaVersion: 1,
            kind: "deck",
            title: "Neuroscience — Synapses",
            cards: [
              {
                id: "c1",
                front: "What triggers synaptic vesicle fusion?",
                back: "Influx of **$Ca^{2+}$** through voltage-gated calcium channels.",
                topic: "Synapses",
                tags: ["neuro"],
              },
              {
                id: "c2",
                front: "Primary inhibitory neurotransmitter in the adult CNS?",
                back: "**GABA** (opens $Cl^-$ channels).",
                topic: "Neurotransmitters",
                tags: ["neuro"],
              },
            ],
          },
        ],
      },
    });
    expect(stageRes.status()).toBe(201);
    const { token } = (await stageRes.json()) as { token: string };

    // Unauthenticated visitor clicks CTA from marketing site -> lands on /import/deck?token=...
    await page.goto(`/import/deck?token=${encodeURIComponent(token)}`);

    // Should open new Dia-style 2-step AuthScreen in Sign Up mode
    await expect(
      page.getByRole("heading", { name: "What's your email?" }),
    ).toBeVisible();

    const email = `clone-handoff-${Date.now()}@example.com`;
    await page.locator("#auth-email").fill(email);
    await page.locator('[data-testid="auth-email-next"]').click();

    await expect(
      page.getByRole("heading", { name: "Set a password" }),
    ).toBeVisible();
    await page.locator("#auth-password").fill("clone-handoff-12345");
    await page.locator("#auth-name").fill("Marketing Student");
    await page.locator("#auth-submit").click();

    // After signup, onboarding is bypassed for /import/deck and the preloaded
    // "Clone deck" dialog opens automatically!
    await expect(page.getByTestId("import-flashcards-dialog")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole("heading", { name: "Clone deck" }),
    ).toBeVisible();
    await expect(
      page.getByTestId("import-preview-table").getByText("2 cards"),
    ).toBeVisible();

    await page.getByTestId("import-flashcards-submit").click();

    // Lands straight into the cloned deck ready to study!
    await expect(page).toHaveURL(/\/documents\//, { timeout: 15_000 });
    await expect(page.getByTestId("import-flashcards-dialog")).toBeHidden({
      timeout: 15_000,
    });
    await expect(page.getByText("2 cards", { exact: true })).toBeVisible();
    await expect(
      page.getByText("What triggers synaptic vesicle fusion?"),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
