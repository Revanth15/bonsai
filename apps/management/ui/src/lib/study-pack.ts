import type {
  FileAnnotationRecord,
  MissedQuestionItem,
  StrugglingFlashcardItem,
} from "../../../../../packages/contracts/src/index";
import { listDocuments, listFileAnnotations } from "./api";

export interface StudyPackHighlightGroup {
  documentTitle: string;
  annotations: FileAnnotationRecord[];
}

export function formatStudyPackMarkdown(input: {
  subject?: string;
  missedQuestions: ReadonlyArray<MissedQuestionItem>;
  strugglingFlashcards?: ReadonlyArray<StrugglingFlashcardItem>;
  highlightGroups: ReadonlyArray<StudyPackHighlightGroup>;
}): string {
  const lines: string[] = [];
  const heading = input.subject
    ? `# Bonsai Study Pack — ${input.subject}`
    : "# Bonsai Study Pack";
  lines.push(heading);
  lines.push("");
  lines.push(
    "Use these missed quiz questions and PDF highlights from my Bonsai workspace to explain my weak spots, quiz me on what I missed, and help me prepare for my exam.",
  );

  if (input.missedQuestions.length > 0) {
    lines.push("");
    lines.push(`## Missed Quiz Questions (${input.missedQuestions.length})`);
    for (const item of input.missedQuestions.slice(0, 30)) {
      const prompt = (item.prompt ?? "(Question prompt unavailable)")
        .replace(/\s+/g, " ")
        .trim();
      lines.push("");
      lines.push(`- **Q:** ${prompt}`);
      const metaParts: string[] = [];
      if (item.documentTitle) metaParts.push(`Quiz: ${item.documentTitle}`);
      if (item.topic) metaParts.push(`Topic: ${item.topic}`);
      if (metaParts.length > 0) {
        lines.push(`  - *${metaParts.join(" · ")}*`);
      }
      if (item.userAnswerText) {
        lines.push(`  - **My answer:** ${item.userAnswerText.trim()}`);
      }
      if (item.correctAnswerText) {
        lines.push(`  - **Correct answer:** ${item.correctAnswerText.trim()}`);
      }
      if (item.explanation) {
        lines.push(
          `  - **Explanation:** ${item.explanation.replace(/\s+/g, " ").trim()}`,
        );
      }
    }
  }

  const struggling = input.strugglingFlashcards ?? [];
  if (struggling.length > 0) {
    lines.push("");
    lines.push(`## Struggling Flashcards (${struggling.length})`);
    for (const card of struggling.slice(0, 20)) {
      const front = card.front.replace(/\s+/g, " ").trim();
      const back = card.back.replace(/\s+/g, " ").trim();
      lines.push(`- **Front:** ${front}`);
      lines.push(`  - **Back:** ${back}`);
    }
  }

  const totalHighlights = input.highlightGroups.reduce(
    (sum, g) => sum + g.annotations.length,
    0,
  );
  if (totalHighlights > 0) {
    lines.push("");
    lines.push(`## PDF Highlights & Notes (${totalHighlights})`);
    for (const group of input.highlightGroups) {
      if (group.annotations.length === 0) continue;
      lines.push("");
      lines.push(`### ${group.documentTitle}`);
      for (const ann of group.annotations.slice(0, 40)) {
        const pagePrefix = ann.pageNumber ? `(p. ${ann.pageNumber}) ` : "";
        const quote = ann.quote?.replace(/\s+/g, " ").trim();
        const note = ann.note?.replace(/\s+/g, " ").trim();
        const label = ann.label?.replace(/\s+/g, " ").trim();
        if (quote && note) {
          lines.push(`- ${pagePrefix}"${quote}" — *Note:* ${note}`);
        } else if (quote) {
          lines.push(`- ${pagePrefix}"${quote}"`);
        } else if (note) {
          lines.push(`- ${pagePrefix}${label ? `**${label}:** ` : ""}${note}`);
        } else if (label) {
          lines.push(`- ${pagePrefix}${label}`);
        }
      }
    }
  }

  return lines.join("\n").trim() + "\n";
}

export async function buildStudyPackBundle(input: {
  subject?: string;
  missedQuestions: ReadonlyArray<MissedQuestionItem>;
  strugglingFlashcards?: ReadonlyArray<StrugglingFlashcardItem>;
}): Promise<{
  markdown: string;
  missedCount: number;
  highlightCount: number;
}> {
  const highlightGroups: StudyPackHighlightGroup[] = [];
  try {
    const docsRes = await listDocuments("", null, undefined, null, {
      kind: "file",
      limit: 20,
    });
    const subjectLower = input.subject?.trim().toLowerCase();
    const pdfDocs = docsRes.documents.filter((doc) => {
      const isPdf =
        doc.mimeType === "application/pdf" ||
        doc.filename.toLowerCase().endsWith(".pdf");
      if (!isPdf) return false;
      if (subjectLower) {
        return (doc.subject ?? "").trim().toLowerCase() === subjectLower;
      }
      return true;
    });

    const settled = await Promise.allSettled(
      pdfDocs.slice(0, 12).map(async (doc) => {
        const res = await listFileAnnotations(doc.id);
        return {
          documentTitle: doc.title || doc.filename,
          annotations: res.annotations.filter(
            (a) => a.quote || a.note || a.label,
          ),
        };
      }),
    );

    for (const result of settled) {
      if (result.status === "fulfilled" && result.value.annotations.length > 0) {
        highlightGroups.push(result.value);
      }
    }
  } catch {
    // Gracefully continue with missed questions even if PDF annotations fail to load
  }

  const highlightCount = highlightGroups.reduce(
    (sum, g) => sum + g.annotations.length,
    0,
  );
  const markdown = formatStudyPackMarkdown({
    subject: input.subject,
    missedQuestions: input.missedQuestions,
    strugglingFlashcards: input.strugglingFlashcards,
    highlightGroups,
  });

  return {
    markdown,
    missedCount: input.missedQuestions.length,
    highlightCount,
  };
}
