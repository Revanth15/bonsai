import {
  STATE_ID_HEADER,
  STATE_TOKEN,
  STATE_TOKEN_HEADER,
  UUID,
  VIEWER_TOKEN_PARAM,
  type CreatedDocumentStateRecord,
  type DocumentStateRecord,
  type EdgeInitialStatePayload,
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
  type CloudAuthMode,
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
  | { kind: "token"; value: string }
  | { kind: "id"; value: string }
  | { kind: "viewer"; value: string };

const HYDRATE_RELOAD_KEY_PREFIX = "html-daemon:__hydrated_reload__:";
const VIEWER_JWT_REGEX = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/**
 * Adds ±20% jitter to the sync interval to prevent synchronized classroom write storms.
 */
export function computeJitteredIntervalMs(
  baseMs: number,
  random = Math.random,
): number {
  const safeBase = Math.max(MIN_SYNC_INTERVAL_MS, Math.round(baseMs));
  const jitterFactor = 0.8 + random() * 0.4; // [0.8, 1.2)
  return Math.max(MIN_SYNC_INTERVAL_MS, Math.round(safeBase * jitterFactor));
}

function resolveDocumentId(): string | null {
  const pathId = location.pathname.match(/^\/d\/([^/]+)$/)?.[1];
  if (pathId && UUID.test(pathId)) return pathId;
  const hostId = location.hostname.split(".")[0];
  if (hostId && UUID.test(hostId)) return hostId;
  return null;
}

function readViewerTokenFromLocation(): string | null {
  const searchParams = new URLSearchParams(location.search);
  const queryToken = searchParams.get(VIEWER_TOKEN_PARAM);
  if (queryToken && VIEWER_JWT_REGEX.test(queryToken)) {
    return queryToken;
  }
  const rawHash = location.hash.startsWith("#")
    ? location.hash.slice(1)
    : location.hash;
  if (rawHash) {
    const hashParams = new URLSearchParams(rawHash);
    const hashToken = hashParams.get(VIEWER_TOKEN_PARAM);
    if (hashToken && VIEWER_JWT_REGEX.test(hashToken)) {
      return hashToken;
    }
  }
  return null;
}

function readEdgeInitialState(): EdgeInitialStatePayload | null {
  try {
    const el = document.getElementById("__hd_initial_state__");
    if (!el || !el.textContent) return null;
    const parsed = JSON.parse(el.textContent) as Partial<EdgeInitialStatePayload>;
    if (parsed.mode !== "account" || typeof parsed.documentId !== "string") {
      return null;
    }
    return {
      mode: "account",
      documentId: parsed.documentId,
      canWriteState: Boolean(parsed.canWriteState),
      state: parsed.state ?? null,
    };
  } catch {
    return null;
  }
}

function readHashLinkAuth():
  | { kind: "token"; value: string }
  | { kind: "id"; value: string }
  | null {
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

function buildAuthHeaders(
  auth: CloudAuth,
  viewerToken: string | null,
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (auth.kind === "viewer") {
    headers.Authorization = `Bearer ${auth.value}`;
    return headers;
  }
  if (viewerToken) {
    // Include Viewer JWT so workspace owners can inspect link states on private documents.
    headers.Authorization = `Bearer ${viewerToken}`;
  }
  if (auth.kind === "token") {
    headers[STATE_TOKEN_HEADER] = auth.value;
  } else {
    headers[STATE_ID_HEADER] = auth.value;
  }
  return headers;
}

function buildUrlWithAuth(auth: CloudAuth | null): string {
  const raw = location.hash.startsWith("#")
    ? location.hash.slice(1)
    : location.hash;
  const params = new URLSearchParams(raw);
  params.delete(HASH_PARAM);
  params.delete(HASH_STATE_ID_PARAM);
  params.delete(VIEWER_TOKEN_PARAM);
  if (auth && auth.kind !== "viewer") {
    params.set(
      auth.kind === "token" ? HASH_PARAM : HASH_STATE_ID_PARAM,
      auth.value,
    );
  }
  const searchParams = new URLSearchParams(location.search);
  // Never leak short-lived Viewer JWT into shareable link URLs.
  if (auth && auth.kind !== "viewer") {
    searchParams.delete(VIEWER_TOKEN_PARAM);
  }
  const search = searchParams.toString();
  const hash = params.toString();
  return (
    location.origin +
    location.pathname +
    (search ? `?${search}` : "") +
    (hash ? `#${hash}` : "")
  );
}

function updateBrowserHash(auth: CloudAuth | null) {
  const raw = location.hash.startsWith("#")
    ? location.hash.slice(1)
    : location.hash;
  const params = new URLSearchParams(raw);
  params.delete(HASH_PARAM);
  params.delete(HASH_STATE_ID_PARAM);
  if (auth && auth.kind !== "viewer") {
    params.set(
      auth.kind === "token" ? HASH_PARAM : HASH_STATE_ID_PARAM,
      auth.value,
    );
  }
  const hash = params.toString();
  const nextUrl =
    location.origin +
    location.pathname +
    location.search +
    (hash ? `#${hash}` : "");
  try {
    history.replaceState(null, "", nextUrl);
  } catch {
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

  let tabSessionStorage: Storage | null = null;
  try {
    tabSessionStorage = window.sessionStorage;
  } catch {
    tabSessionStorage = null;
  }

  const documentId = resolveDocumentId();
  const defaultStateKey = `html-daemon:${documentId ?? location.pathname}:state`;
  const viewerToken = readViewerTokenFromLocation();
  const edgeInitial = readEdgeInitialState();
  const hashLinkAuth = readHashLinkAuth();

  // Explicit #s= or #sid= link takes precedence; otherwise signed-in Viewer JWT activates account mode.
  let cloudAuth: CloudAuth | null = hashLinkAuth
    ? hashLinkAuth
    : viewerToken
      ? { kind: "viewer", value: viewerToken }
      : null;

  let mode: StorageBackendMode = cloudAuth ? "cloud" : "local";
  let version: number | null = null;
  let updatedAt: string | null = null;
  let syncState: SyncState = "idle";
  let syncIntervalMs = Math.max(MIN_SYNC_INTERVAL_MS, initialIntervalMs);
  let error: string | null = null;

  const touchedKeys = new Set<string>();
  const cloudMap = new Map<string, string>();
  const readsBeforeHydration = new Map<string, string | null>();
  let initialHydrationPending = false;
  let initialHydrationPromise: Promise<void> | null = null;

  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let hasPending = false;
  let inFlight: Promise<void> | null = null;

  const listeners = new Set<(status: StorageStatus) => void>();

  function getAuthMode(): CloudAuthMode {
    if (mode !== "cloud" || !cloudAuth) return "none";
    return cloudAuth.kind === "viewer" ? "account" : "link";
  }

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
      throw new Error("Unable to determine Bonsai document ID from URL.");
    }
    return `/api/v1/documents/${documentId}/state`;
  }

  function cloudCacheKey(activeAuth: CloudAuth | null): string | null {
    if (!activeAuth) return null;
    if (activeAuth.kind === "token") {
      return `${CLOUD_CACHE_PREFIX}${documentId ?? location.pathname}:${activeAuth.value.slice(0, 16)}`;
    }
    if (activeAuth.kind === "id") {
      return `${CLOUD_CACHE_PREFIX}${documentId ?? location.pathname}:id:${activeAuth.value.slice(0, 16)}`;
    }
    return `${CLOUD_CACHE_PREFIX}${documentId ?? location.pathname}:account`;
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
    if (mode !== "cloud" || !cloudAuth || cloudAuth.kind === "viewer") {
      return null;
    }
    return buildUrlWithAuth(cloudAuth);
  }

  function getStatus(): StorageStatus {
    return {
      mode,
      authMode: getAuthMode(),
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
    const delayMs = computeJitteredIntervalMs(syncIntervalMs);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      if (mode === "cloud" && cloudAuth && hasPending) {
        void drainCloudQueue().catch(() => {
          // Status and error state are already emitted to subscribers.
        });
      }
    }, delayMs);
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

  function emitHydratedEvents(items: Record<string, string>) {
    try {
      window.dispatchEvent(
        new CustomEvent("html-daemon:hydrated", {
          detail: { documentId, version, items },
        }),
      );
      for (const [k, v] of Object.entries(items)) {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: k,
            newValue: v,
            url: location.href,
          }),
        );
      }
    } catch {
      // Ignore event dispatch failures in restricted sandboxes.
    }
  }

  function maybeReloadAfterColdHydration(
    activeAuth: CloudAuth,
    remoteVersion: number,
    remoteItems: Record<string, string>,
  ) {
    if (hasPending || readsBeforeHydration.size === 0) return;
    let mismatched = false;
    for (const [key, seenVal] of readsBeforeHydration.entries()) {
      const remoteVal = Object.hasOwn(remoteItems, key)
        ? remoteItems[key]
        : null;
      if (seenVal !== remoteVal) {
        mismatched = true;
        break;
      }
    }
    if (!mismatched) return;

    const reloadKey = `${HYDRATE_RELOAD_KEY_PREFIX}${cloudCacheKey(activeAuth) ?? documentId ?? ""}`;
    try {
      const prevMarker = tabSessionStorage?.getItem(reloadKey);
      const nextMarker = String(remoteVersion);
      if (prevMarker === nextMarker) return;
      tabSessionStorage?.setItem(reloadKey, nextMarker);
      location.reload();
    } catch {
      // If sessionStorage is blocked, skip reload; events were already dispatched.
    }
  }

  async function hydrateCloudAsync(activeAuth: CloudAuth): Promise<void> {
    if (!documentId) return;
    const cached = readCloudCache(activeAuth);
    initialHydrationPending = true;
    setSyncState("loading");

    try {
      const response = await fetch(stateEndpoint(), {
        method: "GET",
        headers: buildAuthHeaders(activeAuth, viewerToken),
      });
      if (response.status === 404 && activeAuth.kind === "viewer") {
        // Account user has no cloud state yet; stay ready for first write.
        version = null;
        initialHydrationPending = false;
        setSyncState(hasPending ? "pending" : "saved");
        return;
      }
      if (response.ok) {
        const record = (await response.json()) as DocumentStateRecord;
        if (!sameCloudAuth(cloudAuth, activeAuth) || mode !== "cloud") {
          initialHydrationPending = false;
          return;
        }
        version = record.version;
        updatedAt = record.updatedAt;
        const remoteItems = extractItemsFromRemote(
          record.data,
          defaultStateKey,
        );
        initialHydrationPending = false;
        if (hasPending) {
          // User already wrote locally before async fetch finished; keep local edits.
          writeCloudCache(activeAuth, mapToItems(), record.version, true);
          setSyncState("pending");
          scheduleIntervalSync();
        } else if (
          cached &&
          cached.dirty &&
          cached.baseVersion === record.version
        ) {
          hydrateCloudMap(cached.items);
          hasPending = true;
          setSyncState("pending");
          scheduleIntervalSync();
        } else {
          hydrateCloudMap(remoteItems);
          hasPending = false;
          writeCloudCache(activeAuth, remoteItems, record.version, false);
          setSyncState("saved");
          emitHydratedEvents(remoteItems);
          maybeReloadAfterColdHydration(activeAuth, record.version, remoteItems);
        }
        return;
      }
      initialHydrationPending = false;
      const payload = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setSyncState(
        "error",
        payload?.error?.message ??
          `Unable to load cloud state (${response.status}).`,
      );
    } catch {
      initialHydrationPending = false;
      if (cached && cached.dirty) {
        hasPending = true;
        scheduleIntervalSync();
      }
      setSyncState("error", "Offline or unable to reach cloud state.");
    }
  }

  // Zero-XHR Hydration Boot:
  // 1) For signed-in account mode, use edge-injected <script id="__hd_initial_state__"> synchronously!
  // 2) For link-token (#s= / #sid=) mode, seed immediately from local write-through cache
  //    and hydrate asynchronously via fetch() without ever calling synchronous XMLHttpRequest.
  if (mode === "cloud" && cloudAuth && documentId) {
    const cached = readCloudCache(cloudAuth);
    if (
      cloudAuth.kind === "viewer" &&
      edgeInitial &&
      edgeInitial.documentId === documentId
    ) {
      if (edgeInitial.state) {
        version = edgeInitial.state.version;
        updatedAt = edgeInitial.state.updatedAt;
        const remoteItems = extractItemsFromRemote(
          edgeInitial.state.data,
          defaultStateKey,
        );
        if (
          cached &&
          cached.dirty &&
          cached.baseVersion === edgeInitial.state.version
        ) {
          hydrateCloudMap(cached.items);
          hasPending = true;
          syncState = "pending";
          scheduleIntervalSync();
        } else {
          hydrateCloudMap(remoteItems);
          hasPending = false;
          writeCloudCache(
            cloudAuth,
            remoteItems,
            edgeInitial.state.version,
            false,
          );
          syncState = "saved";
        }
      } else {
        // Signed-in user has no cloud state row yet; keep dirty cache if any or start clean.
        if (cached && cached.dirty && cached.baseVersion === null) {
          hydrateCloudMap(cached.items);
          hasPending = true;
          syncState = "pending";
          scheduleIntervalSync();
        } else {
          syncState = "saved";
        }
      }
    } else {
      if (cached) {
        hydrateCloudMap(cached.items);
        if (cached.baseVersion !== null) {
          version = cached.baseVersion;
        }
      }
      initialHydrationPromise = hydrateCloudAsync(cloudAuth);
    }
  }

  const storageBackend = createStorageBackend({
    getMode: () => mode,
    realStorage,
    cloudMap,
    touchedKeys,
    markCloudDirty,
    onCloudRead: (key, val) => {
      if (initialHydrationPending && !readsBeforeHydration.has(key)) {
        readsBeforeHydration.set(key, val);
      }
    },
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

  async function fetchCloudState(): Promise<DocumentStateRecord | null> {
    if (!cloudAuth) throw new Error("No cloud sync credentials are active.");
    const response = await fetch(stateEndpoint(), {
      method: "GET",
      headers: buildAuthHeaders(cloudAuth, viewerToken),
    });
    if (response.status === 404 && cloudAuth.kind === "viewer") return null;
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
        const headers = buildAuthHeaders(activeAuth, viewerToken);
        const snapshot = mapToItems();
        hasPending = false;
        try {
          const envelope: CloudStorageEnvelope = {
            format: "localStorage-v1",
            items: snapshot,
          };

          // Account mode first write: create the owner-scoped state row via POST.
          if (version === null && activeAuth.kind === "viewer") {
            setSyncState("saving");
            const createRes = await fetch(stateEndpoint(), {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...headers,
              },
              body: JSON.stringify({ data: envelope }),
            });
            if (createRes.status === 409) {
              setSyncState(
                "conflict",
                "Updated on another device. Reload to get the latest state.",
              );
              throw await apiError(createRes);
            }
            if (!createRes.ok) {
              const err = await apiError(createRes);
              hasPending = true;
              setSyncState("error", err.message);
              throw err;
            }
            const created = (await createRes.json()) as DocumentStateRecord;
            version = created.version;
            updatedAt = created.updatedAt;
            writeCloudCache(
              activeAuth,
              hasPending ? mapToItems() : snapshot,
              created.version,
              hasPending,
            );
            notifyParentStateChanged();
            if (hasPending) {
              setSyncState("pending");
              scheduleIntervalSync();
              return;
            }
            setSyncState("saved");
            continue;
          }

          if (version === null) {
            const current = await fetchCloudState();
            if (!current) {
              throw new Error("Cloud state not found.");
            }
            version = current.version;
          }
          setSyncState("saving");
          const response = await fetch(stateEndpoint(), {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              ...headers,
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
    if (initialHydrationPromise) {
      await initialHydrationPromise;
    }
    if (mode === "cloud" && version === null && cloudAuth) {
      setSyncState("loading");
      try {
        const record = await fetchCloudState();
        if (record) {
          version = record.version;
          updatedAt = record.updatedAt;
          const remoteItems = extractItemsFromRemote(
            record.data,
            defaultStateKey,
          );
          hydrateCloudMap(remoteItems);
          writeCloudCache(cloudAuth, remoteItems, record.version, false);
        }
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
      if (syncState === "error" || syncState === "conflict") {
        throw new Error(error ?? "Failed to sync to cloud.");
      }
      return {
        shareUrl: getShareUrl() ?? "",
        token: cloudAuth.kind === "viewer" ? "" : cloudAuth.value,
        version: version ?? 1,
      };
    }
    const items = snapshotLocalForMigration();
    if (initialData !== undefined) {
      items[defaultStateKey] = JSON.stringify(initialData);
    }

    // If signed in with a Viewer JWT, re-enable account cloud sync directly.
    if (viewerToken) {
      cloudAuth = { kind: "viewer", value: viewerToken };
      mode = "cloud";
      hydrateCloudMap(items);
      hasPending = true;
      await drainCloudQueue();
      if (syncState === "error" || syncState === "conflict") {
        cloudAuth = null;
        mode = "local";
        hasPending = false;
        throw new Error(error ?? "Failed to sync to cloud.");
      }
      return {
        shareUrl: "",
        token: "",
        version: version ?? 1,
      };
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
      let targetVersion = activeVersion;
      if (targetVersion === null) {
        const current = await fetchCloudState();
        targetVersion = current?.version ?? null;
      }
      if (targetVersion !== null) {
        const response = await fetch(stateEndpoint(), {
          method: "DELETE",
          headers: {
            ...buildAuthHeaders(activeAuth, viewerToken),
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
    if (mode !== "cloud" || !cloudAuth || !hasPending || inFlight) {
      return;
    }
    clearSyncTimer();
    const activeAuth = cloudAuth;
    const headers = buildAuthHeaders(activeAuth, viewerToken);
    const snapshot = mapToItems();
    const envelope: CloudStorageEnvelope = {
      format: "localStorage-v1",
      items: snapshot,
    };
    const body = JSON.stringify({ data: envelope });
    const byteLength = new Blob([body]).size;

    if (version === null && activeAuth.kind === "viewer") {
      hasPending = false;
      void fetch(stateEndpoint(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body,
        keepalive: byteLength < KEEPALIVE_LIMIT,
      })
        .then(async (res) => {
          if (!res.ok) return;
          const created = (await res
            .json()
            .catch(() => null)) as DocumentStateRecord | null;
          if (created) {
            version = created.version;
            writeCloudCache(activeAuth, snapshot, created.version, false);
          }
        })
        .catch(() => undefined);
      return;
    }

    if (version === null) return;
    hasPending = false;
    void fetch(stateEndpoint(), {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...headers,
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
    const nextHashAuth = readHashLinkAuth();
    const nextAuth: CloudAuth | null = nextHashAuth
      ? nextHashAuth
      : viewerToken
        ? { kind: "viewer", value: viewerToken }
        : null;
    if (!sameCloudAuth(nextAuth, cloudAuth)) location.reload();
  });
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || window.parent === window) return;
    if (
      !event.data ||
      typeof event.data !== "object" ||
      (event.data as { type?: unknown }).type !== "html-daemon:trigger-sync"
    ) {
      return;
    }
    const requestId =
      typeof (event.data as { requestId?: unknown }).requestId === "string"
        ? (event.data as { requestId: string }).requestId
        : undefined;
    void enableCloudSync()
      .then((result) => {
        notifyParentStateChanged();
        try {
          window.parent.postMessage(
            {
              type: "html-daemon:trigger-sync-result",
              requestId,
              ok: true,
              version: result.version,
            },
            "*",
          );
        } catch {
          // Ignore postMessage failures in restricted contexts.
        }
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error ? error.message : "Failed to sync to cloud.";
        try {
          window.parent.postMessage(
            {
              type: "html-daemon:trigger-sync-result",
              requestId,
              ok: false,
              error: message,
            },
            "*",
          );
        } catch {
          // Ignore postMessage failures in restricted contexts.
        }
      });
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
    mountSwitcher: (options) => mountSwitcherFactory(runtime, options),
  };
}
