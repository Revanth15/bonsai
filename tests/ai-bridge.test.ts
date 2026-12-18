import { describe, expect, it } from "vitest";
import {
  buildZeroMcpStudyPackPrompt,
  parseAiStudyOutput,
} from "../packages/contracts/src/ai-bridge";

describe("Zero-MCP AI Study Pack Bridge & Output Parser", () => {
  it("builds a clean quiz and flashcard Study Pack prompt with highlights and truncation", () => {
    const built = buildZeroMcpStudyPackPrompt({
      target: "quiz",
      title: "Organic Chemistry Ch. 4",
      subject: "Chemistry",
      itemCount: 8,
      focusNotes: "Emphasize stereochemistry traps",
      maxSourceChars: 2_500,
      sources: [
        {
          title: "ch4-slides.pdf",
          highlights: [
            {
              pageNumber: 7,
              quote: "Enantiomers rotate plane-polarized light equally in opposite directions.",
              note: "High-yield midterm distinction",
            },
          ],
          text: "A".repeat(4_000),
        },
      ],
    });

    expect(built.sourceCount).toBe(1);
    expect(built.truncated).toBe(true);
    expect(built.prompt).toContain("8-question active-recall practice quiz");
    expect(built.prompt).toContain("Subject: Chemistry");
    expect(built.prompt).toContain("Emphasize stereochemistry traps");
    expect(built.prompt).toContain("(p. 7)");
    expect(built.prompt).toContain("Enantiomers rotate plane-polarized light");
    expect(built.prompt).toContain("[... truncated for length ...]");

    const deckPrompt = buildZeroMcpStudyPackPrompt({
      target: "deck",
      title: "Bio Notes",
      itemCount: 12,
      sources: [{ title: "bio.md", text: "Mitochondria generate ATP via oxidative phosphorylation." }],
    });
    expect(deckPrompt.prompt).toContain("12-card spaced-repetition flashcard deck");
    expect(deckPrompt.prompt).toContain('"kind": "deck"');
    expect(deckPrompt.truncated).toBe(false);
  });

  it("parses strict Bonsai quiz-v1 JSON inside prose and code fences", () => {
    const raw = `Sure! Here is your quiz:\n\n\`\`\`json
{
  "schemaVersion": 1,
  "kind": "quiz",
  "title": "Calculus Derivatives",
  "subject": "Math",
  "items": [
    {
      "id": "q1",
      "type": "mcq_single",
      "prompt": "What is $\\\\frac{d}{dx}(x^3)$?",
      "points": 2,
      "options": [
        { "id": "a", "text": "$3x^2$" },
        { "id": "b", "text": "$x^2$" }
      ],
      "solution": {
        "optionId": "a",
        "explanation": "Power rule."
      }
    }
  ]
}
\`\`\`\nHope this helps!`;

    const result = parseAiStudyOutput(raw);
    expect(result.ok).toBe(true);
    if (!result.ok || result.kind !== "quiz") throw new Error("Expected quiz");
    expect(result.formatDetected).toBe("bonsai-json");
    expect(result.questionCount).toBe(1);
    expect(result.quiz.title).toBe("Calculus Derivatives");
    expect(result.quiz.items[0].id).toBe("q1");
  });

  it("normalizes generic LLM quiz JSON with trailing commas, string options, and letter answers", () => {
    const raw = `Here you go:
\`\`\`json
{
  "title": "Physics Quick Check",
  "questions": [
    {
      "question": "What is the SI unit of force?",
      "options": ["A) Joule", "B) Newton", "C) Watt", "D) Pascal"],
      "answer": "B",
      "explanation": "Force is measured in Newtons (kg·m/s^2).",
    },
    {
      "type": "boolean",
      "question": "Velocity is a scalar quantity.",
      "answer": false,
    },
    {
      "type": "numeric",
      "question": "Compute 2 + 2.",
      "answer": 4,
    },
    {
      "type": "essay",
      "question": "Explain Newton's Third Law.",
      "modelAnswer": "Every action has an equal and opposite reaction.",
    }
  ]
}
\`\`\``;

    const result = parseAiStudyOutput(raw);
    expect(result.ok).toBe(true);
    if (!result.ok || result.kind !== "quiz") throw new Error("Expected quiz");
    expect(result.formatDetected).toBe("generic-json");
    expect(result.questionCount).toBe(4);
    expect(result.quiz.items[0].type).toBe("mcq_single");
    if (result.quiz.items[0].type === "mcq_single") {
      expect(result.quiz.items[0].options[1].text).toBe("Newton");
      expect(result.quiz.items[0].solution.optionId).toBe("b");
    }
    expect(result.quiz.items[1].type).toBe("true_false");
    if (result.quiz.items[1].type === "true_false") {
      expect(result.quiz.items[1].solution.answer).toBe("false");
    }
    expect(result.quiz.items[2].type).toBe("numeric");
    expect(result.quiz.items[3].type).toBe("free_response");
  });

  it("parses strict and generic flashcard deck JSON", () => {
    const generic = `\`\`\`json
{
  "title": "Cell Biology Flashcards",
  "flashcards": [
    { "term": "Ribosome", "definition": "Synthesizes proteins from mRNA." },
    { "question": "Golgi apparatus", "answer": "Modifies, sorts, and packages proteins.", "hint": "Post office of the cell" }
  ]
}
\`\`\``;

    const result = parseAiStudyOutput(generic);
    expect(result.ok).toBe(true);
    if (!result.ok || result.kind !== "deck") throw new Error("Expected deck");
    expect(result.formatDetected).toBe("generic-json");
    expect(result.cardCount).toBe(2);
    expect(result.deck.cards[0].front).toBe("Ribosome");
    expect(result.deck.cards[1].hint).toBe("Post office of the cell");
  });

  it("falls back to parsing plain Markdown numbered quizzes", () => {
    const md = `# European History Midterm

1. Which treaty ended World War I?
A) Treaty of Westphalia
B) Treaty of Versailles
C) Treaty of Utrecht
D) Treaty of Tordesillas
Answer: B
Explanation: Signed in 1919 in Paris.

2. What year did the Berlin Wall fall?
A) 1985
B) 1989
C) 1991
Answer: B`;

    const result = parseAiStudyOutput(md);
    expect(result.ok).toBe(true);
    if (!result.ok || result.kind !== "quiz") throw new Error("Expected quiz");
    expect(result.formatDetected).toBe("markdown-quiz");
    expect(result.quiz.title).toBe("European History Midterm");
    expect(result.questionCount).toBe(2);
    if (result.quiz.items[0].type === "mcq_single") {
      expect(result.quiz.items[0].solution.optionId).toBe("b");
    }
  });

  it("falls back to parsing Markdown Q/A blocks, tables, and delimited pairs into flashcards", () => {
    const qaText = `# Econ Terms

Front: Opportunity Cost
Back: The value of the next best alternative forgone.
Hint: Think trade-offs

Front: Marginal Utility
Back: Additional satisfaction from consuming one more unit.`;

    const qaResult = parseAiStudyOutput(qaText);
    expect(qaResult.ok).toBe(true);
    if (!qaResult.ok || qaResult.kind !== "deck") throw new Error("Expected deck");
    expect(qaResult.cardCount).toBe(2);
    expect(qaResult.deck.cards[0].hint).toBe("Think trade-offs");

    const tableText = `| Front | Back |
| --- | --- |
| Mitosis | Produces 2 identical diploid cells |
| Meiosis | Produces 4 genetically unique haploid gametes |`;

    const tableResult = parseAiStudyOutput(tableText);
    expect(tableResult.ok).toBe(true);
    if (!tableResult.ok || tableResult.kind !== "deck") throw new Error("Expected deck");
    expect(tableResult.cardCount).toBe(2);
    expect(tableResult.deck.cards[1].front).toBe("Meiosis");

    const delimitedResult = parseAiStudyOutput("ATP :: Cellular energy currency\nDNA :: Deoxyribonucleic acid");
    expect(delimitedResult.ok).toBe(true);
    if (!delimitedResult.ok || delimitedResult.kind !== "deck") throw new Error("Expected deck");
    expect(delimitedResult.formatDetected).toBe("delimited");
    expect(delimitedResult.cardCount).toBe(2);
  });

  it("returns a helpful error for empty, unparseable, or oversized text", () => {
    const empty = parseAiStudyOutput("   ");
    expect(empty.ok).toBe(false);

    const nonsense = parseAiStudyOutput("Hello world, just chatting with no structured content.");
    expect(nonsense.ok).toBe(false);

    const huge = parseAiStudyOutput("a".repeat(310_000));
    expect(huge.ok).toBe(false);
    if (!huge.ok) {
      expect(huge.error).toContain("300 KB");
    }
  });
});
