import { useCallback, useEffect, useState } from "react";

export const PREVIEW_ZOOM_STEPS = [
  25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300,
] as const;

export const DEFAULT_PREVIEW_ZOOM = 100;
export const MIN_PREVIEW_ZOOM = PREVIEW_ZOOM_STEPS[0];
export const MAX_PREVIEW_ZOOM =
  PREVIEW_ZOOM_STEPS[PREVIEW_ZOOM_STEPS.length - 1];

const PREVIEW_ZOOM_STORAGE_KEY = "html-daemon:preview-zoom";
const MAX_STORED_ENTRIES = 200;

const ZOOM_IN_MESSAGE = "html-daemon:zoom-in";
const ZOOM_OUT_MESSAGE = "html-daemon:zoom-out";
const ZOOM_RESET_MESSAGE = "html-daemon:zoom-reset";

type ZoomMap = Record<string, number>;

export function clampPreviewZoom(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PREVIEW_ZOOM;
  return Math.min(
    MAX_PREVIEW_ZOOM,
    Math.max(MIN_PREVIEW_ZOOM, Math.round(value)),
  );
}

function isValidStoredZoom(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= MIN_PREVIEW_ZOOM &&
    value <= MAX_PREVIEW_ZOOM
  );
}

function readZoomMap(): ZoomMap {
  try {
    const raw = localStorage.getItem(PREVIEW_ZOOM_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: ZoomMap = {};
    for (const [id, level] of Object.entries(parsed)) {
      if (isValidStoredZoom(level) && level !== DEFAULT_PREVIEW_ZOOM) {
        result[id] = level;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeZoomMap(map: ZoomMap): void {
  try {
    const entries = Object.entries(map);
    if (entries.length === 0) {
      localStorage.removeItem(PREVIEW_ZOOM_STORAGE_KEY);
      return;
    }
    const trimmed =
      entries.length > MAX_STORED_ENTRIES
        ? Object.fromEntries(entries.slice(-MAX_STORED_ENTRIES))
        : map;
    localStorage.setItem(PREVIEW_ZOOM_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function applyDocumentZoom(
  current: ZoomMap,
  documentId: string,
  next: number,
): ZoomMap {
  const clamped = clampPreviewZoom(next);
  const existing = current[documentId] ?? DEFAULT_PREVIEW_ZOOM;
  if (existing === clamped) return current;
  const updated: ZoomMap = { ...current };
  // Re-insert updated key at the end so eviction keeps recently used docs.
  delete updated[documentId];
  if (clamped !== DEFAULT_PREVIEW_ZOOM) {
    updated[documentId] = clamped;
  }
  writeZoomMap(updated);
  return updated;
}

export function usePreviewZoom(documentId?: string) {
  const [zoomByDoc, setZoomByDoc] = useState<ZoomMap>(readZoomMap);

  const zoom =
    (documentId ? zoomByDoc[documentId] : undefined) ?? DEFAULT_PREVIEW_ZOOM;

  const setZoom = useCallback(
    (next: number) => {
      if (!documentId) return;
      setZoomByDoc((current) => applyDocumentZoom(current, documentId, next));
    },
    [documentId],
  );

  const zoomIn = useCallback(() => {
    if (!documentId) return;
    setZoomByDoc((current) => {
      const active = current[documentId] ?? DEFAULT_PREVIEW_ZOOM;
      const next = PREVIEW_ZOOM_STEPS.find((step) => step > active);
      if (next === undefined) return current;
      return applyDocumentZoom(current, documentId, next);
    });
  }, [documentId]);

  const zoomOut = useCallback(() => {
    if (!documentId) return;
    setZoomByDoc((current) => {
      const active = current[documentId] ?? DEFAULT_PREVIEW_ZOOM;
      let next: number | undefined;
      for (let i = PREVIEW_ZOOM_STEPS.length - 1; i >= 0; i--) {
        if (PREVIEW_ZOOM_STEPS[i] < active) {
          next = PREVIEW_ZOOM_STEPS[i];
          break;
        }
      }
      if (next === undefined) return current;
      return applyDocumentZoom(current, documentId, next);
    });
  }, [documentId]);

  const resetZoom = useCallback(() => {
    setZoom(DEFAULT_PREVIEW_ZOOM);
  }, [setZoom]);

  const clearDocumentZoom = useCallback((id: string) => {
    setZoomByDoc((current) => {
      if (!(id in current)) return current;
      const updated: ZoomMap = { ...current };
      delete updated[id];
      writeZoomMap(updated);
      return updated;
    });
  }, []);

  useEffect(() => {
    if (!documentId) return;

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
        zoomIn();
      } else if (
        event.key === "-" ||
        event.key === "_" ||
        event.code === "Minus" ||
        event.code === "NumpadSubtract"
      ) {
        event.preventDefault();
        zoomOut();
      } else if (
        event.key === "0" ||
        event.key === ")" ||
        event.code === "Digit0" ||
        event.code === "Numpad0"
      ) {
        event.preventDefault();
        resetZoom();
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== "object") return;
      const type = (event.data as { type?: unknown }).type;
      if (
        type !== ZOOM_IN_MESSAGE &&
        type !== ZOOM_OUT_MESSAGE &&
        type !== ZOOM_RESET_MESSAGE
      ) {
        return;
      }
      const preview = document.getElementById("preview");
      if (
        !(preview instanceof HTMLIFrameElement) ||
        event.source !== preview.contentWindow
      ) {
        return;
      }
      if (type === ZOOM_IN_MESSAGE) zoomIn();
      else if (type === ZOOM_OUT_MESSAGE) zoomOut();
      else resetZoom();
    };

    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
    };
  }, [documentId, zoomIn, zoomOut, resetZoom]);

  return {
    zoom,
    canZoomIn: zoom < MAX_PREVIEW_ZOOM,
    canZoomOut: zoom > MIN_PREVIEW_ZOOM,
    zoomIn,
    zoomOut,
    resetZoom,
    setZoom,
    clearDocumentZoom,
  };
}
