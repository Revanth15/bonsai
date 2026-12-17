import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Image as ImageIcon } from "kubai-icons-react";
import { LayoutGrid } from "kubai-icons-react/line";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { documentKeys, fetchDocumentBlob } from "@/lib/api";
import { getFileBadge, getFileCategory } from "@/lib/folder-tree";
import { cn, formatBytes } from "@/lib/utils";
import { useViewerToken } from "@/lib/viewer-token";

const VIRTUAL_VIEWPORT_WIDTH = 960;
const VIRTUAL_VIEWPORT_HEIGHT = 1120;
const DEFAULT_SHEET_WIDTH = 108;

interface MiniFilePreviewProps {
  document: DocumentMetadata;
  enabled: boolean;
  className?: string;
}

function MiniHtmlPreview({
  document: doc,
  enabled,
}: {
  document: DocumentMetadata;
  enabled: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(DEFAULT_SHEET_WIDTH);
  const frameKey = `${doc.id}:${doc.contentSha256}`;
  const [loadedFrameKey, setLoadedFrameKey] = useState<string | null>(null);

  const previewTokenQuery = useViewerToken({
    queryKey: documentKeys.previewToken(doc.id, doc.version),
    documentId: doc.id,
    enabled,
    mode: "preview",
    canWriteState: false,
    retry: 1,
  });

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const updateWidth = () => {
      const next = node.clientWidth;
      if (next > 0) {
        setContainerWidth((prev) => (prev === next ? prev : next));
      }
    };
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const badge = getFileBadge(doc);
  const previewUrl = previewTokenQuery.viewerUrl;
  const isLoaded = Boolean(previewUrl) && loadedFrameKey === frameKey;
  const scale = containerWidth / VIRTUAL_VIEWPORT_WIDTH;

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative h-full w-full overflow-hidden bg-surface select-none",
        !isLoaded && "mini-preview-loading",
      )}
    >
      {/* Subtle paper skeleton / title shimmer until the iframe finishes painting */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 z-10 flex flex-col gap-1.5 bg-surface p-2 text-left transition-opacity duration-300",
          isLoaded ? "opacity-0" : "opacity-100",
        )}
      >
        <div className="flex min-w-0 items-center justify-between gap-1">
          <span
            className={cn(
              "inline-flex shrink-0 items-center rounded-[4px] border px-2 py-0.5 font-mono text-[10.5px] leading-none font-semibold",
              badge.className,
            )}
          >
            {badge.label}
          </span>
        </div>

        <div className="line-clamp-2 text-[8.5px] leading-[1.22] font-semibold text-foreground/85">
          {doc.title}
        </div>

        {previewTokenQuery.isError ? (
          <div className="mt-1 flex flex-1 flex-col gap-1.5 rounded-[4px] border border-border bg-background/70 p-1.5">
            <div className="h-1.5 w-3/4 rounded-full bg-border" />
            <div className="h-1.5 w-1/2 rounded-full bg-border" />
            <div className="mt-auto h-5 w-full rounded-[3px] bg-surface-elevated" />
          </div>
        ) : (
          <div className="mt-0.5 flex flex-1 flex-col gap-1.5">
            <div className="skeleton-block h-2 w-4/5 rounded-[3px]" />
            <div className="skeleton-block h-1.5 w-3/5 rounded-[3px]" />
            <div className="skeleton-block mt-0.5 flex-1 rounded-[4px]" />
            <div className="grid grid-cols-2 gap-1">
              <div className="skeleton-block h-4 rounded-[3px]" />
              <div className="skeleton-block h-4 rounded-[3px]" />
            </div>
          </div>
        )}
      </div>

      {enabled && previewUrl ? (
        <iframe
          key={frameKey}
          src={previewUrl}
          title={doc.title}
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          tabIndex={-1}
          aria-hidden="true"
          loading="lazy"
          onLoad={() => setLoadedFrameKey(frameKey)}
          style={{
            width: `${VIRTUAL_VIEWPORT_WIDTH}px`,
            height: `${VIRTUAL_VIEWPORT_HEIGHT}px`,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
          className={cn(
            "pointer-events-none absolute top-0 left-0 block border-0 bg-white transition-opacity duration-300 select-none",
            isLoaded ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}
    </div>
  );
}

function MiniQuizPreview({ document: doc }: { document: DocumentMetadata }) {
  const questionLabel =
    typeof doc.questionCount === "number" && doc.questionCount > 0
      ? `${doc.questionCount} ${doc.questionCount === 1 ? "question" : "questions"}`
      : "Interactive quiz";

  return (
    <div
      aria-hidden="true"
      className="flex h-full w-full flex-col gap-1.5 overflow-hidden bg-background p-2 text-left select-none"
    >
      {/* QuizPlayer header pills */}
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="inline-flex shrink-0 items-center rounded-[4px] border border-primary-border bg-primary-soft px-2 py-0.5 text-[10.5px] leading-none font-semibold text-primary-text">
          Quiz
        </span>
        {doc.subject ? (
          <span className="truncate text-[7px] font-medium text-secondary">
            {doc.subject}
          </span>
        ) : null}
      </div>

      {/* Quiz Title */}
      <div className="line-clamp-2 text-[8.5px] leading-[1.2] font-semibold tracking-[-0.01em] text-foreground">
        {doc.title}
      </div>

      {/* Question count metadata */}
      <div className="flex items-center gap-1 text-[7px] text-muted-foreground tabular-nums">
        <LayoutGrid className="h-2 w-2 shrink-0" aria-hidden="true" />
        <span className="truncate">{questionLabel}</span>
      </div>

      {/* Mini Practice / Exam mode toggle strip */}
      <div className="grid grid-cols-2 gap-1">
        <div className="flex items-center justify-center rounded-[3px] border border-primary-border bg-primary-soft py-[2px] text-[6.5px] font-semibold text-primary-text">
          Practice
        </div>
        <div className="flex items-center justify-center rounded-[3px] border border-border bg-surface py-[2px] text-[6.5px] font-medium text-muted-foreground">
          Exam
        </div>
      </div>

      {/* Miniature Question Card + Option Rows */}
      <div className="mt-0.5 flex flex-1 flex-col justify-between gap-1 rounded-[5px] border border-border bg-surface p-1.5">
        <div className="flex items-center gap-1">
          <span className="inline-flex h-2.5 items-center rounded-[2px] bg-primary-soft px-1 font-mono text-[6px] font-semibold text-primary-text">
            Q1
          </span>
          <div className="h-1 flex-1 rounded-full bg-border-strong/70" />
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1 rounded-[3px] border border-border bg-background/70 px-1 py-[2.5px]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full border border-border-strong" />
            <span className="h-1 w-3/4 rounded-full bg-border-strong/60" />
          </div>
          <div className="flex items-center gap-1 rounded-[3px] border border-primary-border bg-primary-soft px-1 py-[2.5px]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span className="h-1 w-2/3 rounded-full bg-primary/50" />
          </div>
          <div className="flex items-center gap-1 rounded-[3px] border border-border bg-background/70 px-1 py-[2.5px]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full border border-border-strong" />
            <span className="h-1 w-1/2 rounded-full bg-border-strong/60" />
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniDeckPreview({ document: doc }: { document: DocumentMetadata }) {
  const count = doc.questionCount ?? 0;
  return (
    <div className="flex h-full w-full flex-col justify-between gap-1.5 bg-background p-2.5 text-left select-none">
      <div className="flex items-center justify-between gap-1">
        <span className="inline-flex items-center rounded-[4px] border border-violet-500/30 bg-violet-500/12 px-2 py-0.5 font-mono text-[10.5px] leading-none font-semibold tracking-wide text-violet-600 dark:text-violet-400">
          DECK
        </span>
        <span className="text-[7px] font-medium text-muted-foreground tabular-nums">
          {count} {count === 1 ? "card" : "cards"}
        </span>
      </div>
      <div className="relative flex flex-1 flex-col items-center justify-center rounded-[6px] border border-border bg-surface p-2 shadow-2xs">
        <div className="h-1.5 w-3/4 rounded-full bg-border-strong/70" />
        <div className="mt-1.5 h-1 w-1/2 rounded-full bg-border-strong/45" />
      </div>
      <div className="grid grid-cols-4 gap-0.5 text-center text-[5.5px] font-semibold">
        <span className="rounded-[2px] bg-rose-500/12 py-[1.5px] text-rose-600 dark:text-rose-400">
          Again
        </span>
        <span className="rounded-[2px] bg-amber-500/12 py-[1.5px] text-amber-600 dark:text-amber-400">
          Hard
        </span>
        <span className="rounded-[2px] bg-primary-soft py-[1.5px] text-primary-text">
          Good
        </span>
        <span className="rounded-[2px] bg-sky-500/12 py-[1.5px] text-sky-600 dark:text-sky-400">
          Easy
        </span>
      </div>
    </div>
  );
}

function MiniImagePreview({
  document: doc,
  enabled,
}: {
  document: DocumentMetadata;
  enabled: boolean;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const blobQuery = useQuery({
    queryKey: documentKeys.blob(doc.id, doc.version),
    queryFn: ({ signal }) => fetchDocumentBlob(doc.id, signal),
    enabled,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  useEffect(() => {
    const blob = blobQuery.data;
    if (!blob) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [blobQuery.data]);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-surface select-none">
      {objectUrl ? (
        <img
          src={objectUrl}
          alt={doc.title}
          loading="lazy"
          draggable={false}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-surface-elevated p-2 text-muted-foreground">
          <ImageIcon className="h-4 w-4 opacity-70" aria-hidden="true" />
          <span className="line-clamp-2 text-center text-[7.5px] font-medium text-foreground/80">
            {doc.title}
          </span>
        </div>
      )}
      <span className="pointer-events-none absolute right-2 bottom-2 rounded-[4px] bg-black/65 px-2 py-0.5 font-mono text-[10.5px] leading-none font-semibold text-white uppercase backdrop-blur-xs">
        IMG
      </span>
    </div>
  );
}

function MiniStudyFilePreview({
  document: doc,
  enabled,
}: {
  document: DocumentMetadata;
  enabled: boolean;
}) {
  const category = getFileCategory(doc);
  if (category === "image") {
    return <MiniImagePreview document={doc} enabled={enabled} />;
  }

  const badge = getFileBadge(doc);

  return (
    <div
      aria-hidden="true"
      className="flex h-full w-full flex-col gap-1.5 overflow-hidden bg-background p-2 text-left select-none"
    >
      <div className="flex min-w-0 items-center justify-between gap-1">
        <span
          className={cn(
            "inline-flex shrink-0 items-center rounded-[4px] border px-2 py-0.5 font-mono text-[10.5px] leading-none font-semibold",
            badge.className,
          )}
        >
          {badge.label}
        </span>
        <span className="truncate text-[6.5px] text-muted-foreground tabular-nums">
          {formatBytes(doc.sizeBytes)}
        </span>
      </div>

      <div className="line-clamp-2 text-[8.5px] leading-[1.22] font-semibold tracking-[-0.01em] text-foreground">
        {doc.title}
      </div>

      {doc.description ? (
        <p className="m-0 line-clamp-2 text-[7px] leading-[1.3] text-secondary">
          {doc.description}
        </p>
      ) : null}

      {/* Miniature ruled paper lines */}
      <div className="mt-auto flex flex-col gap-1 rounded-[4px] border border-border/80 bg-surface p-1.5">
        <div className="h-1 w-4/5 rounded-full bg-border-strong/75" />
        <div className="h-1 w-full rounded-full bg-border-strong/50" />
        <div className="h-1 w-3/4 rounded-full bg-border-strong/50" />
        <div className="mt-0.5 flex items-center justify-between">
          <div className="h-1 w-1/2 rounded-full bg-border-strong/40" />
          <span className="h-1.5 w-1.5 rounded-full bg-primary/70" />
        </div>
      </div>
    </div>
  );
}

export function MiniFilePreview({
  document: doc,
  enabled,
  className,
}: MiniFilePreviewProps) {
  const needsNetwork =
    doc.kind === "html" ||
    (doc.kind === "file" && getFileCategory(doc) === "image");
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(
    () => !needsNetwork || typeof IntersectionObserver === "undefined",
  );

  useEffect(() => {
    if (!needsNetwork || inView || !enabled) return;
    const node = containerRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [needsNetwork, inView, enabled]);

  const previewEnabled = enabled && inView;

  return (
    <div
      ref={containerRef}
      className={cn("h-full w-full overflow-hidden", className)}
    >
      {doc.kind === "quiz" ? (
        <MiniQuizPreview document={doc} />
      ) : doc.kind === "deck" ? (
        <MiniDeckPreview document={doc} />
      ) : doc.kind === "file" ? (
        <MiniStudyFilePreview document={doc} enabled={previewEnabled} />
      ) : (
        <MiniHtmlPreview document={doc} enabled={previewEnabled} />
      )}
    </div>
  );
}
