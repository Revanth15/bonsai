import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import type {
  CreatedApiKey,
  ExamDetail,
  ExamListResponse,
  FolderRecord,
  GrowthSummaryResponse,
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

async function signUpUser(email: string, name = "Exam Student") {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      password: "exam-password-12345",
    }),
  });
  expect(res.status).toBe(200);
  return { cookie: extractCookieHeader(res) };
}

async function createApiKey(cookie: string): Promise<string> {
  const res = await mgmtFetch("/v1/api-keys", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: origin,
    },
    body: JSON.stringify({
      name: "Exam MCP Key",
      scopes: [
        "documents:read",
        "documents:write",
        "documents:delete",
        "attempts:read",
        "attempts:write",
      ],
    }),
  });
  expect(res.status).toBe(201);
  const created = (await res.json()) as CreatedApiKey;
  return created.key;
}

async function mcpCall(
  apiKey: string,
  name: string,
  args: Record<string, unknown>,
) {
  const res = await mgmtFetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${apiKey}`,
      "MCP-Protocol-Version": "2025-06-18",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  expect(res.status).toBe(200);
  const json = (await res.json()) as {
    result?: {
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
      content?: Array<{ type: string; text?: string }>;
    };
    error?: { message: string };
  };
  expect(json.error).toBeUndefined();
  expect(json.result?.isError).not.toBe(true);
  return json.result?.structuredContent as Record<string, unknown>;
}

describe("Space Exams, Rubrics, Syllabus Checklists & Mark-Gain Prioritization", () => {
  beforeAll(async () => {
    await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  });

  beforeEach(async () => {
    await bindings.DB.exec(
      "DELETE FROM exam_syllabus_topics; DELETE FROM space_exams; DELETE FROM quiz_attempt_items; DELETE FROM quiz_attempts; DELETE FROM documents; DELETE FROM folders;",
    );
  });

  it("computes exam readiness, highest-ROI potential marks gain, and surfaces exams in Growth & MCP", async () => {
    const { cookie } = await signUpUser("exams-student@example.com");
    const apiKey = await createApiKey(cookie);

    // 1. Create Physics Space
    const folderRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({ name: "Physics", icon: "⚛️" }),
    });
    expect(folderRes.status).toBe(201);
    const space = (await folderRes.json()) as FolderRecord;

    // 1b. Upload a rubric file into the Physics Space
    const rubricForm = new FormData();
    rubricForm.append(
      "file",
      new File(["Midterm grading rubric: show units and diagrams."], "midterm-rubric.md", {
        type: "text/markdown",
      }),
    );
    rubricForm.append("folderId", space.id);
    rubricForm.append("subject", "Physics");
    const uploadRubricRes = await mgmtFetch("/v1/files", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin },
      body: rubricForm,
    });
    expect(uploadRubricRes.status).toBe(201);
    const rubricFile = (await uploadRubricRes.json()) as {
      id: string;
      filename: string;
    };

    // 2. Create Midterm 1 with rubric, attached rubric file & weighted syllabus topics (total 100 marks)
    const futureDate = new Date(Date.now() + 5 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const createExamRes = await mgmtFetch("/v1/exams", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({
        spaceId: space.id,
        title: "Physics Midterm 1",
        examDate: futureDate,
        totalMarks: 100,
        weightPercent: 30,
        rubricNotes:
          "Section A: 20 MCQs (40 marks). Section B: 3 derivations (60 marks). Show all units.",
        rubricDocumentId: rubricFile.id,
        topics: [
          {
            title: "Kinematics",
            description: "1D & 2D projectile motion",
            marksWeight: 30,
          },
          {
            title: "Electromagnetism",
            description: "Faraday's law, Lenz's law & induction",
            marksWeight: 50,
          },
          {
            title: "Optics",
            description: "Thin lenses & refraction",
            marksWeight: 20,
          },
        ],
      }),
    });
    expect(createExamRes.status).toBe(201);
    const createdExam = (await createExamRes.json()) as ExamDetail;
    expect(createdExam.title).toBe("Physics Midterm 1");
    expect(createdExam.spaceName).toBe("Physics");
    expect(createdExam.daysUntilExam).toBe(5);
    expect(createdExam.rubricDocumentId).toBe(rubricFile.id);
    expect(createdExam.rubricDocument?.filename).toBe("midterm-rubric.md");
    expect(createdExam.deepLinks.prompt).toContain(rubricFile.id);
    expect(createdExam.topics).toHaveLength(3);
    expect(createdExam.readinessPercent).toBe(0);
    expect(createdExam.potentialMarksGain).toBe(100);

    // 3. Create a quiz inside the Physics Space and submit an attempt:
    //    - Kinematics: 1/1 correct (100% mastery on 30 marks -> 0 marks gain)
    //    - Electromagnetism: 2/5 points (40% mastery on 50 marks -> +30 marks gain!)
    //    - Optics: unpracticed (0% mastery on 20 marks -> +20 marks gain!)
    const quizRes = await mgmtFetch("/v1/quizzes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({
        folderId: space.id,
        subject: "Physics",
        quiz: {
          schemaVersion: 1,
          kind: "quiz",
          title: "Physics Diagnostic",
          items: [
            {
              id: "q1",
              type: "mcq_single",
              topic: "Kinematics",
              points: 2,
              prompt: "Acceleration due to gravity on Earth?",
              options: [
                { id: "a", text: "9.8 m/s^2" },
                { id: "b", text: "1.6 m/s^2" },
              ],
              solution: { optionId: "a" },
            },
            {
              id: "q2",
              type: "mcq_single",
              topic: "Electromagnetism",
              points: 2,
              prompt: "Unit of magnetic flux?",
              options: [
                { id: "a", text: "Weber" },
                { id: "b", text: "Joule" },
              ],
              solution: { optionId: "a" },
            },
            {
              id: "q3",
              type: "mcq_single",
              topic: "Electromagnetism",
              points: 3,
              prompt: "Lenz's law enforces conservation of?",
              options: [
                { id: "a", text: "Energy" },
                { id: "b", text: "Mass" },
              ],
              solution: { optionId: "a" },
            },
          ],
        },
      }),
    });
    expect(quizRes.status).toBe(201);
    const createdQuiz = (await quizRes.json()) as {
      document: { id: string };
    };

    const startAttemptRes = await mgmtFetch(
      `/v1/quizzes/${createdQuiz.document.id}/attempts`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: origin,
        },
        body: JSON.stringify({ mode: "practice" }),
      },
    );
    expect(startAttemptRes.status).toBe(201);
    const attempt = (await startAttemptRes.json()) as {
      id: string;
      version: number;
    };

    const submitRes = await mgmtFetch(`/v1/attempts/${attempt.id}/submit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: origin,
        "If-Match": `"${attempt.version}"`,
      },
      body: JSON.stringify({
        answers: {
          q1: "a", // Kinematics: 2/2 (100%)
          q2: "a", // Electromagnetism: 2/2
          q3: "b", // Electromagnetism: 0/3 -> total 2/5 = 40%
        },
      }),
    });
    expect(submitRes.status).toBe(200);

    // 4. Verify live exam readiness & ROI mark-gain ranking
    const examDetailRes = await mgmtFetch(`/v1/exams/${createdExam.id}`, {
      headers: { Cookie: cookie },
    });
    expect(examDetailRes.status).toBe(200);
    const detail = (await examDetailRes.json()) as ExamDetail;

    // Weighted readiness = (30*100 + 50*40 + 20*0) / 100 = 50%
    expect(detail.readinessPercent).toBe(50);
    expect(detail.estimatedMarks).toBe(50);
    expect(detail.potentialMarksGain).toBe(50);
    expect(detail.practicedTopicsCount).toBe(2);
    expect(detail.unpracticedTopicsCount).toBe(1);

    // Top priority should be Electromagnetism (+30 marks), then Optics (+20 marks)
    expect(detail.topPriorityTopics[0]?.title).toBe("Electromagnetism");
    expect(detail.topPriorityTopics[0]?.potentialMarksGain).toBe(30);
    expect(detail.topPriorityTopics[1]?.title).toBe("Optics");
    expect(detail.topPriorityTopics[1]?.status).toBe("unpracticed");
    expect(detail.topPriorityTopics[1]?.potentialMarksGain).toBe(20);

    // 5. Toggle checklist item & verify Growth summary includes upcomingExams
    const kinematicsTopic = detail.topics.find((t) => t.title === "Kinematics")!;
    const toggleRes = await mgmtFetch(
      `/v1/exams/${createdExam.id}/topics/${kinematicsTopic.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: origin,
        },
        body: JSON.stringify({ isCovered: true }),
      },
    );
    expect(toggleRes.status).toBe(200);
    const afterToggle = (await toggleRes.json()) as ExamDetail;
    expect(afterToggle.coveredTopicsCount).toBe(1);

    const growthRes = await mgmtFetch("/v1/analytics/growth?days=30", {
      headers: { Cookie: cookie },
    });
    expect(growthRes.status).toBe(200);
    const growth = (await growthRes.json()) as GrowthSummaryResponse;
    expect(growth.upcomingExams).toHaveLength(1);
    expect(growth.upcomingExams?.[0]?.title).toBe("Physics Midterm 1");
    expect(growth.upcomingExams?.[0]?.potentialMarksGain).toBe(50);

    // 6. Verify MCP get_space_context & dedicated exam MCP tools
    const spaceCtx = await mcpCall(apiKey, "get_space_context", {
      spaceName: "Physics",
    });
    const ctxExams = spaceCtx.exams as ExamDetail[];
    expect(ctxExams).toHaveLength(1);
    expect(ctxExams[0]?.rubricNotes).toContain("Show all units");
    expect(ctxExams[0]?.topPriorityTopics[0]?.title).toBe("Electromagnetism");

    const mcpCreated = (await mcpCall(apiKey, "create_exam", {
      spaceName: "Physics",
      title: "Final Exam",
      totalMarks: 120,
      rubricNotes: "Comprehensive cumulative final.",
      topics: [{ title: "Thermodynamics", marksWeight: 40 }],
    })) as unknown as ExamDetail;
    expect(mcpCreated.title).toBe("Final Exam");

    const mcpListed = (await mcpCall(apiKey, "list_exams", {
      spaceName: "Physics",
    })) as unknown as ExamListResponse;
    expect(mcpListed.exams).toHaveLength(2);

    const mcpFetchedById = (await mcpCall(apiKey, "list_exams", {
      examId: mcpCreated.id,
    })) as unknown as ExamDetail;
    expect(mcpFetchedById.id).toBe(mcpCreated.id);
    expect(mcpFetchedById.title).toBe("Final Exam");

    const mcpUpdated = (await mcpCall(apiKey, "update_exam", {
      examId: mcpCreated.id,
      addTopics: [{ title: "Quantum Mechanics", marksWeight: 30 }],
    })) as unknown as ExamDetail;
    expect(mcpUpdated.topics).toHaveLength(2);

    const mcpDeleted = await mcpCall(apiKey, "delete_exam", {
      examId: mcpCreated.id,
    });
    expect(mcpDeleted.deleted).toBe(true);
  });
});
