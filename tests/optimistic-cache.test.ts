import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type {
  DocumentMetadata,
  FolderList,
  FolderRecord,
} from "../packages/contracts/src/index";
import { documentKeys } from "../apps/management/ui/src/lib/api";
import {
  applyDocumentPatchToCache,
  clearFolderFromDocumentsInCache,
  DocumentMutationQueue,
  insertOptimisticFolderInCache,
  reconcileServerDocumentInCache,
  removeDocumentFromCache,
  removeFolderFromCache,
  replaceTempFolderIdInCache,
  restoreDocumentLists,
  snapshotDocumentLists,
  type DocumentInfiniteData,
} from "../apps/management/ui/src/lib/optimistic-cache";

function makeDoc(overrides: Partial<DocumentMetadata> = {}): DocumentMetadata {
  return {
    id: "doc-1",
    workspaceId: "ws-1",
    kind: "html",
    visibility: "private",
    title: "Calculus Notes",
    filename: "calculus.html",
    sizeBytes: 1024,
    contentSha256: "abc",
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    viewUrl: "https://content.example/d/doc-1",
    subject: "Math",
    tags: ["calc"],
    questionCount: null,
    folderId: null,
    hasPasscode: false,
    expiresAt: null,
    ...overrides,
  };
}

function makeFolder(overrides: Partial<FolderRecord> = {}): FolderRecord {
  return {
    id: "space-a",
    workspaceId: "ws-1",
    parentId: null,
    name: "Math",
    icon: "calculator",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeList(docs: DocumentMetadata[]): DocumentInfiniteData {
  return {
    pages: [{ documents: docs, nextCursor: null }],
    pageParams: [null],
  };
}

describe("optimistic-cache", () => {
  it("moves a document across cached Space lists and rolls back cleanly on error", () => {
    const qc = new QueryClient();
    const doc = makeDoc({ id: "doc-1", folderId: "space-a" });
    const other = makeDoc({
      id: "doc-2",
      title: "Biology",
      folderId: "space-b",
    });

    qc.setQueryData(documentKeys.detail(doc.id), doc);
    qc.setQueryData(documentKeys.list("", null), makeList([doc, other]));
    qc.setQueryData(documentKeys.list("", "space-a"), makeList([doc]));
    qc.setQueryData(documentKeys.list("", "space-b"), makeList([other]));
    qc.setQueryData(documentKeys.list("bio", "space-b"), makeList([other]));

    const snapshot = snapshotDocumentLists(qc);

    applyDocumentPatchToCache(qc, doc.id, { folderId: "space-b" }, doc);

    expect(
      qc.getQueryData<DocumentMetadata>(documentKeys.detail(doc.id))?.folderId,
    ).toBe("space-b");
    expect(
      qc
        .getQueryData<DocumentInfiniteData>(documentKeys.list("", null))
        ?.pages[0].documents.find((d) => d.id === doc.id)?.folderId,
    ).toBe("space-b");
    expect(
      qc.getQueryData<DocumentInfiniteData>(documentKeys.list("", "space-a"))
        ?.pages[0].documents,
    ).toHaveLength(0);
    expect(
      qc
        .getQueryData<DocumentInfiniteData>(documentKeys.list("", "space-b"))
        ?.pages[0].documents.map((d) => d.id),
    ).toEqual(["doc-1", "doc-2"]);
    // Non-matching search query in target space should not receive the moved doc.
    expect(
      qc
        .getQueryData<DocumentInfiniteData>(documentKeys.list("bio", "space-b"))
        ?.pages[0].documents.map((d) => d.id),
    ).toEqual(["doc-2"]);

    restoreDocumentLists(qc, snapshot);
    expect(
      qc
        .getQueryData<DocumentInfiniteData>(documentKeys.list("", "space-a"))
        ?.pages[0].documents.map((d) => d.id),
    ).toEqual(["doc-1"]);
    expect(
      qc
        .getQueryData<DocumentInfiniteData>(documentKeys.list("", "space-b"))
        ?.pages[0].documents.map((d) => d.id),
    ).toEqual(["doc-2"]);
  });

  it("preserves newer optimistic edits when reconciling an earlier server response", () => {
    const qc = new QueryClient();
    const doc = makeDoc({ id: "doc-1", version: 1, folderId: null });
    qc.setQueryData(documentKeys.detail(doc.id), doc);
    qc.setQueryData(documentKeys.list("", null), makeList([doc]));

    // User dragged to space-a, then immediately dragged to space-b.
    applyDocumentPatchToCache(qc, doc.id, { folderId: "space-a" }, doc);
    applyDocumentPatchToCache(qc, doc.id, { folderId: "space-b" }, doc);

    // Server returns response #1 (space-a, version 2) while #2 is still pending.
    reconcileServerDocumentInCache(
      qc,
      makeDoc({ id: "doc-1", version: 2, folderId: "space-a" }),
      true,
    );
    const mid = qc.getQueryData<DocumentMetadata>(documentKeys.detail(doc.id));
    expect(mid?.version).toBe(2);
    expect(mid?.folderId).toBe("space-b");

    // Server returns response #2 (space-b, version 3) and queue is now idle.
    reconcileServerDocumentInCache(
      qc,
      makeDoc({ id: "doc-1", version: 3, folderId: "space-b" }),
      false,
    );
    const finalDoc = qc.getQueryData<DocumentMetadata>(
      documentKeys.detail(doc.id),
    );
    expect(finalDoc?.version).toBe(3);
    expect(finalDoc?.folderId).toBe("space-b");
  });

  it("migrates temp Space IDs across folders, lists, and dropped documents", () => {
    const qc = new QueryClient();
    const doc = makeDoc({ id: "doc-1", folderId: null });
    qc.setQueryData(documentKeys.folders(), { folders: [] });
    qc.setQueryData(documentKeys.detail(doc.id), doc);
    qc.setQueryData(documentKeys.list("", null), makeList([doc]));

    const tempFolder = makeFolder({
      id: "__optimistic_space_:tmp1",
      name: "Chem",
    });
    insertOptimisticFolderInCache(qc, tempFolder);
    // Drop a document into the brand-new Space before the server responds.
    applyDocumentPatchToCache(qc, doc.id, { folderId: tempFolder.id }, doc);

    const realFolder = makeFolder({ id: "space-real-1", name: "Chem" });
    replaceTempFolderIdInCache(qc, tempFolder.id, realFolder);

    expect(
      qc
        .getQueryData<FolderList>(documentKeys.folders())
        ?.folders.map((f) => f.id),
    ).toEqual(["space-real-1"]);
    expect(
      qc.getQueryData<DocumentMetadata>(documentKeys.detail(doc.id))?.folderId,
    ).toBe("space-real-1");
    expect(
      qc
        .getQueryData<DocumentInfiniteData>(
          documentKeys.list("", "space-real-1"),
        )
        ?.pages[0].documents.map((d) => ({ id: d.id, folderId: d.folderId })),
    ).toEqual([{ id: "doc-1", folderId: "space-real-1" }]);
    expect(
      qc.getQueryData(documentKeys.list("", tempFolder.id)),
    ).toBeUndefined();
  });

  it("clears deleted Space from documents and removes deleted documents", () => {
    const qc = new QueryClient();
    const doc = makeDoc({ id: "doc-1", folderId: "space-a" });
    qc.setQueryData(documentKeys.folders(), { folders: [makeFolder()] });
    qc.setQueryData(documentKeys.detail(doc.id), doc);
    qc.setQueryData(documentKeys.list("", null), makeList([doc]));
    qc.setQueryData(documentKeys.list("", "space-a"), makeList([doc]));

    removeFolderFromCache(qc, "space-a");
    clearFolderFromDocumentsInCache(qc, "space-a");

    expect(
      qc.getQueryData<FolderList>(documentKeys.folders())?.folders,
    ).toHaveLength(0);
    expect(
      qc.getQueryData<DocumentMetadata>(documentKeys.detail(doc.id))?.folderId,
    ).toBeNull();
    expect(qc.getQueryData(documentKeys.list("", "space-a"))).toBeUndefined();

    removeDocumentFromCache(qc, doc.id);
    expect(qc.getQueryData(documentKeys.detail(doc.id))).toBeUndefined();
    expect(
      qc.getQueryData<DocumentInfiniteData>(documentKeys.list("", null))
        ?.pages[0].documents,
    ).toHaveLength(0);
  });
});

describe("DocumentMutationQueue", () => {
  it("serializes per-document mutations and forwards incremented versions", async () => {
    const queue = new DocumentMutationQueue();
    const seenVersions: number[] = [];

    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const p1 = queue.enqueue(
      "doc-1",
      1,
      async (v) => {
        seenVersions.push(v);
        await firstGate;
        return { version: v + 1 };
      },
      (res) => res.version,
    );

    const p2 = queue.enqueue(
      "doc-1",
      1, // Caller still had stale version 1 before p1 settled.
      async (v) => {
        seenVersions.push(v);
        return { version: v + 1 };
      },
      (res) => res.version,
    );

    expect(queue.pendingCount("doc-1")).toBe(2);
    releaseFirst();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(seenVersions).toEqual([1, 2]);
    expect(r1.version).toBe(2);
    expect(r2.version).toBe(3);
    expect(queue.hasPending("doc-1")).toBe(false);
  });

  it("continues processing queued mutations after an earlier failure", async () => {
    const queue = new DocumentMutationQueue();

    const p1 = queue.enqueue("doc-1", 4, async () => {
      throw new Error("transient failure");
    });

    const p2 = queue.enqueue(
      "doc-1",
      4,
      async (v) => ({ version: v + 1 }),
      (res) => res.version,
    );

    await expect(p1).rejects.toThrow("transient failure");
    await expect(p2).resolves.toEqual({ version: 5 });
    expect(queue.hasPending("doc-1")).toBe(false);
  });
});
