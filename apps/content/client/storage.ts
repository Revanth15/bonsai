import { registerPreviewShortcuts } from "./shortcuts";
import { createStorageRuntime } from "./sync";
import { DEFAULT_SYNC_INTERVAL_MS } from "./types";
import { mountStorageSwitcher } from "./widget";

export type {
  HtmlDaemonStorageApi,
  MountSwitcherOptions,
  SaveOptions,
  StorageBackendMode,
  StorageConfig,
  StorageStatus,
  SwitchToLocalOptions,
  SyncState,
} from "./types";

if (!window.__hdStorageInitialized) {
  window.__hdStorageInitialized = true;
  const currentScript = document.currentScript as HTMLScriptElement | null;
  const configuredInterval = Number(currentScript?.dataset.syncInterval);
  const api = createStorageRuntime(
    Number.isFinite(configuredInterval) && configuredInterval > 0
      ? configuredInterval
      : DEFAULT_SYNC_INTERVAL_MS,
    mountStorageSwitcher,
  );
  window.htmlDaemonStorage = api;
  window.HTMLDaemonStorage = api;

  registerPreviewShortcuts();

  if (currentScript?.dataset.ui !== "none") {
    const mount = () => {
      if (!document.querySelector("[data-hd-storage-switcher]")) {
        api.mountSwitcher();
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mount, { once: true });
    } else {
      mount();
    }
  }
}
