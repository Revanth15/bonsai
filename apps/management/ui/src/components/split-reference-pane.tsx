import { Suspense, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Maximize2, X } from "lucide-react";
import type {
  DocumentMetadata,
  FolderRecord,
  WorkspaceEntitlementsSummary,
  WorkspaceFeatureUsageSummary,
} from "../../../../../packages/contracts/src/index";
import { FilePreviewStage } from "@/components/file-preview-stage";
import { PreviewStage } from "@/components/preview-stage";
import {
  documentKeys,
  getDocument,
  mintDocumentViewerToken,
} from "@/lib/api";
import { getFileBadge } from "@/lib/folder-tree";
import { lazyWithRetry } from "@/lib/lazy-import";
import { cn } from "@/lib/utils";

const QuizPlayer = lazyWithRetry(() =>
  import("@/components/quiz/quiz-player").then((m) => ({
    default: m.QuizPlayer,
  })),
);
const DeckPlayer = lazyWithRetry(() =>
  import("@/components/deck/deck-player").then((m) => ({
    default: m.DeckPlayer,
  })),
);

interface SplitReferencePaneProps {
  documentId: string;
  initialDocument?: DocumentMetadata;
  allFolders?: FolderRecord[];
  entitlements?: WorkspaceEntitlementsSummary;
  featureUsage?: WorkspaceFeatureUsageSummary;
  canFetch?: boolean;
  disablePointerEvents?: boolean;
  onSwapSides: () => void;
  onFocusFull: (doc: DocumentMetadata) => void;
  onClose: () => void;
  onNavigateFolder?: (spaceId: string, folderId?: string) => void;
  onOpenUpgrade?: () => void;
}

export function SplitReferencePane({
  documentId,
  initialDocument,
  allFolders = [],
  entitlements,
  featureUsage,
  canFetch = true,
  disablePointerEvents = false,
  onSwapSides,
  onFocusFull,
  onClose,
  onNavigateFolder,
  onOpenUpgrade,
}: SplitReferencePaneProps) {
  const [attemptId, setAttemptId] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: documentKeys.detail(documentId),
    queryFn: ({ signal }) => getDocument(documentId, signal),
    enabled: canFetch && Boolean(documentId),
    initialData: initialDocument,
  });

  const doc = detailQuery.data ?? initialDocument ?? null;
  const isHtml = doc?.kind === "html";

  const viewerTokenQuery = useQuery({
    queryKey: ["viewer-token", documentId, doc?.version ?? 0],
    queryFn: ({ signal }) => mintDocumentViewerToken(documentId, {}, signal),
    enabled: canFetch && Boolean(doc && isHtml),
    staleTime: 10 * 60 * 1000,
  });

  const previewUrl = useMemo(() => {
    if (!doc || !isHtml) return null;
    if (viewerTokenQuery.data?.viewerUrl) {
      return viewerTokenQuery.data.viewerUrl;
    }
    if (doc.visibility === "unlisted") return doc.viewUrl;
    return null;
  }, [doc, isHtml, viewerTokenQuery.data?.viewerUrl]);

  const badge = doc ? getFileBadge(doc) : null;

  return (
    <div
      data-testid="split-reference-pane"
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background"
    >
      {/* Compact Arc-style Pane Header */}
      <div className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {badge ? (
            <span
              className={cn(
                "inline-flex shrink-0 items-center justify-center rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-tight",
                badge.className,
              )}
            >
              {badge.shortLabel}
            </span>
          ) : null}
          <span className="truncate text-[12.5px] font-medium text-foreground">
            {doc?.title ?? "Loading reference…"}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            data-testid="split-swap-btn"
            onClick={onSwapSides}
            title="Swap left & right panes"
            aria-label="Swap left and right panes"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {doc ? (
            <button
              type="button"
              data-testid="split-expand-btn"
              onClick={() => onFocusFull(doc)}
              title="Open full screen"
              aria-label="Open reference full screen"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            data-testid="split-close-btn"
            onClick={onClose}
            title="Close split view"
            aria-label="Close split view"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Pane Content */}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-hidden",
          disablePointerEvents && "pointer-events-none select-none",
        )}
      >
        {!doc ? (
          <div className="flex flex-1 items-center justify-center p-6 text-[13px] text-muted-foreground">
            {detailQuery.isError
              ? "Could not load split reference document."
              : "Loading reference…"}
          </div>
        ) : doc.kind === "quiz" ? (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center text-[13px] text-muted-foreground">
                Loading quiz…
              </div>
            }
          >
            <QuizPlayer
              key={doc.id}
              document={doc}
              entitlements={entitlements}
              featureUsage={featureUsage}
              attemptId={attemptId}
              onChangeAttemptId={setAttemptId}
              onOpenUpgrade={onOpenUpgrade}
            />
          </Suspense>
        ) : doc.kind === "deck" ? (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center text-[13px] text-muted-foreground">
                Loading flashcard deck…
              </div>
            }
          >
            <DeckPlayer key={doc.id} document={doc} />
          </Suspense>
        ) : doc.kind === "file" ? (
          <FilePreviewStage
            document={doc}
            allFolders={allFolders}
            previewZoom={100}
            reloadNonce={0}
            onNavigateFolder={(spaceId, folderId) =>
              onNavigateFolder?.(spaceId, folderId)
            }
          />
        ) : (
          <PreviewStage
            document={doc}
            previewUrl={previewUrl}
            stateKey="account"
            reloadNonce={0}
            zoom={100}
          />
        )}
      </div>
    </div>
  );
}
