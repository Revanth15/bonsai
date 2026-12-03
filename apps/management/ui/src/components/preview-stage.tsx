import { useEffect, useRef, useState } from "react";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { BonsaiMark } from "@/components/ui/bonsai-mark";

const MIN_PREVIEW_LOADER_MS = 140;
const PREVIEW_LOAD_TIMEOUT_MS = 12000;

interface PreviewStageProps {
  document: DocumentMetadata;
  previewUrl?: string | null;
  stateKey?: string;
  reloadNonce: number;
  zoom?: number;
}

export function PreviewStage({
  document: doc,
  previewUrl,
  stateKey = "local",
  reloadNonce,
  zoom = 100,
}: PreviewStageProps) {
  const effectiveSrc = previewUrl === undefined ? doc.viewUrl : previewUrl;
  const loadKey = `${doc.id}:${doc.contentSha256}:${stateKey}:${reloadNonce}:${effectiveSrc ? "1" : "0"}`;
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const startedAtRef = useRef<number>(performance.now());
  const activeKeyRef = useRef<string>(loadKey);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const rafRef = useRef<number | undefined>(undefined);
  const raf2Ref = useRef<number | undefined>(undefined);

  if (activeKeyRef.current !== loadKey) {
    activeKeyRef.current = loadKey;
    startedAtRef.current = performance.now();
  }

  const state = readyKey === loadKey ? "ready" : "loading";

  useEffect(() => {
    const currentKey = loadKey;
    const clearAll = () => {
      if (revealTimerRef.current !== undefined) {
        clearTimeout(revealTimerRef.current);
        revealTimerRef.current = undefined;
      }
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
    fallbackTimerRef.current = setTimeout(() => {
      if (activeKeyRef.current === currentKey) {
        setReadyKey(currentKey);
      }
    }, PREVIEW_LOAD_TIMEOUT_MS);

    return clearAll;
  }, [loadKey]);

  const handleIframeLoad = () => {
    const currentKey = loadKey;
    if (activeKeyRef.current !== currentKey) return;
    if (fallbackTimerRef.current !== undefined) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = undefined;
    }
    if (revealTimerRef.current !== undefined) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = undefined;
    }

    const reducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const elapsed = performance.now() - startedAtRef.current;
    const remaining = reducedMotion
      ? 0
      : Math.max(0, MIN_PREVIEW_LOADER_MS - elapsed);

    const finish = () => {
      if (activeKeyRef.current !== currentKey) return;
      rafRef.current = requestAnimationFrame(() => {
        if (activeKeyRef.current !== currentKey) return;
        raf2Ref.current = requestAnimationFrame(() => {
          if (activeKeyRef.current !== currentKey) return;
          setReadyKey(currentKey);
        });
      });
    };

    if (remaining > 0) {
      revealTimerRef.current = setTimeout(finish, remaining);
    } else {
      finish();
    }
  };

  const scale = zoom / 100;
  const iframeStyle =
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
      {effectiveSrc ? (
        <iframe
          key={loadKey}
          id="preview"
          title="HTML document preview"
          src={effectiveSrc}
          sandbox="allow-scripts allow-same-origin allow-downloads allow-modals"
          referrerPolicy="no-referrer"
          style={iframeStyle}
          onLoad={handleIframeLoad}
        />
      ) : null}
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
