import type {
  InfiniteData,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";
import type {
  DocumentList,
  DocumentMetadata,
  DocumentStateList,
  FolderList,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import { documentKeys } from "./api";
import { buildFolderTreeIndex } from "./folder-tree";

export type DocumentInfiniteData = InfiniteData<DocumentList, string | null>;

export type DocumentListsSnapshot = Array<
  [QueryKey, DocumentInfiniteData | undefined]
>;

export function snapshotDocumentLists(
  queryClient: QueryClient,
): DocumentListsSnapshot {
  return queryClient.getQueriesData<DocumentInfiniteData>({
    queryKey: documentKeys.lists(),
  });
}

export function restoreDocumentLists(
  queryClient: QueryClient,
  snapshot: DocumentListsSnapshot,
): void {
  for (const [key, data] of snapshot) {
    queryClient.setQueryData(key, data);
  }
}

function matchesDocumentSearch(doc: DocumentMetadata, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return (
    doc.title.toLowerCase().includes(needle) ||
    doc.filename.toLowerCase().includes(needle) ||
    (doc.subject ? doc.subject.toLowerCase().includes(needle) : false) ||
    doc.tags.some((tag) => tag.toLowerCase().includes(needle))
  );
}

/**
 * Applies a partial or full document update across the detail cache and every
 * cached document list query (All Documents + individual Space lists), moving
 * the document between cached Space lists when `folderId` changes.
 */
export function applyDocumentPatchToCache(
  queryClient: QueryClient,
  docId: string,
  patch: Partial<DocumentMetadata>,
  fallbackDoc?: DocumentMetadata,
): void {
  const existingDetail = queryClient.getQueryData<DocumentMetadata>(
    documentKeys.detail(docId),
  );
  const baseDetail = existingDetail ?? fallbackDoc;
  if (baseDetail) {
    queryClient.setQueryData<DocumentMetadata>(documentKeys.detail(docId), {
      ...baseDetail,
      ...patch,
    });
  }

  const shouldInsertIntoMatchingSpace = "folderId" in patch;
  const cachedFolders = queryClient.getQueryData<FolderList>(
    documentKeys.folders(),
  );
  const folderTree = cachedFolders
    ? buildFolderTreeIndex(cachedFolders.folders)
    : null;
  const cachedLists = queryClient.getQueriesData<DocumentInfiniteData>({
    queryKey: documentKeys.lists(),
  });

  for (const [key, data] of cachedLists) {
    if (!data || !Array.isArray(data.pages) || data.pages.length === 0) {
      continue;
    }
    const search = typeof key[2] === "string" ? key[2] : "";
    const folderKey = typeof key[3] === "string" ? key[3] : "all";
    const isRecursive = key[4] === "recursive";

    let foundInList: DocumentMetadata | undefined;
    for (const page of data.pages) {
      const hit = page.documents.find((d) => d.id === docId);
      if (hit) {
        foundInList = hit;
        break;
      }
    }

    const baseDoc = foundInList ?? baseDetail;
    if (!baseDoc) continue;

    const nextDoc: DocumentMetadata = { ...baseDoc, ...patch };
    const belongsToFolder =
      folderKey === "all" ||
      nextDoc.folderId === folderKey ||
      (isRecursive &&
        Boolean(nextDoc.folderId) &&
        Boolean(folderTree?.isDescendant(nextDoc.folderId!, folderKey)));
    const belongsToSearch = matchesDocumentSearch(nextDoc, search);

    if (foundInList) {
      if (belongsToFolder && belongsToSearch) {
        const nextPages = data.pages.map((page) => ({
          ...page,
          documents: page.documents.map((d) => (d.id === docId ? nextDoc : d)),
        }));
        queryClient.setQueryData<DocumentInfiniteData>(key, {
          ...data,
          pages: nextPages,
        });
      } else {
        const nextPages = data.pages.map((page) => ({
          ...page,
          documents: page.documents.filter((d) => d.id !== docId),
        }));
        queryClient.setQueryData<DocumentInfiniteData>(key, {
          ...data,
          pages: nextPages,
        });
      }
    } else if (
      shouldInsertIntoMatchingSpace &&
      folderKey !== "all" &&
      belongsToFolder &&
      belongsToSearch
    ) {
      const [firstPage, ...restPages] = data.pages;
      const nextPages = [
        {
          ...firstPage,
          documents: [nextDoc, ...firstPage.documents],
        },
        ...restPages,
      ];
      queryClient.setQueryData<DocumentInfiniteData>(key, {
        ...data,
        pages: nextPages,
      });
    }
  }
}

/**
 * Reconciles an authoritative server `DocumentMetadata` response into cache.
 * When newer optimistic mutations for the same document are still in flight,
 * preserves optimistic user-editable fields while syncing server metadata
 * (such as the incremented `version` and `updatedAt`) to prevent flicker.
 */
export function reconcileServerDocumentInCache(
  queryClient: QueryClient,
  serverDoc: DocumentMetadata,
  hasMorePendingOps: boolean,
): void {
  if (!hasMorePendingOps) {
    applyDocumentPatchToCache(queryClient, serverDoc.id, serverDoc, serverDoc);
    return;
  }

  applyDocumentPatchToCache(queryClient, serverDoc.id, {
    version: serverDoc.version,
    updatedAt: serverDoc.updatedAt,
    sizeBytes: serverDoc.sizeBytes,
    contentSha256: serverDoc.contentSha256,
    viewUrl: serverDoc.viewUrl,
    hasPasscode: serverDoc.hasPasscode,
  });
}

export function removeDocumentFromCache(
  queryClient: QueryClient,
  docId: string,
): void {
  queryClient.removeQueries({ queryKey: documentKeys.detail(docId) });
  const cachedLists = queryClient.getQueriesData<DocumentInfiniteData>({
    queryKey: documentKeys.lists(),
  });
  for (const [key, data] of cachedLists) {
    if (!data || !Array.isArray(data.pages)) continue;
    let changed = false;
    const nextPages = data.pages.map((page) => {
      const filtered = page.documents.filter((d) => d.id !== docId);
      if (filtered.length !== page.documents.length) changed = true;
      return filtered.length === page.documents.length
        ? page
        : { ...page, documents: filtered };
    });
    if (changed) {
      queryClient.setQueryData<DocumentInfiniteData>(key, {
        ...data,
        pages: nextPages,
      });
    }
  }
}

export function clearFolderFromDocumentsInCache(
  queryClient: QueryClient,
  folderId: string,
): void {
  const cachedLists = queryClient.getQueriesData<DocumentInfiniteData>({
    queryKey: documentKeys.lists(),
  });
  for (const [key, data] of cachedLists) {
    if (key[3] === folderId) {
      queryClient.removeQueries({ queryKey: key, exact: true });
      continue;
    }
    if (!data || !Array.isArray(data.pages)) continue;
    let changed = false;
    const nextPages = data.pages.map((page) => {
      let pageChanged = false;
      const docs = page.documents.map((d) => {
        if (d.folderId !== folderId) return d;
        pageChanged = true;
        changed = true;
        return { ...d, folderId: null };
      });
      return pageChanged ? { ...page, documents: docs } : page;
    });
    if (changed) {
      queryClient.setQueryData<DocumentInfiniteData>(key, {
        ...data,
        pages: nextPages,
      });
    }
  }

  const cachedDetails = queryClient.getQueriesData<DocumentMetadata>({
    queryKey: documentKeys.details(),
  });
  for (const [key, doc] of cachedDetails) {
    if (doc && key.length === 3 && doc.folderId === folderId) {
      queryClient.setQueryData<DocumentMetadata>(key, {
        ...doc,
        folderId: null,
      });
    }
  }
}

export function insertOptimisticFolderInCache(
  queryClient: QueryClient,
  tempFolder: FolderRecord,
): void {
  queryClient.setQueryData<FolderList>(documentKeys.folders(), (prev) => ({
    folders: [...(prev?.folders ?? []), tempFolder],
  }));
  const emptyList: DocumentInfiniteData = {
    pages: [{ documents: [], nextCursor: null }],
    pageParams: [null],
  };
  queryClient.setQueryData<DocumentInfiniteData>(
    documentKeys.list("", tempFolder.id),
    emptyList,
  );
  queryClient.setQueryData<DocumentInfiniteData>(
    documentKeys.list("", tempFolder.id, true),
    emptyList,
  );
}

export function updateFolderInCache(
  queryClient: QueryClient,
  folderId: string,
  patch: Partial<FolderRecord>,
): void {
  queryClient.setQueryData<FolderList>(documentKeys.folders(), (prev) => {
    if (!prev) return prev;
    return {
      folders: prev.folders.map((folder) =>
        folder.id === folderId ? { ...folder, ...patch } : folder,
      ),
    };
  });
}

export function removeFolderFromCache(
  queryClient: QueryClient,
  folderId: string,
): void {
  queryClient.setQueryData<FolderList>(documentKeys.folders(), (prev) => {
    if (!prev) return prev;
    return {
      folders: prev.folders.filter((folder) => folder.id !== folderId),
    };
  });
}

export function replaceTempFolderIdInCache(
  queryClient: QueryClient,
  tempId: string,
  realFolder: FolderRecord,
): void {
  queryClient.setQueryData<FolderList>(documentKeys.folders(), (prev) => {
    if (!prev) return { folders: [realFolder] };
    const exists = prev.folders.some((f) => f.id === tempId);
    return {
      folders: exists
        ? prev.folders.map((f) => (f.id === tempId ? realFolder : f))
        : [...prev.folders, realFolder],
    };
  });

  const cachedLists = queryClient.getQueriesData<DocumentInfiniteData>({
    queryKey: documentKeys.lists(),
  });
  for (const [key, data] of cachedLists) {
    if (!data || !Array.isArray(data.pages)) continue;
    const search = typeof key[2] === "string" ? key[2] : "";
    const folderKey = typeof key[3] === "string" ? key[3] : "all";

    const rewrittenPages = data.pages.map((page) => ({
      ...page,
      documents: page.documents.map((d) =>
        d.folderId === tempId ? { ...d, folderId: realFolder.id } : d,
      ),
    }));

    if (folderKey === tempId) {
      const isRecursive = key[4] === "recursive";
      queryClient.setQueryData<DocumentInfiniteData>(
        documentKeys.list(search, realFolder.id, isRecursive),
        { ...data, pages: rewrittenPages },
      );
      queryClient.removeQueries({ queryKey: key, exact: true });
    } else {
      queryClient.setQueryData<DocumentInfiniteData>(key, {
        ...data,
        pages: rewrittenPages,
      });
    }
  }

  const cachedDetails = queryClient.getQueriesData<DocumentMetadata>({
    queryKey: documentKeys.details(),
  });
  for (const [key, doc] of cachedDetails) {
    if (doc && key.length === 3 && doc.folderId === tempId) {
      queryClient.setQueryData<DocumentMetadata>(key, {
        ...doc,
        folderId: realFolder.id,
      });
    }
  }
}

export function removeDocumentStateFromCache(
  queryClient: QueryClient,
  documentId: string,
  stateId: string,
): void {
  queryClient.setQueryData<DocumentStateList>(
    documentKeys.states(documentId),
    (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        states: prev.states.filter((item) => item.id !== stateId),
      };
    },
  );
}

/**
 * Serializes mutations per document ID and forwards the latest server-confirmed
 * version (`If-Match`) into queued requests so rapid back-to-back optimistic
 * actions (e.g. drop into Space A then Space B, or rename then replace) never
 * fail with `412 Precondition Failed`.
 */
export class DocumentMutationQueue {
  private readonly chains = new Map<string, Promise<unknown>>();
  private readonly pendingCounts = new Map<string, number>();
  private readonly confirmedVersions = new Map<string, number>();

  hasPending(docId: string): boolean {
    return (this.pendingCounts.get(docId) ?? 0) > 0;
  }

  pendingCount(docId: string): number {
    return this.pendingCounts.get(docId) ?? 0;
  }

  recordVersion(docId: string, version: number): void {
    const prev = this.confirmedVersions.get(docId) ?? 0;
    if (version > prev) {
      this.confirmedVersions.set(docId, version);
    }
  }

  clear(docId: string): void {
    this.confirmedVersions.delete(docId);
  }

  enqueue<T>(
    docId: string,
    fallbackVersion: number,
    task: (expectedVersion: number) => Promise<T>,
    extractVersion?: (result: T) => number | undefined,
  ): Promise<T> {
    this.pendingCounts.set(docId, (this.pendingCounts.get(docId) ?? 0) + 1);
    const prevChain = this.chains.get(docId) ?? Promise.resolve();

    const run = prevChain
      .catch(() => {
        // Previous failure must not block subsequent queued operations.
      })
      .then(async () => {
        const expectedVersion = Math.max(
          this.confirmedVersions.get(docId) ?? 0,
          fallbackVersion,
        );
        const result = await task(expectedVersion);
        const nextVersion = extractVersion?.(result);
        if (typeof nextVersion === "number" && Number.isFinite(nextVersion)) {
          this.recordVersion(docId, nextVersion);
        }
        return result;
      });

    const settled = run.finally(() => {
      const nextCount = (this.pendingCounts.get(docId) ?? 1) - 1;
      if (nextCount <= 0) {
        this.pendingCounts.delete(docId);
      } else {
        this.pendingCounts.set(docId, nextCount);
      }
      if (this.chains.get(docId) === settled) {
        this.chains.delete(docId);
      }
    });

    this.chains.set(docId, settled);
    return run;
  }
}
