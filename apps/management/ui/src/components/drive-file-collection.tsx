import { memo } from "react";
import { Download, FolderInput, Trash } from "kubai-icons-react/line";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { HashtagList } from "@/components/hashtag";
import { MiniFilePreview } from "@/components/mini-file-preview";
import { setDragPreview } from "@/lib/drag-preview";
import { getFileBadge } from "@/lib/folder-tree";
import { cn, formatBytes, formatDate } from "@/lib/utils";

export const DRIVE_DOC_DRAG_MIME = "application/x-bonsai-doc-id";

export interface DriveFileCollectionProps {
  documents: ReadonlyArray<DocumentMetadata>;
  viewMode: "grid" | "list";
  canFetch: boolean;
  isLoading?: boolean;
  draggable?: boolean;
  cardTestIdPrefix?: string;
  rowTestIdPrefix?: string;
  activeTags?: string[];
  onTagClick?: (tag: string) => void;
  onSelectDocument: (doc: DocumentMetadata) => void;
  onPrefetchDocument?: (doc: DocumentMetadata) => void;
  onOpenMoveDocumentDialog?: (doc: DocumentMetadata) => void;
  onDeleteDocument?: (doc: DocumentMetadata) => void;
}

export const DriveFileCollection = memo(function DriveFileCollection({
  documents,
  viewMode,
  canFetch,
  isLoading = false,
  draggable = false,
  cardTestIdPrefix = "drive-file-card",
  rowTestIdPrefix = "drive-file-row",
  activeTags,
  onTagClick,
  onSelectDocument,
  onPrefetchDocument,
  onOpenMoveDocumentDialog,
  onDeleteDocument,
}: DriveFileCollectionProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="flex flex-col rounded-[20px] border border-border bg-surface p-2"
          >
            <div className="skeleton-block h-[184px] w-full rounded-xl" />
            <div className="px-1 pt-2.5 pb-1">
              <div className="skeleton-block h-3.5 w-3/4 rounded" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (viewMode === "grid") {
    return (
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {documents.map((doc) => {
          const badge = getFileBadge(doc);
          return (
            <article
              key={doc.id}
              data-testid={`${cardTestIdPrefix}-${doc.id}`}
              draggable={draggable || undefined}
              onDragStart={
                draggable
                  ? (event) => {
                      event.dataTransfer.setData(DRIVE_DOC_DRAG_MIME, doc.id);
                      event.dataTransfer.setData("text/plain", doc.id);
                      event.dataTransfer.effectAllowed = "move";
                      setDragPreview(event, {
                        title: doc.title,
                        badgeLabel: badge.label,
                        badgeClassName: badge.className,
                      });
                    }
                  : undefined
              }
              className="group/file relative isolate flex flex-col overflow-hidden rounded-[20px] border border-border bg-surface p-2 transition-all select-none hover:border-border-hover hover:bg-surface-elevated hover:shadow-sm"
            >
              <button
                type="button"
                onClick={() => onSelectDocument(doc)}
                onMouseEnter={() => onPrefetchDocument?.(doc)}
                onFocus={() => onPrefetchDocument?.(doc)}
                className="flex w-full min-w-0 flex-1 cursor-pointer flex-col border-0 bg-transparent p-0 text-left"
              >
                <div className="relative h-[184px] w-full overflow-hidden rounded-xl border border-border/60 bg-background">
                  <MiniFilePreview document={doc} enabled={canFetch} />
                </div>

                <div className="w-full min-w-0 px-1 pt-2.5 pb-1">
                  <h3
                    title={doc.title}
                    className="m-0 truncate text-[13px] leading-[1.35] font-medium text-foreground"
                  >
                    {doc.title}
                  </h3>
                </div>
              </button>

              {/* Hover Quick Actions */}
              <div className="absolute top-3.5 right-3.5 flex items-center gap-0.5 rounded-md border border-border/80 bg-surface-elevated/95 p-0.5 opacity-0 shadow-xs backdrop-blur-xs transition-opacity group-hover/file:opacity-100 focus-within:opacity-100">
                {onOpenMoveDocumentDialog ? (
                  <button
                    type="button"
                    aria-label={`Move ${doc.title}`}
                    title="Move to folder"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenMoveDocumentDialog(doc);
                    }}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
                <a
                  href={doc.downloadUrl}
                  download={doc.filename}
                  draggable={false}
                  aria-label={`Download ${doc.title}`}
                  title="Download file"
                  onClick={(event) => event.stopPropagation()}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-secondary no-underline transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                {onDeleteDocument ? (
                  <button
                    type="button"
                    aria-label={`Delete ${doc.title}`}
                    title="Delete file"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDeleteDocument(doc);
                    }}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent text-secondary transition-colors hover:bg-destructive-bg hover:text-destructive"
                  >
                    <Trash
                      className="h-3.5 w-3.5"
                      trigger="parent"
                      aria-hidden="true"
                    />
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="divide-y divide-border/70">
        {documents.map((doc) => {
          const badge = getFileBadge(doc);
          return (
            <div
              key={doc.id}
              data-testid={`${rowTestIdPrefix}-${doc.id}`}
              draggable={draggable || undefined}
              onDragStart={
                draggable
                  ? (event) => {
                      event.dataTransfer.setData(DRIVE_DOC_DRAG_MIME, doc.id);
                      event.dataTransfer.setData("text/plain", doc.id);
                      event.dataTransfer.effectAllowed = "move";
                      setDragPreview(event, {
                        title: doc.title,
                        badgeLabel: badge.shortLabel,
                        badgeClassName: badge.className,
                      });
                    }
                  : undefined
              }
              className="group/row flex items-center gap-3 px-3.5 py-2.5 transition-colors select-none hover:bg-surface-elevated"
            >
              <button
                type="button"
                onClick={() => onSelectDocument(doc)}
                onMouseEnter={() => onPrefetchDocument?.(doc)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left"
              >
                <span
                  className={cn(
                    "inline-flex w-11 shrink-0 items-center justify-center rounded-md border py-1 font-mono text-[10px] leading-none font-semibold",
                    badge.className,
                  )}
                >
                  {badge.shortLabel}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-foreground">
                    {doc.title}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                    {doc.description || doc.filename}
                  </span>
                </span>
              </button>

              {doc.tags.length > 0 ? (
                <HashtagList
                  tags={doc.tags}
                  activeTags={activeTags}
                  onTagClick={onTagClick}
                  maxVisible={3}
                  size="xs"
                  className="hidden shrink-0 lg:flex"
                />
              ) : null}

              <span className="hidden w-16 shrink-0 text-right text-[11.5px] text-muted-foreground tabular-nums sm:inline">
                {formatBytes(doc.sizeBytes)}
              </span>
              <span className="hidden w-24 shrink-0 text-right text-[11.5px] text-muted-foreground tabular-nums md:inline">
                {formatDate(doc.updatedAt)}
              </span>

              <div className="flex shrink-0 items-center gap-0.5">
                {onOpenMoveDocumentDialog ? (
                  <button
                    type="button"
                    aria-label={`Move ${doc.title}`}
                    title="Move to folder"
                    onClick={() => onOpenMoveDocumentDialog(doc)}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
                <a
                  href={doc.downloadUrl}
                  download={doc.filename}
                  draggable={false}
                  aria-label={`Download ${doc.title}`}
                  title="Download file"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground no-underline transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                {onDeleteDocument ? (
                  <button
                    type="button"
                    aria-label={`Delete ${doc.title}`}
                    title="Delete file"
                    onClick={() => onDeleteDocument(doc)}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-destructive-bg hover:text-destructive"
                  >
                    <Trash
                      className="h-3.5 w-3.5"
                      trigger="parent"
                      aria-hidden="true"
                    />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
