import {
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  Download,
  Folder,
  FolderInput,
  FolderPlus,
  Grid2x2,
  Home,
  List,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  UploadCloud,
} from "lucide-react";
import type {
  DocumentKind,
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import { MiniFilePreview } from "@/components/mini-file-preview";
import { SpaceIcon } from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import { documentKeys, listDocuments } from "@/lib/api";
import {
  buildFolderTreeIndex,
  extractDroppedFiles,
  getFileBadge,
  type DroppedFileEntry,
} from "@/lib/folder-tree";
import { cn, formatBytes, formatDate } from "@/lib/utils";

const STARTER_SUBFOLDERS = [
  { name: "Past Year Papers", icon: "📝" },
  { name: "Grading Rubrics", icon: "📋" },
  { name: "Lecture Notes", icon: "📚" },
  { name: "Sample Solutions", icon: "✨" },
] as const;

const DRIVE_DOC_DRAG_MIME = "application/x-bonsai-doc-id";
const DRIVE_FOLDER_DRAG_MIME = "application/x-bonsai-folder-id";

interface SpaceDriveViewProps {
  space: FolderRecord;
  currentFolderId: string;
  allFolders: FolderRecord[];
  canFetch: boolean;
  isUploading: boolean;
  onGoHome: () => void;
  onNavigateFolder: (spaceId: string, folderId?: string) => void;
  onSelectDocument: (doc: DocumentMetadata) => void;
  onPrefetchDocument?: (doc: DocumentMetadata) => void;
  onCreateSubfolder: (parentId: string) => void;
  onQuickCreateSubfolder: (
    parentId: string,
    name: string,
    icon: string | null,
  ) => void;
  onRenameFolder: (folder: FolderRecord) => void;
  onDeleteFolder: (folder: FolderRecord) => void;
  onMoveDocumentToFolder: (
    doc: DocumentMetadata,
    targetFolderId: string | null,
  ) => void;
  onMoveFolderToParent: (
    folder: FolderRecord,
    targetParentId: string | null,
  ) => void;
  onOpenMoveDocumentDialog: (doc: DocumentMetadata) => void;
  onDeleteDocument: (doc: DocumentMetadata) => void;
  onUploadEntries: (
    entries: DroppedFileEntry[],
    targetFolderId: string,
  ) => void;
  onTriggerUploadToFolder: (targetFolderId: string) => void;
}

export const SpaceDriveView = memo(function SpaceDriveView({
  space,
  currentFolderId,
  allFolders,
  canFetch,
  isUploading,
  onGoHome,
  onNavigateFolder,
  onSelectDocument,
  onPrefetchDocument,
  onCreateSubfolder,
  onQuickCreateSubfolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveDocumentToFolder,
  onMoveFolderToParent,
  onOpenMoveDocumentDialog,
  onDeleteDocument,
  onUploadEntries,
  onTriggerUploadToFolder,
}: SpaceDriveViewProps) {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [kindFilter, setKindFilter] = useState<"all" | DocumentKind>("all");
  const [isCanvasDropActive, setIsCanvasDropActive] = useState(false);
  const [dropTargetFolderId, setDropTargetFolderId] = useState<string | null>(
    null,
  );
  const canvasDragDepthRef = useRef(0);

  const tree = useMemo(() => buildFolderTreeIndex(allFolders), [allFolders]);
  const currentFolder = tree.byId.get(currentFolderId) ?? space;
  const breadcrumbs = useMemo(
    () => tree.getPath(currentFolder.id),
    [tree, currentFolder.id],
  );
  const directSubfolders = useMemo(
    () => tree.childrenByParent.get(currentFolder.id) ?? [],
    [tree, currentFolder.id],
  );

  // Direct documents in the current folder (auto-refreshed periodically from R2/D1).
  const directDocsQuery = useInfiniteQuery({
    queryKey: documentKeys.list("", currentFolder.id, false),
    queryFn: ({ pageParam, signal }) =>
      listDocuments("", pageParam, signal, currentFolder.id, {
        includeSubfolders: false,
        limit: 50,
      }),
    enabled: canFetch && !currentFolder.id.startsWith("__optimistic_space_:"),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  // Only fetch recursive subtree docs when subfolders exist (for subfolder file counts).
  const subtreeDocsQuery = useInfiniteQuery({
    queryKey: documentKeys.list("", currentFolder.id, true),
    queryFn: ({ pageParam, signal }) =>
      listDocuments("", pageParam, signal, currentFolder.id, {
        includeSubfolders: true,
        limit: 100,
      }),
    enabled:
      canFetch &&
      !currentFolder.id.startsWith("__optimistic_space_:") &&
      directSubfolders.length > 0,
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const directDocs = useMemo(
    () => directDocsQuery.data?.pages.flatMap((p) => p.documents) ?? [],
    [directDocsQuery.data],
  );

  const subtreeDocs = useMemo(
    () => subtreeDocsQuery.data?.pages.flatMap((p) => p.documents) ?? [],
    [subtreeDocsQuery.data],
  );

  const docById = useMemo(
    () => new Map(subtreeDocs.map((d) => [d.id, d])),
    [subtreeDocs],
  );

  const subfolderDocCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const sub of directSubfolders) {
      const subIds = tree.getSubtreeIds(sub.id);
      let count = 0;
      for (const doc of subtreeDocs) {
        if (doc.folderId && subIds.has(doc.folderId)) count++;
      }
      counts.set(sub.id, count);
    }
    return counts;
  }, [directSubfolders, subtreeDocs, tree]);

  const filteredDocs = useMemo(() => {
    if (kindFilter === "all") return directDocs;
    return directDocs.filter((d) => d.kind === kindFilter);
  }, [directDocs, kindFilter]);

  const handleRefresh = useCallback(() => {
    void directDocsQuery.refetch();
    void subtreeDocsQuery.refetch();
  }, [directDocsQuery, subtreeDocsQuery]);

  const hasOsFiles = (dt: DataTransfer): boolean =>
    Array.from(dt.types ?? []).includes("Files");

  const handleCanvasDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasOsFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    canvasDragDepthRef.current += 1;
    setIsCanvasDropActive(true);
  };

  const handleCanvasDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasOsFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    if (!isCanvasDropActive) setIsCanvasDropActive(true);
  };

  const handleCanvasDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!hasOsFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    canvasDragDepthRef.current = Math.max(0, canvasDragDepthRef.current - 1);
    if (canvasDragDepthRef.current === 0) {
      setIsCanvasDropActive(false);
    }
  };

  const handleCanvasDrop = async (event: DragEvent<HTMLDivElement>) => {
    if (!hasOsFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    canvasDragDepthRef.current = 0;
    setIsCanvasDropActive(false);
    setDropTargetFolderId(null);

    const entries = await extractDroppedFiles(event.dataTransfer);
    if (entries.length > 0) {
      onUploadEntries(entries, currentFolder.id);
    }
  };

  const handleTargetDragOver = (
    event: DragEvent<HTMLElement>,
    targetId: string,
  ) => {
    const types = Array.from(event.dataTransfer.types ?? []);
    if (
      !types.includes("Files") &&
      !types.includes(DRIVE_DOC_DRAG_MIME) &&
      !types.includes(DRIVE_FOLDER_DRAG_MIME)
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = types.includes("Files") ? "copy" : "move";
    if (dropTargetFolderId !== targetId) {
      setDropTargetFolderId(targetId);
    }
  };

  const handleTargetDrop = async (
    event: DragEvent<HTMLElement>,
    targetId: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    canvasDragDepthRef.current = 0;
    setIsCanvasDropActive(false);
    setDropTargetFolderId(null);

    if (hasOsFiles(event.dataTransfer)) {
      const entries = await extractDroppedFiles(event.dataTransfer);
      if (entries.length > 0) {
        onUploadEntries(entries, targetId);
      }
      return;
    }

    const draggedDocId = event.dataTransfer.getData(DRIVE_DOC_DRAG_MIME);
    if (draggedDocId) {
      const doc =
        docById.get(draggedDocId) ??
        directDocs.find((d) => d.id === draggedDocId);
      if (doc && doc.folderId !== targetId) {
        onMoveDocumentToFolder(doc, targetId);
      }
      return;
    }

    const draggedFolderId = event.dataTransfer.getData(DRIVE_FOLDER_DRAG_MIME);
    if (draggedFolderId && draggedFolderId !== targetId) {
      const folder = tree.byId.get(draggedFolderId);
      if (
        folder &&
        folder.parentId !== targetId &&
        !tree.isDescendant(targetId, folder.id)
      ) {
        onMoveFolderToParent(folder, targetId);
      }
    }
  };

  const isLoading = directDocsQuery.isPending && directDocs.length === 0;
  const isRootOfSpace = currentFolder.id === space.id;
  const showStarterChips = isRootOfSpace && directSubfolders.length === 0;

  return (
    <div
      data-testid="space-drive-view"
      data-folder-id={currentFolder.id}
      onDragEnter={handleCanvasDragEnter}
      onDragOver={handleCanvasDragOver}
      onDragLeave={handleCanvasDragLeave}
      onDrop={(event) => void handleCanvasDrop(event)}
      className="library-scroll relative flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-6 sm:px-8 sm:py-8 lg:px-10"
    >
      {/* Inline OS Drop Overlay */}
      {isCanvasDropActive ? (
        <div
          data-testid="drive-drop-overlay"
          className="pointer-events-none absolute inset-2 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/85 backdrop-blur-sm"
        >
          <div className="flex flex-col items-center px-6 py-8 text-center">
            <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-primary-border bg-primary-soft text-primary-text">
              <UploadCloud className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="m-0 text-[15px] font-semibold text-foreground">
              Drop files or folders into {currentFolder.name}
            </p>
            <p className="mt-1 mb-0 text-[12px] text-secondary">
              Folder structure is preserved automatically
            </p>
          </div>
        </div>
      ) : null}

      <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6 pb-8">
        {/* Breadcrumb + Header Bar */}
        <header className="flex flex-col gap-3 border-b border-border/70 pb-4">
          {/* Breadcrumbs */}
          <nav
            aria-label="Folder breadcrumbs"
            data-testid="drive-breadcrumbs"
            className="flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground"
          >
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-1 text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Spaces</span>
            </button>
            <ChevronRight
              className="h-3.5 w-3.5 shrink-0 opacity-50"
              aria-hidden="true"
            />

            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              const isDropOver = dropTargetFolderId === crumb.id;
              return (
                <span key={crumb.id} className="inline-flex items-center gap-1">
                  {index > 0 ? (
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 opacity-50"
                      aria-hidden="true"
                    />
                  ) : null}
                  <button
                    type="button"
                    disabled={isLast}
                    onClick={() =>
                      onNavigateFolder(
                        space.id,
                        crumb.id === space.id ? undefined : crumb.id,
                      )
                    }
                    onDragOver={(event) =>
                      !isLast && handleTargetDragOver(event, crumb.id)
                    }
                    onDragLeave={() =>
                      setDropTargetFolderId((prev) =>
                        prev === crumb.id ? null : prev,
                      )
                    }
                    onDrop={(event) =>
                      !isLast && void handleTargetDrop(event, crumb.id)
                    }
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] transition-colors",
                      isDropOver
                        ? "border-primary bg-primary-soft text-primary-text"
                        : isLast
                          ? "cursor-default border-transparent bg-transparent font-semibold text-foreground"
                          : "cursor-pointer border-transparent bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    <SpaceIcon
                      icon={crumb.icon}
                      className="h-3.5 w-3.5 shrink-0"
                      emojiClassName="text-[12px] leading-none"
                      showFallbackFolder={index > 0}
                    />
                    <span className="max-w-[180px] truncate">{crumb.name}</span>
                  </button>
                </span>
              );
            })}
          </nav>

          {/* Title + Primary Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary-border bg-primary-soft text-primary-text">
                <SpaceIcon
                  icon={currentFolder.icon}
                  className="h-5 w-5"
                  emojiClassName="text-[18px] leading-none"
                  showFallbackFolder
                />
              </div>
              <div className="min-w-0">
                <h1 className="m-0 truncate text-[17px] font-semibold tracking-[-0.02em] text-foreground">
                  {currentFolder.name}
                </h1>
                <p className="m-0 mt-0.5 text-[12px] text-secondary tabular-nums">
                  {directSubfolders.length}{" "}
                  {directSubfolders.length === 1 ? "folder" : "folders"} ·{" "}
                  {directDocs.length}{" "}
                  {directDocs.length === 1 ? "file" : "files"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="default"
                data-testid="drive-new-folder-btn"
                onClick={() => onCreateSubfolder(currentFolder.id)}
                className="text-xs"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Folder</span>
              </Button>

              <Button
                type="button"
                variant="primary"
                data-testid="drive-upload-btn"
                disabled={isUploading}
                onClick={() => onTriggerUploadToFolder(currentFolder.id)}
                className="text-xs"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isUploading ? "Uploading…" : "Upload"}</span>
              </Button>
            </div>
          </div>

          {/* Filter & View Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div
              role="group"
              aria-label="Filter files by type"
              className="flex flex-wrap items-center gap-1"
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "file", label: "Files" },
                  { id: "quiz", label: "Quizzes" },
                  { id: "html", label: "HTML" },
                ] as const
              ).map((tab) => {
                const active = kindFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setKindFilter(tab.id)}
                    className={cn(
                      "cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                      active
                        ? "border-primary-border bg-primary-soft text-primary-text"
                        : "border-transparent bg-surface text-secondary hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Refresh files"
                title="Refresh files"
                onClick={handleRefresh}
                className="text-muted-foreground hover:text-foreground"
              >
                <RefreshCw
                  className={cn(
                    "h-3.5 w-3.5",
                    directDocsQuery.isRefetching && "animate-spin",
                  )}
                  aria-hidden="true"
                />
              </Button>
              <div className="inline-flex items-center rounded-md border border-border bg-surface p-0.5">
                <button
                  type="button"
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border-0 transition-colors",
                    viewMode === "grid"
                      ? "bg-surface-elevated text-foreground shadow-xs"
                      : "bg-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Grid2x2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border-0 transition-colors",
                    viewMode === "list"
                      ? "bg-surface-elevated text-foreground shadow-xs"
                      : "bg-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Subfolders Section */}
        {directSubfolders.length > 0 ? (
          <section aria-label="Subfolders">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="m-0 text-[11px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
                Folders ({directSubfolders.length})
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {directSubfolders.map((sub) => {
                const subChildFolders =
                  tree.childrenByParent.get(sub.id)?.length ?? 0;
                const subDocCount = subfolderDocCounts.get(sub.id) ?? 0;
                const isDropOver = dropTargetFolderId === sub.id;

                return (
                  <div
                    key={sub.id}
                    data-testid={`drive-subfolder-${sub.id}`}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(
                        DRIVE_FOLDER_DRAG_MIME,
                        sub.id,
                      );
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(event) => handleTargetDragOver(event, sub.id)}
                    onDragLeave={() =>
                      setDropTargetFolderId((prev) =>
                        prev === sub.id ? null : prev,
                      )
                    }
                    onDrop={(event) => void handleTargetDrop(event, sub.id)}
                    className={cn(
                      "group/sub relative flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-all",
                      isDropOver
                        ? "border-primary bg-primary-soft/80 ring-2 ring-primary/35"
                        : "border-border bg-surface hover:border-border-hover hover:bg-surface-elevated",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onNavigateFolder(space.id, sub.id)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left"
                    >
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated text-primary-text">
                        <SpaceIcon
                          icon={sub.icon}
                          className="h-4 w-4"
                          emojiClassName="text-[16px] leading-none"
                          showFallbackFolder
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-foreground">
                          {sub.name}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground tabular-nums">
                          {subChildFolders > 0
                            ? `${subChildFolders} ${subChildFolders === 1 ? "folder" : "folders"} · `
                            : ""}
                          {subDocCount} {subDocCount === 1 ? "file" : "files"}
                        </span>
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/sub:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        aria-label={`Rename ${sub.name}`}
                        title="Rename folder"
                        onClick={(event) => {
                          event.stopPropagation();
                          onRenameFolder(sub);
                        }}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${sub.name}`}
                        title="Delete folder"
                        onClick={(event) => {
                          event.stopPropagation();
                          onDeleteFolder(sub);
                        }}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-destructive-bg hover:text-destructive"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : showStarterChips ? (
          <section
            aria-label="Quick starter folders"
            className="rounded-xl border border-dashed border-border-strong bg-surface/60 px-4 py-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[12px] text-secondary">
                <Folder
                  className="h-3.5 w-3.5 text-primary-text"
                  aria-hidden="true"
                />
                <span>Organize {space.name} with starter folders:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {STARTER_SUBFOLDERS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      onQuickCreateSubfolder(
                        currentFolder.id,
                        preset.name,
                        preset.icon,
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:border-primary-border hover:bg-primary-soft hover:text-primary-text"
                  >
                    <span aria-hidden="true">{preset.icon}</span>
                    <span>+ {preset.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* Files Section */}
        <section aria-label="Files">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="m-0 text-[11px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
              Files ({filteredDocs.length}
              {directDocsQuery.hasNextPage ? "+" : ""})
            </h2>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3"
                >
                  <div className="skeleton-block h-[126px] w-full rounded-lg" />
                  <div className="skeleton-block h-3.5 w-3/4 rounded" />
                  <div className="skeleton-block h-2.5 w-1/2 rounded" />
                </div>
              ))}
            </div>
          ) : filteredDocs.length === 0 ? (
            <div
              data-testid="drive-empty-dropzone"
              className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border-strong bg-surface/40 px-6 py-10 text-center transition-colors hover:border-primary-border/70"
            >
              <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border-strong bg-surface-elevated text-secondary">
                <UploadCloud className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="m-0 text-[14px] font-medium text-foreground">
                {kindFilter === "all"
                  ? `Drop study materials into ${currentFolder.name}`
                  : `No matching ${kindFilter === "file" ? "study files" : kindFilter === "quiz" ? "quizzes" : "HTML guides"} in this folder`}
              </p>
              <p className="mt-1 mb-4 max-w-md text-[12.5px] leading-[1.55] text-secondary">
                Drag &amp; drop rubrics, past year papers (PDF, DOCX, PPTX,
                Markdown, Images), HTML guides, or entire folders.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  disabled={isUploading}
                  onClick={() => onTriggerUploadToFolder(currentFolder.id)}
                  className="text-xs"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Browse files</span>
                </Button>
                <Button
                  type="button"
                  variant="default"
                  onClick={() => onCreateSubfolder(currentFolder.id)}
                  className="text-xs"
                >
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New subfolder</span>
                </Button>
              </div>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {filteredDocs.map((doc) => {
                const badge = getFileBadge(doc);
                return (
                  <article
                    key={doc.id}
                    data-testid={`drive-file-card-${doc.id}`}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(DRIVE_DOC_DRAG_MIME, doc.id);
                      event.dataTransfer.setData("text/plain", doc.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    className="group/file relative flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-all hover:border-border-hover hover:bg-surface-elevated hover:shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDocument(doc)}
                      onMouseEnter={() => onPrefetchDocument?.(doc)}
                      onFocus={() => onPrefetchDocument?.(doc)}
                      className="flex flex-1 cursor-pointer flex-col border-0 bg-transparent p-0 text-left"
                    >
                      <div className="relative h-[138px] w-full overflow-hidden border-b border-border/70 bg-background">
                        <MiniFilePreview document={doc} enabled={canFetch} />
                        <span
                          className={cn(
                            "pointer-events-none absolute top-2 left-2 rounded-md border px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold backdrop-blur-xs",
                            badge.className,
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col gap-1 p-3">
                        <h3 className="m-0 line-clamp-2 text-[13px] leading-[1.35] font-medium text-foreground">
                          {doc.title}
                        </h3>
                        {doc.description ? (
                          <p className="m-0 line-clamp-1 text-[11.5px] text-secondary">
                            {doc.description}
                          </p>
                        ) : null}
                        <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-[11px] text-muted-foreground tabular-nums">
                          <span>
                            {doc.kind === "quiz" && doc.questionCount !== null
                              ? `${doc.questionCount} Qs`
                              : formatBytes(doc.sizeBytes)}{" "}
                            · {formatDate(doc.updatedAt)}
                          </span>
                        </div>
                      </div>
                    </button>

                    {/* Hover Quick Actions */}
                    <div className="absolute top-2 right-2 flex items-center gap-0.5 rounded-lg border border-border/80 bg-surface-elevated/95 p-0.5 opacity-0 shadow-xs backdrop-blur-xs transition-opacity group-hover/file:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        aria-label={`Move ${doc.title}`}
                        title="Move to folder"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenMoveDocumentDialog(doc);
                        }}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                      >
                        <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <a
                        href={doc.downloadUrl}
                        download={doc.filename}
                        aria-label={`Download ${doc.title}`}
                        title="Download file"
                        onClick={(event) => event.stopPropagation()}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-secondary no-underline transition-colors hover:bg-surface-hover hover:text-foreground"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        aria-label={`Delete ${doc.title}`}
                        title="Delete file"
                        onClick={(event) => {
                          event.stopPropagation();
                          onDeleteDocument(doc);
                        }}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-destructive-bg hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="divide-y divide-border/70">
                {filteredDocs.map((doc) => {
                  const badge = getFileBadge(doc);
                  return (
                    <div
                      key={doc.id}
                      data-testid={`drive-file-row-${doc.id}`}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData(DRIVE_DOC_DRAG_MIME, doc.id);
                        event.dataTransfer.setData("text/plain", doc.id);
                        event.dataTransfer.effectAllowed = "move";
                      }}
                      className="group/row flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface-elevated"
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

                      <span className="hidden w-16 shrink-0 text-right text-[11.5px] text-muted-foreground tabular-nums sm:inline">
                        {formatBytes(doc.sizeBytes)}
                      </span>
                      <span className="hidden w-24 shrink-0 text-right text-[11.5px] text-muted-foreground tabular-nums md:inline">
                        {formatDate(doc.updatedAt)}
                      </span>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Move ${doc.title}`}
                          title="Move to folder"
                          onClick={() => onOpenMoveDocumentDialog(doc)}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                        >
                          <FolderInput
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                        <a
                          href={doc.downloadUrl}
                          download={doc.filename}
                          aria-label={`Download ${doc.title}`}
                          title="Download file"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground no-underline transition-colors hover:bg-surface-hover hover:text-foreground"
                        >
                          <Download
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </a>
                        <button
                          type="button"
                          aria-label={`Delete ${doc.title}`}
                          title="Delete file"
                          onClick={() => onDeleteDocument(doc)}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-destructive-bg hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {directDocsQuery.hasNextPage ? (
            <div className="mt-4 flex justify-center">
              <Button
                type="button"
                variant="default"
                disabled={directDocsQuery.isFetchingNextPage}
                onClick={() => void directDocsQuery.fetchNextPage()}
                className="text-xs"
              >
                {directDocsQuery.isFetchingNextPage
                  ? "Loading more…"
                  : "Load more files"}
              </Button>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
});
