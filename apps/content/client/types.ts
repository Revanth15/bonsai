export type StorageBackendMode = "local" | "cloud";
export type CloudAuthMode = "none" | "link" | "account";

export type SyncState =
  "idle" | "loading" | "pending" | "saving" | "saved" | "conflict" | "error";

export interface StorageStatus {
  mode: StorageBackendMode;
  authMode: CloudAuthMode;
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

export interface CloudStorageEnvelope {
  format: "localStorage-v1";
  items: Record<string, string>;
}

export interface CloudCacheEntry {
  items: Record<string, string>;
  baseVersion: number | null;
  dirty: boolean;
  updatedAt: string;
}

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
  keys(): string[];
  key(index: number): string | null;
  length(): number;
}

export const HASH_PARAM = "s";
export const HASH_STATE_ID_PARAM = "sid";
export const CLOUD_CACHE_PREFIX = "html-daemon:__cloud__:";
export const DEFAULT_SYNC_INTERVAL_MS = 30_000;
export const MIN_SYNC_INTERVAL_MS = 100;
export const KEEPALIVE_LIMIT = 60 * 1024;

declare global {
  interface Window {
    __hdStorageInitialized?: boolean;
    htmlDaemonStorage?: HtmlDaemonStorageApi;
    HTMLDaemonStorage?: HtmlDaemonStorageApi;
  }
}
