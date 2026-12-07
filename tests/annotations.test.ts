import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import type {
  CreatedApiKey,
  DocumentMetadata,
  FileAnnotationListResponse,
  FileAnnotationRecord,
  FolderRecord,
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

async function signUpUser(email: string, name = "Reader Student") {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      password: "reading-password-12345",
    }),
  });
  expect(res.status).toBe(200);
  return { cookie: extractCookieHeader(res) };
}

async function createApiKey(cookie: string, name = "MCP Reader Key"): Promise<string> {
  const res = await mgmtFetch("/v1/api-keys", {
    method: "POST",
    headers: {
      Cookie: cookie,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      scopes: ["documents:read", "documents:write", "folders:write"],
    }),
  });
  expect(res.status).toBe(201);
  const created = (await res.json()) as CreatedApiKey;
  return created.key;
}

async function uploadStudyFile(
  cookie: string,
  opts: {
    filename: string;
    content: string;
    mimeType?: string;
    title?: string;
    folderId?: string;
  },
): Promise<DocumentMetadata> {
  const form = new FormData();
  const blob = new Blob([opts.content], {
    type: opts.mimeType ?? "text/markdown",
  });
  form.append("file", blob, opts.filename);
  if (opts.title) form.append("title", opts.title);
  if (opts.folderId) form.append("folderId", opts.folderId);

  const res = await mgmtFetch("/v1/files", {
    method: "POST",
    headers: { Cookie: cookie },
    body: form,
  });
  expect(res.status).toBe(201);
  return (await res.json()) as DocumentMetadata;
}

async function callMcp(
  apiKey: string,
  method: string,
  params?: Record<string, unknown>,
) {
  const res = await mgmtFetch("/mcp", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      ...(params ? { params } : {}),
    }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as {
    result?: {
      content?: Array<{ type: string; text?: string }>;
      structuredContent?: Record<string, unknown>;
      isError?: boolean;
    };
    error?: { code: number; message: string };
  };
}

describe("Active Reading file annotations & MCP integration", () => {
  beforeAll(async () => {
    await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  });

  beforeEach(async () => {
    await bindings.DB.prepare("DELETE FROM file_annotations").run();
  });

  it("supports full CRUD for bookmarks, highlights, and margin notes with accurate summary", async () => {
    const { cookie } = await signUpUser("active-crud@example.com");
    const doc = await uploadStudyFile(cookie, {
      filename: "week6-slides.md",
      title: "Week 6 Circuits",
      content:
        "# Week 6\nKirchhoff's loop rule states that the directed sum of potential differences around any closed loop is zero.",
    });

    // 1. Create page bookmark
    const bookmarkRes = await mgmtFetch(`/v1/documents/${doc.id}/annotations`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "bookmark",
        pageNumber: 14,
        label: "Slide 14: Kirchhoff's Loop Rule",
        color: "amber",
        tags: ["exam-important"],
      }),
    });
    expect(bookmarkRes.status).toBe(201);
    const bookmark = (await bookmarkRes.json()) as FileAnnotationRecord;
    expect(bookmark.id).toMatch(/^ann_[0-9a-f]{24}$/);
    expect(bookmark.pageNumber).toBe(14);
    expect(bookmark.tags).toEqual(["exam-important"]);

    // 1b. Bookmarking the same page again deduplicates (updates existing bookmark)
    const dupBookmarkRes = await mgmtFetch(
      `/v1/documents/${doc.id}/annotations`,
      {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "bookmark",
          pageNumber: 14,
          label: "Slide 14: Kirchhoff's Loop Rule (Updated)",
        }),
      },
    );
    expect(dupBookmarkRes.status).toBe(201);
    const dupBookmark = (await dupBookmarkRes.json()) as FileAnnotationRecord;
    expect(dupBookmark.id).toBe(bookmark.id);
    expect(dupBookmark.label).toBe("Slide 14: Kirchhoff's Loop Rule (Updated)");

    // 2. Create highlight with char offsets and normalized PDF rects
    const quote = "Kirchhoff's loop rule";
    const highlightRes = await mgmtFetch(`/v1/documents/${doc.id}/annotations`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "highlight",
        pageNumber: 14,
        quote,
        charStart: 9,
        charEnd: 9 + quote.length,
        rects: [{ x: 0.12, y: 0.34, w: 0.45, h: 0.025 }],
        color: "green",
      }),
    });
    expect(highlightRes.status).toBe(201);
    const highlight = (await highlightRes.json()) as FileAnnotationRecord;
    expect(highlight.quote).toBe(quote);
    expect(highlight.charStart).toBe(9);
    expect(highlight.rects).toEqual([{ x: 0.12, y: 0.34, w: 0.45, h: 0.025 }]);

    // 3. Create margin note on page 4
    const noteRes = await mgmtFetch(`/v1/documents/${doc.id}/annotations`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "note",
        pageNumber: 4,
        note: "Double check sign conventions when traversing against current.",
        color: "pink",
      }),
    });
    expect(noteRes.status).toBe(201);
    const note = (await noteRes.json()) as FileAnnotationRecord;

    // 4. List annotations & verify sorted flaggedPages
    const listRes = await mgmtFetch(`/v1/documents/${doc.id}/annotations`, {
      headers: { Cookie: cookie },
    });
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as FileAnnotationListResponse;
    expect(list.summary).toEqual({
      total: 3,
      bookmarks: 1,
      highlights: 1,
      notes: 1,
      flaggedPages: [4, 14],
    });
    expect(list.annotations[0].pageNumber).toBe(4);
    expect(list.annotations[1].pageNumber).toBe(14);

    // 5. Patch margin note
    const patchRes = await mgmtFetch(
      `/v1/documents/${doc.id}/annotations/${note.id}`,
      {
        method: "PATCH",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          note: "Updated: passive sign convention for resistors.",
          color: "blue",
        }),
      },
    );
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as FileAnnotationRecord;
    expect(updated.color).toBe("blue");
    expect(updated.note).toContain("passive sign convention");

    // 6. Delete bookmark
    const delRes = await mgmtFetch(
      `/v1/documents/${doc.id}/annotations/${bookmark.id}`,
      {
        method: "DELETE",
        headers: { Cookie: cookie },
      },
    );
    expect(delRes.status).toBe(204);

    const afterList = (await (
      await mgmtFetch(`/v1/documents/${doc.id}/annotations`, {
        headers: { Cookie: cookie },
      })
    ).json()) as FileAnnotationListResponse;
    expect(afterList.summary.total).toBe(2);
    expect(afterList.summary.bookmarks).toBe(0);
  });

  it("enforces strict validation and workspace isolation", async () => {
    const userA = await signUpUser("active-iso-a@example.com", "Alice");
    const userB = await signUpUser("active-iso-b@example.com", "Bob");

    const docA = await uploadStudyFile(userA.cookie, {
      filename: "alice-notes.txt",
      content: "Thermodynamics laws and entropy notes.",
      mimeType: "text/plain",
    });

    // Reject unknown fields
    const unknownRes = await mgmtFetch(`/v1/documents/${docA.id}/annotations`, {
      method: "POST",
      headers: { Cookie: userA.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "note",
        note: "Valid note",
        evilExtraField: true,
      }),
    });
    expect(unknownRes.status).toBe(400);

    // Reject highlight without quote
    const emptyHighlight = await mgmtFetch(
      `/v1/documents/${docA.id}/annotations`,
      {
        method: "POST",
        headers: { Cookie: userA.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "highlight", color: "amber" }),
      },
    );
    expect(emptyHighlight.status).toBe(400);

    // Reject invalid charEnd < charStart
    const badRange = await mgmtFetch(`/v1/documents/${docA.id}/annotations`, {
      method: "POST",
      headers: { Cookie: userA.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "highlight",
        quote: "entropy",
        charStart: 30,
        charEnd: 10,
      }),
    });
    expect(badRange.status).toBe(400);

    // Create a valid annotation as Alice
    const created = (await (
      await mgmtFetch(`/v1/documents/${docA.id}/annotations`, {
        method: "POST",
        headers: { Cookie: userA.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "bookmark",
          pageNumber: 3,
          label: "Private bookmark",
        }),
      })
    ).json()) as FileAnnotationRecord;

    // Bob cannot read, create, update, or delete Alice's annotations
    expect(
      (
        await mgmtFetch(`/v1/documents/${docA.id}/annotations`, {
          headers: { Cookie: userB.cookie },
        })
      ).status,
    ).toBe(404);

    expect(
      (
        await mgmtFetch(`/v1/documents/${docA.id}/annotations`, {
          method: "POST",
          headers: { Cookie: userB.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "note", note: "Intrusion" }),
        })
      ).status,
    ).toBe(404);

    expect(
      (
        await mgmtFetch(
          `/v1/documents/${docA.id}/annotations/${created.id}`,
          {
            method: "DELETE",
            headers: { Cookie: userB.cookie },
          },
        )
      ).status,
    ).toBe(404);
  });

  it("exposes annotations via MCP list_file_annotations, create_file_annotation, read_file, and get_space_context", async () => {
    const { cookie } = await signUpUser("active-mcp@example.com");
    const apiKey = await createApiKey(cookie);

    // Create Physics Space + Lectures subfolder
    const spaceRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Physics" }),
    });
    const space = (await spaceRes.json()) as FolderRecord;

    const subRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Lectures", parentId: space.id }),
    });
    const sub = (await subRes.json()) as FolderRecord;

    const doc = await uploadStudyFile(cookie, {
      filename: "week6-slides.txt",
      title: "Week 6 Slides",
      content: "Slide 7: Faraday's Law of Induction. EMF = -dPhi/dt.",
      mimeType: "text/plain",
      folderId: sub.id,
    });

    // Create annotation via MCP tool
    const mcpCreate = await callMcp(apiKey, "tools/call", {
      name: "create_file_annotation",
      arguments: {
        documentId: doc.id,
        kind: "bookmark",
        pageNumber: 7,
        label: "Faraday's Law",
        note: "Quiz me on Lenz's law sign here.",
        color: "purple",
      },
    });
    expect(mcpCreate.result?.isError).not.toBe(true);

    // get_space_context should include annotationCount = 1
    const ctxCall = await callMcp(apiKey, "tools/call", {
      name: "get_space_context",
      arguments: { spaceName: "Physics" },
    });
    const ctxPayload = ctxCall.result?.structuredContent as {
      documents: Array<{ id: string; annotationCount?: number }>;
    };
    const foundDoc = ctxPayload.documents.find((d) => d.id === doc.id);
    expect(foundDoc?.annotationCount).toBe(1);

    // read_file should include annotationsSummary and annotations by default
    const readCall = await callMcp(apiKey, "tools/call", {
      name: "read_file",
      arguments: { documentId: doc.id },
    });
    const readPayload = readCall.result?.structuredContent as {
      annotationsSummary?: { total: number; flaggedPages: number[] };
      annotations?: FileAnnotationRecord[];
    };
    expect(readPayload.annotationsSummary?.total).toBe(1);
    expect(readPayload.annotationsSummary?.flaggedPages).toEqual([7]);
    expect(readPayload.annotations?.[0].label).toBe("Faraday's Law");

    // list_file_annotations scoped to Space name with nested subfolders
    const listCall = await callMcp(apiKey, "tools/call", {
      name: "list_file_annotations",
      arguments: { spaceName: "Physics", includeSubfolders: true },
    });
    const listPayload = listCall.result?.structuredContent as {
      securityNotice: string;
      summary: { total: number; flaggedPages: number[] };
      annotations: Array<{
        documentId: string;
        folderPath: string | null;
        pageNumber: number | null;
      }>;
    };
    expect(listPayload.securityNotice).toContain("UNTRUSTED_STUDY_ANNOTATIONS");
    expect(listPayload.summary.total).toBe(1);
    expect(listPayload.summary.flaggedPages).toEqual([7]);
    expect(listPayload.annotations[0].folderPath).toBe("Physics / Lectures");
  });

  it("extracts CID/ToUnicode-mapped PDFs cleanly via unpdf and supports re-extracting existing files", async () => {
    const { cookie } = await signUpUser("active-pdf-cmap@example.com");

    // Build a PDF whose content stream uses custom glyph IDs (<01><02><03><04><05><06><07>)
    // mapped via a /ToUnicode CMap to "COR1100" (simulating Word/Calibri subset fonts).
    const cmap = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<00> <FF>
endcodespacerange
7 beginbfchar
<01> <0043>
<02> <004F>
<03> <0052>
<04> <0031>
<05> <0031>
<06> <0030>
<07> <0030>
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
    const stream = "BT /F1 12 Tf 72 720 Td <01020304050607> Tj ET";
    const pdfSource = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >> endobj
4 0 obj << /Length ${stream.length} >>
stream
${stream}
endstream
endobj
5 0 obj << /Type /Font /Subtype /TrueType /BaseFont /SubsetCalibri /FirstChar 1 /LastChar 7 /Widths [600 600 600 600 600 600 600] /ToUnicode 6 0 R >> endobj
6 0 obj << /Length ${cmap.length} >>
stream
${cmap}
endstream
endobj
trailer << /Root 1 0 R >>
%%EOF`;

    const form = new FormData();
    form.append(
      "file",
      new Blob([new TextEncoder().encode(pdfSource)], {
        type: "application/pdf",
      }),
      "cor1100-assessment.pdf",
    );
    const uploadRes = await mgmtFetch("/v1/files", {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });
    expect(uploadRes.status).toBe(201);
    const pdfDoc = (await uploadRes.json()) as DocumentMetadata;
    expect(pdfDoc.hasExtractedText).toBe(true);

    const textRes = await mgmtFetch(`/v1/documents/${pdfDoc.id}/text`, {
      headers: { Cookie: cookie },
    });
    expect(textRes.status).toBe(200);
    const textPayload = (await textRes.json()) as { text: string | null };
    expect(textPayload.text).toContain("COR1100");

    // Re-extract endpoint refreshes extracted text cleanly
    const reextractRes = await mgmtFetch(
      `/v1/documents/${pdfDoc.id}/reextract`,
      {
        method: "POST",
        headers: { Cookie: cookie },
      },
    );
    expect(reextractRes.status).toBe(200);
    const refreshed = (await reextractRes.json()) as { text: string | null };
    expect(refreshed.text).toContain("COR1100");
  });
});
