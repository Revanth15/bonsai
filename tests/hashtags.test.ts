import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import type {
  DocumentList,
  DocumentMetadata,
  WorkspaceTagList,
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

async function signUpUser(email: string, name = "Hashtag Student") {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      password: "hashtag-password-12345",
    }),
  });
  expect(res.status).toBe(200);
  return { cookie: extractCookieHeader(res) };
}

describe("Hashtags API (/v1/tags & /v1/documents?tag=...)", () => {
  beforeAll(async () => {
    await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  });

  beforeEach(async () => {
    await bindings.DB.exec(
      "DELETE FROM documents_fts; DELETE FROM document_content_fts; DELETE FROM document_versions; DELETE FROM documents; DELETE FROM folders; DELETE FROM workspace_members; DELETE FROM workspaces; DELETE FROM session; DELETE FROM account; DELETE FROM user;",
    );
  });

  it("normalizes leading # characters, aggregates workspace hashtags with counts, and filters documents accurately", async () => {
    const { cookie } = await signUpUser("alice-tags@example.com");

    // Create a Space folder
    const spaceRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "CS2030S", icon: "☕" }),
    });
    expect(spaceRes.status).toBe(201);
    const space = (await spaceRes.json()) as { id: string };

    // 1. HTML document with #CS2030S, #NUS, #Java (leading # stripped)
    const doc1Res = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "CS2030S Streams Cheatsheet",
        filename: "streams.html",
        html: "<h1>Java Streams</h1>",
        folderId: space.id,
        tags: ["#CS2030S", "#NUS", "Java", "cs2030s"],
      }),
    });
    expect(doc1Res.status).toBe(201);
    const doc1 = (await doc1Res.json()) as DocumentMetadata;
    expect(doc1.tags).toEqual(["CS2030S", "NUS", "Java"]);

    // 2. Study file with CS2030S and NUS
    const fileForm = new FormData();
    fileForm.append(
      "file",
      new File(["Lambda calculus and functional interfaces"], "lecture3.md", {
        type: "text/markdown",
      }),
    );
    fileForm.append("title", "Lecture 3 Notes");
    fileForm.append("folderId", space.id);
    fileForm.append("tags", JSON.stringify(["#CS2030S", "NUS"]));
    const doc2Res = await mgmtFetch("/v1/files", {
      method: "POST",
      headers: { Cookie: cookie },
      body: fileForm,
    });
    expect(doc2Res.status).toBe(201);
    const doc2 = (await doc2Res.json()) as DocumentMetadata;
    expect(doc2.tags).toEqual(["CS2030S", "NUS"]);

    // 3. Another HTML doc tagged with JavaScript (must NOT match exact #Java filter!)
    const doc3Res = await mgmtFetch("/v1/documents", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Frontend Notes",
        filename: "frontend.html",
        html: "<h1>JS</h1>",
        tags: ["NUS", "JavaScript"],
      }),
    });
    expect(doc3Res.status).toBe(201);
    const doc3 = (await doc3Res.json()) as DocumentMetadata;

    // Fetch workspace tags directory
    const tagsRes = await mgmtFetch("/v1/tags", {
      headers: { Cookie: cookie },
    });
    expect(tagsRes.status).toBe(200);
    const tagList = (await tagsRes.json()) as WorkspaceTagList;
    expect(tagList.totalTaggedDocuments).toBe(3);
    expect(tagList.tags.map((t) => [t.tag, t.documentCount])).toEqual([
      ["NUS", 3],
      ["CS2030S", 2],
      ["JavaScript", 1],
      ["Java", 1],
    ]);

    // Filter by single tag (case-insensitive, with or without #)
    const csRes = await mgmtFetch("/v1/documents?tag=%23cs2030s", {
      headers: { Cookie: cookie },
    });
    expect(csRes.status).toBe(200);
    const csList = (await csRes.json()) as DocumentList;
    expect(csList.documents.map((d) => d.id).sort()).toEqual(
      [doc1.id, doc2.id].sort(),
    );

    // Exact tag filter: #Java must match doc1 and NOT doc3 (#JavaScript)
    const javaRes = await mgmtFetch("/v1/documents?tag=Java", {
      headers: { Cookie: cookie },
    });
    expect(javaRes.status).toBe(200);
    const javaList = (await javaRes.json()) as DocumentList;
    expect(javaList.documents.map((d) => d.id)).toEqual([doc1.id]);

    // Multi-tag intersection: #CS2030S AND #Java -> only doc1
    const multiRes = await mgmtFetch("/v1/documents?tag=CS2030S,Java", {
      headers: { Cookie: cookie },
    });
    expect(multiRes.status).toBe(200);
    const multiList = (await multiRes.json()) as DocumentList;
    expect(multiList.documents.map((d) => d.id)).toEqual([doc1.id]);

    // Combine tag + text search + kind filter
    const combinedRes = await mgmtFetch(
      "/v1/documents?tag=CS2030S&search=Lecture&kind=file",
      { headers: { Cookie: cookie } },
    );
    expect(combinedRes.status).toBe(200);
    const combinedList = (await combinedRes.json()) as DocumentList;
    expect(combinedList.documents.map((d) => d.id)).toEqual([doc2.id]);

    // PATCH tags on doc3 to add #CS2030S and verify /v1/tags updates immediately
    const patchRes = await mgmtFetch(`/v1/documents/${doc3.id}`, {
      method: "PATCH",
      headers: {
        Cookie: cookie,
        "Content-Type": "application/json",
        "If-Match": `"${doc3.version}"`,
      },
      body: JSON.stringify({ tags: ["NUS", "JavaScript", "#CS2030S"] }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as DocumentMetadata;
    expect(patched.tags).toEqual(["NUS", "JavaScript", "CS2030S"]);

    const tagsAfterRes = await mgmtFetch("/v1/tags", {
      headers: { Cookie: cookie },
    });
    expect(tagsAfterRes.status).toBe(200);
    const tagsAfter = (await tagsAfterRes.json()) as WorkspaceTagList;
    const csSummary = tagsAfter.tags.find((t) => t.tag === "CS2030S");
    expect(csSummary?.documentCount).toBe(3);

    // Workspace isolation: another user sees zero tags
    const other = await signUpUser("bob-tags@example.com", "Bob");
    const otherTagsRes = await mgmtFetch("/v1/tags", {
      headers: { Cookie: other.cookie },
    });
    expect(otherTagsRes.status).toBe(200);
    const otherTags = (await otherTagsRes.json()) as WorkspaceTagList;
    expect(otherTags.tags).toEqual([]);
    expect(otherTags.totalTaggedDocuments).toBe(0);
  });
});
