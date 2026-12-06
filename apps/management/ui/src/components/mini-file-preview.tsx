import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, FileCode2, LayoutGrid } from "lucide-react";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { documentKeys, mintDocumentViewerToken } from "@/lib/api";
import { cn } from "@/lib/utils";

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

  const previewTokenQuery = useQuery({
    queryKey: documentKeys.previewToken(doc.id, doc.version),
    queryFn: ({ signal }) =>
      mintDocumentViewerToken(
        doc.id,
        { mode: "preview", canWriteState: false },
        signal,
      ),
    enabled,
    staleTime: 15 * 60 * 1000,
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

  const previewUrl = previewTokenQuery.data?.viewerUrl ?? null;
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
        <div className="flex items-center gap-1">
          <span className="inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-[3px] border border-border bg-surface-elevated text-muted-foreground">
            <FileCode2 className="h-2 w-2" aria-hidden="true" />
          </span>
          <span className="truncate text-[7.5px] font-medium tracking-[0.01em] text-muted-foreground uppercase">
            HTML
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
            "pointer-events-none block border-0 bg-white transition-opacity duration-300 select-none",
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
      <div className="flex min-w-0 items-center gap-1">
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-primary-border bg-primary-soft px-1.5 py-[1px] text-[7px] leading-[1.2] font-semibold text-primary-text">
          <BookOpen className="h-2 w-2" aria-hidden="true" />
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

export function MiniFilePreview({
  document: doc,
  enabled,
  className,
}: MiniFilePreviewProps) {
  return (
    <div className={cn("h-full w-full overflow-hidden", className)}>
      {doc.kind === "quiz" ? (
        <MiniQuizPreview document={doc} />
      ) : (
        <MiniHtmlPreview document={doc} enabled={enabled} />
      )}
    </div>
  );
}
