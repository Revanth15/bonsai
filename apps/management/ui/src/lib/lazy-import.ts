import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const CHUNK_RELOAD_STORAGE_KEY = "bonsai:chunk-reload-at";
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = message.toLowerCase();
  return (
    lower.includes("importing a module script failed") ||
    lower.includes("failed to fetch dynamically imported module") ||
    lower.includes("error loading dynamically imported module") ||
    lower.includes("unable to preload css") ||
    lower.includes("loading chunk") ||
    lower.includes("loading css chunk")
  );
}

/**
 * Triggers a single guarded page reload to recover from stale deployments or
 * Safari's cached module-script import failures. Returns true if a reload was
 * initiated, or false if we already reloaded within the cooldown window.
 */
export function attemptChunkReload(
  storage: Pick<Storage, "getItem" | "setItem"> | null = getSessionStorage(),
  reload: () => void = () => window.location.reload(),
  now: number = Date.now(),
): boolean {
  try {
    const raw = storage?.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastReloadAt = raw ? Number(raw) : 0;
    if (
      Number.isFinite(lastReloadAt) &&
      lastReloadAt > 0 &&
      now - lastReloadAt < CHUNK_RELOAD_COOLDOWN_MS
    ) {
      return false;
    }
    storage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Ignore storage access errors (private browsing / restricted storage).
    return false;
  }

  reload();
  return true;
}

function getSessionStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Listens for Vite's `vite:preloadError` event (fired when a dynamic import or
 * its CSS/JS preload fails) and performs a guarded one-time reload so users
 * recover automatically instead of hitting a blank screen.
 */
export function installChunkLoadRecovery(): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    if (attemptChunkReload()) {
      event.preventDefault();
    }
  };
  window.addEventListener("vite:preloadError", handler);
  return () => window.removeEventListener("vite:preloadError", handler);
}

/**
 * Wraps `React.lazy` with a single transient retry and guarded reload fallback.
 * Because `React.lazy` permanently caches rejected promises, retrying once on
 * transient Safari network/modulepreload hiccups and reloading once on stale
 * chunks prevents permanent crashes during navigation.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstError) {
      if (!isChunkLoadError(firstError)) {
        throw firstError;
      }
      // Brief pause then retry once for transient network/preload hiccups.
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        return await importer();
      } catch (secondError) {
        if (isChunkLoadError(secondError) && attemptChunkReload()) {
          // Keep Suspense pending while the browser navigates/reloads.
          return await new Promise<{ default: T }>(() => {});
        }
        throw secondError;
      }
    }
  });
}
