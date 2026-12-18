import {
  ApiError,
  DECK_SCHEMA_VERSION,
  QUIZ_SCHEMA_VERSION,
  type DeckDocumentV1,
  type QuizDocumentV1,
  type SeedStarterSpaceResponse,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import type { CoreContext } from "./context";
import { createDeck } from "./decks";
import { createQuiz } from "./quizzes";
import { validateFolderName, validateUuid } from "./validation";
import { createFolder } from "./workspaces";

export const STARTER_QUIZ_FILENAME = "bonsai-quick-start.quiz.json";
export const STARTER_DECK_FILENAME = "bonsai-quick-start.deck.json";
export const DEFAULT_STARTER_SPACE_NAME = "Quick Start";
export const DEFAULT_STARTER_SPACE_ICON = "🌱";

export function buildStarterQuizPayload(): QuizDocumentV1 {
  return {
    schemaVersion: QUIZ_SCHEMA_VERSION,
    kind: "quiz",
    title: "1-Minute Active Recall Warm-Up",
    description:
      "4 quick questions showing instant practice feedback, hints, KaTeX math, and a personalized AI handoff.",
    subject: "Study Skills",
    tags: ["starter", "active-recall"],
    settings: {
      defaultMode: "practice",
      shuffleQuestions: false,
      showHintsInPractice: true,
      allowSelfGradeInPractice: true,
    },
    items: [
      {
        id: "qs_q1",
        type: "mcq_single",
        topic: "Active Recall",
        difficulty: "easy",
        points: 1,
        prompt:
          "Which study habit produces the strongest long-term exam retention?",
        hint: "Think about the testing effect — pulling an answer from memory strengthens recall pathways.",
        options: [
          {
            id: "a",
            text: "Re-reading highlighted lecture notes the night before",
          },
          {
            id: "b",
            text: "Testing yourself from memory with spaced recall",
          },
          {
            id: "c",
            text: "Copying lecture slides word-for-word into a clean notebook",
          },
        ],
        solution: {
          optionId: "b",
          explanation:
            "Active retrieval forces your brain to reconstruct the concept, strengthening recall pathways far more effectively than passive re-reading.",
        },
      },
      {
        id: "qs_q2",
        type: "true_false",
        topic: "Spaced Repetition",
        difficulty: "easy",
        points: 1,
        prompt:
          "In the forgetting curve $R = e^{-t/S}$, reviewing a concept right before you forget it increases memory stability $S$ so the next review interval grows longer.",
        allowNotGiven: false,
        hint: "Each successful recall makes the memory trace decay more slowly.",
        solution: {
          answer: "true",
          explanation:
            "True! Every spaced review increases stability $S$, which is why Bonsai's SM-2 scheduler spaces cards out from 1 day to 6 days to weeks.",
        },
      },
      {
        id: "qs_q3",
        type: "fill_blank",
        topic: "Exam Readiness",
        difficulty: "medium",
        points: 2,
        prompt: "Complete Bonsai's core exam-prep loop:",
        template:
          "Practice with quizzes, turn weak spots into a {{b1}} bank, and review due cards with {{b2}} repetition.",
        blanks: [
          {
            id: "b1",
            mode: "select",
            options: ["mistake", "archive", "blank"],
            placeholder: "choose…",
          },
          {
            id: "b2",
            mode: "select",
            options: ["spaced", "random", "passive"],
            placeholder: "choose…",
          },
        ],
        hint: "Bonsai automatically gathers missed questions so you can drill them before exam day.",
        solution: {
          answers: {
            b1: "mistake",
            b2: "spaced",
          },
          explanation:
            "Missed questions automatically flow into your Mistake Bank so you can launch targeted retry drills alongside spaced-repetition flashcards.",
        },
      },
      {
        id: "qs_q4",
        type: "short_answer",
        topic: "Your Study Goal",
        difficulty: "easy",
        points: 1,
        prompt:
          "What topic, class, or exam are you actually preparing for right now?",
        placeholder:
          "e.g. Organic Chemistry mechanisms, Linear Algebra eigenvalues, or Biology midterm…",
        maxLength: 240,
        grading: "manual",
        caseSensitive: false,
        trim: true,
        hint: "Write 1 short sentence. Your connected AI can use this to build your first tailored practice quiz inside Bonsai.",
        solution: {
          modelAnswer:
            "Any topic, class, or exam you are studying right now. There is no wrong answer.",
          rubric: [
            {
              criterion:
                "Shared a real topic, class, or exam they want to practice.",
              points: 1,
            },
          ],
          explanation:
            "Your connected AI (Claude, ChatGPT, or Gemini via MCP) can read this answer, leave coaching feedback here, and generate a custom 5-question practice quiz on your exact topic.",
        },
      },
    ],
  };
}

export function buildStarterDeckPayload(): DeckDocumentV1 {
  return {
    schemaVersion: DECK_SCHEMA_VERSION,
    kind: "deck",
    title: "1-Minute Spaced Repetition Starter",
    description:
      "4 bite-sized flashcards demonstrating Markdown, KaTeX math, hints, and SM-2 spaced repetition.",
    subject: "Study Skills",
    tags: ["starter", "spaced-repetition"],
    cards: [
      {
        id: "qs_c1",
        topic: "Active Recall",
        front: "Why does **active recall** beat passive re-reading?",
        back: "Retrieving an answer from memory strengthens neural pathways (**the testing effect**), whereas re-reading only creates an illusion of familiarity.",
        hint: "Think about what your brain actually has to do during an exam.",
      },
      {
        id: "qs_c2",
        topic: "Spaced Repetition",
        front:
          "In the forgetting curve $R = e^{-t/S}$, what do $t$ and $S$ represent?",
        back: "- **$t$**: time elapsed since your last review\n- **$S$**: memory stability (how slowly you forget)\n\nEach successful recall increases $S$, lengthening the gap before your next review.",
        hint: "One measures elapsed time, the other measures memory strength.",
      },
      {
        id: "qs_c3",
        topic: "Mistake Bank",
        front: "What happens when you miss a question in a Bonsai quiz?",
        back: "It is automatically saved to your **Mistake Bank** (along with your confidence rating) so you can generate a focused retry drill on weak topics.",
        hint: "No manual copy-pasting of wrong answers required.",
      },
      {
        id: "qs_c4",
        topic: "AI Study Workflow",
        front:
          "How can your AI agent (ChatGPT, Claude, or Cursor) study with you in Bonsai?",
        back: "Connect Bonsai's **MCP server** in Settings → Integrations. Your agent can read your PDFs & rubrics, inspect missed questions, and create custom quizzes or flashcards right inside your Space.",
        hint: "Check Settings → Integrations anytime.",
      },
    ],
  };
}

export interface SeedStarterSpaceInput {
  spaceId?: unknown;
  spaceName?: unknown;
  spaceIcon?: unknown;
}

/**
 * Idempotently seeds a 1-minute interactive Starter Quiz + Flashcard Deck into
 * either the provided Space (`spaceId`) or a freshly created "Quick Start" Space
 * so no real signup ever lands on an empty workspace.
 */
export async function seedStarterSpace(
  ctx: CoreContext,
  input: SeedStarterSpaceInput = {},
): Promise<SeedStarterSpaceResponse> {
  assertPermission(ctx.actor, "documents:write");
  assertPermission(ctx.actor, "folders:write");

  const existingDocs = await store.findDocumentsByFilenames(
    ctx.db,
    ctx.actor.workspaceId,
    [STARTER_QUIZ_FILENAME, STARTER_DECK_FILENAME],
  );
  const existingQuiz = existingDocs.find(
    (doc) => doc.filename === STARTER_QUIZ_FILENAME,
  );
  const existingDeck = existingDocs.find(
    (doc) => doc.filename === STARTER_DECK_FILENAME,
  );

  let targetSpaceId: string | null = null;
  let targetSpaceName: string = DEFAULT_STARTER_SPACE_NAME;

  if (input.spaceId !== undefined && input.spaceId !== null && input.spaceId !== "") {
    const validatedSpaceId = validateUuid(
      input.spaceId,
      "INVALID_FOLDER_ID",
      "space ID",
    );
    const folder = await store.getFolder(
      ctx.db,
      ctx.actor.workspaceId,
      validatedSpaceId,
    );
    if (!folder) {
      throw new ApiError(404, "FOLDER_NOT_FOUND", "Space not found.");
    }
    targetSpaceId = folder.id;
    targetSpaceName = folder.name;
  }

  if (existingQuiz && existingDeck) {
    const folderId = existingQuiz.folder_id ?? existingDeck.folder_id;
    if (folderId) {
      const folder = await store.getFolder(
        ctx.db,
        ctx.actor.workspaceId,
        folderId,
      );
      if (folder) {
        targetSpaceId = folder.id;
        targetSpaceName = folder.name;
      }
    }
    if (!targetSpaceId) {
      const folders = await store.listFolders(ctx.db, ctx.actor.workspaceId);
      const rootFolder = folders.find((f) => f.parent_id === null);
      if (rootFolder) {
        targetSpaceId = rootFolder.id;
        targetSpaceName = rootFolder.name;
      } else {
        const created = await createFolder(ctx, {
          name: DEFAULT_STARTER_SPACE_NAME,
          icon: DEFAULT_STARTER_SPACE_ICON,
        });
        targetSpaceId = created.id;
        targetSpaceName = created.name;
      }
    }
    return {
      spaceId: targetSpaceId,
      spaceName: targetSpaceName,
      quizId: existingQuiz.id,
      deckId: existingDeck.id,
      alreadySeeded: true,
    };
  }

  if (!targetSpaceId) {
    const existingFolderId = existingQuiz?.folder_id ?? existingDeck?.folder_id;
    if (existingFolderId) {
      const folder = await store.getFolder(
        ctx.db,
        ctx.actor.workspaceId,
        existingFolderId,
      );
      if (folder) {
        targetSpaceId = folder.id;
        targetSpaceName = folder.name;
      }
    }
  }

  if (!targetSpaceId) {
    const desiredName =
      input.spaceName !== undefined &&
      input.spaceName !== null &&
      String(input.spaceName).trim().length > 0
        ? validateFolderName(input.spaceName)
        : DEFAULT_STARTER_SPACE_NAME;
    const desiredIcon =
      typeof input.spaceIcon === "string" && input.spaceIcon.trim().length > 0
        ? input.spaceIcon.trim()
        : DEFAULT_STARTER_SPACE_ICON;

    const folders = await store.listFolders(ctx.db, ctx.actor.workspaceId);
    const matchingRoot = folders.find(
      (f) =>
        f.parent_id === null &&
        f.name.toLowerCase() === desiredName.toLowerCase(),
    );
    if (matchingRoot) {
      targetSpaceId = matchingRoot.id;
      targetSpaceName = matchingRoot.name;
    } else {
      const createdSpace = await createFolder(ctx, {
        name: desiredName,
        icon: desiredIcon,
      });
      targetSpaceId = createdSpace.id;
      targetSpaceName = createdSpace.name;
    }
  }

  const [quizId, deckId] = await Promise.all([
    existingQuiz
      ? Promise.resolve(existingQuiz.id)
      : createQuiz(ctx, {
          quiz: buildStarterQuizPayload(),
          filename: STARTER_QUIZ_FILENAME,
          folderId: targetSpaceId,
          visibility: "private",
          changeSummary: "Seeded 1-minute onboarding starter quiz",
        }).then((res) => res.document.id),
    existingDeck
      ? Promise.resolve(existingDeck.id)
      : createDeck(ctx, {
          deck: buildStarterDeckPayload(),
          filename: STARTER_DECK_FILENAME,
          folderId: targetSpaceId,
          visibility: "private",
          changeSummary: "Seeded 1-minute onboarding starter deck",
        }).then((res) => res.document.id),
  ]);

  return {
    spaceId: targetSpaceId,
    spaceName: targetSpaceName,
    quizId,
    deckId,
    alreadySeeded: false,
  };
}
