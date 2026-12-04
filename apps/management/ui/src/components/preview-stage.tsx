import { useEffect, useRef, useState } from "react";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { BonsaiMark } from "@/components/ui/bonsai-mark";

const PREVIEW_LOAD_TIMEOUT_MS = 12000;
const MAX_CACHED_IFRAMES = 3;

interface CachedIframeEntry {
  key: string;
  docId: string;
  workspaceId: string;
  src: string;
}

interface PreviewStageProps {
  document: DocumentMetadata;
  previewUrl?: string | null;
  stateKey?: string;
  reloadNonce: number;
  zoom?: number;
}

function updateFrameCache(
  prev: CachedIframeEntry[],
  workspaceId: string,
  docId: string,
  loadKey: string,
  effectiveSrc: string | null,
): CachedIframeEntry[] {
  const sameWorkspace = prev.filter(
    (entry) => entry.workspaceId === workspaceId,
  );
  if (!effectiveSrc) {
    return sameWorkspace.length === prev.length ? prev : sameWorkspace;
  }

  const existing = sameWorkspace.find((entry) => entry.key === loadKey);
  if (existing) {
    if (sameWorkspace[sameWorkspace.length - 1]?.key === loadKey) {
      return sameWorkspace.length === prev.length ? prev : sameWorkspace;
    }
    const rest = sameWorkspace.filter((entry) => entry.key !== loadKey);
    return [...rest, existing];
  }

  // Evict any older version/state of this document when its content/reload changes
  // so replaced content never stays mounted in the background.
  const withoutStaleDoc = sameWorkspace.filter(
    (entry) =>
      !(
        entry.docId === docId &&
        entry.key.startsWith(`${workspaceId}:${docId}:`) &&
        entry.key !== loadKey
      ),
  );
  const next: CachedIframeEntry[] = [
    ...withoutStaleDoc,
    {
      key: loadKey,
      docId,
      workspaceId,
      src: effectiveSrc,
    },
  ];
  return next.length > MAX_CACHED_IFRAMES
    ? next.slice(next.length - MAX_CACHED_IFRAMES)
    : next;
}

export function PreviewStage({
  document: doc,
  previewUrl,
  stateKey = "local",
  reloadNonce,
  zoom = 100,
}: PreviewStageProps) {
  const effectiveSrc = previewUrl === undefined ? doc.viewUrl : previewUrl;
  const loadKey = `${doc.workspaceId}:${doc.id}:${doc.contentSha256}:${stateKey}:${reloadNonce}`;
  const [cachedFrames, setCachedFrames] = useState<CachedIframeEntry[]>(() =>
    effectiveSrc
      ? [
          {
            key: loadKey,
            docId: doc.id,
            workspaceId: doc.workspaceId,
            src: effectiveSrc,
          },
        ]
      : [],
  );
  const [readyKeys, setReadyKeys] = useState<Set<string>>(() => new Set());
  const activeKeyRef = useRef<string>(loadKey);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const rafRef = useRef<number | undefined>(undefined);
  const raf2Ref = useRef<number | undefined>(undefined);

  activeKeyRef.current = loadKey;

  // Compute the current workspace-scoped LRU list immediately so prefetched URLs
  // begin loading on the very first render without waiting for a post-paint effect.
  const nextFrames = updateFrameCache(
    cachedFrames,
    doc.workspaceId,
    doc.id,
    loadKey,
    effectiveSrc,
  );
  if (nextFrames !== cachedFrames) {
    setCachedFrames(nextFrames);
  }

  // Prune readyKeys to match mounted frames so evicted/re-opened frames show loader cleanly.
  useEffect(() => {
    const activeSet = new Set(cachedFrames.map((f) => f.key));
    setReadyKeys((prev) => {
      let changed = false;
      for (const k of prev) {
        if (!activeSet.has(k)) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      const next = new Set<string>();
      for (const k of prev) {
        if (activeSet.has(k)) next.add(k);
      }
      return next;
    });
  }, [cachedFrames]);

  const isWarmReady = Boolean(effectiveSrc) && readyKeys.has(loadKey);
  const state = isWarmReady ? "ready" : "loading";

  useEffect(() => {
    const currentKey = loadKey;
    const clearAll = () => {
      if (fallbackTimerRef.current !== undefined) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = undefined;
      }
      if (rafRef.current !== undefined) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = undefined;
      }
      if (raf2Ref.current !== undefined) {
        cancelAnimationFrame(raf2Ref.current);
        raf2Ref.current = undefined;
      }
    };

    clearAll();
    if (!effectiveSrc || isWarmReady) {
      return clearAll;
    }

    fallbackTimerRef.current = setTimeout(() => {
      if (activeKeyRef.current === currentKey) {
        setReadyKeys((prev) => {
          if (prev.has(currentKey)) return prev;
          const next = new Set(prev);
          next.add(currentKey);
          return next;
        });
      }
    }, PREVIEW_LOAD_TIMEOUT_MS);

    return clearAll;
  }, [loadKey, effectiveSrc, isWarmReady]);

  const handleIframeLoad = (entryKey: string) => {
    if (entryKey === activeKeyRef.current) {
      if (fallbackTimerRef.current !== undefined) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = undefined;
      }
      if (rafRef.current !== undefined) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = undefined;
      }
      if (raf2Ref.current !== undefined) {
        cancelAnimationFrame(raf2Ref.current);
        raf2Ref.current = undefined;
      }
    }

    const markReady = () => {
      setReadyKeys((prev) => {
        if (prev.has(entryKey)) return prev;
        const next = new Set(prev);
        next.add(entryKey);
        return next;
      });
    };

    if (entryKey === activeKeyRef.current) {
      rafRef.current = requestAnimationFrame(() => {
        raf2Ref.current = requestAnimationFrame(markReady);
      });
    } else {
      markReady();
    }
  };

  const scale = zoom / 100;
  const activeZoomStyle =
    zoom !== 100
      ? {
          width: `${100 / scale}%`,
          height: `${100 / scale}%`,
          transform: `scale(${scale})`,
          transformOrigin: "0 0",
          borderRadius: 0,
        }
      : undefined;

  return (
    <div
      id="preview-stage"
      className="preview-stage"
      data-state={state}
      data-zoom={String(zoom)}
    >
      {nextFrames.map((entry) => {
        const isActive = entry.key === loadKey && Boolean(effectiveSrc);
        return (
          <iframe
            key={entry.key}
            id={isActive ? "preview" : undefined}
            title={
              isActive
                ? "HTML document preview"
                : "Cached HTML document preview"
            }
            src={entry.src}
            sandbox="allow-scripts allow-same-origin allow-downloads allow-modals"
            referrerPolicy="no-referrer"
            aria-hidden={!isActive}
            data-active={isActive ? "true" : "false"}
            tabIndex={isActive ? undefined : -1}
            style={activeZoomStyle}
            onLoad={() => handleIframeLoad(entry.key)}
          />
        );
      })}
      <div
        id="preview-loader"
        className="preview-loader"
        role="status"
        aria-live="polite"
        aria-hidden={state !== "loading"}
      >
        <div className="preview-progress" aria-hidden="true" />
        <div
          className="preview-skeleton flex w-full max-w-[780px] flex-col gap-3.5 px-5 py-6 sm:px-10 sm:py-9"
          aria-hidden="true"
        >
          <div className="mb-2.5 inline-flex max-w-full items-center gap-2 self-start rounded-full border border-border bg-surface py-[5px] pr-2.5 pl-[7px]">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-primary-border bg-primary-soft text-primary-text">
              <BonsaiMark className="h-3 w-3" />
            </span>
            <span
              id="preview-loader-title"
              className="truncate text-[11.5px] text-secondary"
            >
              Loading {doc.title}…
            </span>
          </div>
          <div className="skeleton-block h-[26px] w-[44%] rounded-[7px]" />
          <div className="skeleton-block h-3 w-[78%] rounded-[5px]" />
          <div className="skeleton-block h-3 w-[58%] rounded-[5px]" />
          <div className="skeleton-block mt-2 h-[180px] rounded-[10px]" />
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="skeleton-block h-[120px] rounded-[10px]" />
            <div className="skeleton-block h-[120px] rounded-[10px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
