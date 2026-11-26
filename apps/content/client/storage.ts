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
    htmlDaemonStorage?: HtmlDaemonStorageApi;
    HTMLDaemonStorage?: HtmlDaemonStorageApi;
  }
}

interface CloudCacheEntry {
  data: unknown;
  baseVersion: number | null;
  dirty: boolean;
  updatedAt: string;
}

const HASH_PARAM = "s";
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

function createStorageClient(initialIntervalMs: number): HtmlDaemonStorageApi {
  const documentId = resolveDocumentId();
  const keyBase = `html-daemon:${documentId ?? location.pathname}`;
  const localKey = `${keyBase}:state`;
  let token = readTokenFromHash();
  let mode: StorageBackendMode = token ? "cloud" : "local";
  let version: number | null = null;
  let updatedAt: string | null = null;
  let syncState: SyncState = "idle";
  let syncIntervalMs = Math.max(MIN_SYNC_INTERVAL_MS, initialIntervalMs);
  let error: string | null = null;
  let lastData: unknown = undefined;
  let hasData = false;

  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingData: unknown = undefined;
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
    return activeToken ? `${keyBase}:cloud:${activeToken.slice(0, 16)}` : null;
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
        // Ignore subscriber exceptions so other listeners still run.
      }
    }
  }

  function setSyncState(next: SyncState, nextError: string | null = null) {
    syncState = next;
    error = nextError;
    notify();
  }

  function readLocal(): { found: boolean; data: unknown } {
    try {
      const raw = localStorage.getItem(localKey);
      if (raw === null) return { found: false, data: undefined };
      return { found: true, data: JSON.parse(raw) };
    } catch {
      return { found: false, data: undefined };
    }
  }

  function writeLocal(data: unknown) {
    try {
      localStorage.setItem(localKey, JSON.stringify(data));
    } catch (e) {
      throw new Error(
        e instanceof Error ? e.message : "Unable to write to local storage.",
      );
    }
  }

  function readCloudCache(activeToken: string | null): CloudCacheEntry | null {
    const key = cloudCacheKey(activeToken);
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CloudCacheEntry>;
      if (typeof parsed.dirty !== "boolean") return null;
      return {
        data: parsed.data,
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
    data: unknown,
    baseVersion: number | null,
    dirty: boolean,
  ) {
    const key = cloudCacheKey(activeToken);
    if (!key) return;
    try {
      const entry: CloudCacheEntry = {
        data,
        baseVersion,
        dirty,
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem(key, JSON.stringify(entry));
    } catch {
      // Ignore storage quota/partition errors for the local write-through cache.
    }
  }

  function clearCloudCache(activeToken: string | null) {
    const key = cloudCacheKey(activeToken);
    if (!key) return;
    try {
      localStorage.removeItem(key);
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

  async function load<T = unknown>(fallback?: T): Promise<T | undefined> {
    if (mode === "local") {
      const local = readLocal();
      if (local.found) {
        lastData = local.data;
        hasData = true;
        setSyncState("saved");
        return local.data as T;
      }
      if (fallback !== undefined) {
        lastData = fallback;
        hasData = true;
      }
      setSyncState("idle");
      return fallback;
    }
    setSyncState("loading");
    try {
      const record = await fetchCloudState();
      version = record.version;
      updatedAt = record.updatedAt;
      const cached = readCloudCache(token);
      if (cached && cached.dirty && cached.baseVersion === record.version) {
        lastData = cached.data;
        hasData = true;
        pendingData = cached.data;
        hasPending = true;
        setSyncState("pending");
        scheduleIntervalSync();
        return cached.data as T;
      }
      lastData = record.data;
      hasData = true;
      hasPending = false;
      clearSyncTimer();
      writeCloudCache(token, record.data, record.version, false);
      setSyncState("saved");
      return (record.data === undefined ? fallback : record.data) as T;
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Failed to load cloud state.";
      setSyncState("error", msg);
      throw e;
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
        const dataToSave = pendingData;
        hasPending = false;
        try {
          if (version === null) {
            const current = await fetchCloudState();
            version = current.version;
          }
          setSyncState("saving");
          const response = await fetch(stateEndpoint(), {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              [STATE_TOKEN_HEADER]: activeToken,
              "If-Match": `"${version}"`,
            },
            body: JSON.stringify({ data: dataToSave }),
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
            pendingData = dataToSave;
            setSyncState("error", err.message);
            throw err;
          }
          const updated = (await response.json()) as DocumentStateRecord;
          version = updated.version;
          updatedAt = updated.updatedAt;
          writeCloudCache(
            activeToken,
            hasPending ? pendingData : dataToSave,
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
            pendingData = dataToSave;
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

  function save(data: unknown, options: SaveOptions = {}): Promise<void> {
    lastData = data;
    hasData = true;
    updatedAt = new Date().toISOString();
    if (mode === "local") {
      try {
        writeLocal(data);
        setSyncState("saved");
        return Promise.resolve();
      } catch (e) {
        const msg =
          e instanceof Error ? e.message : "Unable to save to local storage.";
        setSyncState("error", msg);
        return Promise.reject(e);
      }
    }
    // Every edit is written to localStorage immediately; D1 sync runs on interval.
    writeCloudCache(token, data, version, true);
    pendingData = data;
    hasPending = true;
    if (options.immediate) {
      clearSyncTimer();
      return drainCloudQueue();
    }
    if (!inFlight) setSyncState("pending");
    else notify();
    scheduleIntervalSync();
    return Promise.resolve();
  }

  async function reload<T = unknown>(): Promise<T | undefined> {
    clearSyncTimer();
    hasPending = false;
    clearCloudCache(token);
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
    const local = readLocal();
    const seed =
      initialData !== undefined
        ? initialData
        : hasData
          ? lastData
          : local.found
            ? local.data
            : {};
    setSyncState("saving");
    try {
      const response = await fetch(stateEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: seed }),
      });
      if (!response.ok) throw await apiError(response);
      const created = (await response.json()) as CreatedDocumentStateRecord;
      token = created.token;
      mode = "cloud";
      version = created.version;
      updatedAt = created.updatedAt;
      lastData = created.data;
      hasData = true;
      hasPending = false;
      clearSyncTimer();
      writeCloudCache(token, created.data, created.version, false);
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
    if (copyToLocal && hasData) {
      writeLocal(lastData);
    }
    clearCloudCache(activeToken);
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
    const dataToSave = pendingData;
    const body = JSON.stringify({ data: dataToSave });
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
          writeCloudCache(activeToken, dataToSave, updated.version, false);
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
    if (nextToken === token) return;
    clearSyncTimer();
    hasPending = false;
    token = nextToken;
    mode = token ? "cloud" : "local";
    version = null;
    updatedAt = null;
    setSyncState("idle");
  });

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
            "bottom-right": "position:fixed;right:14px;bottom:14px;",
            "bottom-left": "position:fixed;left:14px;bottom:14px;",
            "top-right": "position:fixed;right:14px;top:14px;",
            "top-left": "position:fixed;left:14px;top:14px;",
          }[position];

    shadow.innerHTML = `<style>
      :host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; z-index: 2147483000; ${posCss} }
      .shell { display: inline-flex; flex-direction: column; align-items: flex-end; gap: 8px; }
      .bar { display: inline-flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 999px; background: rgba(24, 24, 27, 0.92); color: #f4f4f5; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 6px 20px rgba(0,0,0,0.25); font-size: 12px; line-height: 1.2; backdrop-filter: blur(8px); }
      @media (prefers-color-scheme: light) {
        .bar { background: rgba(255, 255, 255, 0.95); color: #18181b; border-color: rgba(24,24,27,0.14); box-shadow: 0 6px 20px rgba(0,0,0,0.1); }
        button { background: rgba(24,24,27,0.06); color: #18181b; border-color: rgba(24,24,27,0.14); }
        button:hover { background: rgba(24,24,27,0.12); }
        .panel { background: #ffffff; color: #18181b; border-color: rgba(24,24,27,0.14); box-shadow: 0 8px 24px rgba(0,0,0,0.12); }
        .link-input { background: #f4f4f5; color: #18181b; border-color: rgba(24,24,27,0.16); }
      }
      .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: #a1a1aa; }
      .dot.cloud { background: #22c55e; }
      .dot.saving, .dot.pending { background: #eab308; }
      .dot.error, .dot.conflict { background: #ef4444; }
      .label { font-weight: 600; white-space: nowrap; }
      button { appearance: none; border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.1); color: inherit; font: inherit; font-weight: 500; padding: 4px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
      button:hover { background: rgba(255,255,255,0.18); }
      button:disabled { opacity: 0.55; cursor: default; }
      button.primary { background: #2563eb; border-color: #2563eb; color: #ffffff; }
      button.primary:hover { background: #1d4ed8; }
      .panel { display: none; width: min(340px, calc(100vw - 28px)); padding: 10px 12px; border-radius: 12px; background: #18181b; color: #f4f4f5; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 8px 24px rgba(0,0,0,0.3); font-size: 12px; line-height: 1.4; }
      .panel.open { display: block; }
      .panel p { margin: 0 0 8px; }
      .link-row { display: flex; gap: 6px; align-items: center; }
      .link-input { flex: 1; min-width: 0; font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 5px 7px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.18); background: #27272a; color: #f4f4f5; }
      .err { color: #ef4444; margin-top: 6px; }
    </style>
    <div class="shell" role="region" aria-label="Storage sync">
      <div class="panel" id="panel">
        <p id="panel-note">Bookmark or share this private link to open your saved data on another device.</p>
        <div class="link-row">
          <input id="link-input" class="link-input" readonly aria-label="Cloud sync link" />
          <button type="button" id="copy-panel">Copy</button>
        </div>
        <div class="err" id="panel-error" hidden></div>
      </div>
      <div class="bar">
        <span class="dot" id="dot"></span>
        <span class="label" id="label">Local storage</span>
        <button type="button" class="primary" id="sync-btn">Sync to cloud</button>
        <button type="button" class="primary" id="flush-btn" hidden>Sync now</button>
        <button type="button" id="link-btn" hidden>Sync link</button>
        <button type="button" id="reload-btn" hidden>Reload</button>
        <button type="button" id="local-btn" hidden>Use local</button>
      </div>
    </div>`;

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

    let panelOpen = false;
    let copyTimer: ReturnType<typeof setTimeout> | null = null;
    let busy = false;
    let lastMode: StorageBackendMode = mode;

    function render(status: StorageStatus) {
      if (status.mode !== lastMode) {
        lastMode = status.mode;
        options.onModeChange?.(status.mode, status);
      }
      dot.className = "dot";
      if (status.syncState === "error") dot.classList.add("error");
      else if (status.syncState === "conflict") dot.classList.add("conflict");
      else if (
        status.syncState === "saving" ||
        status.syncState === "loading" ||
        status.syncState === "pending"
      )
        dot.classList.add(status.syncState);
      else if (status.mode === "cloud") dot.classList.add("cloud");

      if (status.mode === "local") {
        label.textContent = "Local storage";
        syncBtn.hidden = false;
        syncBtn.disabled = busy;
        syncBtn.textContent = busy ? "Creating link…" : "Sync to cloud";
        flushBtn.hidden = true;
        linkBtn.hidden = true;
        reloadBtn.hidden = true;
        localBtn.hidden = true;
        panelOpen = false;
      } else {
        label.textContent =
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
        syncBtn.hidden = true;
        flushBtn.hidden = !(
          status.hasUnsyncedChanges &&
          status.syncState !== "saving" &&
          status.syncState !== "conflict"
        );
        flushBtn.disabled = busy;
        linkBtn.hidden = false;
        reloadBtn.hidden = status.syncState !== "conflict";
        localBtn.hidden = false;
        localBtn.disabled = busy;
        linkInput.value = status.shareUrl ?? "";
      }
      panel.classList.toggle(
        "open",
        panelOpen && status.mode === "cloud" && !!status.shareUrl,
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

    syncBtn.onclick = async () => {
      if (busy) return;
      busy = true;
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
      try {
        const fresh = await reload();
        options.onReload?.(fresh);
      } finally {
        busy = false;
        render(getStatus());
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

const currentScript = document.currentScript as HTMLScriptElement | null;
const configuredInterval = Number(currentScript?.dataset.syncInterval);
const api = createStorageClient(
  Number.isFinite(configuredInterval) && configuredInterval > 0
    ? configuredInterval
    : DEFAULT_SYNC_INTERVAL_MS,
);
window.htmlDaemonStorage = api;
window.HTMLDaemonStorage = api;

if (currentScript?.dataset.ui === "auto") {
  const mount = () => api.mountSwitcher();
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
}
