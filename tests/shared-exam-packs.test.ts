import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import type {
  CloneExamPackResponse,
  DocumentMetadata,
  ExamDetail,
  FolderRecord,
  PublicSharedExamPackResponse,
  QuizAttemptDetail,
} from "../packages/contracts/src/index";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

const origin = "http://localhost:8787";

function getSetCookies(headers: Headers): string[] {
  const fn = (headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  if (typeof fn === "function") return fn.call(headers);
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function extractCookieHeader(response: Response): string {
  return getSetCookies(response.headers)
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

function mgmtFetch(path: string, init: RequestInit = {}) {
  return management.fetch(new Request(origin + path, init), bindings);
}

async function signUpUser(email: string, name: string) {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      password: "exam-pack-password-12345",
    }),
  });
  expect(res.status).toBe(200);
  const cookie = extractCookieHeader(res);
  const sessRes = await mgmtFetch("/v1/session", { headers: { Cookie: cookie } });
  const sess = (await sessRes.json()) as {
    activeWorkspace: { id: string };
  };
  return { cookie, workspaceId: sess.activeWorkspace.id };
}

beforeAll(async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
});

describe("Shared Exam Packs (/e/:id) & 1-Click Clone", () => {
  it("shares an exam pack with selected materials, enforces privacy on unbundled files, grades guest quiz, and clones the entire pack", async () => {
    const owner = await signUpUser("exam-owner@example.com", "Exam Owner");
    const student = await signUpUser("exam-student@example.com", "Exam Student");

    // 1. Owner creates a Space
    const spaceRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: {
        Cookie: owner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Physics 101", icon: "⚛️" }),
    });
    expect(spaceRes.status).toBe(201);
    const space = (await spaceRes.json()) as FolderRecord;

    // 2. Owner creates a Quiz, a Flashcard Deck, and an unbundled secret Markdown note in that Space
    const quizRes = await mgmtFetch("/v1/quizzes", {
      method: "POST",
      headers: {
        Cookie: owner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        folderId: space.id,
        quiz: {
          schemaVersion: 1,
          kind: "quiz",
          title: "Kinematics Diagnostic",
          subject: "Physics",
          items: [
            {
              id: "q1",
              type: "mcq_single",
              prompt: "What is the SI unit of velocity?",
              points: 2,
              topic: "Kinematics",
              options: [
                { id: "a", text: "m/s" },
                { id: "b", text: "m/s^2" },
              ],
              solution: { optionId: "a", explanation: "Meters per second." },
            },
          ],
        },
      }),
    });
    expect(quizRes.status).toBe(201);
    const { document: quizDoc } = (await quizRes.json()) as {
      document: DocumentMetadata;
    };

    const deckRes = await mgmtFetch("/v1/decks", {
      method: "POST",
      headers: {
        Cookie: owner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        folderId: space.id,
        deck: {
          schemaVersion: 1,
          kind: "deck",
          title: "Kinematics Formulas",
          subject: "Physics",
          cards: [
            { id: "c1", front: "Average velocity", back: "$v = \\Delta x / \\Delta t$" },
            { id: "c2", front: "Newton's Second Law", back: "$F = ma$" },
          ],
        },
      }),
    });
    expect(deckRes.status).toBe(201);
    const { document: deckDoc } = (await deckRes.json()) as {
      document: DocumentMetadata;
    };

    const secretForm = new FormData();
    secretForm.append(
      "file",
      new File(["# Private diary"], "private.md", { type: "text/markdown" }),
    );
    secretForm.append("folderId", space.id);
    secretForm.append("title", "Private Unshared Note");
    const secretRes = await mgmtFetch("/v1/files", {
      method: "POST",
      headers: { Cookie: owner.cookie },
      body: secretForm,
    });
    expect(secretRes.status).toBe(201);
    const secretDoc = (await secretRes.json()) as DocumentMetadata;

    // 3. Owner creates an Exam (defaults to private)
    const examRes = await mgmtFetch("/v1/exams", {
      method: "POST",
      headers: {
        Cookie: owner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        spaceId: space.id,
        title: "Midterm 1",
        examDate: "2027-03-15",
        totalMarks: 100,
        weightPercent: 25,
        rubricNotes: "Calculators allowed. Show all steps.",
        topics: [
          { title: "1D Kinematics", marksWeight: 40 },
          { title: "Newton's Laws", marksWeight: 60 },
        ],
      }),
    });
    expect(examRes.status).toBe(201);
    const exam = (await examRes.json()) as ExamDetail;
    expect(exam.visibility).toBe("private");
    expect(exam.sharedDocumentIds).toEqual([]);

    // 4. Private exam pack is blocked publicly and cannot be cloned by another user
    const privatePublicGet = await mgmtFetch(`/v1/public/exams/${exam.id}`);
    expect(privatePublicGet.status).toBe(404);

    const privateCloneAttempt = await mgmtFetch(`/v1/exams/${exam.id}/clone`, {
      method: "POST",
      headers: { Cookie: student.cookie },
    });
    expect(privateCloneAttempt.status).toBe(404);

    // 5. Owner publishes the Exam Pack with ONLY quizDoc and deckDoc bundled
    const shareRes = await mgmtFetch(`/v1/exams/${exam.id}`, {
      method: "PATCH",
      headers: {
        Cookie: owner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        visibility: "unlisted",
        sharedDocumentIds: [quizDoc.id, deckDoc.id],
      }),
    });
    expect(shareRes.status).toBe(200);
    const sharedExam = (await shareRes.json()) as ExamDetail;
    expect(sharedExam.visibility).toBe("unlisted");
    expect(sharedExam.sharedDocumentIds).toEqual([quizDoc.id, deckDoc.id]);

    // 6. Unauthenticated guest loads public Exam Pack
    const publicPackRes = await mgmtFetch(`/v1/public/exams/${exam.id}`);
    expect(publicPackRes.status).toBe(200);
    const publicPack = (await publicPackRes.json()) as PublicSharedExamPackResponse;
    expect(publicPack.exam.title).toBe("Midterm 1");
    expect(publicPack.exam.spaceName).toBe("Physics 101");
    expect(publicPack.exam.topics).toHaveLength(2);
    expect(publicPack.materials.map((m) => m.id)).toEqual([
      quizDoc.id,
      deckDoc.id,
    ]);

    // 7. Unbundled secret document MUST return 404 through the exam pack endpoint
    const secretLeakRes = await mgmtFetch(
      `/v1/public/exams/${exam.id}/documents/${secretDoc.id}`,
    );
    expect(secretLeakRes.status).toBe(404);

    // 8. Guest can load bundled deck and bundled quiz (with solutions stripped!) and grade quiz
    const bundledDeckRes = await mgmtFetch(
      `/v1/public/exams/${exam.id}/documents/${deckDoc.id}`,
    );
    expect(bundledDeckRes.status).toBe(200);
    const bundledDeck = (await bundledDeckRes.json()) as {
      kind: string;
      deck: { cards: unknown[] };
    };
    expect(bundledDeck.kind).toBe("deck");
    expect(bundledDeck.deck.cards).toHaveLength(2);

    const bundledQuizRes = await mgmtFetch(
      `/v1/public/exams/${exam.id}/documents/${quizDoc.id}`,
    );
    expect(bundledQuizRes.status).toBe(200);
    const bundledQuiz = (await bundledQuizRes.json()) as {
      kind: string;
      solutionsStripped: boolean;
      quiz: { items: Array<{ solution?: unknown }> };
    };
    expect(bundledQuiz.kind).toBe("quiz");
    expect(bundledQuiz.solutionsStripped).toBe(true);
    expect(bundledQuiz.quiz.items[0].solution).toBeUndefined();

    const gradeRes = await mgmtFetch(
      `/v1/public/exams/${exam.id}/quizzes/${quizDoc.id}/grade`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers: { q1: "a" },
          mode: "practice",
          durationSec: 18,
        }),
      },
    );
    expect(gradeRes.status).toBe(200);
    const graded = (await gradeRes.json()) as QuizAttemptDetail;
    expect(graded.scorePercent).toBe(100);
    expect(graded.finalScore).toBe(2);

    // 9. Dynamic OG SVG works for shared exam packs
    const ogRes = await mgmtFetch(`/og/shared/exam/${exam.id}.svg`);
    expect(ogRes.status).toBe(200);
    expect(ogRes.headers.get("content-type")).toContain("image/svg+xml");
    const svgText = await ogRes.text();
    expect(svgText).toContain("SHARED EXAM PACK");
    expect(svgText).toContain("Midterm 1");

    // 10. Student clones the entire Exam Pack into their own workspace in 1 click
    const cloneRes = await mgmtFetch(`/v1/exams/${exam.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(cloneRes.status).toBe(201);
    const cloned = (await cloneRes.json()) as CloneExamPackResponse;
    expect(cloned.sourceExamId).toBe(exam.id);
    expect(cloned.folder.name).toBe("Physics 101");
    expect(cloned.exam.title).toBe("Midterm 1");
    expect(cloned.exam.visibility).toBe("private");
    expect(cloned.exam.topics).toHaveLength(2);
    expect(cloned.clonedDocuments).toHaveLength(2);
    expect(cloned.clonedDocuments.map((d) => d.kind).sort()).toEqual([
      "deck",
      "quiz",
    ]);

    // 11. Clone count incremented on source exam pack
    const refreshedPackRes = await mgmtFetch(`/v1/public/exams/${exam.id}`);
    const refreshedPack =
      (await refreshedPackRes.json()) as PublicSharedExamPackResponse;
    expect(refreshedPack.exam.cloneCount).toBe(1);
  });
});
