import {
  STATE_ID_HEADER,
  STATE_TOKEN,
  STATE_TOKEN_HEADER,
  UUID,
  type CreatedDocumentStateRecord,
  type DocumentStateRecord,
} from "../../../packages/contracts/src/index";
import {
  createStorageBackend,
  installLocalStorageProxy,
  visibleLocalKeys,
} from "./proxy";
import {
  CLOUD_CACHE_PREFIX,
  HASH_PARAM,
  HASH_STATE_ID_PARAM,
  KEEPALIVE_LIMIT,
  MIN_SYNC_INTERVAL_MS,
  type CloudCacheEntry,
  type CloudStorageEnvelope,
  type HtmlDaemonStorageApi,
  type MountSwitcherOptions,
  type SaveOptions,
  type StorageBackendMode,
  type StorageConfig,
  type StorageStatus,
  type SwitchToLocalOptions,
  type SyncState,
} from "./types";

type CloudAuth =
  { kind: "token"; value: string } | { kind: "id"; value: string };

function resolveDocumentId(): string | null {
  const pathId = location.pathname.match(/^\/d\/([^/]+)$/)?.[1];
  if (pathId && UUID.test(pathId)) return pathId;
  const hostId = location.hostname.split(".")[0];
  if (hostId && UUID.test(hostId)) return hostId;
  return null;
}

function readCloudAuthFromHash(): CloudAuth | null {
  const raw = location.hash.startsWith("#")
    ? location.hash.slice(1)
    : location.hash;
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const token = params.get(HASH_PARAM);
  if (token && STATE_TOKEN.test(token)) {
    return { kind: "token", value: token };
  }
  const stateId = params.get(HASH_STATE_ID_PARAM);
  if (stateId && UUID.test(stateId)) {
    return { kind: "id", value: stateId };
  }
  return null;
}

function sameCloudAuth(a: CloudAuth | null, b: CloudAuth | null): boolean {
  return a?.kind === b?.kind && a?.value === b?.value;
}

function authHeader(auth: CloudAuth): [string, string] {
  return auth.kind === "token"
    ? [STATE_TOKEN_HEADER, auth.value]
    : [STATE_ID_HEADER, auth.value];
}

function buildUrlWithAuth(auth: CloudAuth | null): string {
  const raw = location.hash.startsWith("#")
    ? location.hash.slice(1)
    : location.hash;
  const params = new URLSearchParams(raw);
  params.delete(HASH_PARAM);
  params.delete(HASH_STATE_ID_PARAM);
  if (auth) {
    params.set(
      auth.kind === "token" ? HASH_PARAM : HASH_STATE_ID_PARAM,
      auth.value,
    );
  }
  const hash = params.toString();
  return (
    location.origin +
    location.pathname +
    location.search +
    (hash ? `#${hash}` : "")
  );
}

function updateBrowserHash(auth: CloudAuth | null) {
  const nextUrl = buildUrlWithAuth(auth);
  try {
    history.replaceState(null, "", nextUrl);
  } catch {
    const raw = location.hash.startsWith("#")
      ? location.hash.slice(1)
      : location.hash;
    const params = new URLSearchParams(raw);
    params.delete(HASH_PARAM);
    params.delete(HASH_STATE_ID_PARAM);
    if (auth) {
      params.set(
        auth.kind === "token" ? HASH_PARAM : HASH_STATE_ID_PARAM,
        auth.value,
      );
    }
    const hash = params.toString();
    location.hash = hash ? `#${hash}` : "";
  }
}

function isEnvelope(value: unknown): value is CloudStorageEnvelope {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.format === "localStorage-v1" &&
    !!obj.items &&
    typeof obj.items === "object" &&
    !Array.isArray(obj.items)
  );
}

function extractItemsFromRemote(
  data: unknown,
  defaultKey: string,
): Record<string, string> {
  if (isEnvelope(data)) {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(data.items)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  }
  if (data === undefined || data === null) return {};
  return { [defaultKey]: JSON.stringify(data) };
}

export interface StorageRuntime extends Omit<
  HtmlDaemonStorageApi,
  "mountSwitcher"
> {
  resetCloudForReload: () => void;
}

export function createStorageRuntime(
  initialIntervalMs: number,
  mountSwitcherFactory: (
    runtime: StorageRuntime,
    options?: MountSwitcherOptions,
  ) => () => void,
): HtmlDaemonStorageApi {
  let realStorage: Storage | null = null;
  try {
    realStorage = window.localStorage;
  } catch {
    realStorage = null;
  }

  const documentId = resolveDocumentId();
  const defaultStateKey = `html-daemon:${documentId ?? location.pathname}:state`;
  let cloudAuth = readCloudAuthFromHash();
  let mode: StorageBackendMode = cloudAuth ? "cloud" : "local";
  let version: number | null = null;
  let updatedAt: string | null = null;
  let syncState: SyncState = "idle";
  let syncIntervalMs = Math.max(MIN_SYNC_INTERVAL_MS, initialIntervalMs);
  let error: string | null = null;

  const touchedKeys = new Set<string>();
  const cloudMap = new Map<string, string>();

  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let hasPending = false;
  let inFlight: Promise<void> | null = null;

  const listeners = new Set<(status: StorageStatus) => void>();

  function notifyParentStateChanged() {
    if (!documentId) return;
    try {
      if (window.parent !== window) {
        window.parent.postMessage(
          { type: "html-daemon:state-changed", documentId },
          "*",
        );
      }
    } catch {
      // Ignore postMessage failures in restricted contexts.
    }
  }

  function stateEndpoint() {
    if (!documentId) {
      throw new Error("Unable to determine HTML Daemon document ID from URL.");
    }
    return `/api/v1/documents/${documentId}/state`;
  }

  function cloudCacheKey(activeAuth: CloudAuth | null): string | null {
    if (!activeAuth) return null;
    if (activeAuth.kind === "token") {
      return `${CLOUD_CACHE_PREFIX}${documentId ?? location.pathname}:${activeAuth.value.slice(0, 16)}`;
    }
    return `${CLOUD_CACHE_PREFIX}${documentId ?? location.pathname}:id:${activeAuth.value.slice(0, 16)}`;
  }

  function mapToItems(): Record<string, string> {
    const items: Record<string, string> = {};
    for (const [k, v] of cloudMap.entries()) items[k] = v;
    return items;
  }

  function hydrateCloudMap(items: Record<string, string>) {
    cloudMap.clear();
    for (const [k, v] of Object.entries(items)) cloudMap.set(k, v);
  }

  function getShareUrl() {
    return mode === "cloud" && cloudAuth ? buildUrlWithAuth(cloudAuth) : null;
  }

  function getStatus(): StorageStatus {
    return {
      mode,
      documentId,
      version,
      updatedAt,
      syncState,
      hasUnsyncedChanges: hasPending,
      syncIntervalMs,
      error,
      shareUrl: getShareUrl(),
    };
  }

  function notify() {
    const snapshot = getStatus();
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch {
        // Ignore subscriber errors so remaining listeners still run.
      }
    }
  }

  function setSyncState(next: SyncState, nextError: string | null = null) {
    syncState = next;
    error = nextError;
    notify();
  }

  function readCloudCache(
    activeAuth: CloudAuth | null,
  ): CloudCacheEntry | null {
    const key = cloudCacheKey(activeAuth);
    if (!key || !realStorage) return null;
    try {
      const raw = realStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CloudCacheEntry>;
      if (
        typeof parsed.dirty !== "boolean" ||
        !parsed.items ||
        typeof parsed.items !== "object" ||
        Array.isArray(parsed.items)
      ) {
        return null;
      }
      const items: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed.items)) {
        if (typeof v === "string") items[k] = v;
      }
      return {
        items,
        baseVersion:
          typeof parsed.baseVersion === "number" ? parsed.baseVersion : null,
        dirty: parsed.dirty,
        updatedAt:
          typeof parsed.updatedAt === "string"
            ? parsed.updatedAt
            : new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }

  function writeCloudCache(
    activeAuth: CloudAuth | null,
    items: Record<string, string>,
    baseVersion: number | null,
    dirty: boolean,
  ) {
    const key = cloudCacheKey(activeAuth);
    if (!key || !realStorage) return;
    try {
      const entry: CloudCacheEntry = {
        items,
        baseVersion,
        dirty,
        updatedAt: new Date().toISOString(),
      };
      realStorage.setItem(key, JSON.stringify(entry));
    } catch {
      // Ignore quota/partition errors on local write-through cache.
    }
  }

  function clearCloudCache(activeAuth: CloudAuth | null) {
    const key = cloudCacheKey(activeAuth);
    if (!key || !realStorage) return;
    try {
      realStorage.removeItem(key);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  function clearSyncTimer() {
    if (syncTimer !== null) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
  }

  function scheduleIntervalSync() {
    if (syncTimer !== null || mode !== "cloud" || !cloudAuth || !hasPending)
      return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      if (mode === "cloud" && cloudAuth && hasPending) {
        void drainCloudQueue().catch(() => {
          // Status and error state are already emitted to subscribers.
        });
      }
    }, syncIntervalMs);
  }

  function markCloudDirty() {
    if (mode !== "cloud" || !cloudAuth) return;
    updatedAt = new Date().toISOString();
    writeCloudCache(cloudAuth, mapToItems(), version, true);
    const wasPending = hasPending;
    hasPending = true;
    if (!inFlight) {
      if (syncState !== "pending" || !wasPending || error !== null) {
        setSyncState("pending");
      }
    } else if (!wasPending) {
      notify();
    }
    scheduleIntervalSync();
  }

  function hydrateCloudSynchronously() {
    if (mode !== "cloud" || !cloudAuth || !documentId) return;
    const cached = readCloudCache(cloudAuth);
    const [headerName, headerValue] = authHeader(cloudAuth);
    try {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", stateEndpoint(), false);
      xhr.setRequestHeader(headerName, headerValue);
      xhr.send();
      if (xhr.status === 200) {
        const record = JSON.parse(xhr.responseText) as DocumentStateRecord;
        version = record.version;
        updatedAt = record.updatedAt;
        const remoteItems = extractItemsFromRemote(
          record.data,
          defaultStateKey,
        );
        if (cached && cached.dirty && cached.baseVersion === record.version) {
          hydrateCloudMap(cached.items);
          hasPending = true;
          syncState = "pending";
          scheduleIntervalSync();
        } else {
          hydrateCloudMap(remoteItems);
          hasPending = false;
          writeCloudCache(cloudAuth, remoteItems, record.version, false);
          syncState = "saved";
        }
        return;
      }
      if (cached) hydrateCloudMap(cached.items);
      syncState = "error";
      try {
        const payload = JSON.parse(xhr.responseText) as {
          error?: { message?: string };
        };
        error =
          payload.error?.message ??
          `Unable to load cloud state (${xhr.status}).`;
      } catch {
        error = `Unable to load cloud state (${xhr.status}).`;
      }
    } catch {
      if (cached) {
        hydrateCloudMap(cached.items);
        if (cached.dirty) {
          hasPending = true;
          scheduleIntervalSync();
        }
      }
      syncState = "error";
      error = "Offline or unable to reach cloud state.";
    }
  }

  // Hydrate before any page script executes so synchronous localStorage.getItem() sees D1 state.
  hydrateCloudSynchronously();

  const storageBackend = createStorageBackend({
    getMode: () => mode,
    realStorage,
    cloudMap,
    touchedKeys,
    markCloudDirty,
  });
  installLocalStorageProxy(storageBackend);

  function snapshotLocalForMigration(): Record<string, string> {
    const items: Record<string, string> = {};
    if (!realStorage) return items;
    const candidateKeys = new Set<string>(touchedKeys);
    for (const k of visibleLocalKeys(realStorage)) {
      if (documentId && k.includes(documentId)) candidateKeys.add(k);
    }
    for (const k of candidateKeys) {
      if (k.startsWith(CLOUD_CACHE_PREFIX)) continue;
      try {
        const val = realStorage.getItem(k);
        if (val !== null) items[k] = val;
      } catch {
        // Ignore unreadable keys.
      }
    }
    return items;
  }

  async function apiError(response: Response): Promise<Error> {
    const payload = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    return new Error(
      payload?.error?.message ?? `Request failed (${response.status}).`,
    );
  }

  async function fetchCloudState(): Promise<DocumentStateRecord> {
    if (!cloudAuth) throw new Error("No cloud sync token is active.");
    const [headerName, headerValue] = authHeader(cloudAuth);
    const response = await fetch(stateEndpoint(), {
      method: "GET",
      headers: { [headerName]: headerValue },
    });
    if (!response.ok) throw await apiError(response);
    return (await response.json()) as DocumentStateRecord;
  }

  function configure(config: StorageConfig) {
    if (
      typeof config.syncIntervalMs === "number" &&
      Number.isFinite(config.syncIntervalMs)
    ) {
      syncIntervalMs = Math.max(
        MIN_SYNC_INTERVAL_MS,
        Math.round(config.syncIntervalMs),
      );
      if (syncTimer !== null) {
        clearSyncTimer();
        scheduleIntervalSync();
      }
      notify();
    }
  }

  async function drainCloudQueue(): Promise<void> {
    if (inFlight) {
      await inFlight;
      if (!hasPending || mode !== "cloud" || !cloudAuth) return;
    }
    inFlight = (async () => {
      while (hasPending && mode === "cloud" && cloudAuth) {
        const activeAuth = cloudAuth;
        const [headerName, headerValue] = authHeader(activeAuth);
        const snapshot = mapToItems();
        hasPending = false;
        try {
          if (version === null) {
            const current = await fetchCloudState();
            version = current.version;
          }
          setSyncState("saving");
          const envelope: CloudStorageEnvelope = {
            format: "localStorage-v1",
            items: snapshot,
          };
          const response = await fetch(stateEndpoint(), {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              [headerName]: headerValue,
              "If-Match": `"${version}"`,
            },
            body: JSON.stringify({ data: envelope }),
          });
          if (response.status === 412) {
            const err = await apiError(response);
            setSyncState(
              "conflict",
              "Updated on another device. Reload to get the latest state.",
            );
            throw err;
          }
          if (!response.ok) {
            const err = await apiError(response);
            hasPending = true;
            setSyncState("error", err.message);
            throw err;
          }
          const updated = (await response.json()) as DocumentStateRecord;
          version = updated.version;
          updatedAt = updated.updatedAt;
          writeCloudCache(
            activeAuth,
            hasPending ? mapToItems() : snapshot,
            updated.version,
            hasPending,
          );
          notifyParentStateChanged();
          if (hasPending) {
            setSyncState("pending");
            scheduleIntervalSync();
            return;
          }
          setSyncState("saved");
        } catch (e) {
          if (syncState !== "conflict" && syncState !== "error") {
            hasPending = true;
            const msg =
              e instanceof Error ? e.message : "Failed to save cloud state.";
            setSyncState("error", msg);
          }
          throw e;
        }
      }
    })().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  function flush(): Promise<void> {
    clearSyncTimer();
    if (mode !== "cloud") return Promise.resolve();
    if (!hasPending && !inFlight) return Promise.resolve();
    return drainCloudQueue();
  }

  async function load<T = unknown>(fallback?: T): Promise<T | undefined> {
    if (mode === "cloud" && version === null && cloudAuth) {
      setSyncState("loading");
      try {
        const record = await fetchCloudState();
        version = record.version;
        updatedAt = record.updatedAt;
        const remoteItems = extractItemsFromRemote(
          record.data,
          defaultStateKey,
        );
        hydrateCloudMap(remoteItems);
        writeCloudCache(cloudAuth, remoteItems, record.version, false);
        setSyncState("saved");
      } catch (e) {
        const msg =
          e instanceof Error ? e.message : "Failed to load cloud state.";
        setSyncState("error", msg);
        throw e;
      }
    }
    const raw = storageBackend.getItem(defaultStateKey);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  function save(data: unknown, options: SaveOptions = {}): Promise<void> {
    storageBackend.setItem(defaultStateKey, JSON.stringify(data));
    if (mode === "cloud" && options.immediate) return flush();
    return Promise.resolve();
  }

  async function reload<T = unknown>(): Promise<T | undefined> {
    clearSyncTimer();
    hasPending = false;
    clearCloudCache(cloudAuth);
    version = null;
    return load<T>();
  }

  async function enableCloudSync(initialData?: unknown) {
    if (mode === "cloud" && cloudAuth) {
      await flush();
      return {
        shareUrl: buildUrlWithAuth(cloudAuth),
        token: cloudAuth.value,
        version: version ?? 1,
      };
    }
    const items = snapshotLocalForMigration();
    if (initialData !== undefined) {
      items[defaultStateKey] = JSON.stringify(initialData);
    }
    setSyncState("saving");
    try {
      const envelope: CloudStorageEnvelope = {
        format: "localStorage-v1",
        items,
      };
      const response = await fetch(stateEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: envelope }),
      });
      if (!response.ok) throw await apiError(response);
      const created = (await response.json()) as CreatedDocumentStateRecord;
      cloudAuth = { kind: "token", value: created.token };
      mode = "cloud";
      version = created.version;
      updatedAt = created.updatedAt;
      hydrateCloudMap(items);
      hasPending = false;
      clearSyncTimer();
      writeCloudCache(cloudAuth, items, created.version, false);
      updateBrowserHash(cloudAuth);
      notifyParentStateChanged();
      setSyncState("saved");
      return {
        shareUrl: buildUrlWithAuth(cloudAuth),
        token: created.token,
        version: created.version,
      };
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Failed to enable cloud sync.";
      setSyncState("error", msg);
      throw e;
    }
  }

  async function useLocalStorage(options: SwitchToLocalOptions = {}) {
    const { copyToLocal = true, deleteRemote = false } = options;
    clearSyncTimer();
    if (mode === "cloud" && !deleteRemote && hasPending) {
      await drainCloudQueue();
    }
    hasPending = false;
    const activeAuth = cloudAuth;
    const activeVersion = version;
    if (deleteRemote && mode === "cloud" && activeAuth) {
      const [headerName, headerValue] = authHeader(activeAuth);
      let targetVersion = activeVersion;
      if (targetVersion === null) {
        const current = await fetchCloudState();
        targetVersion = current.version;
      }
      const response = await fetch(stateEndpoint(), {
        method: "DELETE",
        headers: {
          [headerName]: headerValue,
          "If-Match": `"${targetVersion}"`,
        },
      });
      if (!response.ok && response.status !== 404) {
        const err = await apiError(response);
        setSyncState("error", err.message);
        throw err;
      }
      notifyParentStateChanged();
    }
    if (copyToLocal && realStorage) {
      for (const [k, v] of cloudMap.entries()) {
        try {
          realStorage.setItem(k, v);
          touchedKeys.add(k);
        } catch {
          // Ignore quota errors when copying back to localStorage.
        }
      }
    }
    clearCloudCache(activeAuth);
    cloudMap.clear();
    cloudAuth = null;
    mode = "local";
    version = null;
    updateBrowserHash(null);
    setSyncState("saved");
  }

  function deleteCloudState() {
    return useLocalStorage({ copyToLocal: true, deleteRemote: true });
  }

  function subscribe(listener: (status: StorageStatus) => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function flushBestEffortOnExit() {
    if (
      mode !== "cloud" ||
      !cloudAuth ||
      !hasPending ||
      version === null ||
      inFlight
    ) {
      return;
    }
    clearSyncTimer();
    const activeAuth = cloudAuth;
    const [headerName, headerValue] = authHeader(activeAuth);
    const snapshot = mapToItems();
    const envelope: CloudStorageEnvelope = {
      format: "localStorage-v1",
      items: snapshot,
    };
    const body = JSON.stringify({ data: envelope });
    const byteLength = new Blob([body]).size;
    hasPending = false;
    void fetch(stateEndpoint(), {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        [headerName]: headerValue,
        "If-Match": `"${version}"`,
      },
      body,
      keepalive: byteLength < KEEPALIVE_LIMIT,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const updated = (await res
          .json()
          .catch(() => null)) as DocumentStateRecord | null;
        if (updated) {
          version = updated.version;
          writeCloudCache(activeAuth, snapshot, updated.version, false);
        }
      })
      .catch(() => {
        // Unsynced edits remain safely in localStorage cloud cache for next load.
      });
  }

  window.addEventListener("pagehide", flushBestEffortOnExit);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushBestEffortOnExit();
  });
  window.addEventListener("hashchange", () => {
    const nextAuth = readCloudAuthFromHash();
    if (!sameCloudAuth(nextAuth, cloudAuth)) location.reload();
  });

  const runtime: StorageRuntime = {
    getMode: () => mode,
    getDocumentId: () => documentId,
    getShareUrl,
    getStatus,
    configure,
    load,
    save,
    flush,
    reload,
    enableCloudSync,
    useLocalStorage,
    deleteCloudState,
    subscribe,
    resetCloudForReload: () => {
      clearSyncTimer();
      hasPending = false;
      clearCloudCache(cloudAuth);
    },
  };

  return {
    getMode: runtime.getMode,
    getDocumentId: runtime.getDocumentId,
    getShareUrl: runtime.getShareUrl,
    getStatus: runtime.getStatus,
    configure: runtime.configure,
    load: runtime.load,
    save: runtime.save,
    flush: runtime.flush,
    reload: runtime.reload,
    enableCloudSync: runtime.enableCloudSync,
    useLocalStorage: runtime.useLocalStorage,
    deleteCloudState: runtime.deleteCloudState,
    subscribe: runtime.subscribe,
    mountSwitcher: (options?: MountSwitcherOptions) =>
      mountSwitcherFactory(runtime, options),
  };
}
