import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { BarChart3, X } from "lucide-react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Sync,
  Trash,
} from "kubai-icons-react/line";
import type {
  DocumentList,
  DocumentMetadata,
  FolderRecord,
  SessionResponse,
} from "../../../../../packages/contracts/src/index";
import { AccountMenu } from "@/components/account-menu";
import { SpaceIcon } from "@/components/space-icon";
import { SpaceSwitcher } from "@/components/space-switcher";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button } from "@/components/ui/button";
import { SidebarIcon } from "@/components/ui/sidebar-icon";
import { useDismissable } from "@/hooks/use-dismissable";
import type { Theme } from "@/hooks/use-theme";
import { documentKeys, listDocuments } from "@/lib/api";
import { setDragPreview } from "@/lib/drag-preview";
import {
  buildFolderTreeIndex,
  extractDroppedFiles,
  getFileBadge,
  type DroppedFileEntry,
  type FolderTreeIndex,
} from "@/lib/folder-tree";
import {
  SETTINGS_NAV_GROUPS,
  type SettingsSectionId,
  type SidebarContextMode,
} from "@/lib/sidebar-config";
import { cn, formatBytes, formatDate } from "@/lib/utils";

interface DocumentSidebarProps {
  mode: SidebarContextMode;
  collapsed: boolean;
  isMobile: boolean;
  animate: boolean;
  canFetch: boolean;
  documents: DocumentMetadata[];
  spaces: FolderRecord[];
  allFolders?: FolderRecord[];
  activeSpaceId: string | null;
  activeDriveFolderId?: string | null;
  selectedId?: string;
  insightsOpen?: boolean;
  settingsSection?: SettingsSectionId;
  search: string;
  debouncedSearch: string;
  onSearchChange: (value: string) => void;
  isRefreshing: boolean;
  isUploading: boolean;
  session: SessionResponse | null;
  theme: Theme;
  onRefresh: () => void;
  onSelect: (doc: DocumentMetadata) => void;
  onPrefetch?: (doc: DocumentMetadata) => void;
  onOpenInsights: () => void;
  onOpenCommandMenu: () => void;
  onToggleSidebar: () => void;
  onUpload: () => void;
  onToggleTheme: () => void;
  onGoHome: () => void;
  onOpenPlanBilling: () => void;
  onOpenAccountSettings: (section: SettingsSectionId) => void;
  onSelectSettingsSection: (section: SettingsSectionId) => void;
  onExitSettings: () => void;
  onSelectSpace: (spaceId: string | null) => void;
  onOpenDrive?: (spaceId: string, folderId?: string) => void;
  onPrefetchSpace?: (spaceId: string | null) => void;
  onCreateSpace: () => void;
  onCreateSubfolder?: (parentId: string) => void;
  onRenameSpace: (space: FolderRecord) => void;
  onDeleteSpace: (space: FolderRecord) => void;
  onDeleteSubfolder?: (folder: FolderRecord) => void;
  onMoveDocumentToSpace: (
    doc: DocumentMetadata,
    targetSpaceId: string | null,
  ) => void;
  onOpenMoveDocumentDialog: (doc: DocumentMetadata) => void;
  onUploadEntriesToFolder?: (
    entries: DroppedFileEntry[],
    targetFolderId: string | null,
  ) => void;
  splitPair?: {
    left: DocumentMetadata;
    right: DocumentMetadata;
  } | null;
  onFocusSplitPair?: () => void;
  onCloseSplitSide?: (side: "left" | "right") => void;
  onReplaceSplitSide?: (side: "left" | "right", docId: string) => void;
  onSplitDocuments?: (leftDocId: string, rightDocId: string) => void;
  onDocDragStateChange?: (docId: string | null) => void;
  onSignOut: () => void;
}

interface SidebarContentProps extends Omit<
  DocumentSidebarProps,
  "collapsed" | "isMobile" | "animate"
> {
  variant: "docked" | "peek";
  activeIds: boolean;
  isVisible: boolean;
  onAccountMenuOpenChange?: (open: boolean) => void;
}

function SettingsSidebarContent({
  variant,
  activeIds,
  isVisible,
  settingsSection,
  session,
  theme,
  onToggleSidebar,
  onToggleTheme,
  onOpenPlanBilling,
  onOpenAccountSettings,
  onSelectSettingsSection,
  onExitSettings,
  onSignOut,
  onAccountMenuOpenChange,
}: Pick<
  SidebarContentProps,
  | "variant"
  | "activeIds"
  | "isVisible"
  | "settingsSection"
  | "session"
  | "theme"
  | "onToggleSidebar"
  | "onToggleTheme"
  | "onOpenPlanBilling"
  | "onOpenAccountSettings"
  | "onSelectSettingsSection"
  | "onExitSettings"
  | "onSignOut"
  | "onAccountMenuOpenChange"
>) {
  const [filter, setFilter] = useState("");
  const isDocked = variant === "docked";

  const filteredGroups = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return SETTINGS_NAV_GROUPS;
    return SETTINGS_NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.label.toLowerCase().includes(query)) return true;
        if (item.description.toLowerCase().includes(query)) return true;
        return item.keywords?.some((kw) => kw.toLowerCase().includes(query));
      }),
    })).filter((group) => group.items.length > 0);
  }, [filter]);

  return (
    <>
      <div className="flex h-[50px] shrink-0 items-center gap-1.5 border-b border-border px-2.5">
        <Button
          id={activeIds ? "toggle-sidebar" : undefined}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={isDocked ? "Collapse sidebar" : "Dock sidebar"}
          aria-expanded={isDocked ? true : undefined}
          aria-controls="library"
          title={isDocked ? "Collapse sidebar (⌘B)" : "Dock sidebar (⌘B)"}
          onClick={onToggleSidebar}
          className="shrink-0"
        >
          <SidebarIcon open={isDocked} className="h-4 w-4" aria-hidden="true" />
        </Button>

        <button
          id={activeIds ? "settings-back-btn" : undefined}
          type="button"
          onClick={onExitSettings}
          className="flex cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2 py-1.5 text-[13px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Back</span>
        </button>
      </div>

      <div className="shrink-0 border-b border-border px-2.5 py-2.5">
        <label className="flex min-w-0 items-center gap-[7px] rounded-md border border-border-strong bg-background px-2.5 py-[6px] text-muted-foreground focus-within:border-border-focus">
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <input
            id={activeIds ? "settings-search" : undefined}
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Find settings..."
            aria-label="Find settings"
            className="w-full min-w-0 border-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <nav
          aria-label="Settings sections"
          className="library-scroll min-h-0 flex-1 overflow-y-auto p-2 pb-[68px]"
        >
          {filteredGroups.length === 0 ? (
            <p className="m-0 px-3 py-8 text-center text-[12px] text-muted-foreground">
              No matching settings.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {filteredGroups.map((group) => (
                <div key={group.id} className="flex flex-col gap-0.5">
                  {group.label ? (
                    <div className="px-2.5 pt-1 pb-1 text-[10.5px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
                      {group.label}
                    </div>
                  ) : null}
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = settingsSection === item.id;
                    return (
                      <button
                        key={item.id}
                        id={activeIds ? `settings-nav-${item.id}` : undefined}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        onClick={() => onSelectSettingsSection(item.id)}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-2.5 rounded-[7px] border px-2.5 py-2 text-left text-[13px] font-medium transition-colors",
                          active
                            ? "border-border-strong bg-surface-active text-foreground"
                            : "border-transparent bg-transparent text-secondary hover:bg-surface-elevated hover:text-foreground",
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0",
                            active
                              ? "text-foreground"
                              : "text-muted-foreground",
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </nav>

        <AccountMenu
          activeIdPrefix={activeIds}
          isVisible={isVisible}
          session={session}
          theme={theme}
          onToggleTheme={onToggleTheme}
          onOpenPlanBilling={onOpenPlanBilling}
          onOpenAccountSettings={onOpenAccountSettings}
          onSignOut={onSignOut}
          onOpenChange={onAccountMenuOpenChange}
        />
      </div>
    </>
  );
}

function getPaneOffsetLeft(track: HTMLDivElement, index: number): number {
  const child = track.children[index] as HTMLElement | undefined;
  if (child) return child.offsetLeft;
  return index * track.clientWidth;
}

// Exact cubic-bezier(0.16, 1, 0.3, 1) ease-out curve for crisp Arc-style snap.
function createCubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDerivX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  return (x: number): number => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-6) break;
      const d = sampleDerivX(t);
      if (Math.abs(d) < 1e-6) break;
      t = Math.max(0, Math.min(1, t - err / d));
    }
    return sampleY(t);
  };
}

const snapEaseOut = createCubicBezier(0.16, 1, 0.3, 1);

interface SpacePaneProps {
  space: FolderRecord | null;
  folderTree: FolderTreeIndex;
  activeDriveFolderId?: string | null;
  canFetch: boolean;
  shouldFetch: boolean;
  search: string;
  debouncedSearch: string;
  activeIds: boolean;
  isActiveSpace: boolean;
  selectedId?: string;
  insightsOpen?: boolean;
  spaceById: Map<string, FolderRecord>;
  onSelect: (doc: DocumentMetadata) => void;
  onPrefetch?: (doc: DocumentMetadata) => void;
  onSelectSpace: (spaceId: string | null) => void;
  onOpenDrive?: (spaceId: string, folderId?: string) => void;
  onCreateSubfolder?: (parentId: string) => void;
  onRenameSpace: (space: FolderRecord) => void;
  onDeleteSpace: (space: FolderRecord) => void;
  onDeleteSubfolder?: (folder: FolderRecord) => void;
  onMoveDocumentToFolder: (
    doc: DocumentMetadata,
    targetFolderId: string | null,
  ) => void;
  onOpenMoveDocumentDialog: (doc: DocumentMetadata) => void;
  onUploadEntriesToFolder?: (
    entries: DroppedFileEntry[],
    targetFolderId: string | null,
  ) => void;
  onDragStartDoc: (doc: DocumentMetadata) => void;
  onDragEndDoc: () => void;
  getDraggedDoc: () => DocumentMetadata | null;
  onSplitDocuments?: (leftDocId: string, rightDocId: string) => void;
}

const SpacePane = memo(function SpacePane({
  space,
  folderTree,
  activeDriveFolderId,
  canFetch,
  shouldFetch,
  search,
  debouncedSearch,
  activeIds,
  isActiveSpace,
  selectedId,
  insightsOpen,
  spaceById,
  onSelect,
  onPrefetch,
  onSelectSpace,
  onOpenDrive,
  onCreateSubfolder,
  onRenameSpace,
  onDeleteSpace,
  onDeleteSubfolder,
  onMoveDocumentToFolder,
  onOpenMoveDocumentDialog,
  onUploadEntriesToFolder,
  onDragStartDoc,
  onDragEndDoc,
  getDraggedDoc,
  onSplitDocuments,
}: SpacePaneProps) {
  const queryClient = useQueryClient();
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const spaceId = space?.id ?? null;
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [dropFolderId, setDropFolderId] = useState<string | null>(null);
  const [dropSplitTarget, setDropSplitTarget] = useState<{
    docId: string;
    side: "left" | "right";
  } | null>(null);
  const [paneFileDropOver, setPaneFileDropOver] = useState(false);

  const isTempSpace = Boolean(spaceId?.startsWith("__optimistic_space_:"));
  const listQuery = useInfiniteQuery({
    queryKey: documentKeys.list(debouncedSearch, spaceId, Boolean(spaceId)),
    queryFn: ({ pageParam, signal }) =>
      listDocuments(debouncedSearch, pageParam, signal, spaceId, {
        includeSubfolders: Boolean(spaceId),
      }),
    enabled: canFetch && shouldFetch && !isTempSpace,
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval: isActiveSpace && !isTempSpace ? 30_000 : false,
    refetchIntervalInBackground: false,
  });

  // Project matching documents from the cached "All Documents" list so adjacent
  // spaces render their real contents immediately as you swipe with zero flash.
  const cachedAllData =
    spaceId !== null && !listQuery.data
      ? queryClient.getQueryData<InfiniteData<DocumentList>>(
          documentKeys.list(debouncedSearch, null),
        )
      : undefined;

  const fallbackFromAll = useMemo(() => {
    if (!cachedAllData || spaceId === null) return null;
    const allDocs = cachedAllData.pages.flatMap((page) => page.documents);
    const subtreeIds = folderTree.getSubtreeIds(spaceId);
    const matching = allDocs.filter((doc) =>
      doc.folderId ? subtreeIds.has(doc.folderId) : false,
    );
    const allComplete =
      !cachedAllData.pages[cachedAllData.pages.length - 1]?.nextCursor;
    if (matching.length > 0 || allComplete) {
      return matching;
    }
    return null;
  }, [cachedAllData, spaceId, folderTree]);

  const documents = useMemo(() => {
    if (listQuery.data) {
      return listQuery.data.pages.flatMap((page) => page.documents);
    }
    return fallbackFromAll ?? [];
  }, [listQuery.data, fallbackFromAll]);

  const directSubfolders = useMemo(
    () => (spaceId ? (folderTree.childrenByParent.get(spaceId) ?? []) : []),
    [folderTree, spaceId],
  );

  const docsByFolderId = useMemo(() => {
    const map = new Map<string | null, DocumentMetadata[]>();
    for (const doc of documents) {
      const list = map.get(doc.folderId) ?? [];
      list.push(doc);
      map.set(doc.folderId, list);
    }
    return map;
  }, [documents]);

  // When inside a Space with no active search, show subfolders as a tree and
  // root-level files below; during search or in "All Documents", show flat list.
  const showHierarchy = Boolean(spaceId) && !debouncedSearch.trim();
  const visibleRootDocuments = useMemo(() => {
    if (!showHierarchy || directSubfolders.length === 0) return documents;
    return docsByFolderId.get(spaceId) ?? [];
  }, [showHierarchy, directSubfolders.length, documents, docsByFolderId, spaceId]);

  const toggleExpandFolder = useCallback((folderId: string) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  }, []);

  // Auto-expand ancestor folders in the sidebar when navigating to a nested folder or document.
  useEffect(() => {
    if (!spaceId) return;
    let targetFolderId: string | null = null;
    if (
      activeDriveFolderId &&
      activeDriveFolderId !== spaceId &&
      folderTree.isDescendant(activeDriveFolderId, spaceId)
    ) {
      targetFolderId = activeDriveFolderId;
    } else if (selectedId) {
      const selectedDoc = documents.find((d) => d.id === selectedId);
      if (
        selectedDoc?.folderId &&
        selectedDoc.folderId !== spaceId &&
        folderTree.isDescendant(selectedDoc.folderId, spaceId)
      ) {
        targetFolderId = selectedDoc.folderId;
      }
    }
    if (!targetFolderId) return;
    const ancestors = folderTree
      .getPath(targetFolderId)
      .filter((f) => f.id !== spaceId);
    if (ancestors.length === 0) return;
    setExpandedFolderIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const anc of ancestors) {
        if (!next.has(anc.id)) {
          next.add(anc.id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [spaceId, activeDriveFolderId, selectedId, documents, folderTree]);

  const handleFolderRowDragOver = (
    event: DragEvent<HTMLElement>,
    folderId: string,
  ) => {
    const types = Array.from(event.dataTransfer.types ?? []);
    if (
      !types.includes("Files") &&
      !types.includes("application/x-bonsai-doc-id")
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = types.includes("Files") ? "copy" : "move";
    setDropFolderId(folderId);
  };

  const handleFolderRowDrop = async (
    event: DragEvent<HTMLElement>,
    folderId: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDropFolderId(null);
    setPaneFileDropOver(false);

    if (Array.from(event.dataTransfer.types ?? []).includes("Files")) {
      const entries = await extractDroppedFiles(event.dataTransfer);
      if (entries.length > 0) {
        onUploadEntriesToFolder?.(entries, folderId);
      }
      return;
    }

    const docId = event.dataTransfer.getData("application/x-bonsai-doc-id");
    if (docId) {
      const dragged =
        getDraggedDoc()?.id === docId
          ? getDraggedDoc()
          : documents.find((d) => d.id === docId);
      if (dragged && dragged.folderId !== folderId) {
        onMoveDocumentToFolder(dragged, folderId);
      }
    }
  };

  const handlePaneDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!onUploadEntriesToFolder) return;
    if (!Array.from(event.dataTransfer.types ?? []).includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    if (!paneFileDropOver) setPaneFileDropOver(true);
  };

  const handlePaneDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!scrollRef.current?.contains(event.relatedTarget as Node | null)) {
      setPaneFileDropOver(false);
    }
  };

  const handlePaneDrop = async (event: DragEvent<HTMLDivElement>) => {
    if (!onUploadEntriesToFolder) return;
    if (!Array.from(event.dataTransfer.types ?? []).includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    setPaneFileDropOver(false);
    setDropFolderId(null);
    const entries = await extractDroppedFiles(event.dataTransfer);
    if (entries.length > 0) {
      onUploadEntriesToFolder(entries, spaceId);
    }
  };

  const renderDocRow = (item: DocumentMetadata, indentPx = 0) => {
    const active = item.id === selectedId && !insightsOpen;
    const isQuiz = item.kind === "quiz";
    const badge = getFileBadge(item);
    const itemFolder = item.folderId ? folderTree.byId.get(item.folderId) : undefined;
    const itemSpace =
      !space && item.folderId
        ? spaceById.get(folderTree.getRootSpaceId(item.folderId) ?? item.folderId)
        : undefined;
    const subPathLabel =
      space && !showHierarchy && itemFolder && itemFolder.id !== space.id
        ? itemFolder.name
        : null;

    const isSplitDropTarget = dropSplitTarget?.docId === item.id;
    const splitDropSide = isSplitDropTarget ? dropSplitTarget.side : null;
    const draggedDoc = isSplitDropTarget ? getDraggedDoc() : null;
    const draggedBadge = draggedDoc ? getFileBadge(draggedDoc) : null;

    return (
      <div
        key={item.id}
        data-testid={`sidebar-doc-${item.id}`}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData("application/x-bonsai-doc-id", item.id);
          event.dataTransfer.setData("text/plain", item.id);
          event.dataTransfer.effectAllowed = "move";
          setDragPreview(event, {
            title: item.title,
            badgeLabel: badge.shortLabel,
            badgeClassName: badge.className,
          });
          onDragStartDoc(item);
        }}
        onDragEnd={() => {
          setDropSplitTarget(null);
          onDragEndDoc();
        }}
        onDragOver={(event) => {
          const types = Array.from(event.dataTransfer?.types ?? []);
          if (!types.includes("application/x-bonsai-doc-id")) return;
          const dragged = getDraggedDoc();
          if (dragged && dragged.id === item.id) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "move";
          const rect = event.currentTarget.getBoundingClientRect();
          const side: "left" | "right" =
            event.clientX < rect.left + rect.width / 2 ? "left" : "right";
          setDropSplitTarget((prev) =>
            prev?.docId === item.id && prev.side === side
              ? prev
              : { docId: item.id, side },
          );
        }}
        onDragLeave={(event) => {
          if (
            event.relatedTarget &&
            event.currentTarget.contains(event.relatedTarget as Node)
          ) {
            return;
          }
          setDropSplitTarget((prev) => (prev?.docId === item.id ? null : prev));
        }}
        onDrop={(event) => {
          const types = Array.from(event.dataTransfer?.types ?? []);
          if (!types.includes("application/x-bonsai-doc-id")) return;
          const droppedId = event.dataTransfer.getData(
            "application/x-bonsai-doc-id",
          );
          const rect = event.currentTarget.getBoundingClientRect();
          const side: "left" | "right" =
            event.clientX < rect.left + rect.width / 2 ? "left" : "right";
          setDropSplitTarget(null);
          if (!droppedId || droppedId === item.id) return;
          event.preventDefault();
          event.stopPropagation();
          if (side === "left") {
            onSplitDocuments?.(droppedId, item.id);
          } else {
            onSplitDocuments?.(item.id, droppedId);
          }
        }}
        style={indentPx > 0 ? { paddingLeft: `${indentPx}px` } : undefined}
        className="group/doc relative"
      >
        {isSplitDropTarget ? (
          <div
            data-testid={`sidebar-doc-split-preview-${item.id}`}
            className="flex items-center gap-1 rounded-[9px] border border-border-strong bg-surface-elevated/95 p-1 shadow-xs transition-all duration-150"
          >
            {(() => {
              const targetHalf = (
                <div
                  key="target"
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[6px] bg-surface-active/80 px-2 py-2 transition-all duration-150"
                >
                  <span
                    className={cn(
                      "shrink-0 rounded-[4px] border px-1 py-0.5 font-mono text-[9px] leading-none font-semibold",
                      active
                        ? "border-primary-border bg-primary-soft text-primary-text"
                        : badge.className,
                    )}
                  >
                    {badge.shortLabel}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
                    {item.title}
                  </span>
                </div>
              );

              const incomingHalf = (
                <div
                  key="incoming"
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[6px] border border-primary/70 bg-primary-soft/85 px-2 py-2 shadow-xs ring-1 ring-primary/30 transition-all duration-150"
                >
                  {draggedBadge ? (
                    <span
                      className={cn(
                        "shrink-0 rounded-[4px] border px-1 py-0.5 font-mono text-[9px] leading-none font-semibold",
                        draggedBadge.className,
                      )}
                    >
                      {draggedBadge.shortLabel}
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-primary-text">
                    {draggedDoc?.title ?? "Split view"}
                  </span>
                </div>
              );

              return splitDropSide === "left"
                ? [incomingHalf, targetHalf]
                : [targetHalf, incomingHalf];
            })()}
          </div>
        ) : (
          <button
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(item)}
            onMouseEnter={() => onPrefetch?.(item)}
            onFocus={() => onPrefetch?.(item)}
            className={cn(
              "block w-full cursor-pointer rounded-[7px] border px-2.5 py-[8px] pr-8 text-left whitespace-normal transition-colors",
              active
                ? "border-border-strong bg-surface-active"
                : "border-transparent bg-transparent hover:bg-surface-elevated",
            )}
          >
            <span className="flex items-center gap-[9px] text-[12.5px] leading-[1.35] font-medium [overflow-wrap:anywhere] text-foreground">
              <span
                className={cn(
                  "shrink-0 rounded-[4px] border px-1 py-1 font-mono text-[9.5px] leading-none font-semibold",
                  active
                    ? "border-primary-border bg-primary-soft text-primary-text"
                    : badge.className,
                )}
              >
                {badge.shortLabel}
              </span>
              <span>{item.title}</span>
            </span>
            <div className="mt-1 ml-[34px] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-muted-foreground">
              <span>
                {isQuiz && item.questionCount !== null
                  ? `${item.questionCount} Qs`
                  : formatBytes(item.sizeBytes)}{" "}
                · {formatDate(item.updatedAt)}
              </span>
              {itemSpace ? (
                <span className="inline-flex max-w-[110px] items-center gap-0.5 truncate rounded bg-surface-hover/80 px-1.5 py-0.25 text-[10px] font-medium text-secondary">
                  <SpaceIcon
                    icon={itemSpace.icon}
                    className="h-2.5 w-2.5 shrink-0 opacity-75"
                    emojiClassName="text-[10px] leading-none"
                    showFallbackFolder
                  />
                  <span className="truncate">{itemSpace.name}</span>
                </span>
              ) : subPathLabel ? (
                <span className="inline-flex max-w-[110px] items-center gap-0.5 truncate rounded bg-surface-hover/80 px-1.5 py-0.25 text-[10px] font-medium text-secondary">
                  <span className="truncate">{subPathLabel}</span>
                </span>
              ) : null}
            </div>
          </button>
        )}

        {!isSplitDropTarget ? (
          <button
            type="button"
            aria-label="Move to folder"
            title={`Move ${item.title} to a folder`}
            onClick={(event) => {
              event.stopPropagation();
              onOpenMoveDocumentDialog(item);
            }}
            className="absolute top-2 right-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground opacity-0 transition-opacity group-hover/doc:opacity-100 hover:bg-surface-hover hover:text-foreground focus:opacity-100"
          >
            <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    );
  };

  const renderSubfolderTree = (parentId: string, depth: number) => {
    const children = folderTree.childrenByParent.get(parentId) ?? [];
    if (children.length === 0) return null;

    return children.map((folder) => {
      const isExpanded = expandedFolderIds.has(folder.id);
      const nestedFolders = folderTree.childrenByParent.get(folder.id) ?? [];
      const directDocs = docsByFolderId.get(folder.id) ?? [];
      const subtreeIds = folderTree.getSubtreeIds(folder.id);
      let totalInSubtree = 0;
      for (const id of subtreeIds) {
        totalInSubtree += docsByFolderId.get(id)?.length ?? 0;
      }
      const isDropOver = dropFolderId === folder.id;
      const isCurrentDrive = activeDriveFolderId === folder.id;
      const indentPx = depth * 12;

      return (
        <div key={folder.id} className="flex flex-col gap-0.5">
          <div
            data-testid={`sidebar-folder-${folder.id}`}
            onDragOver={(event) => handleFolderRowDragOver(event, folder.id)}
            onDragLeave={() =>
              setDropFolderId((prev) => (prev === folder.id ? null : prev))
            }
            onDrop={(event) => void handleFolderRowDrop(event, folder.id)}
            style={{ paddingLeft: `${indentPx}px` }}
            className="group/sfolder relative flex items-center"
          >
            <button
              type="button"
              aria-label={
                isExpanded
                  ? `Collapse ${folder.name}`
                  : `Expand ${folder.name}`
              }
              onClick={() => toggleExpandFolder(folder.id)}
              className="inline-flex h-6 w-5 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:text-foreground"
            >
              {isExpanded ? (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              )}
            </button>

            <div
              className={cn(
                "flex min-w-0 flex-1 items-center rounded-[7px] border transition-colors",
                isDropOver
                  ? "border-primary bg-primary-soft text-primary-text"
                  : isCurrentDrive
                    ? "border-border-strong bg-surface-active text-foreground"
                    : "border-transparent bg-transparent text-secondary group-hover/sfolder:bg-surface-elevated group-hover/sfolder:text-foreground",
              )}
            >
              <button
                type="button"
                data-kubai-trigger
                onClick={() => {
                  if (spaceId && onOpenDrive) {
                    onOpenDrive(spaceId, folder.id);
                  } else {
                    toggleExpandFolder(folder.id);
                  }
                }}
                className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 border-0 bg-transparent px-2 py-1.5 text-left text-[12.5px] font-medium text-inherit"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <SpaceIcon
                    icon={folder.icon}
                    className="h-3.5 w-3.5 shrink-0 text-primary-text/85"
                    emojiClassName="text-[12px] leading-none"
                    showFallbackFolder
                  />
                  <span className="truncate">{folder.name}</span>
                </span>
                {totalInSubtree > 0 ? (
                  <span
                    data-testid={`sidebar-folder-count-${folder.id}`}
                    className="shrink-0 text-[10px] text-muted-foreground tabular-nums"
                  >
                    {totalInSubtree}
                  </span>
                ) : null}
              </button>

              <div className="flex w-0 shrink-0 items-center gap-0.5 overflow-hidden opacity-0 transition-opacity group-hover/sfolder:w-auto group-hover/sfolder:pr-1 group-hover/sfolder:opacity-100 group-focus-within/sfolder:w-auto group-focus-within/sfolder:pr-1 group-focus-within/sfolder:opacity-100">
                {onCreateSubfolder ? (
                  <button
                    type="button"
                    aria-label={`New subfolder in ${folder.name}`}
                    title="New subfolder"
                    onClick={(event) => {
                      event.stopPropagation();
                      onCreateSubfolder(folder.id);
                    }}
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label={`Edit ${folder.name}`}
                  title="Rename folder"
                  onClick={(event) => {
                    event.stopPropagation();
                    onRenameSpace(folder);
                  }}
                  className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                >
                  <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
                {onDeleteSubfolder ? (
                  <button
                    type="button"
                    aria-label={`Delete ${folder.name}`}
                    title="Delete folder"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDeleteSubfolder(folder);
                    }}
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-destructive-bg hover:text-destructive"
                  >
                    <Trash className="h-2.5 w-2.5" trigger="parent" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {isExpanded ? (
            <div className="flex flex-col gap-0.5">
              {nestedFolders.length > 0
                ? renderSubfolderTree(folder.id, depth + 1)
                : null}
              {directDocs.map((doc) => renderDocRow(doc, (depth + 1) * 14))}
              {nestedFolders.length === 0 && directDocs.length === 0 ? (
                <div
                  style={{ paddingLeft: `${(depth + 1) * 14 + 10}px` }}
                  className="py-1 text-[11px] text-muted-foreground/80 italic"
                >
                  Empty folder
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      );
    });
  };

  const hasNextPage = Boolean(listQuery.hasNextPage);
  const isFetchingNextPage = listQuery.isFetchingNextPage;
  const { fetchNextPage } = listQuery;
  const isLoadingDocuments =
    canFetch &&
    !listQuery.data &&
    !listQuery.isError &&
    fallbackFromAll === null;

  useEffect(() => {
    if (!isActiveSpace || !hasNextPage || isFetchingNextPage) return;
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchNextPage();
        }
      },
      { root, rootMargin: "160px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isActiveSpace, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const bindActiveIds = activeIds && isActiveSpace;
  const countLabel = documents.length
    ? `${documents.length}${hasNextPage ? "+" : ""}`
    : "";

  return (
    <div
      id={bindActiveIds ? "library-scroll" : undefined}
      ref={scrollRef}
      data-space-id={spaceId ?? "__all__"}
      aria-hidden={!isActiveSpace}
      inert={!isActiveSpace}
      onDragOver={handlePaneDragOver}
      onDragLeave={handlePaneDragLeave}
      onDrop={(event) => void handlePaneDrop(event)}
      className={cn(
        "space-carousel-pane library-scroll px-2 pt-0.5 pb-[108px] transition-colors",
        paneFileDropOver && "bg-primary-soft/35 ring-1 ring-inset ring-primary/50",
      )}
    >
      <div className="group/space-hdr flex items-center justify-between gap-1.5 px-2 pt-0.5 pb-1.5">
        {space && onOpenDrive ? (
          <button
            type="button"
            data-kubai-trigger
            title={`Open ${space.name} Drive`}
            onClick={() => onOpenDrive(space.id)}
            className="flex min-w-0 cursor-pointer items-center gap-1.5 rounded border-0 bg-transparent p-0 text-left transition-colors hover:text-foreground"
          >
            <span className="inline-flex shrink-0 items-center justify-center text-primary-text">
              <SpaceIcon
                icon={space.icon}
                className="h-3 w-3"
                emojiClassName="text-[12px] leading-none"
                showFallbackFolder
              />
            </span>
            <span
              data-testid={bindActiveIds ? "active-space-name" : undefined}
              className="truncate text-[10.5px] font-semibold tracking-[0.7px] text-muted-foreground uppercase hover:text-foreground"
            >
              {space.name}
            </span>
          </button>
        ) : (
          <span className="flex min-w-0 items-center gap-1.5">
            {space ? (
              <span className="inline-flex shrink-0 items-center justify-center text-primary-text">
                <SpaceIcon
                  icon={space.icon}
                  className="h-3 w-3"
                  emojiClassName="text-[12px] leading-none"
                  showFallbackFolder
                />
              </span>
            ) : null}
            <span
              data-testid={bindActiveIds ? "active-space-name" : undefined}
              className="truncate text-[10.5px] font-semibold tracking-[0.7px] text-muted-foreground uppercase"
            >
              {space ? space.name : "Documents"}
            </span>
          </span>
        )}

        <div className="flex shrink-0 items-center gap-1">
          {space ? (
            <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover/space-hdr:opacity-100 focus-within:opacity-100">
              {onOpenDrive ? (
                <button
                  type="button"
                  aria-label={`Open ${space.name} Drive`}
                  title="Open Drive view"
                  onClick={() => onOpenDrive(space.id)}
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <FolderOpen className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
              ) : null}
              {onCreateSubfolder ? (
                <button
                  type="button"
                  aria-label={`New folder in ${space.name}`}
                  title="New subfolder"
                  onClick={() => onCreateSubfolder(space.id)}
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <FolderPlus className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                aria-label={`Edit ${space.name}`}
                title="Edit Space name & icon"
                onClick={() => onRenameSpace(space)}
                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Delete ${space.name}`}
                title="Delete Space"
                onClick={() => onDeleteSpace(space)}
                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground transition-colors hover:bg-destructive-bg hover:text-destructive"
              >
                <Trash className="h-2.5 w-2.5" trigger="parent" aria-hidden="true" />
              </button>
            </div>
          ) : null}
          <span
            id={bindActiveIds ? "count" : undefined}
            className="text-[10.5px] font-medium text-muted-foreground tabular-nums"
          >
            {countLabel}
          </span>
        </div>
      </div>

      {showHierarchy && directSubfolders.length > 0 && spaceId ? (
        <div className="mb-1.5 flex flex-col gap-0.5 border-b border-border/60 pb-1.5">
          {renderSubfolderTree(spaceId, 0)}
        </div>
      ) : null}

      <div
        id={bindActiveIds ? "documents" : undefined}
        className="flex flex-col gap-0.5"
      >
        {isLoadingDocuments ? (
          <div
            aria-busy="true"
            aria-label="Loading documents"
            className="flex flex-col gap-1.5 px-1 py-1"
          >
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="flex flex-col gap-1.5 rounded-[7px] border border-transparent px-2 py-2"
              >
                <div className="flex items-center gap-2">
                  <div className="skeleton-block h-5 w-6 shrink-0 rounded-[4px]" />
                  <div
                    className="skeleton-block h-3.5 rounded-md"
                    style={{ width: `${62 + ((index * 17) % 28)}%` }}
                  />
                </div>
                <div className="skeleton-block ml-8 h-2.5 w-24 rounded-md" />
              </div>
            ))}
          </div>
        ) : visibleRootDocuments.length === 0 &&
          (!showHierarchy || directSubfolders.length === 0) ? (
          <div className="px-3 py-8 text-center">
            <p className="m-0 text-[12.5px] leading-[1.6] text-muted-foreground">
              {search
                ? space
                  ? `No matching files in ${space.name}.`
                  : "No matching documents."
                : space
                  ? `No files in ${space.name} yet. Drop rubrics, past papers, or HTML here, or create a subfolder.`
                  : "Your Study Drive is ready. Upload or drag & drop PDFs, rubrics, HTML, or quizzes to get started."}
            </p>
            {space && search ? (
              <button
                type="button"
                onClick={() => onSelectSpace(null)}
                className="mt-2 cursor-pointer border-0 bg-transparent text-[12px] font-medium text-primary-text hover:underline"
              >
                Search all spaces
              </button>
            ) : null}
          </div>
        ) : (
          visibleRootDocuments.map((item) => renderDocRow(item))
        )}
      </div>

      <Button
        id={bindActiveIds ? "more" : undefined}
        type="button"
        hidden={!hasNextPage}
        disabled={isFetchingNextPage}
        onClick={() => void fetchNextPage()}
        className="mt-2 w-full text-[11.5px]! text-secondary!"
      >
        {isFetchingNextPage ? "Loading…" : "Load more"}
      </Button>
      <div
        id={bindActiveIds ? "sentinel" : undefined}
        ref={sentinelRef}
        className="h-px w-full"
      />
    </div>
  );
});

function SidebarContent({
  mode,
  variant,
  activeIds,
  isVisible,
  canFetch,
  documents,
  spaces,
  allFolders,
  activeSpaceId,
  activeDriveFolderId,
  selectedId,
  insightsOpen,
  settingsSection,
  search,
  debouncedSearch,
  onSearchChange,
  isRefreshing,
  isUploading,
  session,
  theme,
  onRefresh,
  onSelect,
  onPrefetch,
  onOpenInsights,
  onOpenCommandMenu,
  onToggleSidebar,
  onUpload,
  onToggleTheme,
  onGoHome,
  onOpenPlanBilling,
  onOpenAccountSettings,
  onSelectSettingsSection,
  onExitSettings,
  onSelectSpace,
  onOpenDrive,
  onPrefetchSpace,
  onCreateSpace,
  onCreateSubfolder,
  onRenameSpace,
  onDeleteSpace,
  onDeleteSubfolder,
  onMoveDocumentToSpace,
  onOpenMoveDocumentDialog,
  onUploadEntriesToFolder,
  splitPair,
  onFocusSplitPair,
  onCloseSplitSide,
  onReplaceSplitSide,
  onSplitDocuments,
  onDocDragStateChange,
  onSignOut,
  onAccountMenuOpenChange,
}: SidebarContentProps) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const draggedDocRef = useRef<DocumentMetadata | null>(null);
  const [splitPillDragOver, setSplitPillDragOver] = useState<
    "left" | "right" | null
  >(null);
  const isDocked = variant === "docked";

  const folderTree = useMemo(
    () => buildFolderTreeIndex(allFolders ?? spaces),
    [allFolders, spaces],
  );

  const spacePanes = useMemo<Array<FolderRecord | null>>(
    () => [null, ...spaces],
    [spaces],
  );
  const spaceOrder = useMemo<Array<string | null>>(
    () => spacePanes.map((s) => s?.id ?? null),
    [spacePanes],
  );
  const activeSpaceIndex = useMemo(() => {
    const idx = spaceOrder.indexOf(activeSpaceId);
    return idx === -1 ? 0 : idx;
  }, [spaceOrder, activeSpaceId]);
  const spaceById = useMemo(
    () => new Map(spaces.map((f) => [f.id, f])),
    [spaces],
  );

  // Visual active space updates live as you swipe past the 50% midpoint,
  // giving instant Arc-like dot feedback before scroll momentum settles.
  const [visualSpaceId, setVisualSpaceId] = useState<string | null>(
    activeSpaceId,
  );
  const [isDraggingDoc, setIsDraggingDoc] = useState(false);
  // Prioritize loading the active sidebar pane first; defer adjacent swipe panes
  // briefly so initial boot doesn't triple sidebar document requests.
  const [warmAdjacentPanes, setWarmAdjacentPanes] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWarmAdjacentPanes(true), 350);
    return () => window.clearTimeout(timer);
  }, []);

  const visualIndex = useMemo(() => {
    const idx = spaceOrder.indexOf(visualSpaceId);
    return idx === -1 ? activeSpaceIndex : idx;
  }, [spaceOrder, visualSpaceId, activeSpaceIndex]);
  const resolvedVisualSpaceId = spaceOrder[visualIndex] ?? null;

  const windowStart = Math.max(0, activeSpaceIndex - 1);
  const windowEnd = Math.min(spacePanes.length - 1, activeSpaceIndex + 1);
  const windowPanes = useMemo<Array<FolderRecord | null>>(
    () => spacePanes.slice(windowStart, windowEnd + 1),
    [spacePanes, windowStart, windowEnd],
  );
  const windowOrder = useMemo<Array<string | null>>(
    () => windowPanes.map((s) => s?.id ?? null),
    [windowPanes],
  );
  const activeSlotIndex = activeSpaceIndex - windowStart;

  const windowOrderRef = useRef(windowOrder);
  const activeSlotIndexRef = useRef(activeSlotIndex);
  const onSelectSpaceRef = useRef(onSelectSpace);
  windowOrderRef.current = windowOrder;
  activeSlotIndexRef.current = activeSlotIndex;
  onSelectSpaceRef.current = onSelectSpace;

  const prevActiveSpaceIdRef = useRef(activeSpaceId);
  const prevActiveSpaceIndexRef = useRef(activeSpaceIndex);
  const committedSwipeSpaceIdRef = useRef<string | null | undefined>(undefined);
  const hasMountedCarouselRef = useRef(false);
  const animFrameRef = useRef<number | null>(null);
  const isProgrammaticRef = useRef(false);

  const cancelProgrammaticScroll = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (isProgrammaticRef.current) {
      isProgrammaticRef.current = false;
      const track = carouselRef.current;
      if (track) {
        track.style.scrollSnapType = "";
      }
    }
  }, []);

  const scrollToSlot = useCallback(
    (
      slotIndex: number,
      behavior: "instant" | "smooth",
      onComplete?: () => void,
    ) => {
      const track = carouselRef.current;
      if (!track) return;
      const width = track.clientWidth;
      if (width <= 0) return;

      cancelProgrammaticScroll();

      const targetLeft = getPaneOffsetLeft(track, slotIndex);

      if (
        behavior === "instant" ||
        Math.abs(track.scrollLeft - targetLeft) < 1 ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        track.scrollLeft = targetLeft;
        onComplete?.();
        return;
      }

      const startLeft = track.scrollLeft;
      const delta = targetLeft - startLeft;
      const distanceRatio = Math.min(1, Math.abs(delta) / width);
      const duration = Math.max(95, Math.min(165, Math.round(distanceRatio * 175)));
      const startTime = performance.now();

      isProgrammaticRef.current = true;
      track.style.scrollSnapType = "none";

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        const eased = snapEaseOut(progress);
        track.scrollLeft = startLeft + delta * eased;

        if (progress < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else {
          track.scrollLeft = targetLeft;
          track.style.scrollSnapType = "";
          isProgrammaticRef.current = false;
          animFrameRef.current = null;
          onComplete?.();
        }
      };

      animFrameRef.current = requestAnimationFrame(tick);
    },
    [cancelProgrammaticScroll],
  );

  // Sync the 3-pane carousel window ([prev?, active, next?]) synchronously before
  // paint so completed swipes re-center with zero flash, while external changes
  // (dot click, keyboard, CommandMenu, Back/Forward) animate cleanly by 1 slot.
  useLayoutEffect(() => {
    if (mode !== "library") {
      hasMountedCarouselRef.current = false;
      return;
    }

    const prevSpaceId = prevActiveSpaceIdRef.current;
    const prevIndex = prevActiveSpaceIndexRef.current;
    prevActiveSpaceIdRef.current = activeSpaceId;
    prevActiveSpaceIndexRef.current = activeSpaceIndex;
    setVisualSpaceId(activeSpaceId);

    const track = carouselRef.current;
    if (!track) return;

    if (!hasMountedCarouselRef.current) {
      hasMountedCarouselRef.current = true;
      scrollToSlot(activeSlotIndex, "instant");
      return;
    }

    if (prevSpaceId === activeSpaceId) {
      const targetLeft = getPaneOffsetLeft(track, activeSlotIndex);
      if (
        !isProgrammaticRef.current &&
        Math.abs(track.scrollLeft - targetLeft) > 1
      ) {
        scrollToSlot(activeSlotIndex, "instant");
      }
      return;
    }

    if (committedSwipeSpaceIdRef.current === activeSpaceId) {
      committedSwipeSpaceIdRef.current = undefined;
      scrollToSlot(activeSlotIndex, "instant");
      return;
    }

    // External navigation: position at the adjacent incoming slot and slide in.
    const direction = activeSpaceIndex > prevIndex ? 1 : -1;
    const startSlot =
      direction > 0
        ? Math.max(0, activeSlotIndex - 1)
        : Math.min(windowPanes.length - 1, activeSlotIndex + 1);
    if (startSlot !== activeSlotIndex) {
      track.scrollLeft = getPaneOffsetLeft(track, startSlot);
      scrollToSlot(activeSlotIndex, "smooth");
    } else {
      scrollToSlot(activeSlotIndex, "instant");
    }
  }, [
    mode,
    activeSpaceId,
    activeSpaceIndex,
    activeSlotIndex,
    windowPanes.length,
    scrollToSlot,
  ]);

  // Native compositor scroll-snap over the [prev?, active, next?] window:
  // - Tracks fingers 1:1 until the user physically lets go (NSEventPhase.ended)
  // - Strictly limits any single swipe to at most 1 space left or right
  // - Once native scroll-snap begins after release (scroll without recent wheel
  //   or on touchend), takes over with a fast cubic-bezier ease-out snap and
  //   commits the space change on completion.
  useEffect(() => {
    if (mode !== "library") return;
    const track = carouselRef.current;
    if (!track) return;

    const supportsScrollEnd = "onscrollend" in window;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let lastWidth = track.clientWidth;
    let lastWheelTime = 0;
    let isTouchDown = false;

    const clearSettleTimer = () => {
      if (settleTimer !== null) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
    };

    const getNearestSlot = (): number => {
      const width = track.clientWidth;
      const order = windowOrderRef.current;
      if (width <= 0 || order.length <= 1) return 0;
      const raw = Math.round(track.scrollLeft / width);
      return Math.max(0, Math.min(order.length - 1, raw));
    };

    const commitSlot = (settledSlot: number) => {
      const order = windowOrderRef.current;
      if (order.length <= 1) return;
      const targetSpaceId = order[settledSlot] ?? null;
      setVisualSpaceId((prev) =>
        prev === targetSpaceId ? prev : targetSpaceId,
      );
      if (settledSlot !== activeSlotIndexRef.current) {
        committedSwipeSpaceIdRef.current = targetSpaceId;
        onSelectSpaceRef.current(targetSpaceId);
      }
    };

    const commitSettled = () => {
      clearSettleTimer();
      if (isProgrammaticRef.current) return;
      commitSlot(getNearestSlot());
    };

    const startFastSnapToNearest = () => {
      const order = windowOrderRef.current;
      const width = track.clientWidth;
      if (width <= 0 || order.length <= 1) return;
      const targetSlot = getNearestSlot();
      const targetLeft = getPaneOffsetLeft(track, targetSlot);
      if (Math.abs(track.scrollLeft - targetLeft) <= 2) return;
      clearSettleTimer();
      const targetSpaceId = order[targetSlot] ?? null;
      setVisualSpaceId((prev) =>
        prev === targetSpaceId ? prev : targetSpaceId,
      );
      scrollToSlot(targetSlot, "smooth", () => commitSlot(targetSlot));
    };

    const handleScroll = () => {
      if (isProgrammaticRef.current) return;
      const order = windowOrderRef.current;
      if (order.length <= 1) return;

      const width = track.clientWidth;
      if (width <= 0) return;

      const nearestSlot = getNearestSlot();
      const nearestSpaceId = order[nearestSlot] ?? null;
      setVisualSpaceId((prev) =>
        prev === nearestSpaceId ? prev : nearestSpaceId,
      );

      // When native scroll-snap starts moving after the user lets go of the
      // trackpad (scroll event firing with no recent wheel input), immediately
      // take over with our fast cubic-bezier ease-out snap.
      const now = performance.now();
      if (!isTouchDown && lastWheelTime > 0 && now - lastWheelTime > 40) {
        const targetLeft = getPaneOffsetLeft(track, nearestSlot);
        if (Math.abs(track.scrollLeft - targetLeft) > 2) {
          startFastSnapToNearest();
          return;
        }
      }

      if (!supportsScrollEnd) {
        clearSettleTimer();
        settleTimer = setTimeout(commitSettled, 130);
      }
    };

    const handleWheel = () => {
      lastWheelTime = performance.now();
      if (isProgrammaticRef.current) {
        cancelProgrammaticScroll();
      }
    };

    const handleTouchStart = () => {
      isTouchDown = true;
      if (isProgrammaticRef.current) {
        cancelProgrammaticScroll();
      }
    };

    const handleTouchEnd = () => {
      isTouchDown = false;
      startFastSnapToNearest();
    };

    const handlePointerDown = () => {
      if (isProgrammaticRef.current) {
        cancelProgrammaticScroll();
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = track.clientWidth;
      if (nextWidth <= 0 || nextWidth === lastWidth) return;
      lastWidth = nextWidth;
      if (!isProgrammaticRef.current) {
        track.scrollLeft = getPaneOffsetLeft(track, activeSlotIndexRef.current);
      }
    });
    resizeObserver.observe(track);

    track.addEventListener("scroll", handleScroll, { passive: true });
    track.addEventListener("scrollend", commitSettled, { passive: true });
    track.addEventListener("wheel", handleWheel, { passive: true });
    track.addEventListener("touchstart", handleTouchStart, { passive: true });
    track.addEventListener("touchend", handleTouchEnd, { passive: true });
    track.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    track.addEventListener("pointerdown", handlePointerDown, { passive: true });

    return () => {
      clearSettleTimer();
      resizeObserver.disconnect();
      cancelProgrammaticScroll();
      track.removeEventListener("scroll", handleScroll);
      track.removeEventListener("scrollend", commitSettled);
      track.removeEventListener("wheel", handleWheel);
      track.removeEventListener("touchstart", handleTouchStart);
      track.removeEventListener("touchend", handleTouchEnd);
      track.removeEventListener("touchcancel", handleTouchEnd);
      track.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [mode, cancelProgrammaticScroll, scrollToSlot]);

  const handleDragStartDoc = useCallback(
    (doc: DocumentMetadata) => {
      draggedDocRef.current = doc;
      setIsDraggingDoc(true);
      onDocDragStateChange?.(doc.id);
    },
    [onDocDragStateChange],
  );

  const handleDragEndDoc = useCallback(() => {
    draggedDocRef.current = null;
    setIsDraggingDoc(false);
    setSplitPillDragOver(null);
    onDocDragStateChange?.(null);
  }, [onDocDragStateChange]);

  const handleDropDocOnSpace = useCallback(
    (docId: string, targetSpaceId: string | null) => {
      const dragged =
        draggedDocRef.current?.id === docId
          ? draggedDocRef.current
          : documents.find((d) => d.id === docId);
      draggedDocRef.current = null;
      setIsDraggingDoc(false);
      if (!dragged || dragged.folderId === targetSpaceId) return;
      onMoveDocumentToSpace(dragged, targetSpaceId);
    },
    [documents, onMoveDocumentToSpace],
  );

  if (mode === "settings") {
    return (
      <SettingsSidebarContent
        variant={variant}
        activeIds={activeIds}
        isVisible={isVisible}
        settingsSection={settingsSection}
        session={session}
        theme={theme}
        onToggleSidebar={onToggleSidebar}
        onToggleTheme={onToggleTheme}
        onOpenPlanBilling={onOpenPlanBilling}
        onOpenAccountSettings={onOpenAccountSettings}
        onSelectSettingsSection={onSelectSettingsSection}
        onExitSettings={onExitSettings}
        onSignOut={onSignOut}
        onAccountMenuOpenChange={onAccountMenuOpenChange}
      />
    );
  }

  return (
    <>
      <div className="flex h-[50px] shrink-0 items-center gap-2 border-b border-border px-2.5">
        <Button
          id={activeIds ? "toggle-sidebar" : undefined}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={isDocked ? "Collapse sidebar" : "Dock sidebar"}
          aria-expanded={isDocked ? true : undefined}
          aria-controls="library"
          title={isDocked ? "Collapse sidebar (⌘B)" : "Dock sidebar (⌘B)"}
          onClick={onToggleSidebar}
          className="shrink-0"
        >
          <SidebarIcon open={isDocked} className="h-4 w-4" aria-hidden="true" />
        </Button>

        <a
          href="/"
          aria-label="Bonsai home"
          onClick={(event) => {
            if (
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey
            ) {
              event.preventDefault();
              onGoHome();
            }
          }}
          className="flex items-center gap-2 rounded-md py-1 pr-2 pl-1 text-[14.5px] font-semibold tracking-[-0.3px] text-foreground no-underline transition-colors hover:bg-surface-hover"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-white">
            <BonsaiMark className="h-3.5 w-3.5" />
          </span>
          <span>Bonsai</span>
        </a>
      </div>

      <div className="flex shrink-0 flex-col gap-2 border-b border-border px-2.5 pt-2.5 pb-2.5">
        <Button
          id={activeIds ? "upload" : undefined}
          type="button"
          variant={selectedId ? "default" : "primary"}
          aria-label="Upload HTML or study files"
          disabled={isUploading}
          onClick={onUpload}
          className="w-full justify-center"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Upload Files</span>
        </Button>

        <div className="flex items-center gap-1.5">
          <label className="flex min-w-0 flex-1 items-center gap-[7px] rounded-md border border-border-strong bg-background px-2.5 py-[6px] text-muted-foreground focus-within:border-border-focus">
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <input
              id={activeIds ? "search" : undefined}
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search documents..."
              aria-label="Search documents"
              className="w-full min-w-0 border-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
            />
            {!search ? (
              <button
                type="button"
                aria-label="Open command menu"
                title="Open command menu (⌘K)"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onOpenCommandMenu();
                }}
                className="shrink-0 cursor-pointer rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
              >
                <kbd className="font-mono">⌘K</kbd>
              </button>
            ) : null}
          </label>

          <Button
            id={activeIds ? "refresh" : undefined}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Refresh documents"
            title="Refresh documents"
            onClick={onRefresh}
            className="shrink-0"
          >
            <Sync
              className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
              trigger="parent"
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 px-2 pt-2 pb-1.5">
          <button
            id={activeIds ? "nav-study-insights" : undefined}
            type="button"
            aria-pressed={Boolean(insightsOpen)}
            onClick={onOpenInsights}
            className={cn(
              "flex w-full cursor-pointer items-center gap-2 rounded-[7px] border px-2.5 py-2 text-left text-[12.5px] font-medium transition-colors",
              insightsOpen
                ? "border-primary-border bg-primary-soft text-primary-text"
                : "border-transparent bg-transparent text-secondary hover:bg-surface-elevated hover:text-foreground",
            )}
          >
            <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Study &amp; Growth</span>
          </button>

          {/* Arc-style Grouped Split View Tab Pill */}
          {splitPair ? (
            <div
              data-testid={activeIds ? "sidebar-split-pill" : undefined}
              className="mt-2 flex items-center gap-1 rounded-xl border border-border-strong bg-surface-elevated/90 p-1 shadow-xs"
            >
              {(["left", "right"] as const).map((side) => {
                const paneDoc = splitPair[side];
                const badge = getFileBadge(paneDoc);
                const isOver = splitPillDragOver === side;
                return (
                  <div
                    key={side}
                    onDragOver={(event) => {
                      const types = Array.from(event.dataTransfer?.types ?? []);
                      if (!types.includes("application/x-bonsai-doc-id")) {
                        return;
                      }
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = "move";
                      setSplitPillDragOver(side);
                    }}
                    onDragLeave={() =>
                      setSplitPillDragOver((prev) =>
                        prev === side ? null : prev,
                      )
                    }
                    onDrop={(event) => {
                      const types = Array.from(event.dataTransfer?.types ?? []);
                      if (!types.includes("application/x-bonsai-doc-id")) {
                        return;
                      }
                      event.preventDefault();
                      event.stopPropagation();
                      const droppedId = event.dataTransfer.getData(
                        "application/x-bonsai-doc-id",
                      );
                      setSplitPillDragOver(null);
                      if (droppedId) {
                        onReplaceSplitSide?.(side, droppedId);
                      }
                    }}
                    className={cn(
                      "group relative flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 py-1.5 transition-colors",
                      isOver
                        ? "bg-primary-soft ring-1 ring-primary"
                        : "bg-background/85 hover:bg-surface-hover",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onFocusSplitPair?.()}
                      title={`${paneDoc.title} (Split View)`}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left"
                    >
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center justify-center rounded px-1 py-0.5 font-mono text-[8.5px] font-semibold leading-none",
                          badge.className,
                        )}
                      >
                        {badge.shortLabel}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-foreground">
                        {paneDoc.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Close ${paneDoc.title} from split view`}
                      title="Close pane"
                      onClick={(event) => {
                        event.stopPropagation();
                        onCloseSplitSide?.(side);
                      }}
                      className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-surface-elevated hover:text-foreground focus:opacity-100"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        <div
          ref={carouselRef}
          data-testid={activeIds ? "space-carousel" : undefined}
          className="space-carousel-track min-h-0 flex-1"
        >
          {windowPanes.map((paneSpace, slotIndex) => {
            const paneId = paneSpace?.id ?? null;
            const globalIndex = windowStart + slotIndex;
            return (
              <SpacePane
                key={paneId ?? "__all__"}
                space={paneSpace}
                folderTree={folderTree}
                activeDriveFolderId={activeDriveFolderId}
                canFetch={canFetch}
                shouldFetch={
                  isVisible &&
                  (globalIndex === visualIndex ||
                    (warmAdjacentPanes &&
                      Math.abs(globalIndex - visualIndex) === 1))
                }
                search={search}
                debouncedSearch={debouncedSearch}
                activeIds={activeIds}
                isActiveSpace={globalIndex === activeSpaceIndex}
                selectedId={selectedId}
                insightsOpen={insightsOpen}
                spaceById={spaceById}
                onSelect={onSelect}
                onPrefetch={onPrefetch}
                onSelectSpace={onSelectSpace}
                onOpenDrive={onOpenDrive}
                onCreateSubfolder={onCreateSubfolder}
                onRenameSpace={onRenameSpace}
                onDeleteSpace={onDeleteSpace}
                onDeleteSubfolder={onDeleteSubfolder}
                onMoveDocumentToFolder={onMoveDocumentToSpace}
                onOpenMoveDocumentDialog={onOpenMoveDocumentDialog}
                onUploadEntriesToFolder={onUploadEntriesToFolder}
                onDragStartDoc={handleDragStartDoc}
                onDragEndDoc={handleDragEndDoc}
                getDraggedDoc={() => draggedDocRef.current}
                onSplitDocuments={onSplitDocuments}
              />
            );
          })}
        </div>

        <AccountMenu
          activeIdPrefix={activeIds}
          isVisible={isVisible}
          session={session}
          theme={theme}
          onToggleTheme={onToggleTheme}
          onOpenPlanBilling={onOpenPlanBilling}
          onOpenAccountSettings={onOpenAccountSettings}
          onSignOut={onSignOut}
          onOpenChange={onAccountMenuOpenChange}
          header={
            <SpaceSwitcher
              spaces={spaces}
              activeSpaceId={resolvedVisualSpaceId}
              activeIds={activeIds}
              isDraggingDocument={isDraggingDoc}
              onSelectSpace={onSelectSpace}
              onPrefetchSpace={onPrefetchSpace}
              onCreateSpace={onCreateSpace}
              onDropDocumentOnSpace={handleDropDocOnSpace}
            />
          }
        />
      </div>
    </>
  );
}

const PEEK_EXIT_MS = 220;

export function DocumentSidebar({
  collapsed,
  isMobile,
  animate,
  ...props
}: DocumentSidebarProps) {
  const [peeking, setPeeking] = useState(false);
  const [peekKeepMounted, setPeekKeepMounted] = useState(false);
  const peekRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef(false);
  const peekAccountMenuOpenRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== undefined) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  }, []);

  useEffect(() => {
    if (!collapsed || isMobile) {
      clearCloseTimer();
      hoveredRef.current = false;
      peekAccountMenuOpenRef.current = false;
      setPeeking(false);
    }
  }, [collapsed, isMobile, clearCloseTimer]);

  useEffect(() => {
    if (peeking) {
      setPeekKeepMounted(true);
      return;
    }
    const timer = setTimeout(() => setPeekKeepMounted(false), PEEK_EXIT_MS);
    return () => clearTimeout(timer);
  }, [peeking]);

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  useEffect(() => {
    if (!isMobile || collapsed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      props.onToggleSidebar();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isMobile, collapsed, props.onToggleSidebar]);

  useDismissable({
    open: peeking,
    refs: [peekRef],
    disabled: () => peekAccountMenuOpenRef.current,
    onClose: () => {
      clearCloseTimer();
      hoveredRef.current = false;
      setPeeking(false);
    },
  });

  const openPeek = useCallback(() => {
    clearCloseTimer();
    hoveredRef.current = true;
    setPeeking(true);
  }, [clearCloseTimer]);

  const scheduleClosePeek = useCallback(() => {
    hoveredRef.current = false;
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      const activeEl = document.activeElement;
      if (
        !hoveredRef.current &&
        !peekAccountMenuOpenRef.current &&
        !(
          activeEl instanceof HTMLInputElement &&
          peekRef.current?.contains(activeEl)
        )
      ) {
        setPeeking(false);
      }
    }, 160);
  }, [clearCloseTimer]);

  const renderPeekContent = peeking || peekKeepMounted;

  return (
    <>
      <div
        id="sidebar-backdrop"
        aria-hidden={!isMobile || collapsed}
        data-open={isMobile && !collapsed}
        data-animate={animate}
        onClick={props.onToggleSidebar}
        className="sidebar-backdrop md:hidden"
      />

      <aside
        id="library"
        aria-label="Documents"
        aria-hidden={collapsed}
        inert={collapsed}
        data-collapsed={collapsed}
        data-animate={animate}
        className="sidebar-shell bg-surface"
      >
        <div className="sidebar-inner">
          <SidebarContent
            variant="docked"
            activeIds={!collapsed}
            isVisible={!collapsed}
            {...props}
          />
        </div>
      </aside>

      {collapsed ? (
        <>
          <div
            id="sidebar-peek-zone"
            aria-hidden="true"
            onMouseEnter={openPeek}
            onMouseLeave={scheduleClosePeek}
            className="sidebar-peek-zone hidden md:block"
          />
          <div
            id="sidebar-peek"
            ref={peekRef}
            role="complementary"
            aria-label="Quick documents sidebar"
            aria-hidden={!peeking}
            inert={!peeking}
            data-open={peeking}
            onMouseEnter={openPeek}
            onMouseLeave={scheduleClosePeek}
            onBlurCapture={() => {
              if (!hoveredRef.current && !peekAccountMenuOpenRef.current) {
                scheduleClosePeek();
              }
            }}
            className="sidebar-peek hidden md:flex"
          >
            {renderPeekContent ? (
              <SidebarContent
                variant="peek"
                activeIds={false}
                isVisible={peeking}
                {...props}
                onOpenCommandMenu={() => {
                  setPeeking(false);
                  props.onOpenCommandMenu();
                }}
                onToggleSidebar={() => {
                  setPeeking(false);
                  props.onToggleSidebar();
                }}
                onUpload={() => {
                  setPeeking(false);
                  props.onUpload();
                }}
                onOpenPlanBilling={() => {
                  setPeeking(false);
                  props.onOpenPlanBilling();
                }}
                onOpenAccountSettings={(section) => {
                  setPeeking(false);
                  props.onOpenAccountSettings(section);
                }}
                onSelectSettingsSection={(section) => {
                  setPeeking(false);
                  props.onSelectSettingsSection(section);
                }}
                onExitSettings={() => {
                  setPeeking(false);
                  props.onExitSettings();
                }}
                onOpenInsights={() => {
                  setPeeking(false);
                  props.onOpenInsights();
                }}
                onSignOut={() => {
                  setPeeking(false);
                  props.onSignOut();
                }}
                onAccountMenuOpenChange={(isOpen) => {
                  peekAccountMenuOpenRef.current = isOpen;
                  if (!isOpen && !hoveredRef.current) {
                    scheduleClosePeek();
                  }
                }}
              />
            ) : null}
          </div>
        </>
      ) : null}
    </>
  );
}
