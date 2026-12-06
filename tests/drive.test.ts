import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import type {
  CreatedApiKey,
  DocumentMetadata,
  DocumentTextResponse,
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

async function signUpUser(email: string, name = "Drive Student") {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      password: "drive-password-12345",
    }),
  });
  expect(res.status).toBe(200);
  return { cookie: extractCookieHeader(res) };
}

/**
 * Builds a minimal valid uncompressed PDF containing readable text operators.
 */
function buildMinimalPdfBytes(text: string): Uint8Array {
  const escaped = text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj
4 0 obj << /Length ${stream.length} >>
stream
${stream}
endstream
endobj
%%EOF`;
  return new TextEncoder().encode(pdf);
}

/**
 * Builds a minimal valid 1x1 PNG image (67 bytes).
 */
function buildMinimalPngBytes(): Uint8Array {
  return Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
    0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
    0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00,
    0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
}

async function callMcp(apiKey: string, method: string, params?: Record<string, unknown>) {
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
      content?: Array<{ type: string; text?: string; data?: string; mimeType?: string }>;
      structuredContent?: Record<string, unknown>;
      isError?: boolean;
      tools?: Array<{ name: string }>;
    };
    error?: { code: number; message: string };
  };
}

beforeAll(async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
});

beforeEach(async () => {
  await bindings.DB.batch([
    bindings.DB.prepare("DELETE FROM quiz_attempt_items"),
    bindings.DB.prepare("DELETE FROM quiz_attempts"),
    bindings.DB.prepare("DELETE FROM document_states"),
    bindings.DB.prepare("DELETE FROM document_versions"),
    bindings.DB.prepare("DELETE FROM documents_fts"),
    bindings.DB.prepare("DELETE FROM documents"),
    bindings.DB.prepare("DELETE FROM folders"),
    bindings.DB.prepare("DELETE FROM api_keys"),
    bindings.DB.prepare("DELETE FROM workspace_members"),
    bindings.DB.prepare("DELETE FROM session"),
    bindings.DB.prepare("DELETE FROM account"),
    bindings.DB.prepare("DELETE FROM user"),
    bindings.DB.prepare("DELETE FROM workspaces WHERE id != 'ws_default'"),
  ]);
});

describe("Digital Study Drive: Hierarchical Folders, R2 Reference Files & MCP Access", () => {
  it("uploads PDF/Markdown/Image files to R2, extracts PDF text, supports nested folder recursion, reparent delete, replace & FTS search", async () => {
    const { cookie } = await signUpUser("drive-files@example.com");

    // 1. Create Space -> Subfolder -> Nested Subfolder
    const spaceRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Physics", icon: "⚛️" }),
    });
    expect(spaceRes.status).toBe(201);
    const physicsSpace = (await spaceRes.json()) as FolderRecord;

    const papersRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Past Year Papers",
        parentId: physicsSpace.id,
        icon: "📝",
      }),
    });
    expect(papersRes.status).toBe(201);
    const papersFolder = (await papersRes.json()) as FolderRecord;

    const yearRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "2024",
        parentId: papersFolder.id,
      }),
    });
    expect(yearRes.status).toBe(201);
    const year2024Folder = (await yearRes.json()) as FolderRecord;

    const rubricsRes = await mgmtFetch("/v1/folders", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Grading Rubrics",
        parentId: physicsSpace.id,
        icon: "📋",
      }),
    });
    expect(rubricsRes.status).toBe(201);
    const rubricsFolder = (await rubricsRes.json()) as FolderRecord;

    // 2. Upload PDF past paper into nested folder Physics / Past Year Papers / 2024
    const pdfBytes = buildMinimalPdfBytes(
      "IB Physics HL Paper 2 2024: Derive the escape velocity formula.",
    );
    const pdfForm = new FormData();
    pdfForm.append(
      "file",
      new File([pdfBytes], "2024-hl-paper2.pdf", { type: "application/pdf" }),
    );
    pdfForm.append("folderId", year2024Folder.id);
    pdfForm.append("subject", "Physics");
    pdfForm.append("description", "Official May 2024 Paper 2 mechanics questions");
    pdfForm.append("tags", JSON.stringify(["past-paper", "2024"]));

    const pdfUploadRes = await mgmtFetch("/v1/files", {
      method: "POST",
      headers: { Cookie: cookie },
      body: pdfForm,
    });
    expect(pdfUploadRes.status).toBe(201);
    const pdfDoc = (await pdfUploadRes.json()) as DocumentMetadata;
    expect(pdfDoc.kind).toBe("file");
    expect(pdfDoc.mimeType).toBe("application/pdf");
    expect(pdfDoc.hasExtractedText).toBe(true);
    expect(pdfDoc.folderId).toBe(year2024Folder.id);
    expect(pdfDoc.description).toBe(
      "Official May 2024 Paper 2 mechanics questions",
    );

    // 3. Verify extracted text endpoint returns the PDF text
    const pdfTextRes = await mgmtFetch(`/v1/documents/${pdfDoc.id}/text`, {
      headers: { Cookie: cookie },
    });
    expect(pdfTextRes.status).toBe(200);
    const pdfText = (await pdfTextRes.json()) as DocumentTextResponse;
    expect(pdfText.extractionStatus).toBe("extracted");
    expect(pdfText.text).toContain("Derive the escape velocity formula");

    // 4. Upload Markdown grading rubric into Physics / Grading Rubrics
    const rubricMd =
      "# Physics Paper 2 Rubric\n- 2 marks: state conservation of energy\n- 2 marks: algebraic derivation of v = sqrt(2GM/R)";
    const mdForm = new FormData();
    mdForm.append(
      "file",
      new File([rubricMd], "paper2-rubric.md", { type: "text/markdown" }),
    );
    mdForm.append("folderId", rubricsFolder.id);
    mdForm.append("subject", "Physics");
    const mdUploadRes = await mgmtFetch("/v1/files", {
      method: "POST",
      headers: { Cookie: cookie },
      body: mdForm,
    });
    expect(mdUploadRes.status).toBe(201);
    const mdDoc = (await mdUploadRes.json()) as DocumentMetadata;
    expect(mdDoc.mimeType).toBe("text/markdown");

    // 5. Reject dangerous executable uploads
    const exeForm = new FormData();
    exeForm.append(
      "file",
      new File([new Uint8Array([0x4d, 0x5a])], "bad.exe", {
        type: "application/octet-stream",
      }),
    );
    const exeRes = await mgmtFetch("/v1/files", {
      method: "POST",
      headers: { Cookie: cookie },
      body: exeForm,
    });
    expect(exeRes.status).toBe(400);

    // 6. Direct listing vs recursive includeSubfolders listing on Space root
    const directRes = await mgmtFetch(
      `/v1/documents?folderId=${physicsSpace.id}`,
      { headers: { Cookie: cookie } },
    );
    const directList = (await directRes.json()) as {
      documents: DocumentMetadata[];
    };
    expect(directList.documents).toHaveLength(0);

    const recursiveRes = await mgmtFetch(
      `/v1/documents?folderId=${physicsSpace.id}&includeSubfolders=true`,
      { headers: { Cookie: cookie } },
    );
    const recursiveList = (await recursiveRes.json()) as {
      documents: DocumentMetadata[];
    };
    expect(recursiveList.documents.map((d) => d.id).sort()).toEqual(
      [pdfDoc.id, mdDoc.id].sort(),
    );

    // 7. FTS5 search matches description text
    const searchRes = await mgmtFetch("/v1/documents?search=mechanics", {
      headers: { Cookie: cookie },
    });
    const searchList = (await searchRes.json()) as {
      documents: DocumentMetadata[];
    };
    expect(searchList.documents.map((d) => d.id)).toEqual([pdfDoc.id]);

    // 8. Inline content serving returns correct MIME and inline disposition
    const inlineRes = await mgmtFetch(
      `/v1/documents/${pdfDoc.id}/content?inline=1`,
      { headers: { Cookie: cookie } },
    );
    expect(inlineRes.status).toBe(200);
    expect(inlineRes.headers.get("content-type")).toBe("application/pdf");
    expect(inlineRes.headers.get("content-disposition")).toContain("inline;");

    // 9. Replace file content creates v2 with updated extracted text
    const v2PdfBytes = buildMinimalPdfBytes("Updated 2024 Paper 2 Revised");
    const replaceForm = new FormData();
    replaceForm.append(
      "file",
      new File([v2PdfBytes], "2024-hl-paper2.pdf", { type: "application/pdf" }),
    );
    const replaceRes = await mgmtFetch(`/v1/documents/${pdfDoc.id}/content`, {
      method: "PUT",
      headers: {
        Cookie: cookie,
        "If-Match": `"${pdfDoc.version}"`,
      },
      body: replaceForm,
    });
    expect(replaceRes.status).toBe(200);
    const replacedDoc = (await replaceRes.json()) as DocumentMetadata;
    expect(replacedDoc.version).toBe(2);

    const v2Text = (await (
      await mgmtFetch(`/v1/documents/${pdfDoc.id}/text`, {
        headers: { Cookie: cookie },
      })
    ).json()) as DocumentTextResponse;
    expect(v2Text.text).toContain("Updated 2024 Paper 2 Revised");

    // 10. Deleting subfolder with ?mode=reparent moves its file up to parent folder
    const delSubRes = await mgmtFetch(
      `/v1/folders/${year2024Folder.id}?mode=reparent`,
      {
        method: "DELETE",
        headers: { Cookie: cookie },
      },
    );
    expect(delSubRes.status).toBe(204);
    const afterReparent = (await (
      await mgmtFetch(`/v1/documents/${pdfDoc.id}`, {
        headers: { Cookie: cookie },
      })
    ).json()) as DocumentMetadata;
    expect(afterReparent.folderId).toBe(papersFolder.id);
  });

  it("exposes folder hierarchy, space context, extracted text, and multimodal images to AI via MCP", async () => {
    const { cookie } = await signUpUser("mcp-drive@example.com");

    // Mint an API key with full MCP scopes (including folders:write)
    const keyRes = await mgmtFetch("/v1/api-keys", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "MCP Study Assistant",
        scopes: [
          "documents:read",
          "documents:write",
          "documents:delete",
          "folders:write",
        ],
      }),
    });
    expect(keyRes.status).toBe(201);
    const apiKey = ((await keyRes.json()) as CreatedApiKey).key;

    // 1. Verify new Drive tools are advertised in tools/list
    const toolsRes = await callMcp(apiKey, "tools/list");
    const toolNames = (toolsRes.result?.tools ?? []).map((t) => t.name);
    expect(toolNames).toContain("list_folders");
    expect(toolNames).toContain("create_folder");
    expect(toolNames).toContain("get_space_context");
    expect(toolNames).toContain("read_file");

    // 2. Create Space and subfolder via MCP create_folder
    const createSpaceRes = await callMcp(apiKey, "tools/call", {
      name: "create_folder",
      arguments: { name: "Organic Chemistry", icon: "🧪" },
    });
    expect(createSpaceRes.result?.isError).toBe(false);
    const chemSpace = createSpaceRes.result?.structuredContent as unknown as FolderRecord;

    const createSubRes = await callMcp(apiKey, "tools/call", {
      name: "create_folder",
      arguments: {
        name: "Grading Rubrics",
        parentId: chemSpace.id,
        icon: "📋",
      },
    });
    expect(createSubRes.result?.isError).toBe(false);
    const rubricFolder = createSubRes.result?.structuredContent as unknown as FolderRecord;

    // 3. Upload a Markdown rubric and a PNG mechanism diagram
    const rubricForm = new FormData();
    rubricForm.append(
      "file",
      new File(
        ["SN2 Rubric: 1pt backside attack, 1pt Walden inversion, 1pt concerted transition state."],
        "sn2-rubric.md",
        { type: "text/markdown" },
      ),
    );
    rubricForm.append("folderId", rubricFolder.id);
    const rubricDoc = (await (
      await mgmtFetch("/v1/files", {
        method: "POST",
        headers: { Cookie: cookie },
        body: rubricForm,
      })
    ).json()) as DocumentMetadata;

    const imgForm = new FormData();
    imgForm.append(
      "file",
      new File([buildMinimalPngBytes()], "sn2-diagram.png", {
        type: "image/png",
      }),
    );
    imgForm.append("folderId", chemSpace.id);
    const imgDoc = (await (
      await mgmtFetch("/v1/files", {
        method: "POST",
        headers: { Cookie: cookie },
        body: imgForm,
      })
    ).json()) as DocumentMetadata;

    // 4. list_folders returns full paths and recursive counts
    const listFoldersRes = await callMcp(apiKey, "tools/call", {
      name: "list_folders",
      arguments: {},
    });
    expect(listFoldersRes.result?.isError).toBe(false);
    const folderEntries = (listFoldersRes.result?.structuredContent as {
      folders: Array<{
        id: string;
        path: string;
        directDocumentCount: number;
        totalDocumentCount: number;
      }>;
    }).folders;
    const chemEntry = folderEntries.find((f) => f.id === chemSpace.id);
    const rubricEntry = folderEntries.find((f) => f.id === rubricFolder.id);
    expect(chemEntry?.path).toBe("Organic Chemistry");
    expect(chemEntry?.totalDocumentCount).toBe(2);
    expect(rubricEntry?.path).toBe("Organic Chemistry / Grading Rubrics");
    expect(rubricEntry?.directDocumentCount).toBe(1);

    // 5. get_space_context by spaceName returns subfolder tree + all files + text preview
    const ctxRes = await callMcp(apiKey, "tools/call", {
      name: "get_space_context",
      arguments: { spaceName: "organic chemistry", includeTextPreview: true },
    });
    expect(ctxRes.result?.isError).toBe(false);
    const spaceCtx = ctxRes.result?.structuredContent as {
      space: { id: string; name: string };
      subfolders: Array<{ id: string; path: string }>;
      documents: Array<{
        id: string;
        folderPath: string | null;
        textPreview?: string;
      }>;
    };
    expect(spaceCtx.space.id).toBe(chemSpace.id);
    expect(spaceCtx.subfolders.map((f) => f.path)).toEqual([
      "Organic Chemistry / Grading Rubrics",
    ]);
    const ctxRubric = spaceCtx.documents.find((d) => d.id === rubricDoc.id);
    expect(ctxRubric?.folderPath).toBe("Organic Chemistry / Grading Rubrics");
    expect(ctxRubric?.textPreview).toContain("Walden inversion");

    // 6. read_file on Markdown rubric returns full text
    const readTextRes = await callMcp(apiKey, "tools/call", {
      name: "read_file",
      arguments: { documentId: rubricDoc.id },
    });
    expect(readTextRes.result?.isError).toBe(false);
    const readTextData = readTextRes.result?.structuredContent as {
      text: string;
      extractionStatus: string;
    };
    expect(readTextData.extractionStatus).toBe("native_text");
    expect(readTextData.text).toContain("concerted transition state");

    // 7. read_file on PNG diagram attaches native MCP image content block
    const readImgRes = await callMcp(apiKey, "tools/call", {
      name: "read_file",
      arguments: { documentId: imgDoc.id },
    });
    expect(readImgRes.result?.isError).toBe(false);
    const imgBlock = readImgRes.result?.content?.find(
      (c) => c.type === "image",
    );
    expect(imgBlock).toBeDefined();
    expect(imgBlock?.mimeType).toBe("image/png");
    expect(typeof imgBlock?.data).toBe("string");
    expect(imgBlock!.data!.length).toBeGreaterThan(20);
  });
});
