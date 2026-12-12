import { describe, expect, it } from "vitest";
import { zipSync } from "../apps/marketing/node_modules/fflate/esm/browser.js";
import {
  exportCardsToCsv,
  parseApkgBuffer,
  renderClozeBack,
  renderClozeFront,
  sanitizeAnkiHtml,
  stripAnkiHtml,
  type ParsedAnkiCard,
} from "../apps/marketing/src/lib/anki-parser";
import { createSampleAnkiDeck } from "../apps/marketing/src/lib/anki-sample";

describe("Anki (.apkg) Viewer utilities", () => {
  it("renders cloze front prompts with hints and reveals answers on the back", () => {
    const raw =
      "The powerhouse is the {{c1::mitochondria::organelle}} and ATP is made via {{c2::oxidative phosphorylation}}.";

    const front1 = renderClozeFront(raw, 0);
    expect(front1).toContain('<span class="anki-cloze">[organelle]</span>');
    expect(front1).toContain("oxidative phosphorylation");
    expect(front1).not.toContain("mitochondria");

    const front2 = renderClozeFront(raw, 1);
    expect(front2).toContain("mitochondria");
    expect(front2).toContain('<span class="anki-cloze">[…]</span>');
    expect(front2).not.toContain("oxidative phosphorylation");

    const back1 = renderClozeBack(raw, 0);
    expect(back1).toContain('<mark class="anki-cloze-answer">mitochondria</mark>');
    expect(back1).toContain("oxidative phosphorylation");
  });

  it("strips Anki HTML, style/script blocks, and decodes entities cleanly", () => {
    const html =
      "<style>.card { color: red; }</style><div>Na<sup>+</sup>/K<sup>+</sup> &amp; 3 &rarr; 2<br>Line 2[sound:audio.mp3]</div><script>alert(1)</script>";
    expect(stripAnkiHtml(html)).toBe("Na+/K+ & 3 → 2\nLine 2");
  });

  it("sanitizes dangerous tags and attributes while resolving local media", () => {
    const dirty =
      '<b onclick="alert(1)">Cell</b><script>evil()</script><img src="diagram.png" onerror="x()" alt="Cell diagram" />';
    const sanitized = sanitizeAnkiHtml(dirty, {
      "diagram.png": "blob:https://mybonsai.space/123",
    });

    expect(sanitized).toContain("<b>Cell</b>");
    expect(sanitized).not.toContain("onclick");
    expect(sanitized).not.toContain("<script");
    expect(sanitized).not.toContain("onerror");
    expect(sanitized).toContain('src="blob:https://mybonsai.space/123"');
  });

  it("exports RFC-4180 CSV and TSV with UTF-8 BOM and proper quoting", () => {
    const cards: ParsedAnkiCard[] = [
      {
        id: 1,
        noteId: 10,
        deckName: "Bio::Unit 1",
        modelName: "Basic",
        isCloze: false,
        cardOrdinal: 0,
        frontHtml: 'What is "ATP", really?',
        backHtml: "Energy currency,\nline 2",
        frontText: 'What is "ATP", really?',
        backText: "Energy currency,\nline 2",
        tags: ["bio", "exam-1"],
        fields: [
          { name: "Front", html: 'What is "ATP", really?', text: 'What is "ATP", really?' },
          { name: "Back", html: "Energy currency,\nline 2", text: "Energy currency,\nline 2" },
        ],
        reps: 2,
        lapses: 0,
        mediaRefs: [],
      },
    ];

    const csv = exportCardsToCsv(cards, {
      delimiter: ",",
      includeHeader: true,
      stripHtml: true,
      includeDeck: true,
      includeTags: true,
      utf8Bom: true,
    });

    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Front,Back,Deck,Tags");
    expect(lines[1]).toBe(
      '"What is ""ATP"", really?","Energy currency,\nline 2",Bio::Unit 1,bio exam-1',
    );
  });

  it("rejects invalid archives and missing collection databases with clear errors", async () => {
    await expect(
      parseApkgBuffer(new Uint8Array([1, 2, 3, 4])),
    ).rejects.toThrow(/too small/i);

    const emptyZip = zipSync({
      "readme.txt": new TextEncoder().encode("not an anki deck"),
    });
    await expect(parseApkgBuffer(emptyZip)).rejects.toThrow(
      /No Anki collection database/i,
    );
  });

  it("provides a populated sample Biology deck for instant zero-signup inspection", () => {
    const sample = createSampleAnkiDeck();
    expect(sample.cards.length).toBeGreaterThanOrEqual(6);
    expect(sample.decks.length).toBeGreaterThanOrEqual(3);
    expect(sample.cards.some((c) => c.isCloze)).toBe(true);
  });
});
