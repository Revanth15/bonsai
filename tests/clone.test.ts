import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import { invalidateWorkspaceEntitlementsCache } from "../packages/core/src/entitlements";
import {
  PASSCODE_HEADER,
  type CloneDocumentResponse,
  type DocumentMetadata,
  type FolderRecord,
  type PublicSharedDocumentResponse,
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

async function signUpUser(email: string, name = "Clone Student") {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      password: "clone-password-12345",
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

const sampleQuizPayload = {
  schemaVersion: 1,
  kind: "quiz",
  title: "Kinematics Practice Quiz",
  subject: "Physics",
  tags: ["kinematics", "midterm"],
  settings: {
    defaultMode: "practice",
    shuffleQuestions: false,
    showHintsInPractice: true,
    allowSelfGradeInPractice: true,
  },
  items: [
    {
      id: "q1",
      type: "mcq_single",
      prompt: "What is the SI unit of acceleration?",
      points: 2,
      topic: "Kinematics",
      options: [
        { id: "a", text: "m/s^2" },
        { id: "b", text: "m/s" },
      ],
      solution: {
        optionId: "a",
        explanation: "Acceleration is change in velocity per second.",
      },
    },
  ],
};

const sampleDeckPayload = {
  schemaVersion: 1,
  kind: "deck",
  title: "Thermodynamics Formulas",
  description: "Key equations for first and second laws.",
  subject: "Physics",
  tags: ["thermo"],
  cards: [
    {
      id: "c1",
      front: "First Law of Thermodynamics",
      back: "$\\Delta U = Q - W$",
      topic: "First Law",
    },
    {
      id: "c2",
      front: "Ideal Gas Law",
      back: "$PV = nRT$",
      topic: "Gases",
    },
  ],
};

describe("Shared Document Preview & Clone to My Space", () => {
  beforeAll(async () => {
    await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  });

  it("clones unlisted quiz, HTML, deck, and file across workspaces with provenance & clone count", async () => {
    const ts = Date.now();
    const author = await signUpUser(`author-${ts}@example.com`, "Author A");
    const student = await signUpUser(`student-${ts}@example.com`, "Student B");

    // Student B creates a Physics Space
    const spaceRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Physics", icon: "icon:atom" }),
    });
    expect(spaceRes.status).toBe(201);
    const physicsSpace = (await spaceRes.json()) as FolderRecord;

    // 1) Author creates an unlisted quiz
    const quizRes = await mgmtFetch("/v1/quizzes", {
      method: "POST",
      headers: {
        Cookie: author.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        quiz: sampleQuizPayload,
        visibility: "unlisted",
      }),
    });
    expect(quizRes.status).toBe(201);
    const { document: sourceQuiz } = (await quizRes.json()) as {
      document: DocumentMetadata;
    };

    // Student B clones the quiz into their Physics Space with a custom title
    const cloneQuizRes = await mgmtFetch(`/v1/documents/${sourceQuiz.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        folderId: physicsSpace.id,
        title: "My Kinematics Copy",
      }),
    });
    expect(cloneQuizRes.status).toBe(201);
    const clonedQuizPayload =
      (await cloneQuizRes.json()) as CloneDocumentResponse;
    expect(clonedQuizPayload.clonedFromDocumentId).toBe(sourceQuiz.id);
    expect(clonedQuizPayload.document.id).not.toBe(sourceQuiz.id);
    expect(clonedQuizPayload.document.workspaceId).toBe(student.workspaceId);
    expect(clonedQuizPayload.document.folderId).toBe(physicsSpace.id);
    expect(clonedQuizPayload.document.title).toBe("My Kinematics Copy");
    expect(clonedQuizPayload.document.visibility).toBe("private");
    expect(clonedQuizPayload.document.clonedFromDocumentId).toBe(sourceQuiz.id);

    // Student B can fetch the full cloned quiz (including solutions) and start an attempt
    const studentQuizGet = await mgmtFetch(
      `/v1/quizzes/${clonedQuizPayload.document.id}`,
      { headers: { Cookie: student.cookie } },
    );
    expect(studentQuizGet.status).toBe(200);
    const studentQuizBody = (await studentQuizGet.json()) as {
      quiz: { title: string; items: Array<{ solution?: { optionId?: string } }> };
    };
    expect(studentQuizBody.quiz.title).toBe("My Kinematics Copy");
    expect(studentQuizBody.quiz.items[0]?.solution?.optionId).toBe("a");

    // Source quiz clone_count incremented to 1
    const pubQuizInfo = await mgmtFetch(`/v1/public/documents/${sourceQuiz.id}`);
    expect(pubQuizInfo.status).toBe(200);
    const pubQuizJson = (await pubQuizInfo.json()) as PublicSharedDocumentResponse;
    expect(pubQuizJson.document.cloneCount).toBe(1);

    // 2) Author creates an unlisted HTML guide
    const htmlRes = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: {
        Cookie: author.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Interactive Optics Lab",
        filename: "optics.html",
        html: "<!doctype html><html><body><h1>Snell's Law Lab</h1></body></html>",
        subject: "Physics",
        visibility: "unlisted",
      }),
    });
    expect(htmlRes.status).toBe(201);
    const sourceHtml = (await htmlRes.json()) as DocumentMetadata;

    const pubHtmlRes = await mgmtFetch(`/v1/public/documents/${sourceHtml.id}`);
    expect(pubHtmlRes.status).toBe(200);
    const pubHtml = (await pubHtmlRes.json()) as PublicSharedDocumentResponse;
    expect(pubHtml.document.kind).toBe("html");
    expect(pubHtml.contentUrl).toContain(`/d/${sourceHtml.id}`);

    const cloneHtmlRes = await mgmtFetch(`/v1/documents/${sourceHtml.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ folderId: physicsSpace.id }),
    });
    expect(cloneHtmlRes.status).toBe(201);
    const clonedHtml = (await cloneHtmlRes.json()) as CloneDocumentResponse;
    expect(clonedHtml.document.kind).toBe("html");
    expect(clonedHtml.document.folderId).toBe(physicsSpace.id);
    expect(clonedHtml.document.visibility).toBe("private");

    // Verify cloned HTML bytes are intact
    const clonedHtmlContent = await mgmtFetch(
      `/v1/documents/${clonedHtml.document.id}/content`,
      { headers: { Cookie: student.cookie } },
    );
    expect(clonedHtmlContent.status).toBe(200);
    expect(await clonedHtmlContent.text()).toContain("Snell's Law Lab");

    // 3) Author creates an unlisted flashcard deck
    const deckRes = await mgmtFetch("/v1/decks", {
      method: "POST",
      headers: {
        Cookie: author.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        deck: sampleDeckPayload,
        visibility: "unlisted",
      }),
    });
    expect(deckRes.status).toBe(201);
    const { document: sourceDeck } = (await deckRes.json()) as {
      document: DocumentMetadata;
    };
    expect(sourceDeck.viewUrl).toBe(`${origin}/s/${sourceDeck.id}`);

    const pubDeckRes = await mgmtFetch(`/v1/public/documents/${sourceDeck.id}`);
    expect(pubDeckRes.status).toBe(200);
    const pubDeck = (await pubDeckRes.json()) as PublicSharedDocumentResponse;
    expect(pubDeck.deck?.cards).toHaveLength(2);

    const cloneDeckRes = await mgmtFetch(`/v1/documents/${sourceDeck.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ folderId: physicsSpace.id }),
    });
    expect(cloneDeckRes.status).toBe(201);
    const clonedDeck = (await cloneDeckRes.json()) as CloneDocumentResponse;
    expect(clonedDeck.document.kind).toBe("deck");
    expect(clonedDeck.document.questionCount).toBe(2);

    // 4) Author uploads an unlisted study note file (.md)
    const form = new FormData();
    form.append(
      "file",
      new Blob(["# Wave Mechanics\n\n$v = f \\lambda$\n"], {
        type: "text/markdown",
      }),
      "waves.md",
    );
    form.append("title", "Wave Mechanics Notes");
    form.append("visibility", "unlisted");
    const fileRes = await mgmtFetch("/v1/files", {
      method: "POST",
      headers: { Cookie: author.cookie, Origin: origin },
      body: form,
    });
    expect(fileRes.status).toBe(201);
    const sourceFile = (await fileRes.json()) as DocumentMetadata;
    expect(sourceFile.viewUrl).toBe(`${origin}/s/${sourceFile.id}`);

    const pubFileRes = await mgmtFetch(`/v1/public/documents/${sourceFile.id}`);
    expect(pubFileRes.status).toBe(200);
    const pubFile = (await pubFileRes.json()) as PublicSharedDocumentResponse;
    expect(pubFile.textPreview).toContain("Wave Mechanics");
    expect(pubFile.fileContentUrl).toBe(`/v1/public/documents/${sourceFile.id}/content`);

    const pubFileBytesRes = await mgmtFetch(
      `/v1/public/documents/${sourceFile.id}/content`,
    );
    expect(pubFileBytesRes.status).toBe(200);
    expect(pubFileBytesRes.headers.get("content-security-policy")).toBe("sandbox");
    expect(await pubFileBytesRes.text()).toContain("Wave Mechanics");

    const cloneFileRes = await mgmtFetch(`/v1/documents/${sourceFile.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ folderId: physicsSpace.id }),
    });
    expect(cloneFileRes.status).toBe(201);
    const clonedFile = (await cloneFileRes.json()) as CloneDocumentResponse;
    expect(clonedFile.document.kind).toBe("file");
    expect(clonedFile.document.filename).toBe("waves.md");
  });

  it("blocks cross-workspace cloning of private, wrong-passcode, and expired documents, while allowing owner self-clone", async () => {
    const ts = Date.now() + 1;
    const author = await signUpUser(`sec-author-${ts}@example.com`, "Author Sec");
    const student = await signUpUser(`sec-student-${ts}@example.com`, "Student Sec");

    // Upgrade author workspace to bloom so passcode/expiry links are enabled
    const nowIso = new Date().toISOString();
    const futureIso = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
    await bindings.DB.prepare(
      "UPDATE workspaces SET plan_tier = 'bloom', updated_at = ? WHERE id = ?",
    )
      .bind(nowIso, author.workspaceId)
      .run();
    await bindings.DB.prepare(
      `INSERT INTO subscriptions (
        id, workspace_id, provider, provider_customer_id, provider_sub_id,
        plan_tier, billing_cycle, status, seat_limit,
        current_period_start, current_period_end, cancel_at_period_end,
        last_event_created, updated_at
      ) VALUES (?, ?, 'stripe', ?, ?, 'bloom', 'monthly', 'active', 1, ?, ?, 0, 1, ?)`,
    )
      .bind(
        crypto.randomUUID(),
        author.workspaceId,
        `cus_${ts}`,
        `sub_${ts}`,
        nowIso,
        futureIso,
        nowIso,
      )
      .run();
    await invalidateWorkspaceEntitlementsCache(bindings.AUTH_KV, author.workspaceId);

    // Private HTML doc
    const privRes = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: {
        Cookie: author.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Secret Draft",
        filename: "secret.html",
        html: "<h1>Top Secret</h1>",
        visibility: "private",
      }),
    });
    expect(privRes.status).toBe(201);
    const privDoc = (await privRes.json()) as DocumentMetadata;

    // Student B cannot view or clone private doc (404)
    expect(
      (await mgmtFetch(`/v1/public/documents/${privDoc.id}`)).status,
    ).toBe(404);
    expect(
      (
        await mgmtFetch(`/v1/documents/${privDoc.id}/clone`, {
          method: "POST",
          headers: {
            Cookie: student.cookie,
            Origin: origin,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({}),
        })
      ).status,
    ).toBe(404);

    // Author CAN clone their own private doc, without incrementing clone_count
    const selfCloneRes = await mgmtFetch(`/v1/documents/${privDoc.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: author.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Secret Draft Copy" }),
    });
    expect(selfCloneRes.status).toBe(201);

    // Make doc unlisted + passcode-protected
    const patchPass = await mgmtFetch(`/v1/documents/${privDoc.id}`, {
      method: "PATCH",
      headers: {
        Cookie: author.cookie,
        Origin: origin,
        "Content-Type": "application/json",
        "If-Match": `"${privDoc.version}"`,
      },
      body: JSON.stringify({
        visibility: "unlisted",
        passcode: "study2026",
      }),
    });
    expect(patchPass.status).toBe(200);
    const passDoc = (await patchPass.json()) as DocumentMetadata;

    // Without passcode -> 401 PASSCODE_REQUIRED
    const noPass = await mgmtFetch(`/v1/documents/${passDoc.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(noPass.status).toBe(401);

    // Wrong passcode -> 401 INVALID_PASSCODE
    const badPass = await mgmtFetch(`/v1/documents/${passDoc.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
        [PASSCODE_HEADER]: "wrong-pass",
      },
      body: JSON.stringify({}),
    });
    expect(badPass.status).toBe(401);

    // Correct passcode -> 201
    const okPass = await mgmtFetch(`/v1/documents/${passDoc.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
        [PASSCODE_HEADER]: "study2026",
      },
      body: JSON.stringify({}),
    });
    expect(okPass.status).toBe(201);

    // Expire the link -> 410 DOCUMENT_EXPIRED
    await bindings.DB.prepare(
      "UPDATE documents SET expires_at = ? WHERE id = ?",
    )
      .bind(new Date(Date.now() - 60_000).toISOString(), passDoc.id)
      .run();

    const expiredClone = await mgmtFetch(`/v1/documents/${passDoc.id}/clone`, {
      method: "POST",
      headers: {
        Cookie: student.cookie,
        Origin: origin,
        "Content-Type": "application/json",
        [PASSCODE_HEADER]: "study2026",
      },
      body: JSON.stringify({}),
    });
    expect(expiredClone.status).toBe(410);
  });
});
