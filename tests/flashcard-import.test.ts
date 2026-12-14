import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import { DeckDocumentV1Schema } from "../packages/contracts/src/deck";
import {
  ankiHtmlToMarkdown,
  convertAnkiToBonsaiDecks,
  convertDelimitedToBonsaiDecks,
  normalizeAnkiMath,
  parseDelimitedFlashcards,
  sanitizeBonsaiTags,
  type ParsedAnkiDeck,
} from "../packages/flashcard-import/src/index";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

const origin = "http://localhost:8787";

function mgmtFetch(path: string, init: RequestInit = {}) {
  return management.fetch(new Request(origin + path, init), bindings);
}

describe("Quizlet, CSV, TSV & Anki .txt Delimited Flashcard Parser", () => {
  it("parses Quizlet default tab+newline paste including literal quotes and math", () => {
    const input = [
      `Le Chatelier's Principle\tIf a system at equilibrium is disturbed, it shifts to oppose the change`,
      `"12" ruler"\tMeasures 30.48 cm (1 foot)`,
      `ΔG = ΔH − TΔS\tGibbs free energy equation`,
    ].join("\n");

    const parsed = parseDelimitedFlashcards(input, { mode: "quizlet" });
    expect(parsed.detectedMode).toBe("quizlet");
    expect(parsed.termDelimiter).toBe("\t");
    expect(parsed.rowDelimiter).toBe("\n");
    expect(parsed.hasHeader).toBe(false);
    expect(parsed.rows).toHaveLength(3);

    const converted = convertDelimitedToBonsaiDecks(parsed, {
      title: "Gen Chem Midterm",
    });
    expect(converted.decks).toHaveLength(1);
    expect(converted.decks[0].cards).toHaveLength(3);
    expect(converted.decks[0].cards[1].front).toBe('"12" ruler"');
    expect(() => DeckDocumentV1Schema.parse(converted.decks[0])).not.toThrow();
  });

  it("auto-detects Quizlet comma+semicolon and blank-line multiline exports", () => {
    const commaSemi =
      "Mitochondria,Powerhouse of the cell;Ribosome,Site of protein synthesis;Nucleus,Stores DNA";
    const parsed1 = parseDelimitedFlashcards(commaSemi, { mode: "quizlet" });
    expect(parsed1.termDelimiter).toBe(",");
    expect(parsed1.rowDelimiter).toBe(";");
    expect(parsed1.rows).toHaveLength(3);
    expect(parsed1.rows[0]).toEqual(["Mitochondria", "Powerhouse of the cell"]);

    const multiline = [
      "First Law\tEnergy cannot be created or destroyed.\nFormula: ΔU = Q - W",
      "",
      "Second Law\tEntropy of an isolated system never decreases.\nFormula: ΔS >= 0",
    ].join("\n");
    const parsed2 = parseDelimitedFlashcards(multiline, { mode: "quizlet" });
    expect(parsed2.termDelimiter).toBe("\t");
    expect(parsed2.rowDelimiter).toBe("\n\n");
    expect(parsed2.rows).toHaveLength(2);
    expect(parsed2.rows[0][1]).toContain("ΔU = Q - W");
  });

  it("parses Google Sheets / Excel RFC-4180 CSV with UTF-8 BOM, CRLF, quoted newlines, and 4 columns", () => {
    const csv =
      '\uFEFF"Front","Back","Hint","Tags"\r\n' +
      '"What is ""ATP""?","Adenosine triphosphate,\r\nthe energy currency of the cell.","3 phosphates","bio, metabolism"\r\n' +
      '"Define osmosis","Net movement of water across a semipermeable membrane.","High to low water potential","bio, transport"\r\n';

    const parsed = parseDelimitedFlashcards(csv, {
      mode: "csv",
      fileName: "bio-cards.csv",
    });
    expect(parsed.detectedMode).toBe("csv");
    expect(parsed.termDelimiter).toBe(",");
    expect(parsed.hasHeader).toBe(true);
    expect(parsed.suggestedMapping).toEqual({
      front: 0,
      back: 1,
      hint: 2,
      topic: null,
      deck: null,
      tags: 3,
    });
    expect(parsed.rows).toHaveLength(2);

    const converted = convertDelimitedToBonsaiDecks(parsed, {
      title: "Biology Export",
    });
    expect(converted.decks[0].cards[0].front).toBe('What is "ATP"?');
    expect(converted.decks[0].cards[0].back).toContain("\nthe energy currency");
    expect(converted.decks[0].cards[0].hint).toBe("3 phosphates");
    expect(converted.decks[0].cards[0].tags).toEqual(["bio", "metabolism"]);
  });

  it("parses European semicolon Excel CSV without splitting decimal commas", () => {
    const euroCsv =
      "\uFEFFTerm;Definition;Topic\r\n" +
      "Pi;Approximately 3,14159;Geometry\r\n" +
      "Euler's number;Approximately 2,71828;Calculus\r\n";

    const parsed = parseDelimitedFlashcards(euroCsv, {
      mode: "csv",
      fileName: "math-de.csv",
    });
    expect(parsed.termDelimiter).toBe(";");
    expect(parsed.hasHeader).toBe(true);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0][1]).toBe("Approximately 3,14159");
    const converted = convertDelimitedToBonsaiDecks(parsed);
    expect(converted.decks[0].cards[0].topic).toBe("Geometry");
  });

  it("parses Anki plain-text .txt exports with #separator, #html, #deck column, and #tags column directives", () => {
    const ankiTxt = [
      "#separator:tab",
      "#html:true",
      "#notetype column:1",
      "#deck column:2",
      "#tags column:5",
      "Basic\tNeuro::Synapses\t<b>Acetylcholine</b>\tPrimary neurotransmitter at the <i>neuromuscular junction</i><br>Also in PNS.\tneuro exam1",
      "Basic\tNeuro::Synapses\t<b>Dopamine</b>\tReward &amp; motor control.\tneuro",
    ].join("\n");

    const parsed = parseDelimitedFlashcards(ankiTxt, {
      mode: "csv",
      fileName: "neuro.txt",
    });
    expect(parsed.detectedMode).toBe("anki-txt");
    expect(parsed.ankiDirectives?.html).toBe(true);
    expect(parsed.suggestedMapping.front).toBe(2);
    expect(parsed.suggestedMapping.back).toBe(3);
    expect(parsed.suggestedMapping.deck).toBe(1);
    expect(parsed.suggestedMapping.tags).toBe(4);

    const converted = convertDelimitedToBonsaiDecks(parsed, {
      title: "Neuroscience",
    });
    expect(converted.decks[0].cards).toHaveLength(2);
    expect(converted.decks[0].cards[0].front).toBe("**Acetylcholine**");
    expect(converted.decks[0].cards[0].back).toContain("*neuromuscular junction*");
    expect(converted.decks[0].cards[0].topic).toBe("Neuro / Synapses");
    expect(converted.decks[0].cards[0].tags).toEqual(["neuro", "exam1"]);
  });

  it("recovers safely from unbalanced quotes in malformed CSV without swallowing subsequent rows", () => {
    const brokenCsv = [
      "Front,Back",
      '"Unclosed quote term,Definition 1',
      "Term 2,Definition 2",
      "Term 3,Definition 3",
    ].join("\n");

    const parsed = parseDelimitedFlashcards(brokenCsv, { mode: "csv" });
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.warnings.some((w) => /unclosed quote/i.test(w))).toBe(true);
  });
});

describe("Anki HTML -> Markdown + MathJax/LaTeX + Bonsai Deck Conversion", () => {
  it("converts Anki HTML formatting, clozes, ruby furigana, and MathJax/LaTeX to Bonsai RichMarkdown", () => {
    expect(normalizeAnkiMath("Inline \\(E = mc^2\\) and block \\[F = ma\\]")).toContain(
      "$E = mc^2$",
    );
    expect(normalizeAnkiMath("[latex]\\int_0^1 x^2 dx[/latex]")).toBe(
      "$\\int_0^1 x^2 dx$",
    );

    const md = ankiHtmlToMarkdown(
      '<div><b>Newton&rsquo;s 2nd Law</b>: \\(F = ma\\)<br><ul><li>Mass in <i>kg</i></li><li>Accel in <code>m/s^2</code></li></ul>[sound:voice.mp3]</div>',
    );
    expect(md).toContain("**Newton’s 2nd Law**: $F = ma$");
    expect(md).toContain("- Mass in *kg*");
    expect(md).toContain("- Accel in `m/s^2`");
    expect(md).not.toContain("[sound:");
  });

  it("auto-chunks >500 cards, shortens AnKing hierarchical tags to <=40 chars, and warns on media", () => {
    const cards = Array.from({ length: 520 }, (_, i) => ({
      id: i + 1,
      noteId: i + 1,
      deckName: "Medicine::Cardiology",
      modelName: "AnKingOverhaul",
      isCloze: false,
      cardOrdinal: 0,
      frontHtml: `Question ${i + 1}${i === 0 ? '<img src="ecg.png" />' : ""}`,
      backHtml: `Answer ${i + 1}`,
      frontText: `Question ${i + 1}`,
      backText: `Answer ${i + 1}`,
      tags: [
        "#AK_Step1_v12::#FirstAid::04_Cardiology::Pathology::Arrhythmias",
        "high-yield",
      ],
      fields: [],
      reps: 0,
      lapses: 0,
      mediaRefs: i === 0 ? ["ecg.png"] : [],
    }));

    const parsed: ParsedAnkiDeck = {
      fileName: "anking-cardio.apkg",
      fileSize: 120_000,
      format: "anki21b",
      decks: ["Medicine::Cardiology"],
      tags: ["high-yield"],
      noteTypes: ["AnKingOverhaul"],
      noteCount: 520,
      cards,
      media: {},
    };

    const converted = convertAnkiToBonsaiDecks(parsed);
    expect(converted.decks).toHaveLength(2);
    expect(converted.decks[0].cards).toHaveLength(500);
    expect(converted.decks[1].cards).toHaveLength(20);
    expect(converted.decks[0].title).toContain("(Part 1 of 2)");
    expect(converted.decks[1].title).toContain("(Part 2 of 2)");

    // AnKing hierarchical tag preserved trailing segments within 40 chars
    const firstTag = converted.decks[0].cards[0].tags?.[0] ?? "";
    expect(firstTag.length).toBeLessThanOrEqual(40);
    expect(firstTag).toContain("Arrhythmias");
    expect(converted.warnings.some((w) => /embedded Anki images/i.test(w))).toBe(
      true,
    );
    expect(converted.warnings.some((w) => /Split into 2 decks/i.test(w))).toBe(
      true,
    );

    for (const deck of converted.decks) {
      expect(() => DeckDocumentV1Schema.parse(deck)).not.toThrow();
    }
  });

  it("sanitizes tags cleanly removing leading # and control chars", () => {
    const tags = sanitizeBonsaiTags(["#bio", "BIO", "  chem\u0007 ", ""], 10);
    expect(tags).toEqual(["bio", "chem"]);
  });
});

describe("Public Staged Deck Import API (/v1/public/deck-imports)", () => {
  beforeAll(async () => {
    await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  });

  it("stages validated decks from trusted marketing origin, serves them by token, and rejects untrusted origins", async () => {
    // Preflight CORS for https://mybonsai.space
    const preflight = await mgmtFetch("/v1/public/deck-imports", {
      method: "OPTIONS",
      headers: { Origin: "https://mybonsai.space" },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://mybonsai.space",
    );

    // Untrusted origin is rejected with 403
    const forbidden = await mgmtFetch("/v1/public/deck-imports", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        source: "anki-viewer",
        decks: [
          {
            schemaVersion: 1,
            kind: "deck",
            title: "Blocked",
            cards: [{ id: "c1", front: "Q", back: "A" }],
          },
        ],
      }),
    });
    expect(forbidden.status).toBe(403);

    // Invalid payload rejected with 400
    const badReq = await mgmtFetch("/v1/public/deck-imports", {
      method: "POST",
      headers: {
        Origin: "https://mybonsai.space",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ source: "anki-viewer", decks: [] }),
    });
    expect(badReq.status).toBe(400);

    // Valid staged deck from marketing Anki viewer succeeds with 201
    const stageRes = await mgmtFetch("/v1/public/deck-imports", {
      method: "POST",
      headers: {
        Origin: "https://mybonsai.space",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        source: "anki-viewer",
        sourceFileName: "bio-sample.apkg",
        decks: [
          {
            schemaVersion: 1,
            kind: "deck",
            title: "Cell Biology",
            cards: [
              {
                id: "c1",
                front: "What is the powerhouse of the cell?",
                back: "**Mitochondria**",
                topic: "Organelles",
                tags: ["bio"],
              },
            ],
          },
        ],
        warnings: ["1 card references embedded Anki images or audio."],
      }),
    });
    expect(stageRes.status).toBe(201);
    expect(stageRes.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://mybonsai.space",
    );
    const created = (await stageRes.json()) as {
      token: string;
      deckCount: number;
      totalCards: number;
      expiresAt: string;
    };
    expect(created.token).toMatch(/^imp_[A-Za-z0-9_-]+$/);
    expect(created.deckCount).toBe(1);
    expect(created.totalCards).toBe(1);

    // Retrieve staged deck via token
    const getRes = await mgmtFetch(`/v1/public/deck-imports/${created.token}`);
    expect(getRes.status).toBe(200);
    const staged = (await getRes.json()) as {
      token: string;
      sourceFileName: string;
      decks: Array<{ title: string; cards: Array<{ front: string }> }>;
      warnings: string[];
    };
    expect(staged.token).toBe(created.token);
    expect(staged.sourceFileName).toBe("bio-sample.apkg");
    expect(staged.decks[0].title).toBe("Cell Biology");
    expect(staged.decks[0].cards[0].front).toBe(
      "What is the powerhouse of the cell?",
    );
    expect(staged.warnings).toHaveLength(1);

    // Unknown or malformed token returns 404
    expect(
      (await mgmtFetch("/v1/public/deck-imports/imp_doesnotexist1234567890")).status,
    ).toBe(404);
    expect(
      (await mgmtFetch("/v1/public/deck-imports/not-a-valid-token")).status,
    ).toBe(404);
  });
});
