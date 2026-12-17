import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  DEFAULT_TEXT_SIZE,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  type SessionResponse,
} from "../../../../../packages/contracts/src/index";
import { documentKeys, updateAccountSettings } from "@/lib/api";

export const TEXT_SIZE_STEPS = [
  80, 85, 90, 95, 100, 105, 110, 115, 120, 125, 130, 140, 150,
] as const;

export const TEXT_SIZE_PRESETS = [
  { id: "small", label: "Small", value: 90 },
  { id: "default", label: "Default", value: 100 },
  { id: "large", label: "Large", value: 115 },
  { id: "xlarge", label: "Extra large", value: 130 },
  { id: "huge", label: "Huge", value: 150 },
] as const;

export { DEFAULT_TEXT_SIZE, MAX_TEXT_SIZE, MIN_TEXT_SIZE };

export const TEXT_SIZE_STORAGE_KEY = "html-daemon:text-size";
const TEXT_SIZE_EVENT = "bonsai:text-size-change";

export function clampTextSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TEXT_SIZE;
  return Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, Math.round(value)));
}

function readStoredTextSize(): number | null {
  try {
    const raw = localStorage.getItem(TEXT_SIZE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (
      Number.isFinite(parsed) &&
      Number.isInteger(parsed) &&
      parsed >= MIN_TEXT_SIZE &&
      parsed <= MAX_TEXT_SIZE
    ) {
      return parsed;
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return null;
}

function writeStoredTextSize(value: number): void {
  try {
    if (value === DEFAULT_TEXT_SIZE) {
      localStorage.removeItem(TEXT_SIZE_STORAGE_KEY);
    } else {
      localStorage.setItem(TEXT_SIZE_STORAGE_KEY, String(value));
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function applyTextSizeToDocument(value: number): void {
  if (typeof document === "undefined") return;
  const clamped = clampTextSize(value);
  document.documentElement.style.setProperty(
    "--text-scale",
    String(clamped / 100),
  );
  document.documentElement.dataset.textSize = String(clamped);
}

interface UseTextSizeOptions {
  authenticated?: boolean;
  serverTextSize?: number;
  enableShortcuts?: boolean;
}

export function useTextSize(options: UseTextSizeOptions = {}) {
  const {
    authenticated = false,
    serverTextSize,
    enableShortcuts = false,
  } = options;
  const queryClient = useQueryClient();

  const [textSize, setTextSizeState] = useState<number>(() => {
    const stored = readStoredTextSize();
    if (stored !== null) return stored;
    if (
      typeof serverTextSize === "number" &&
      serverTextSize >= MIN_TEXT_SIZE &&
      serverTextSize <= MAX_TEXT_SIZE
    ) {
      return serverTextSize;
    }
    return DEFAULT_TEXT_SIZE;
  });

  const hasLocalMutationRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  // Sync CSS custom property whenever textSize changes
  useEffect(() => {
    applyTextSizeToDocument(textSize);
  }, [textSize]);

  // Hydrate from server settings when session loads (unless user already changed locally)
  useEffect(() => {
    if (hasLocalMutationRef.current) return;
    if (
      typeof serverTextSize === "number" &&
      Number.isInteger(serverTextSize) &&
      serverTextSize >= MIN_TEXT_SIZE &&
      serverTextSize <= MAX_TEXT_SIZE
    ) {
      const stored = readStoredTextSize();
      if (serverTextSize !== textSize || serverTextSize !== stored) {
        // Server value is authoritative across devices on initial load
        setTextSizeState(serverTextSize);
        writeStoredTextSize(serverTextSize);
        applyTextSizeToDocument(serverTextSize);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverTextSize]);

  // Keep multiple hook instances / tabs in sync
  useEffect(() => {
    const onCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<number>).detail;
      if (typeof detail === "number") {
        setTextSizeState(clampTextSize(detail));
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== TEXT_SIZE_STORAGE_KEY) return;
      const next = readStoredTextSize() ?? DEFAULT_TEXT_SIZE;
      setTextSizeState(next);
      applyTextSizeToDocument(next);
    };
    window.addEventListener(TEXT_SIZE_EVENT, onCustomEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(TEXT_SIZE_EVENT, onCustomEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const persistToServer = useCallback(
    (next: number) => {
      if (!authenticated) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void updateAccountSettings({ textSize: next })
          .then((res) => {
            queryClient.setQueryData<SessionResponse | undefined>(
              documentKeys.session(),
              (prev) =>
                prev
                  ? {
                      ...prev,
                      settings: {
                        ...(prev.settings ?? res.settings),
                        ...res.settings,
                      },
                    }
                  : prev,
            );
          })
          .catch(() => {
            // Local storage still preserves the preference; ignore transient sync errors.
          });
      }, 250);
    },
    [authenticated, queryClient],
  );

  const commitTextSize = useCallback(
    (next: number) => {
      const clamped = clampTextSize(next);
      hasLocalMutationRef.current = true;
      setTextSizeState(clamped);
      writeStoredTextSize(clamped);
      applyTextSizeToDocument(clamped);
      window.dispatchEvent(
        new CustomEvent<number>(TEXT_SIZE_EVENT, { detail: clamped }),
      );
      persistToServer(clamped);
    },
    [persistToServer],
  );

  const increaseTextSize = useCallback(() => {
    setTextSizeState((current) => {
      const next = TEXT_SIZE_STEPS.find((step) => step > current);
      if (next === undefined) return current;
      hasLocalMutationRef.current = true;
      writeStoredTextSize(next);
      applyTextSizeToDocument(next);
      window.dispatchEvent(
        new CustomEvent<number>(TEXT_SIZE_EVENT, { detail: next }),
      );
      persistToServer(next);
      return next;
    });
  }, [persistToServer]);

  const decreaseTextSize = useCallback(() => {
    setTextSizeState((current) => {
      let next: number | undefined;
      for (let i = TEXT_SIZE_STEPS.length - 1; i >= 0; i--) {
        if (TEXT_SIZE_STEPS[i] < current) {
          next = TEXT_SIZE_STEPS[i];
          break;
        }
      }
      if (next === undefined) return current;
      hasLocalMutationRef.current = true;
      writeStoredTextSize(next);
      applyTextSizeToDocument(next);
      window.dispatchEvent(
        new CustomEvent<number>(TEXT_SIZE_EVENT, { detail: next }),
      );
      persistToServer(next);
      return next;
    });
  }, [persistToServer]);

  const resetTextSize = useCallback(() => {
    commitTextSize(DEFAULT_TEXT_SIZE);
  }, [commitTextSize]);

  useEffect(() => {
    if (!enableShortcuts) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !(event.metaKey || event.ctrlKey) ||
        !event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      if (
        event.key === "+" ||
        event.key === "=" ||
        event.code === "Equal" ||
        event.code === "NumpadAdd"
      ) {
        event.preventDefault();
        increaseTextSize();
      } else if (
        event.key === "-" ||
        event.key === "_" ||
        event.code === "Minus" ||
        event.code === "NumpadSubtract"
      ) {
        event.preventDefault();
        decreaseTextSize();
      } else if (
        event.key === "0" ||
        event.key === ")" ||
        event.code === "Digit0" ||
        event.code === "Numpad0"
      ) {
        event.preventDefault();
        resetTextSize();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [enableShortcuts, increaseTextSize, decreaseTextSize, resetTextSize]);

  return {
    textSize,
    canIncreaseTextSize: textSize < MAX_TEXT_SIZE,
    canDecreaseTextSize: textSize > MIN_TEXT_SIZE,
    setTextSize: commitTextSize,
    increaseTextSize,
    decreaseTextSize,
    resetTextSize,
  };
}
