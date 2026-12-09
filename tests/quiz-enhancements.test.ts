import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import type {
  CreatedApiKey,
  MistakeBankResponse,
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

async function signUpUser(email: string, name = "Physics Student") {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      password: "quiz-enhancements-12345",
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
      name: "Quiz Enhancements MCP Key",
      scopes: ["documents:read", "documents:write", "attempts:read", "attempts:write"],
    }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as CreatedApiKey;
  return body.key;
}

// 1x1 valid PNG bytes
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe("Quiz Confidence Tags & Handwritten Work Photos", () => {
  beforeAll(async () => {
    await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  });

  it("persists confidence tags, detects lucky guesses, uploads handwritten photos, and returns native image blocks via MCP get_attempt_detail", async () => {
    const { cookie } = await signUpUser("handwritten@example.com");
    const apiKey = await createApiKey(cookie);

    // 1. Create a quiz with objective + free_response items
    const createRes = await mgmtFetch("/v1/quizzes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({
        subject: "Physics",
        quiz: {
          schemaVersion: 1,
          kind: "quiz",
          title: "Kinematics Check",
          items: [
            {
              id: "q1",
              type: "mcq_single",
              prompt: "What is the SI unit of force?",
              topic: "Mechanics",
              points: 1,
              options: [
                { id: "a", text: "Newton" },
                { id: "b", text: "Joule" },
              ],
              solution: { optionId: "a" },
            },
            {
              id: "q2",
              type: "mcq_single",
              prompt: "Acceleration due to gravity near Earth's surface?",
              topic: "Mechanics",
              points: 1,
              options: [
                { id: "a", text: "9.8 m/s²" },
                { id: "b", text: "3.14 m/s²" },
              ],
              solution: { optionId: "a" },
            },
            {
              id: "q3",
              type: "free_response",
              prompt: "Derive $v^2 = u^2 + 2as$ from constant acceleration.",
              topic: "Kinematics",
              points: 4,
              solution: {
                modelAnswer: "Eliminate t between v = u + at and s = ut + 1/2 at^2.",
                rubric: [
                  { criterion: "Correctly expresses t = (v - u)/a", points: 2 },
                  { criterion: "Substitutes into displacement equation", points: 2 },
                ],
              },
            },
          ],
        },
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { document: { id: string } };
    const quizId = created.document.id;

    // 2. Start an attempt
    const startRes = await mgmtFetch(`/v1/quizzes/${quizId}/attempts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({ mode: "practice" }),
    });
    expect(startRes.status).toBe(201);
    const started = (await startRes.json()) as QuizAttemptDetail;

    // 3. Upload a handwritten derivation photo to q3
    const form = new FormData();
    form.set("questionId", "q3");
    form.set(
      "file",
      new File([TINY_PNG], "derivation.png", { type: "image/png" }),
    );
    const uploadRes = await mgmtFetch(`/v1/attempts/${started.id}/attachments`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin },
      body: form,
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as {
      attachment: { id: string; url: string; filename: string };
      attachments: Record<string, Array<{ id: string }>>;
    };
    expect(uploaded.attachment.filename).toBe("derivation.png");
    expect(uploaded.attachments.q3).toHaveLength(1);

    // 4. Verify the uploaded photo can be fetched back
    const fetchPhotoRes = await mgmtFetch(
      `/v1/attempts/${started.id}/attachments/${uploaded.attachment.id}`,
      { headers: { Cookie: cookie } },
    );
    expect(fetchPhotoRes.status).toBe(200);
    expect(fetchPhotoRes.headers.get("content-type")).toBe("image/png");
    const fetchedBytes = new Uint8Array(await fetchPhotoRes.arrayBuffer());
    expect(fetchedBytes.byteLength).toBe(TINY_PNG.byteLength);

    // 5. Save progress with confidence tags (q1: guessed + right = lucky guess; q2: sure + wrong)
    const patchRes = await mgmtFetch(`/v1/attempts/${started.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "If-Match": `"${started.version}"`,
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({
        answers: { q1: "a", q2: "b", q3: "See attached handwritten work." },
        confidence: { q1: "guessed", q2: "sure", q3: "unsure" },
        durationSec: 45,
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { version: number };

    // 6. Submit the attempt
    const submitRes = await mgmtFetch(`/v1/attempts/${started.id}/submit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "If-Match": `"${patched.version}"`,
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({
        answers: { q1: "a", q2: "b", q3: "See attached handwritten work." },
        confidence: { q1: "guessed", q2: "sure", q3: "unsure" },
        durationSec: 60,
      }),
    });
    expect(submitRes.status).toBe(200);
    const submitted = (await submitRes.json()) as QuizAttemptDetail;
    expect(submitted.luckyGuessCount).toBe(1);
    const q1Item = submitted.items.find((i) => i.questionId === "q1");
    const q2Item = submitted.items.find((i) => i.questionId === "q2");
    const q3Item = submitted.items.find((i) => i.questionId === "q3");
    expect(q1Item?.confidence).toBe("guessed");
    expect(q2Item?.confidence).toBe("sure");
    expect(q3Item?.confidence).toBe("unsure");
    expect(q3Item?.attachments).toHaveLength(1);

    // 7. Verify Mistake Bank surfaces confidence on missed question q2
    const mistakesRes = await mgmtFetch("/v1/analytics/mistakes", {
      headers: { Cookie: cookie },
    });
    expect(mistakesRes.status).toBe(200);
    const mistakes = (await mistakesRes.json()) as MistakeBankResponse;
    const missedQ2 = mistakes.mistakes.find((m) => m.questionId === "q2");
    expect(missedQ2?.confidence).toBe("sure");

    // 8. Verify MCP get_attempt_detail returns native image block for q3 handwritten photo
    const mcpRes = await mgmtFetch("/mcp", {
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
        params: {
          name: "get_attempt_detail",
          arguments: { attemptId: started.id },
        },
      }),
    });
    expect(mcpRes.status).toBe(200);
    const mcpBody = (await mcpRes.json()) as {
      result: {
        content: Array<{
          type: string;
          text?: string;
          data?: string;
          mimeType?: string;
        }>;
        structuredContent: {
          attempt: { luckyGuessCount: number };
          items: Array<{
            questionId: string;
            confidence: string | null;
            isLuckyGuess: boolean;
          }>;
        };
      };
    };
    expect(mcpBody.result.structuredContent.attempt.luckyGuessCount).toBe(1);
    expect(
      mcpBody.result.structuredContent.items.find((i) => i.questionId === "q1")
        ?.isLuckyGuess,
    ).toBe(true);
    const imageBlock = mcpBody.result.content.find((c) => c.type === "image");
    expect(imageBlock).toBeDefined();
    expect(imageBlock?.mimeType).toBe("image/png");
    expect(imageBlock?.data).toBeTruthy();
  });

  it("enforces workspace storage quota on handwritten photo uploads and reclaims bytes on photo or quiz delete", async () => {
    const { cookie } = await signUpUser("handwritten-quota@example.com");

    // Helper to read workspace id & storageUsedBytes from /v1/workspace
    const getWorkspace = async () => {
      const res = await mgmtFetch("/v1/workspace", {
        headers: { Cookie: cookie },
      });
      expect(res.status).toBe(200);
      return (await res.json()) as {
        id: string;
        storageUsedBytes: number;
      };
    };

    const initialWs = await getWorkspace();
    const workspaceId = initialWs.id;
    expect(initialWs.storageUsedBytes).toBe(0);

    // 1. Create a quiz and start an attempt
    const createRes = await mgmtFetch("/v1/quizzes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({
        subject: "Physics",
        quiz: {
          schemaVersion: 1,
          kind: "quiz",
          title: "Quota Photo Quiz",
          items: [
            {
              id: "q1",
              type: "free_response",
              prompt: "Show your derivation.",
              points: 4,
              solution: {
                modelAnswer: "Steps.",
                rubric: [{ criterion: "Clear steps", points: 4 }],
              },
            },
          ],
        },
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      document: { id: string; version: number; sizeBytes: number };
    };
    const quizId = created.document.id;
    const afterQuizWs = await getWorkspace();
    const quizStorageBytes = afterQuizWs.storageUsedBytes;
    expect(quizStorageBytes).toBeGreaterThan(0);

    const startRes = await mgmtFetch(`/v1/quizzes/${quizId}/attempts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: origin,
      },
      body: JSON.stringify({ mode: "practice" }),
    });
    expect(startRes.status).toBe(201);
    const started = (await startRes.json()) as QuizAttemptDetail;

    // 2. Upload a handwritten photo -> storage_used_bytes increases by TINY_PNG.byteLength
    const uploadPhoto = async (bytes: Uint8Array, name = "work.png") => {
      const form = new FormData();
      form.set("questionId", "q1");
      form.set("file", new File([bytes], name, { type: "image/png" }));
      return mgmtFetch(`/v1/attempts/${started.id}/attachments`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: origin },
        body: form,
      });
    };

    const upload1Res = await uploadPhoto(TINY_PNG, "work-1.png");
    expect(upload1Res.status).toBe(201);
    const upload1 = (await upload1Res.json()) as {
      attachment: { id: string; sizeBytes: number };
    };
    expect(upload1.attachment.sizeBytes).toBe(TINY_PNG.byteLength);

    const afterUpload1 = await getWorkspace();
    expect(afterUpload1.storageUsedBytes).toBe(
      quizStorageBytes + TINY_PNG.byteLength,
    );

    // 3. Delete the photo -> storage_used_bytes drops back to quizStorageBytes
    const deletePhotoRes = await mgmtFetch(
      `/v1/attempts/${started.id}/attachments/${upload1.attachment.id}`,
      {
        method: "DELETE",
        headers: { Cookie: cookie, Origin: origin },
      },
    );
    expect(deletePhotoRes.status).toBe(200);
    const afterDelete1 = await getWorkspace();
    expect(afterDelete1.storageUsedBytes).toBe(quizStorageBytes);

    // 4. Fill workspace storage to near the 25 MiB Free cap and verify upload is blocked
    const freeCapBytes = 25 * 1024 * 1024;
    const nearCap = freeCapBytes - 10;
    await bindings.DB.prepare(
      "UPDATE workspaces SET storage_used_bytes = ? WHERE id = ?",
    )
      .bind(nearCap, workspaceId)
      .run();

    const blockedRes = await uploadPhoto(TINY_PNG, "over-quota.png");
    expect(blockedRes.status).toBe(403);
    const blockedBody = (await blockedRes.json()) as {
      error: { code: string };
    };
    expect(blockedBody.error.code).toBe("STORAGE_QUOTA_EXCEEDED");

    // Verify storage_used_bytes was not incremented and no R2 blob was left behind
    const afterBlocked = await getWorkspace();
    expect(afterBlocked.storageUsedBytes).toBe(nearCap);
    const r2Before = await bindings.CONTENT_BUCKET.list({
      prefix: `w/${workspaceId}/a/${started.id}/`,
    });
    expect(r2Before.objects).toHaveLength(0);

    // 5. Restore accurate storage_used_bytes, upload a photo, then delete the quiz ->
    //    both quiz bytes and photo bytes are reclaimed and R2 photo blob is deleted.
    await bindings.DB.prepare(
      "UPDATE workspaces SET storage_used_bytes = ? WHERE id = ?",
    )
      .bind(quizStorageBytes, workspaceId)
      .run();

    const upload2Res = await uploadPhoto(TINY_PNG, "work-2.png");
    expect(upload2Res.status).toBe(201);
    const afterUpload2 = await getWorkspace();
    expect(afterUpload2.storageUsedBytes).toBe(
      quizStorageBytes + TINY_PNG.byteLength,
    );

    const r2WithPhoto = await bindings.CONTENT_BUCKET.list({
      prefix: `w/${workspaceId}/a/${started.id}/`,
    });
    expect(r2WithPhoto.objects).toHaveLength(1);

    const deleteQuizRes = await mgmtFetch(`/v1/documents/${quizId}`, {
      method: "DELETE",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "If-Match": `"${created.document.version}"`,
      },
    });
    expect(deleteQuizRes.status).toBe(204);

    const afterQuizDelete = await getWorkspace();
    expect(afterQuizDelete.storageUsedBytes).toBe(0);
    const r2AfterQuizDelete = await bindings.CONTENT_BUCKET.list({
      prefix: `w/${workspaceId}/a/${started.id}/`,
    });
    expect(r2AfterQuizDelete.objects).toHaveLength(0);
  });
});
