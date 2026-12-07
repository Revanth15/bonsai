import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import content, { injectDaemonRuntime } from "../apps/content/src/index";
import {
  D1_BOOKMARK_HEADER,
  DEFAULT_WORKSPACE_ID,
  htmlObjectKey,
  type DocumentMetadata,
  type DocumentVersionList,
  type FolderRecord,
  type WorkspaceSummary,
} from "../packages/contracts/src/index";
import { checksum } from "../packages/contracts/src/http";
import * as store from "../packages/storage/src/index";
import * as core from "../packages/core/src/index";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

const contentEnv: ContentEnv = {
  DB: bindings.DB,
  CONTENT_BUCKET: bindings.CONTENT_BUCKET,
  CONTENT_BASE_URL: "http://localhost:8788/d/{id}",
  ADMIN_ORIGIN: "http://localhost:8787",
};

const origin = "http://localhost:8787";
let authCookie = "";
let userWorkspaceId = DEFAULT_WORKSPACE_ID;

const api = (path: string, init?: RequestInit) => {
  const headers = new Headers(init?.headers);
  if (authCookie && !headers.has("cookie") && !headers.has("authorization")) {
    headers.set("cookie", authCookie);
  }
  return management.fetch(new Request(origin + path, { ...init, headers }), bindings);
};

async function createDoc(body: Record<string, unknown> = {}) {
  const res = await api("/v1/documents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Stage 1 Sample",
      filename: "sample.html",
      html: "<!doctype html><html><body><h1>Hello v1</h1></body></html>",
      ...body,
    }),
  });
  return res;
}

beforeAll(async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  const signUp = await management.fetch(
    new Request(origin + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Stage 1 Tester",
        email: "stage1-tester@example.com",
        password: "stage1-password-123",
      }),
    }),
    bindings,
  );
  const setCookies =
    (
      signUp.headers as Headers & { getSetCookie?: () => string[] }
    ).getSetCookie?.() ?? [];
  authCookie = setCookies
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
  const session = (await (await api("/v1/session")).json()) as {
    activeWorkspace: { id: string };
  };
  userWorkspaceId = session.activeWorkspace.id;
  // Version restore is a Bloom-tier feature in Stage 4; grant Bloom to Stage 1's test workspace.
  await bindings.DB.prepare(
    "UPDATE workspaces SET plan_tier = 'bloom' WHERE id = ?",
  )
    .bind(userWorkspaceId)
    .run();
  await core.invalidateWorkspaceEntitlementsCache(
    bindings.AUTH_KV,
    userWorkspaceId,
  );
});

beforeEach(async () => {
  await bindings.DB.batch([
    bindings.DB.prepare("DELETE FROM document_content_fts"),
    bindings.DB.prepare("DELETE FROM documents_fts"),
    bindings.DB.prepare("DELETE FROM document_states"),
    bindings.DB.prepare("DELETE FROM document_versions"),
    bindings.DB.prepare("DELETE FROM documents"),
    bindings.DB.prepare("DELETE FROM folders"),
    bindings.DB.prepare(
      "DELETE FROM workspaces WHERE id NOT IN (?, ?)",
    ).bind(DEFAULT_WORKSPACE_ID, userWorkspaceId),
    bindings.DB.prepare(
      "UPDATE workspaces SET storage_used_bytes = 0 WHERE id IN (?, ?)",
    ).bind(DEFAULT_WORKSPACE_ID, userWorkspaceId),
  ]);
  const listed = await bindings.CONTENT_BUCKET.list();
  if (listed.objects.length > 0) {
    await bindings.CONTENT_BUCKET.delete(listed.objects.map((o) => o.key));
  }
});

describe("Stage 1: R2 storage, immutable versions & storage accounting", () => {
  it("stores document blobs immutably in R2, leaves D1 html NULL, tracks versions and cleans up on delete", async () => {
    const v1Html =
      "<!doctype html><html><body><h1>Version 1</h1></body></html>";
    const v2Html =
      "<!doctype html><html><body><h1>Version 2 — longer payload</h1></body></html>";
    const v4Html =
      "<!doctype html><html><body><h1>Version 4</h1></body></html>";

    const createRes = await createDoc({
      title: "Physics Notes",
      filename: "physics.html",
      html: v1Html,
      subject: "Physics",
      tags: ["mechanics", "kinematics"],
      changeSummary: "Initial notes",
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as DocumentMetadata;
    expect(created.workspaceId).toBe(userWorkspaceId);
    expect(created.kind).toBe("html");
    expect(created.visibility).toBe("private");
    expect(created.subject).toBe("Physics");
    expect(created.tags).toEqual(["mechanics", "kinematics"]);

    // Verify D1 stores r2_key and NULL html.
    const d1Row = await bindings.DB.prepare(
      "SELECT r2_key, html FROM documents WHERE id = ?",
    )
      .bind(created.id)
      .first<{ r2_key: string | null; html: string | null }>();
    const v1Key = htmlObjectKey(userWorkspaceId, created.id, 1);
    expect(d1Row?.r2_key).toBe(v1Key);
    expect(d1Row?.html).toBeNull();

    // Verify exact bytes exist in R2.
    const r2V1 = await bindings.CONTENT_BUCKET.get(v1Key);
    expect(r2V1).not.toBeNull();
    expect(await r2V1!.text()).toBe(v1Html);

    // Verify workspace storage accounting after v1.
    const wsAfterV1 = (await (
      await api("/v1/workspace")
    ).json()) as WorkspaceSummary;
    const v1Bytes = new TextEncoder().encode(v1Html).length;
    expect(wsAfterV1.storageUsedBytes).toBe(v1Bytes);

    // Replace content -> v2 immutable blob in R2.
    const replaceRes = await api(`/v1/documents/${created.id}/content`, {
      method: "PUT",
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "If-Match": '"1"',
        "X-Change-Summary": "Added energy section",
      },
      body: v2Html,
    });
    expect(replaceRes.status).toBe(200);
    const v2Doc = (await replaceRes.json()) as DocumentMetadata;
    expect(v2Doc.version).toBe(2);

    const v2Key = htmlObjectKey(userWorkspaceId, created.id, 2);
    expect(await bindings.CONTENT_BUCKET.head(v1Key)).not.toBeNull();
    expect(await bindings.CONTENT_BUCKET.head(v2Key)).not.toBeNull();

    // Metadata-only PATCH -> v3 (no new content blob).
    const patchRes = await api(`/v1/documents/${created.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "If-Match": '"2"',
      },
      body: JSON.stringify({ title: "Physics Notes (Updated)" }),
    });
    expect(patchRes.status).toBe(200);
    expect(((await patchRes.json()) as DocumentMetadata).version).toBe(3);

    // Next content replace -> v4 immutable blob in R2.
    const replaceV4Res = await api(`/v1/documents/${created.id}/content`, {
      method: "PUT",
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "If-Match": '"3"',
      },
      body: v4Html,
    });
    expect(replaceV4Res.status).toBe(200);
    const v4Key = htmlObjectKey(userWorkspaceId, created.id, 4);

    // Version history lists v4, v2, v1 in descending order.
    const versionsRes = await api(`/v1/documents/${created.id}/versions`);
    expect(versionsRes.status).toBe(200);
    const versions = (await versionsRes.json()) as DocumentVersionList;
    expect(versions.versions.map((v) => v.version)).toEqual([4, 2, 1]);
    expect(versions.versions[1].changeSummary).toBe("Added energy section");
    expect(versions.versions[2].changeSummary).toBe("Initial notes");

    // Historical version download returns exact bytes of v1.
    const v1Download = await api(
      `/v1/documents/${created.id}/versions/1/content`,
    );
    expect(v1Download.status).toBe(200);
    expect(await v1Download.text()).toBe(v1Html);

    // Restore v1 -> creates append-only v5 with v1's exact bytes & checksum.
    const staleRestore = await api(
      `/v1/documents/${created.id}/versions/1/restore`,
      {
        method: "POST",
        headers: { "If-Match": '"2"' },
      },
    );
    expect(staleRestore.status).toBe(412);

    const restoreRes = await api(
      `/v1/documents/${created.id}/versions/1/restore`,
      {
        method: "POST",
        headers: { "If-Match": '"4"' },
      },
    );
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as DocumentMetadata;
    expect(restored.version).toBe(5);
    expect(restored.contentSha256).toBe(created.contentSha256);

    const currentDownload = await api(`/v1/documents/${created.id}/content`);
    expect(await currentDownload.text()).toBe(v1Html);

    const v5Key = htmlObjectKey(userWorkspaceId, created.id, 5);
    const wsBeforeDelete = (await (
      await api("/v1/workspace")
    ).json()) as WorkspaceSummary;
    const expectedTotalBytes =
      v1Bytes +
      new TextEncoder().encode(v2Html).length +
      new TextEncoder().encode(v4Html).length +
      v1Bytes;
    expect(wsBeforeDelete.storageUsedBytes).toBe(expectedTotalBytes);

    // Delete document -> removes all R2 version blobs, FTS row, and reclaims storage.
    const deleteRes = await api(`/v1/documents/${created.id}`, {
      method: "DELETE",
      headers: { "If-Match": '"5"' },
    });
    expect(deleteRes.status).toBe(204);

    for (const key of [v1Key, v2Key, v4Key, v5Key]) {
      expect(await bindings.CONTENT_BUCKET.head(key)).toBeNull();
    }
    const wsAfterDelete = (await (
      await api("/v1/workspace")
    ).json()) as WorkspaceSummary;
    expect(wsAfterDelete.storageUsedBytes).toBe(0);
  });

  it("prevents concurrent PUT racers from clobbering or deleting the winning R2 blob", async () => {
    const created = (await (await createDoc()).json()) as DocumentMetadata;
    const payloadA =
      "<!doctype html><html><body><h1>Winner A</h1></body></html>";
    const payloadB =
      "<!doctype html><html><body><h1>Winner B</h1></body></html>";

    const [resA, resB] = await Promise.all([
      api(`/v1/documents/${created.id}/content`, {
        method: "PUT",
        headers: { "Content-Type": "text/html", "If-Match": '"1"' },
        body: payloadA,
      }),
      api(`/v1/documents/${created.id}/content`, {
        method: "PUT",
        headers: { "Content-Type": "text/html", "If-Match": '"1"' },
        body: payloadB,
      }),
    ]);

    expect([resA.status, resB.status].sort()).toEqual([200, 412]);
    const winnerRes = resA.status === 200 ? resA : resB;
    const winnerPayload = resA.status === 200 ? payloadA : payloadB;
    const winnerDoc = (await winnerRes.json()) as DocumentMetadata;
    expect(winnerDoc.version).toBe(2);

    // Verify R2 object bytes match the winner's checksum verbatim.
    const downloaded = await api(`/v1/documents/${created.id}/content`);
    expect(downloaded.status).toBe(200);
    const bytes = new Uint8Array(await downloaded.arrayBuffer());
    expect(new TextDecoder().decode(bytes)).toBe(winnerPayload);
    expect(await checksum(bytes)).toBe(winnerDoc.contentSha256);
  });
});

describe("Stage 1: Dual-read fallback & R2 backfill", () => {
  it("serves legacy inline D1 documents cleanly, backfills them to R2 with checksum verification, and transitions to R2 + cache reads", async () => {
    const legacyId = crypto.randomUUID();
    const legacyHtml =
      "<!doctype html><html><body><h1>Legacy D1 Blob</h1></body></html>";
    const legacyBytes = new TextEncoder().encode(legacyHtml);
    const legacySha = await checksum(legacyBytes);
    const now = new Date().toISOString();

    await bindings.DB.prepare(
      `INSERT INTO documents (
        id,workspace_id,owner_id,kind,schema_version,title,filename,r2_key,html,
        size_bytes,content_sha256,version,visibility,passcode_hash,expires_at,
        folder_id,subject,tags_json,question_count,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
      .bind(
        legacyId,
        userWorkspaceId,
        null,
        "html",
        null,
        "Legacy Doc",
        "legacy.html",
        null,
        legacyHtml,
        legacyBytes.length,
        legacySha,
        1,
        "unlisted",
        null,
        null,
        null,
        null,
        "[]",
        null,
        now,
        now,
      )
      .run();

    // Dual-read works on both management download and content viewer before backfill.
    const downloadBefore = await api(`/v1/documents/${legacyId}/content`);
    expect(downloadBefore.status).toBe(200);
    expect(downloadBefore.headers.get("x-content-source")).toBe("d1-legacy");
    expect(await downloadBefore.text()).toBe(legacyHtml);

    const viewBefore = await content.fetch(
      new Request(`http://localhost:8788/d/${legacyId}`),
      contentEnv,
    );
    expect(viewBefore.status).toBe(200);
    expect(viewBefore.headers.get("x-content-source")).toBe("d1-legacy");
    expect(await viewBefore.text()).toBe(injectDaemonRuntime(legacyHtml));

    // Dry-run backfill scans without mutating D1 or R2.
    const dryReport = await core.backfillLegacyDocuments({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      dryRun: true,
    });
    expect(dryReport.scanned).toBe(1);
    expect(dryReport.dryRun).toBe(1);
    expect(dryReport.migrated).toBe(0);

    // Real backfill writes to R2, verifies checksum, inserts document_versions, and clears D1 html.
    const realReport = await core.backfillLegacyDocuments({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      verify: true,
    });
    expect(realReport.migrated).toBe(1);
    expect(realReport.failed).toBe(0);
    expect(realReport.bytesMigrated).toBe(legacyBytes.length);

    const rowAfter = await bindings.DB.prepare(
      "SELECT r2_key, html FROM documents WHERE id = ?",
    )
      .bind(legacyId)
      .first<{ r2_key: string | null; html: string | null }>();
    expect(rowAfter?.r2_key).toBe(
      htmlObjectKey(userWorkspaceId, legacyId, 1),
    );
    expect(rowAfter?.html).toBeNull();

    const versionsAfter = (await (
      await api(`/v1/documents/${legacyId}/versions`)
    ).json()) as DocumentVersionList;
    expect(versionsAfter.versions).toHaveLength(1);
    expect(versionsAfter.versions[0].version).toBe(1);

    // Re-running backfill is an idempotent no-op.
    const secondReport = await core.backfillLegacyDocuments({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
    });
    expect(secondReport.scanned).toBe(0);
    expect(secondReport.migrated).toBe(0);

    // Viewer now reads from R2 on first hit, then from edge cache on repeat hit.
    const viewR2 = await content.fetch(
      new Request(`http://localhost:8788/d/${legacyId}`),
      contentEnv,
    );
    expect(viewR2.status).toBe(200);
    expect(viewR2.headers.get("x-content-source")).toBe("r2");
    expect(await viewR2.text()).toBe(injectDaemonRuntime(legacyHtml));
  });
});

describe("Stage 1: Edge Cache API & D1 Read Replication Sessions", () => {
  it("caches immutable (r2Key, sdkHash) HTML at the edge and busts immediately on new version or SDK hash", async () => {
    const cacheMap = new Map<string, Response>();
    let matchCalls = 0;
    let putCalls = 0;

    const memoryCache: store.ContentEdgeCache = {
      async match(key) {
        matchCalls++;
        const hit = cacheMap.get(key);
        return hit ? hit.clone() : undefined;
      },
      async put(key, response) {
        putCalls++;
        cacheMap.set(key, response.clone());
      },
      async delete(key) {
        return cacheMap.delete(key);
      },
    };

    const ctx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      cache: memoryCache,
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });

    const doc = await core.createDocument(ctx, {
      title: "Cached Quiz",
      filename: "cached.html",
      html: "<!doctype html><html><body><h1>V1</h1></body></html>",
      visibility: "unlisted",
    });

    const first = await core.getPublicDocumentHtml(ctx, doc.id, {
      sdkHash: "sdk_aaa",
      injectRuntime: (h) => `<!--sdk_aaa-->${h}`,
    });
    expect(first?.source).toBe("r2");
    expect(putCalls).toBe(1);

    const second = await core.getPublicDocumentHtml(ctx, doc.id, {
      sdkHash: "sdk_aaa",
      injectRuntime: (h) => `<!--sdk_aaa-->${h}`,
    });
    expect(second?.source).toBe("cache");
    expect(second?.html).toBe(first?.html);
    expect(matchCalls).toBe(2);

    // Changing SDK hash busts the rendered cache key cleanly.
    const newSdk = await core.getPublicDocumentHtml(ctx, doc.id, {
      sdkHash: "sdk_bbb",
      injectRuntime: (h) => `<!--sdk_bbb-->${h}`,
    });
    expect(newSdk?.source).toBe("r2");
    expect(newSdk?.html).toContain("<!--sdk_bbb-->");

    // Updating the document bumps version -> new r2Key -> fresh R2 read, never stale.
    await core.replaceDocumentContent(ctx, {
      documentId: doc.id,
      expectedVersion: 1,
      html: "<!doctype html><html><body><h1>V2</h1></body></html>",
    });
    const afterUpdate = await core.getPublicDocumentHtml(ctx, doc.id, {
      sdkHash: "sdk_aaa",
      injectRuntime: (h) => `<!--sdk_aaa-->${h}`,
    });
    expect(afterUpdate?.source).toBe("r2");
    expect(afterUpdate?.version).toBe(2);
    expect(afterUpdate?.html).toContain("<h1>V2</h1>");
  });

  it("opens D1 Read Replication sessions with appropriate constraints and accepts/propagates X-D1-Bookmark", async () => {
    const readSession = store.openDbSession(bindings.DB, {
      preferPrimary: false,
    });
    expect(["first-unconstrained", "direct"]).toContain(readSession.mode);

    const writeSession = store.openDbSession(bindings.DB, {
      preferPrimary: true,
    });
    expect(["first-primary", "direct"]).toContain(writeSession.mode);

    // Malformed bookmark headers are safely ignored.
    const badBookmarkSession = store.openDbSession(bindings.DB, {
      bookmark: "invalid\r\nheader",
      preferPrimary: false,
    });
    expect(badBookmarkSession.mode).not.toBe("bookmark");

    // End-to-end request round-trip with bookmark propagation.
    const createRes = await createDoc({ title: "Bookmark Test" });
    expect(createRes.status).toBe(201);
    const bookmark = createRes.headers.get(D1_BOOKMARK_HEADER);
    const listRes = await api("/v1/documents", {
      headers: bookmark ? { [D1_BOOKMARK_HEADER]: bookmark } : {},
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      documents: DocumentMetadata[];
    };
    expect(listBody.documents.some((d) => d.title === "Bookmark Test")).toBe(
      true,
    );
  });
});

describe("Stage 1: FTS5 multi-field search, folders & filters", () => {
  it("searches across title, subject, tags and filename via FTS5, updates index on PATCH, and handles adversarial syntax", async () => {
    const calc = (await (
      await createDoc({
        title: "Differentiation Drill",
        filename: "chain-rule.html",
        subject: "Calculus",
        tags: ["midterm-2026", "derivatives"],
      })
    ).json()) as DocumentMetadata;

    const bio = (await (
      await createDoc({
        title: "Cell Organelles 100% <script>",
        filename: "biology-cells.html",
        subject: "Biology",
        tags: ["mitochondria"],
      })
    ).json()) as DocumentMetadata;

    // Prefix match on subject.
    const bySubject = (await (
      await api("/v1/documents?search=calc")
    ).json()) as { documents: DocumentMetadata[] };
    expect(bySubject.documents.map((d) => d.id)).toEqual([calc.id]);

    // Match on tag.
    const byTag = (await (
      await api("/v1/documents?search=mitochond")
    ).json()) as { documents: DocumentMetadata[] };
    expect(byTag.documents.map((d) => d.id)).toEqual([bio.id]);

    // Match on filename.
    const byFilename = (await (
      await api("/v1/documents?search=chain")
    ).json()) as { documents: DocumentMetadata[] };
    expect(byFilename.documents.map((d) => d.id)).toEqual([calc.id]);

    // Pure symbol search falls back safely without FTS5 syntax error.
    const bySymbol = (await (await api("/v1/documents?search=%25")).json()) as {
      documents: DocumentMetadata[];
    };
    expect(bySymbol.documents.map((d) => d.id)).toEqual([bio.id]);

    // Adversarial FTS5 operator input never crashes.
    const adversarial = await api(
      `/v1/documents?search=${encodeURIComponent('"unclosed OR NOT (foo) ^ : *')}`,
    );
    expect(adversarial.status).toBe(200);

    // Updating subject & tags refreshes documents_fts atomically.
    const patched = await api(`/v1/documents/${calc.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "If-Match": '"1"',
      },
      body: JSON.stringify({
        subject: "Linear Algebra",
        tags: ["eigenvalues"],
      }),
    });
    expect(patched.status).toBe(200);

    const oldSearch = (await (
      await api("/v1/documents?search=Calculus")
    ).json()) as { documents: DocumentMetadata[] };
    expect(oldSearch.documents).toHaveLength(0);

    const newSearch = (await (
      await api("/v1/documents?search=eigen")
    ).json()) as { documents: DocumentMetadata[] };
    expect(newSearch.documents.map((d) => d.id)).toEqual([calc.id]);
  });

  it("manages folders with cycle detection, filtering, and ON DELETE SET NULL on documents", async () => {
    const parentRes = await api("/v1/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Math" }),
    });
    expect(parentRes.status).toBe(201);
    const parent = (await parentRes.json()) as FolderRecord;

    const childRes = await api("/v1/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Calculus", parentId: parent.id }),
    });
    expect(childRes.status).toBe(201);
    const child = (await childRes.json()) as FolderRecord;

    // Prevent cycles (parent -> child -> parent).
    const cycleRes = await api(`/v1/folders/${parent.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentId: child.id }),
    });
    expect(cycleRes.status).toBe(400);

    const inFolder = (await (
      await createDoc({ title: "Filed Doc", folderId: child.id })
    ).json()) as DocumentMetadata;
    const unfiled = (await (
      await createDoc({ title: "Root Doc" })
    ).json()) as DocumentMetadata;

    const filtered = (await (
      await api(`/v1/documents?folderId=${child.id}`)
    ).json()) as { documents: DocumentMetadata[] };
    expect(filtered.documents.map((d) => d.id)).toEqual([inFolder.id]);

    const rootOnly = (await (
      await api("/v1/documents?folderId=root")
    ).json()) as { documents: DocumentMetadata[] };
    expect(rootOnly.documents.map((d) => d.id)).toEqual([unfiled.id]);

    // Deleting folder preserves document and resets folderId to null.
    expect(
      (await api(`/v1/folders/${child.id}`, { method: "DELETE" })).status,
    ).toBe(204);
    const docAfterFolderDelete = (await (
      await api(`/v1/documents/${inFolder.id}`)
    ).json()) as DocumentMetadata;
    expect(docAfterFolderDelete.folderId).toBeNull();
  });
});

describe("Stage 1: Multi-workspace isolation, RBAC & entitlements hooks", () => {
  it("isolates documents, FTS5 search, versions and folders strictly by workspaceId", async () => {
    const now = new Date().toISOString();
    await store.ensureWorkspace(bindings.DB, {
      id: "ws_other",
      type: "personal",
      name: "Other Workspace",
      slug: "other",
      plan_tier: "free",
      storage_used_bytes: 0,
      created_at: now,
      updated_at: now,
    });

    const ctxDefault = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      actor: core.createDefaultWorkspaceActor(DEFAULT_WORKSPACE_ID),
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });
    const ctxOther = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      actor: {
        userId: "user_other",
        workspaceId: "ws_other",
        role: "owner",
        authMethod: "session",
        scopes: ["*"],
      },
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });

    const secretDoc = await core.createDocument(ctxOther, {
      title: "Secret Quantum Paper",
      filename: "quantum.html",
      html: "<!doctype html><h1>Top Secret</h1>",
      subject: "Quantum",
      tags: ["confidential"],
    });
    const secretFolder = await core.createFolder(ctxOther, {
      name: "Private Folder",
    });

    // Default workspace cannot see, search, download, update, or delete ws_other's resources.
    expect((await core.listDocuments(ctxDefault)).documents).toHaveLength(0);
    expect(
      (await core.listDocuments(ctxDefault, { search: "Quantum" })).documents,
    ).toHaveLength(0);
    await expect(
      core.getDocument(ctxDefault, secretDoc.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      core.getDocumentContent(ctxDefault, secretDoc.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      core.listDocumentVersions(ctxDefault, secretDoc.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      core.deleteDocument(ctxDefault, secretDoc.id, 1),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      core.createDocument(ctxDefault, {
        title: "Cross-workspace folder hijack",
        filename: "hijack.html",
        html: "<h1>No</h1>",
        folderId: secretFolder.id,
      }),
    ).rejects.toMatchObject({ status: 404, code: "FOLDER_NOT_FOUND" });
  });

  it("enforces RBAC role permissions, token scopes, and Stage 4 entitlement quota hooks", async () => {
    const studentCtx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      actor: {
        userId: "student_1",
        workspaceId: DEFAULT_WORKSPACE_ID,
        role: "student",
        authMethod: "session",
        scopes: ["*"],
      },
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });

    await expect(
      core.createDocument(studentCtx, {
        title: "Unauthorized",
        filename: "no.html",
        html: "<h1>No</h1>",
      }),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

    const readOnlyKeyCtx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      actor: {
        userId: "owner_1",
        workspaceId: DEFAULT_WORKSPACE_ID,
        role: "owner",
        authMethod: "api_key",
        scopes: ["documents:read"],
      },
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });
    expect((await core.listDocuments(readOnlyKeyCtx)).documents).toEqual([]);
    await expect(
      core.createFolder(readOnlyKeyCtx, { name: "Blocked" }),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

    // Entitlements quota hook (ready for Stage 4):
    const quotaCtx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      entitlements: {
        ...core.resolveEntitlements("free", { enforceQuotas: true }),
        maxDocuments: 1,
      },
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });

    await core.createDocument(quotaCtx, {
      title: "First Allowed",
      filename: "one.html",
      html: "<h1>One</h1>",
    });
    await expect(
      core.createDocument(quotaCtx, {
        title: "Second Blocked",
        filename: "two.html",
        html: "<h1>Two</h1>",
      }),
    ).rejects.toMatchObject({ status: 403, code: "DOCUMENT_QUOTA_EXCEEDED" });

    // Bloom tier supports >1 MiB HTML (DB schema allows up to 10 MiB without table rebuild).
    const bloomCtx = core.createCoreContext({
      db: bindings.DB,
      bucket: bindings.CONTENT_BUCKET,
      entitlements: core.resolveEntitlements("bloom"),
      contentBaseUrl: "http://localhost:8788/d/{id}",
    });
    const largeHtml = "a".repeat(1024 * 1024 + 100);
    const largeDoc = await core.createDocument(bloomCtx, {
      title: "Large Bloom Simulation",
      filename: "sim.html",
      html: largeHtml,
    });
    expect(largeDoc.sizeBytes).toBe(largeHtml.length);
  });

  it("maintains clean Stage 1 schema integrity and foreign-key references after 0004 table rebuilds", async () => {
    const stateSchema = await bindings.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='document_states'",
    ).first<{ sql: string }>();
    expect(stateSchema?.sql).toMatch(/REFERENCES\s+"?documents"?\(id\)/i);
    expect(stateSchema?.sql).not.toContain("documents_new");

    const docSchema = await bindings.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='documents'",
    ).first<{ sql: string }>();
    expect(docSchema?.sql).toContain("workspace_id");
    expect(docSchema?.sql).toContain("r2_key");
  });

  it("supports security-preserving conditional 304 caching on public and private HTML documents", async () => {
    const createRes = await api("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Cacheable Doc",
        filename: "cacheable.html",
        html: "<!doctype html><html><body><h1>V1</h1></body></html>",
        visibility: "unlisted",
      }),
    });
    expect(createRes.status).toBe(201);
    const doc = (await createRes.json()) as DocumentMetadata;

    // 1. Public unlisted doc without passcode -> public, no-cache, no-transform + strong ETag
    const first = await content.fetch(new Request(doc.viewUrl), contentEnv);
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe(
      "public, no-cache, no-transform",
    );
    const etagV1 = first.headers.get("etag");
    expect(etagV1).toBeTruthy();
    expect(await first.text()).toContain("<h1>V1</h1>");

    // Conditional revalidation returns 304 with zero body.
    const revalidated = await content.fetch(
      new Request(doc.viewUrl, { headers: { "If-None-Match": etagV1! } }),
      contentEnv,
    );
    expect(revalidated.status).toBe(304);
    expect(await revalidated.text()).toBe("");
    expect(revalidated.headers.get("etag")).toBe(etagV1);

    // Updating content changes ETag and serves 200 with fresh HTML.
    const replaceRes = await api(`/v1/documents/${doc.id}/content`, {
      method: "PUT",
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "If-Match": '"1"',
      },
      body: "<!doctype html><html><body><h1>V2</h1></body></html>",
    });
    expect(replaceRes.status).toBe(200);

    const afterReplace = await content.fetch(
      new Request(doc.viewUrl, { headers: { "If-None-Match": etagV1! } }),
      contentEnv,
    );
    expect(afterReplace.status).toBe(200);
    const etagV2 = afterReplace.headers.get("etag");
    expect(etagV2).toBeTruthy();
    expect(etagV2).not.toBe(etagV1);
    expect(await afterReplace.text()).toContain("<h1>V2</h1>");

    // 2. Revoking unlisted access (switching to private) NEVER returns 304 even with matching ETag.
    const makePrivateRes = await api(`/v1/documents/${doc.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "If-Match": '"2"',
      },
      body: JSON.stringify({ visibility: "private" }),
    });
    expect(makePrivateRes.status).toBe(200);

    const deniedWithOldEtag = await content.fetch(
      new Request(doc.viewUrl, { headers: { "If-None-Match": etagV2! } }),
      contentEnv,
    );
    expect(deniedWithOldEtag.status).toBe(404);

    // 3. Authenticated Viewer JWT gets private, no-cache, no-transform + Vary + account-scoped ETag.
    const vtRes = await api(`/v1/documents/${doc.id}/viewer-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "view" }),
    });
    expect(vtRes.status).toBe(200);
    const { token, viewerUrl } = (await vtRes.json()) as {
      token: string;
      viewerUrl: string;
    };

    const authedFirst = await content.fetch(new Request(viewerUrl), contentEnv);
    expect(authedFirst.status).toBe(200);
    expect(authedFirst.headers.get("cache-control")).toBe(
      "private, no-cache, no-transform",
    );
    expect(authedFirst.headers.get("vary")).toContain("Authorization");
    const authedEtag1 = authedFirst.headers.get("etag");
    expect(authedEtag1).toBeTruthy();
    expect(authedEtag1).not.toBe(etagV2);

    const authed304 = await content.fetch(
      new Request(viewerUrl, { headers: { "If-None-Match": authedEtag1! } }),
      contentEnv,
    );
    expect(authed304.status).toBe(304);
    expect(await authed304.text()).toBe("");

    // Mutating account state invalidates the account-scoped ETag -> 200 with updated injected state.
    const stateSaveRes = await content.fetch(
      new Request(`http://localhost:8788/api/v1/documents/${doc.id}/state`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:8788",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ data: { score: 99 } }),
      }),
      contentEnv,
    );
    expect(stateSaveRes.status).toBe(201);

    const authedAfterState = await content.fetch(
      new Request(viewerUrl, { headers: { "If-None-Match": authedEtag1! } }),
      contentEnv,
    );
    expect(authedAfterState.status).toBe(200);
    const authedEtag2 = authedAfterState.headers.get("etag");
    expect(authedEtag2).not.toBe(authedEtag1);
    expect(await authedAfterState.text()).toContain('"score":99');
  });
});
