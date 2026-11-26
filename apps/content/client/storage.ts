import {
  STATE_TOKEN,
  STATE_TOKEN_HEADER,
  UUID,
  type CreatedDocumentStateRecord,
  type DocumentStateRecord,
} from "../../../packages/contracts/src/index";

export type StorageBackendMode = "local" | "cloud";
export type SyncState =
  "idle" | "loading" | "pending" | "saving" | "saved" | "conflict" | "error";

export interface StorageStatus {
  mode: StorageBackendMode;
  documentId: string | null;
  version: number | null;
  updatedAt: string | null;
  syncState: SyncState;
  hasUnsyncedChanges: boolean;
  syncIntervalMs: number;
  error: string | null;
  shareUrl: string | null;
}

export interface StorageConfig {
  syncIntervalMs?: number;
}

export interface SaveOptions {
  immediate?: boolean;
}

export interface SwitchToLocalOptions {
  copyToLocal?: boolean;
  deleteRemote?: boolean;
}

export interface MountSwitcherOptions {
  position?: "bottom-right" | "bottom-left" | "top-right" | "top-left";
  container?: HTMLElement;
  onReload?: (data: unknown) => void;
  onModeChange?: (mode: StorageBackendMode, status: StorageStatus) => void;
}

export interface HtmlDaemonStorageApi {
  getMode(): StorageBackendMode;
  getDocumentId(): string | null;
  getShareUrl(): string | null;
  getStatus(): StorageStatus;
  configure(config: StorageConfig): void;
  load<T = unknown>(fallback?: T): Promise<T | undefined>;
  save(data: unknown, options?: SaveOptions): Promise<void>;
  flush(): Promise<void>;
  reload<T = unknown>(): Promise<T | undefined>;
  enableCloudSync(
    initialData?: unknown,
  ): Promise<{ shareUrl: string; token: string; version: number }>;
  useLocalStorage(options?: SwitchToLocalOptions): Promise<void>;
  deleteCloudState(): Promise<void>;
  subscribe(listener: (status: StorageStatus) => void): () => void;
  mountSwitcher(options?: MountSwitcherOptions): () => void;
}

declare global {
  interface Window {
    __hdStorageInitialized?: boolean;
    htmlDaemonStorage?: HtmlDaemonStorageApi;
    HTMLDaemonStorage?: HtmlDaemonStorageApi;
  }
}

interface CloudStorageEnvelope {
  format: "localStorage-v1";
  items: Record<string, string>;
}

interface CloudCacheEntry {
  items: Record<string, string>;
  baseVersion: number | null;
  dirty: boolean;
  updatedAt: string;
}

const HASH_PARAM = "s";
const CLOUD_CACHE_PREFIX = "html-daemon:__cloud__:";
const DEFAULT_SYNC_INTERVAL_MS = 30_000;
const MIN_SYNC_INTERVAL_MS = 100;
const KEEPALIVE_LIMIT = 60 * 1024;

function resolveDocumentId(): string | null {
  const pathId = location.pathname.match(/^\/d\/([^/]+)$/)?.[1];
  if (pathId && UUID.test(pathId)) return pathId;
  const hostId = location.hostname.split(".")[0];
  if (hostId && UUID.test(hostId)) return hostId;
  return null;
}

function readTokenFromHash(): string | null {
  const raw = location.hash.startsWith("#")
    ? location.hash.slice(1)
    : location.hash;
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const token = params.get(HASH_PARAM);
  return token && STATE_TOKEN.test(token) ? token : null;
}

function buildUrlWithToken(token: string | null): string {
  const raw = location.hash.startsWith("#")
    ? location.hash.slice(1)
    : location.hash;
  const params = new URLSearchParams(raw);
  if (token) params.set(HASH_PARAM, token);
  else params.delete(HASH_PARAM);
  const hash = params.toString();
  return (
    location.origin +
    location.pathname +
    location.search +
    (hash ? `#${hash}` : "")
  );
}

function updateBrowserHash(token: string | null) {
  const nextUrl = buildUrlWithToken(token);
  try {
    history.replaceState(null, "", nextUrl);
  } catch {
    const raw = location.hash.startsWith("#")
      ? location.hash.slice(1)
      : location.hash;
    const params = new URLSearchParams(raw);
    if (token) params.set(HASH_PARAM, token);
    else params.delete(HASH_PARAM);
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

function createDaemonStorage(initialIntervalMs: number): HtmlDaemonStorageApi {
  let realStorage: Storage | null = null;
  try {
    realStorage = window.localStorage;
  } catch {
    realStorage = null;
  }

  const documentId = resolveDocumentId();
  const defaultStateKey = `html-daemon:${documentId ?? location.pathname}:state`;
  let token = readTokenFromHash();
  let mode: StorageBackendMode = token ? "cloud" : "local";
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
  let unmountActiveSwitcher: (() => void) | null = null;

  function stateEndpoint() {
    if (!documentId)
      throw new Error("Unable to determine HTML Daemon document ID from URL.");
    return `/api/v1/documents/${documentId}/state`;
  }

  function cloudCacheKey(activeToken: string | null): string | null {
    if (!activeToken) return null;
    return `${CLOUD_CACHE_PREFIX}${documentId ?? location.pathname}:${activeToken.slice(0, 16)}`;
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
    return mode === "cloud" && token ? buildUrlWithToken(token) : null;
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

  function readCloudCache(activeToken: string | null): CloudCacheEntry | null {
    const key = cloudCacheKey(activeToken);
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
      )
        return null;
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
    activeToken: string | null,
    items: Record<string, string>,
    baseVersion: number | null,
    dirty: boolean,
  ) {
    const key = cloudCacheKey(activeToken);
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

  function clearCloudCache(activeToken: string | null) {
    const key = cloudCacheKey(activeToken);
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
    if (syncTimer !== null || mode !== "cloud" || !token || !hasPending) return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      if (mode === "cloud" && token && hasPending) {
        void drainCloudQueue().catch(() => {
          // Status and error state are already emitted to subscribers.
        });
      }
    }, syncIntervalMs);
  }

  function markCloudDirty() {
    if (mode !== "cloud" || !token) return;
    updatedAt = new Date().toISOString();
    writeCloudCache(token, mapToItems(), version, true);
    hasPending = true;
    if (!inFlight) setSyncState("pending");
    else notify();
    scheduleIntervalSync();
  }

  function hydrateCloudSynchronously() {
    if (mode !== "cloud" || !token || !documentId) return;
    const cached = readCloudCache(token);
    try {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", stateEndpoint(), false);
      xhr.setRequestHeader(STATE_TOKEN_HEADER, token);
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
          writeCloudCache(token, remoteItems, record.version, false);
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

  function visibleLocalKeys(): string[] {
    if (!realStorage) return [];
    const keys: string[] = [];
    for (let i = 0; i < realStorage.length; i++) {
      const k = realStorage.key(i);
      if (k !== null && !k.startsWith(CLOUD_CACHE_PREFIX)) keys.push(k);
    }
    return keys;
  }

  const storageBackend = {
    getItem(key: string): string | null {
      if (key.startsWith(CLOUD_CACHE_PREFIX)) return null;
      if (mode === "cloud")
        return cloudMap.has(key) ? cloudMap.get(key)! : null;
      touchedKeys.add(key);
      try {
        return realStorage ? realStorage.getItem(key) : null;
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      if (key.startsWith(CLOUD_CACHE_PREFIX)) return;
      if (mode === "cloud") {
        if (cloudMap.get(key) === value) return;
        cloudMap.set(key, value);
        markCloudDirty();
        return;
      }
      touchedKeys.add(key);
      realStorage?.setItem(key, value);
    },
    removeItem(key: string): void {
      if (key.startsWith(CLOUD_CACHE_PREFIX)) return;
      if (mode === "cloud") {
        if (!cloudMap.has(key)) return;
        cloudMap.delete(key);
        markCloudDirty();
        return;
      }
      touchedKeys.add(key);
      realStorage?.removeItem(key);
    },
    clear(): void {
      if (mode === "cloud") {
        if (cloudMap.size === 0) return;
        cloudMap.clear();
        markCloudDirty();
        return;
      }
      for (const k of visibleLocalKeys()) realStorage?.removeItem(k);
      touchedKeys.clear();
    },
    keys(): string[] {
      return mode === "cloud"
        ? Array.from(cloudMap.keys())
        : visibleLocalKeys();
    },
    key(index: number): string | null {
      const keys = this.keys();
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    length(): number {
      return this.keys().length;
    },
  };

  const storageTarget = Object.create(
    typeof Storage !== "undefined" ? Storage.prototype : Object.prototype,
  ) as Storage;
  const builtinMethods = new Set([
    "getItem",
    "setItem",
    "removeItem",
    "clear",
    "key",
  ]);
  const storageProxy = new Proxy(storageTarget, {
    get(_target, prop) {
      if (prop === "length") return storageBackend.length();
      if (prop === "getItem")
        return (k: string) => storageBackend.getItem(String(k));
      if (prop === "setItem")
        return (k: string, v: string) =>
          storageBackend.setItem(String(k), String(v));
      if (prop === "removeItem")
        return (k: string) => storageBackend.removeItem(String(k));
      if (prop === "clear") return () => storageBackend.clear();
      if (prop === "key") return (i: number) => storageBackend.key(Number(i));
      if (typeof prop === "symbol") return Reflect.get(Object.prototype, prop);
      if (prop in Object.prototype) return Reflect.get(Object.prototype, prop);
      const val = storageBackend.getItem(prop);
      return val === null ? undefined : val;
    },
    set(_target, prop, value) {
      if (
        typeof prop !== "string" ||
        builtinMethods.has(prop) ||
        prop === "length"
      )
        return false;
      storageBackend.setItem(prop, String(value));
      return true;
    },
    deleteProperty(_target, prop) {
      if (typeof prop === "string") storageBackend.removeItem(prop);
      return true;
    },
    has(_target, prop) {
      if (typeof prop !== "string") return false;
      return (
        prop === "length" ||
        builtinMethods.has(prop) ||
        storageBackend.getItem(prop) !== null
      );
    },
    ownKeys() {
      return storageBackend.keys();
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const val = storageBackend.getItem(prop);
      if (val === null) return undefined;
      return {
        enumerable: true,
        configurable: true,
        writable: true,
        value: val,
      };
    },
  });

  try {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      enumerable: true,
      get: () => storageProxy,
    });
  } catch {
    // Fallback if a restricted browser disallows redefining window.localStorage.
  }

  function snapshotLocalForMigration(): Record<string, string> {
    const items: Record<string, string> = {};
    if (!realStorage) return items;
    const candidateKeys = new Set<string>(touchedKeys);
    for (const k of visibleLocalKeys()) {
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
    if (!token) throw new Error("No cloud sync token is active.");
    const response = await fetch(stateEndpoint(), {
      method: "GET",
      headers: { [STATE_TOKEN_HEADER]: token },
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
      if (!hasPending || mode !== "cloud" || !token) return;
    }
    inFlight = (async () => {
      while (hasPending && mode === "cloud" && token) {
        const activeToken = token;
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
              [STATE_TOKEN_HEADER]: activeToken,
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
            activeToken,
            hasPending ? mapToItems() : snapshot,
            updated.version,
            hasPending,
          );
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
    if (mode === "cloud" && version === null && token) {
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
        writeCloudCache(token, remoteItems, record.version, false);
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
    clearCloudCache(token);
    version = null;
    return load<T>();
  }

  async function enableCloudSync(initialData?: unknown) {
    if (mode === "cloud" && token) {
      await flush();
      return {
        shareUrl: buildUrlWithToken(token),
        token,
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
      token = created.token;
      mode = "cloud";
      version = created.version;
      updatedAt = created.updatedAt;
      hydrateCloudMap(items);
      hasPending = false;
      clearSyncTimer();
      writeCloudCache(token, items, created.version, false);
      updateBrowserHash(token);
      setSyncState("saved");
      return {
        shareUrl: buildUrlWithToken(token),
        token,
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
    const activeToken = token;
    const activeVersion = version;
    if (deleteRemote && mode === "cloud" && activeToken) {
      let targetVersion = activeVersion;
      if (targetVersion === null) {
        const current = await fetchCloudState();
        targetVersion = current.version;
      }
      const response = await fetch(stateEndpoint(), {
        method: "DELETE",
        headers: {
          [STATE_TOKEN_HEADER]: activeToken,
          "If-Match": `"${targetVersion}"`,
        },
      });
      if (!response.ok && response.status !== 404) {
        const err = await apiError(response);
        setSyncState("error", err.message);
        throw err;
      }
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
    clearCloudCache(activeToken);
    cloudMap.clear();
    token = null;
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
    if (mode !== "cloud" || !token || !hasPending || version === null) return;
    clearSyncTimer();
    const activeToken = token;
    const snapshot = mapToItems();
    const envelope: CloudStorageEnvelope = {
      format: "localStorage-v1",
      items: snapshot,
    };
    const body = JSON.stringify({ data: envelope });
    hasPending = false;
    void fetch(stateEndpoint(), {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        [STATE_TOKEN_HEADER]: activeToken,
        "If-Match": `"${version}"`,
      },
      body,
      keepalive: body.length < KEEPALIVE_LIMIT,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const updated = (await res
          .json()
          .catch(() => null)) as DocumentStateRecord | null;
        if (updated) {
          version = updated.version;
          writeCloudCache(activeToken, snapshot, updated.version, false);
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
    const nextToken = readTokenFromHash();
    if (nextToken !== token) location.reload();
  });

  const isEmbeddedPreview = (() => {
    try {
      return window.parent !== window;
    } catch {
      return true;
    }
  })();

  const onShortcutKeyDown = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "s") {
      event.preventDefault();
      if (isEmbeddedPreview && !event.repeat) {
        try {
          window.parent.postMessage(
            { type: "html-daemon:toggle-sidebar" },
            "*",
          );
        } catch {
          // Ignore postMessage failures in restricted contexts.
        }
      }
      return;
    }
    if (key === "b" && isEmbeddedPreview) {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        Boolean(target?.isContentEditable);
      if (isEditable) return;
      event.preventDefault();
      if (!event.repeat) {
        try {
          window.parent.postMessage(
            { type: "html-daemon:toggle-sidebar" },
            "*",
          );
        } catch {
          // Ignore postMessage failures in restricted contexts.
        }
      }
    }
  };
  const registerShortcutHandler = () => {
    window.addEventListener("keydown", onShortcutKeyDown);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", registerShortcutHandler, {
      once: true,
    });
  } else {
    registerShortcutHandler();
  }

  function mountSwitcher(options: MountSwitcherOptions = {}) {
    if (unmountActiveSwitcher) unmountActiveSwitcher();
    const position = options.position ?? "bottom-right";
    const host = document.createElement("div");
    host.setAttribute("data-hd-storage-switcher", "");
    const shadow = host.attachShadow({ mode: "open" });

    const posCss =
      options.container !== undefined
        ? ""
        : {
            "bottom-right": "position:fixed;right:12px;bottom:12px;",
            "bottom-left": "position:fixed;left:12px;bottom:12px;",
            "top-right": "position:fixed;right:12px;top:12px;",
            "top-left": "position:fixed;left:12px;top:12px;",
          }[position];

    shadow.innerHTML = `<style>
      :host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; z-index: 2147483000; ${posCss} }
      .shell { display: inline-flex; flex-direction: column; align-items: flex-end; gap: 8px; }
      .bar { display: inline-flex; align-items: center; gap: 7px; padding: 4px 8px 4px 4px; border-radius: 999px; background: rgba(21, 21, 21, 0.92); color: #ededed; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 4px 16px rgba(0,0,0,0.28); font-size: 12px; line-height: 1.2; backdrop-filter: blur(8px); transition: padding 140ms ease, box-shadow 140ms ease; }
      .bar.collapsed { padding: 3px; gap: 0; }
      @media (prefers-color-scheme: light) {
        .bar { background: rgba(255, 255, 255, 0.96); color: #18181b; border-color: rgba(24,24,27,0.14); box-shadow: 0 4px 16px rgba(0,0,0,0.12); }
        button.action { background: rgba(24,24,27,0.06); color: #18181b; border-color: rgba(24,24,27,0.14); }
        button.action:hover { background: rgba(24,24,27,0.12); }
        .panel { background: #ffffff; color: #18181b; border-color: rgba(24,24,27,0.14); box-shadow: 0 8px 24px rgba(0,0,0,0.12); }
        .link-input { background: #f4f4f5; color: #18181b; border-color: rgba(24,24,27,0.16); }
        .status-badge { border-color: #ffffff; }
      }
      .logo-btn { position: relative; appearance: none; border: none; padding: 0; margin: 0; background: transparent; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; }
      .mark { display: inline-flex; align-items: center; justify-content: center; background: #2ea06a; color: #ffffff; border-radius: 999px; padding: 4px 7px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11px; font-weight: 700; line-height: 1; letter-spacing: -0.4px; }
      .logo-btn:hover .mark { background: #268a5a; }
      .status-badge { position: absolute; right: -2px; top: -2px; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid #151515; background: #a1a1aa; }
      .dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: #a1a1aa; }
      .dot.cloud, .status-badge.cloud { background: #22c55e; }
      .dot.saving, .dot.pending, .status-badge.saving, .status-badge.pending { background: #eab308; }
      .dot.error, .dot.conflict, .status-badge.error, .status-badge.conflict { background: #ef4444; }
      .controls { display: inline-flex; align-items: center; gap: 7px; }
      .label { font-weight: 600; white-space: nowrap; }
      button.action { appearance: none; border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.09); color: inherit; font: inherit; font-weight: 500; padding: 4px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
      button.action:hover { background: rgba(255,255,255,0.17); }
      button.action:disabled { opacity: 0.55; cursor: default; }
      button.action.primary { background: #2ea06a; border-color: #2ea06a; color: #ffffff; }
      button.action.primary:hover { background: #268a5a; }
      .panel { display: none; width: min(340px, calc(100vw - 24px)); padding: 10px 12px; border-radius: 12px; background: #151515; color: #ededed; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 8px 24px rgba(0,0,0,0.32); font-size: 12px; line-height: 1.4; }
      .panel.open { display: block; }
      .panel p { margin: 0 0 8px; }
      .link-row { display: flex; gap: 6px; align-items: center; }
      .link-input { flex: 1; min-width: 0; font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 5px 7px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.18); background: #222222; color: #ededed; }
      .err { color: #ef4444; margin-top: 6px; }
      [hidden] { display: none !important; }
    </style>
    <div class="shell" id="shell" role="region" aria-label="HTML Daemon storage sync">
      <div class="panel" id="panel">
        <p id="panel-note">Bookmark or share this private link to open your saved data on another device.</p>
        <div class="link-row">
          <input id="link-input" class="link-input" readonly aria-label="Cloud sync link" />
          <button type="button" class="action" id="copy-panel">Copy</button>
        </div>
        <div class="err" id="panel-error" hidden></div>
      </div>
      <div class="bar collapsed" id="bar">
        <button type="button" class="logo-btn" id="logo-btn" aria-label="HTML Daemon storage" aria-expanded="false" title="HTML Daemon storage">
          <span class="mark">&lt;/&gt;</span>
          <span class="status-badge" id="status-badge"></span>
        </button>
        <div class="controls" id="controls" hidden>
          <span class="dot" id="dot"></span>
          <span class="label" id="label">Local storage</span>
          <button type="button" class="action primary" id="sync-btn">Sync to cloud</button>
          <button type="button" class="action primary" id="flush-btn" hidden>Sync now</button>
          <button type="button" class="action" id="link-btn" hidden>Sync link</button>
          <button type="button" class="action" id="reload-btn" hidden>Reload</button>
          <button type="button" class="action" id="local-btn" hidden>Use local</button>
        </div>
      </div>
    </div>`;

    const shell = shadow.getElementById("shell")!;
    const bar = shadow.getElementById("bar")!;
    const logoBtn = shadow.getElementById("logo-btn") as HTMLButtonElement;
    const statusBadge = shadow.getElementById("status-badge")!;
    const controls = shadow.getElementById("controls")!;
    const dot = shadow.getElementById("dot")!;
    const label = shadow.getElementById("label")!;
    const syncBtn = shadow.getElementById("sync-btn") as HTMLButtonElement;
    const flushBtn = shadow.getElementById("flush-btn") as HTMLButtonElement;
    const linkBtn = shadow.getElementById("link-btn") as HTMLButtonElement;
    const reloadBtn = shadow.getElementById("reload-btn") as HTMLButtonElement;
    const localBtn = shadow.getElementById("local-btn") as HTMLButtonElement;
    const panel = shadow.getElementById("panel")!;
    const linkInput = shadow.getElementById("link-input") as HTMLInputElement;
    const copyPanelBtn = shadow.getElementById(
      "copy-panel",
    ) as HTMLButtonElement;
    const panelError = shadow.getElementById("panel-error")!;

    let hovered = false;
    let pinned = false;
    let panelOpen = false;
    let hoverTimer: ReturnType<typeof setTimeout> | null = null;
    let copyTimer: ReturnType<typeof setTimeout> | null = null;
    let busy = false;
    let lastMode: StorageBackendMode = mode;

    function isExpanded(status: StorageStatus) {
      return (
        hovered ||
        pinned ||
        panelOpen ||
        busy ||
        status.syncState === "conflict" ||
        status.syncState === "error"
      );
    }

    function render(status: StorageStatus) {
      if (status.mode !== lastMode) {
        lastMode = status.mode;
        options.onModeChange?.(status.mode, status);
      }
      const stateClass =
        status.syncState === "error"
          ? "error"
          : status.syncState === "conflict"
            ? "conflict"
            : status.syncState === "saving" ||
                status.syncState === "loading" ||
                status.syncState === "pending"
              ? status.syncState
              : status.mode === "cloud"
                ? "cloud"
                : "";
      dot.className = stateClass ? `dot ${stateClass}` : "dot";
      statusBadge.className = stateClass
        ? `status-badge ${stateClass}`
        : "status-badge";

      const expanded = isExpanded(status);
      bar.classList.toggle("collapsed", !expanded);
      controls.hidden = !expanded;
      statusBadge.hidden = expanded;
      logoBtn.setAttribute("aria-expanded", String(expanded));

      if (status.mode === "local") {
        label.textContent = "Local storage";
        logoBtn.title = "HTML Daemon · Local storage";
        syncBtn.hidden = false;
        syncBtn.disabled = busy;
        syncBtn.textContent = busy ? "Creating link…" : "Sync to cloud";
        flushBtn.hidden = true;
        linkBtn.hidden = true;
        reloadBtn.hidden = true;
        localBtn.hidden = true;
        panelOpen = false;
      } else {
        const text =
          status.syncState === "saving"
            ? "Saving to cloud…"
            : status.syncState === "loading"
              ? "Loading cloud…"
              : status.syncState === "pending"
                ? "Unsynced changes"
                : status.syncState === "conflict"
                  ? "Cloud conflict"
                  : status.syncState === "error"
                    ? "Cloud error"
                    : "Cloud synced";
        label.textContent = text;
        logoBtn.title = `HTML Daemon · ${text}`;
        syncBtn.hidden = true;
        flushBtn.hidden = !(
          status.hasUnsyncedChanges &&
          status.syncState !== "saving" &&
          status.syncState !== "conflict"
        );
        flushBtn.disabled = busy;
        linkBtn.hidden = false;
        reloadBtn.hidden =
          status.syncState !== "conflict" && status.syncState !== "error";
        localBtn.hidden = false;
        localBtn.disabled = busy;
        linkInput.value = status.shareUrl ?? "";
      }
      panel.classList.toggle(
        "open",
        expanded && panelOpen && status.mode === "cloud" && !!status.shareUrl,
      );
      panelError.hidden = !status.error;
      panelError.textContent = status.error ?? "";
    }

    async function copyLink() {
      const shareUrl = getShareUrl();
      if (!shareUrl) return;
      linkInput.value = shareUrl;
      let copied = false;
      try {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      } catch {
        linkInput.focus();
        linkInput.select();
      }
      if (copyTimer) clearTimeout(copyTimer);
      copyPanelBtn.textContent = copied ? "Copied" : "Select & Copy";
      copyTimer = setTimeout(() => {
        copyPanelBtn.textContent = "Copy";
      }, 1800);
    }

    shell.addEventListener("mouseenter", () => {
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      hovered = true;
      render(getStatus());
    });

    shell.addEventListener("mouseleave", () => {
      if (hoverTimer) clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => {
        hoverTimer = null;
        hovered = false;
        render(getStatus());
      }, 180);
    });

    logoBtn.onclick = () => {
      pinned = !pinned;
      if (!pinned) {
        hovered = false;
        panelOpen = false;
      }
      render(getStatus());
    };

    const onOutsidePointer = (event: Event) => {
      if (!pinned && !panelOpen) return;
      if (!event.composedPath().includes(host)) {
        pinned = false;
        hovered = false;
        panelOpen = false;
        render(getStatus());
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && (pinned || panelOpen || hovered)) {
        pinned = false;
        hovered = false;
        panelOpen = false;
        render(getStatus());
      }
    };
    document.addEventListener("pointerdown", onOutsidePointer);
    document.addEventListener("keydown", onKeyDown);

    syncBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      pinned = true;
      render(getStatus());
      try {
        await enableCloudSync();
        panelOpen = true;
        render(getStatus());
        await copyLink();
      } catch {
        panelOpen = true;
      } finally {
        busy = false;
        render(getStatus());
      }
    };

    flushBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      render(getStatus());
      try {
        await flush();
      } finally {
        busy = false;
        render(getStatus());
      }
    };

    linkBtn.onclick = () => {
      panelOpen = !panelOpen;
      if (panelOpen) pinned = true;
      render(getStatus());
      if (panelOpen) void copyLink();
    };

    copyPanelBtn.onclick = () => {
      void copyLink();
    };

    reloadBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      render(getStatus());
      if (options.onReload) {
        try {
          const fresh = await reload();
          options.onReload(fresh);
        } finally {
          busy = false;
          render(getStatus());
        }
      } else {
        clearSyncTimer();
        hasPending = false;
        clearCloudCache(token);
        location.reload();
      }
    };

    localBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      render(getStatus());
      try {
        await useLocalStorage({ copyToLocal: true, deleteRemote: false });
        panelOpen = false;
      } finally {
        busy = false;
        render(getStatus());
      }
    };

    const unsubscribe = subscribe(render);
    render(getStatus());
    (options.container ?? document.body).append(host);

    const unmount = () => {
      unsubscribe();
      document.removeEventListener("pointerdown", onOutsidePointer);
      document.removeEventListener("keydown", onKeyDown);
      if (hoverTimer) clearTimeout(hoverTimer);
      if (copyTimer) clearTimeout(copyTimer);
      host.remove();
      if (unmountActiveSwitcher === unmount) unmountActiveSwitcher = null;
    };
    unmountActiveSwitcher = unmount;
    return unmount;
  }

  return {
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
    mountSwitcher,
  };
}

if (!window.__hdStorageInitialized) {
  window.__hdStorageInitialized = true;
  const currentScript = document.currentScript as HTMLScriptElement | null;
  const configuredInterval = Number(currentScript?.dataset.syncInterval);
  const api = createDaemonStorage(
    Number.isFinite(configuredInterval) && configuredInterval > 0
      ? configuredInterval
      : DEFAULT_SYNC_INTERVAL_MS,
  );
  window.htmlDaemonStorage = api;
  window.HTMLDaemonStorage = api;

  if (currentScript?.dataset.ui !== "none") {
    const mount = () => {
      if (!document.querySelector("[data-hd-storage-switcher]")) {
        api.mountSwitcher();
      }
    };
    if (document.readyState === "loading")
      document.addEventListener("DOMContentLoaded", mount, { once: true });
    else mount();
  }
}
