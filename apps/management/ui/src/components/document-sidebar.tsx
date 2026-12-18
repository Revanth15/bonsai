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
import { createPortal } from "react-dom";
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  BarChart3,
  Code2,
  File,
  FileCode2,
  FileText,
  Image,
  Layers,
  ListChecks,
  Table2,
  X,
} from "lucide-react";
import {
  ArrowLeft,
  ChevronDown,
  FolderInput,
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
import { NewActionMenu } from "@/components/new-action-menu";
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
  getFileCategory,
  type DroppedFileEntry,
  type FolderTreeIndex,
} from "@/lib/folder-tree";
import {
  SETTINGS_NAV_GROUPS,
  type SettingsSectionId,
  type SidebarContextMode,
} from "@/lib/sidebar-config";
import { cn, formatCompactDate } from "@/lib/utils";

function DocumentCategoryIcon({
  doc,
  className = "h-4 w-4",
}: {
  doc: DocumentMetadata;
  className?: string;
}) {
  const category = getFileCategory(doc);
  switch (category) {
    case "quiz":
      return (
        <ListChecks
          className={cn(className, "shrink-0 text-primary-text")}
          aria-hidden="true"
        />
      );
    case "deck":
      return (
        <Layers
          className={cn(
            className,
            "shrink-0 text-violet-600 dark:text-violet-400",
          )}
          aria-hidden="true"
        />
      );
    case "html":
      return (
        <Code2
          className={cn(className, "shrink-0 text-muted-foreground")}
          aria-hidden="true"
        />
      );
    case "pdf":
      return (
        <FileText
          className={cn(className, "shrink-0 text-rose-500 dark:text-rose-400")}
          aria-hidden="true"
        />
      );
    case "image":
      return (
        <Image
          className={cn(
            className,
            "shrink-0 text-violet-600 dark:text-violet-400",
          )}
          aria-hidden="true"
        />
      );
    case "markdown":
      return (
        <FileText
          className={cn(className, "shrink-0 text-sky-600 dark:text-sky-400")}
          aria-hidden="true"
        />
      );
    case "office":
      return (
        <FileText
          className={cn(className, "shrink-0 text-blue-600 dark:text-blue-400")}
          aria-hidden="true"
        />
      );
    case "csv":
      return (
        <Table2
          className={cn(
            className,
            "shrink-0 text-emerald-600 dark:text-emerald-400",
          )}
          aria-hidden="true"
        />
      );
    case "code":
      return (
        <FileCode2
          className={cn(
            className,
            "shrink-0 text-amber-600 dark:text-amber-400",
          )}
          aria-hidden="true"
        />
      );
    case "text":
      return (
        <FileText
          className={cn(className, "shrink-0 text-secondary")}
          aria-hidden="true"
        />
      );
    default:
      return (
        <File
          className={cn(className, "shrink-0 text-muted-foreground")}
          aria-hidden="true"
        />
      );
  }
}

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
  onUploadFolder?: () => void;
  onCreateDeck?: () => void;
  onCreateNote?: () => void;
  onOpenAiBridge?: () => void;
  onImportFlashcards?: () => void;
  onOpenCameraSnap?: () => void;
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
  onNewMenuOpenChange?: (open: boolean) => void;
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
              onExitSettings();
            }
          }}
          className="flex min-w-0 items-center gap-2 rounded-md py-1 pr-2 pl-1 text-[14.5px] font-semibold tracking-[-0.3px] text-foreground no-underline transition-colors hover:bg-surface-hover"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/95 p-0.5 ring-1 ring-black/10">
            <BonsaiMark className="h-5 w-5" />
          </span>
          <span className="font-wordmark truncate text-[15.5px]">Bonsai</span>
        </a>

        <button
          id={activeIds ? "settings-back-btn" : undefined}
          type="button"
          onClick={onExitSettings}
          className="ml-auto inline-flex h-[30px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium whitespace-nowrap text-foreground transition-colors select-none hover:border-border-hover hover:bg-surface-hover"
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
  const [docTooltip, setDocTooltip] = useState<{
    title: string;
    x: number;
    y: number;
    placement: "right" | "top";
  } | null>(null);
  const docTooltipTimerRef = useRef<number | null>(null);
  const docTooltipVisibleRef = useRef(false);

  useEffect(() => {
    docTooltipVisibleRef.current = docTooltip !== null;
  }, [docTooltip]);

  useEffect(() => {
    return () => {
      if (docTooltipTimerRef.current !== null) {
        window.clearTimeout(docTooltipTimerRef.current);
      }
    };
  }, []);

  const hideDocTooltip = useCallback(() => {
    if (docTooltipTimerRef.current !== null) {
      window.clearTimeout(docTooltipTimerRef.current);
      docTooltipTimerRef.current = null;
    }
    setDocTooltip(null);
  }, []);

  const showDocTooltip = useCallback(
    (el: HTMLElement, title: string, immediate = false) => {
      if (docTooltipTimerRef.current !== null) {
        window.clearTimeout(docTooltipTimerRef.current);
        docTooltipTimerRef.current = null;
      }

      const titleEl = el.querySelector<HTMLElement>("[data-doc-title]");
      if (titleEl && titleEl.scrollWidth <= titleEl.clientWidth) {
        setDocTooltip(null);
        return;
      }

      const compute = () => {
        const rect = el.getBoundingClientRect();
        const canPlaceRight = rect.right + 288 <= window.innerWidth;
        if (canPlaceRight) {
          setDocTooltip({
            title,
            x: rect.right + 8,
            y: rect.top + rect.height / 2,
            placement: "right",
          });
        } else {
          setDocTooltip({
            title,
            x: Math.max(
              12,
              Math.min(rect.left + rect.width / 2, window.innerWidth - 12),
            ),
            y: rect.top - 8,
            placement: "top",
          });
        }
      };

      if (immediate || docTooltipVisibleRef.current) {
        compute();
      } else {
        docTooltipTimerRef.current = window.setTimeout(() => {
          docTooltipTimerRef.current = null;
          compute();
        }, 300);
      }
    },
    [],
  );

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

  const lastAutoExpandedTargetRef = useRef<string | null>(null);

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
    if (targetFolderId === lastAutoExpandedTargetRef.current) return;
    lastAutoExpandedTargetRef.current = targetFolderId;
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

  const renderDocRow = (item: DocumentMetadata, isTreeChild = false) => {
    const active = item.id === selectedId && !insightsOpen;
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

    return (
      <div
        key={item.id}
        data-testid={`sidebar-doc-${item.id}`}
        draggable
        onDragStart={(event) => {
          hideDocTooltip();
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
                  <DocumentCategoryIcon doc={item} className="h-3.5 w-3.5" />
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
                  {draggedDoc ? (
                    <DocumentCategoryIcon
                      doc={draggedDoc}
                      className="h-3.5 w-3.5"
                    />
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
            onMouseEnter={(event) => {
              onPrefetch?.(item);
              showDocTooltip(event.currentTarget, item.title);
            }}
            onMouseLeave={hideDocTooltip}
            onFocus={(event) => {
              onPrefetch?.(item);
              showDocTooltip(event.currentTarget, item.title, true);
            }}
            onBlur={hideDocTooltip}
            className={cn(
              "flex w-full cursor-pointer items-start gap-2.5 border px-2.5 py-1.5 pr-8 text-left transition-all duration-150",
              isTreeChild ? "rounded-[10px]" : "rounded-[7px]",
              active
                ? isTreeChild
                  ? "sidebar-tree-active"
                  : "border-border-strong bg-surface-active"
                : "border-transparent bg-transparent hover:bg-surface-hover/65",
            )}
          >
            <span className="mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center">
              <DocumentCategoryIcon doc={item} className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <span
                data-doc-title
                className={cn(
                  "block truncate text-[12.5px] leading-[1.35] transition-colors",
                  active
                    ? "font-semibold text-foreground"
                    : isTreeChild
                      ? "font-medium text-secondary group-hover/doc:text-foreground"
                      : "font-medium text-foreground",
                )}
              >
                {item.title}
              </span>
              <div className="mt-0.5 flex items-center gap-1 text-[10.5px] leading-[1.3] text-muted-foreground">
                <span className="shrink-0">
                  {formatCompactDate(item.updatedAt)}
                </span>
                {itemSpace ? (
                  <>
                    <span aria-hidden="true" className="shrink-0 opacity-60">
                      ·
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <SpaceIcon
                        icon={itemSpace.icon}
                        className="h-2.5 w-2.5 shrink-0 opacity-75"
                        emojiClassName="text-[10px] leading-none"
                        showFallbackFolder
                      />
                      <span className="truncate">{itemSpace.name}</span>
                    </span>
                  </>
                ) : subPathLabel ? (
                  <>
                    <span aria-hidden="true" className="shrink-0 opacity-60">
                      ·
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <SpaceIcon
                        icon={itemFolder?.icon ?? null}
                        className="h-2.5 w-2.5 shrink-0 opacity-75"
                        emojiClassName="text-[10px] leading-none"
                        showFallbackFolder
                      />
                      <span className="truncate">{subPathLabel}</span>
                    </span>
                  </>
                ) : null}
              </div>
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
            className="absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground opacity-0 transition-opacity group-hover/doc:opacity-100 hover:bg-surface-hover hover:text-foreground focus:opacity-100"
          >
            <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    );
  };

  const renderSubfolderTree = (parentId: string, isNested = false) => {
    const children = folderTree.childrenByParent.get(parentId) ?? [];
    if (children.length === 0) return null;

    return children.map((folder) => {
      const isExpanded = expandedFolderIds.has(folder.id);
      const nestedFolders = folderTree.childrenByParent.get(folder.id) ?? [];
      const directDocs = docsByFolderId.get(folder.id) ?? [];
      const isDropOver = dropFolderId === folder.id;
      const isCurrentDrive = activeDriveFolderId === folder.id;

      return (
        <div
          key={folder.id}
          data-tree-kind={isNested ? "folder" : undefined}
          className={cn("flex flex-col", isNested && "sidebar-tree-item")}
        >
          <div
            data-testid={`sidebar-folder-${folder.id}`}
            onDragOver={(event) => handleFolderRowDragOver(event, folder.id)}
            onDragLeave={() =>
              setDropFolderId((prev) => (prev === folder.id ? null : prev))
            }
            onDrop={(event) => void handleFolderRowDrop(event, folder.id)}
            className={cn(
              "group/sfolder relative flex min-w-0 items-center rounded-[10px] border transition-all duration-150",
              isDropOver
                ? "border-primary bg-primary-soft text-primary-text"
                : isCurrentDrive
                  ? "sidebar-tree-active text-foreground"
                  : isExpanded
                    ? "border-transparent bg-transparent text-foreground hover:bg-surface-hover/65"
                    : "border-transparent bg-transparent text-secondary hover:bg-surface-hover/65 hover:text-foreground",
            )}
          >
            <button
              type="button"
              data-kubai-trigger
              onClick={() => {
                if (isCurrentDrive || !spaceId || !onOpenDrive) {
                  toggleExpandFolder(folder.id);
                  return;
                }
                onOpenDrive(spaceId, folder.id);
                setExpandedFolderIds((prev) => {
                  if (prev.has(folder.id)) return prev;
                  const next = new Set(prev);
                  next.add(folder.id);
                  return next;
                });
              }}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent px-2 py-1.5 text-left text-[13px] text-inherit"
            >
              <SpaceIcon
                icon={folder.icon}
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  isExpanded || isCurrentDrive
                    ? "text-foreground"
                    : "text-primary-text/85",
                )}
                emojiClassName="text-[13.5px] leading-none"
                showFallbackFolder
              />
              <span
                className={cn(
                  "truncate",
                  isExpanded || isCurrentDrive ? "font-semibold" : "font-medium",
                )}
              >
                {folder.name}
              </span>
            </button>

            <div className="flex shrink-0 items-center gap-0.5 pr-1">
              <div className="flex w-0 shrink-0 items-center gap-0.5 overflow-hidden opacity-0 transition-opacity group-hover/sfolder:w-auto group-hover/sfolder:opacity-100 group-focus-within/sfolder:w-auto group-focus-within/sfolder:opacity-100">
                {onCreateSubfolder ? (
                  <button
                    type="button"
                    aria-label={`New subfolder in ${folder.name}`}
                    title="New subfolder"
                    onClick={(event) => {
                      event.stopPropagation();
                      onCreateSubfolder(folder.id);
                    }}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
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
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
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
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-destructive-bg hover:text-destructive"
                  >
                    <Trash className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                aria-expanded={isExpanded}
                aria-label={
                  isExpanded
                    ? `Collapse ${folder.name}`
                    : `Expand ${folder.name}`
                }
                onClick={(event) => {
                  event.stopPropagation();
                  toggleExpandFolder(folder.id);
                }}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-200 ease-out motion-reduce:transition-none",
                    isExpanded && "rotate-180 text-foreground",
                  )}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          <div
            aria-hidden={!isExpanded}
            inert={!isExpanded}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
              isExpanded
                ? "grid-rows-[1fr] opacity-100"
                : "grid-rows-[0fr] opacity-0",
            )}
          >
            <div className="overflow-hidden">
              <div
                className={cn(
                  "sidebar-tree-list transition-transform duration-200 ease-out motion-reduce:transition-none",
                  isExpanded ? "translate-y-0" : "-translate-y-1",
                )}
              >
                {nestedFolders.length > 0
                  ? renderSubfolderTree(folder.id, true)
                  : null}
                {directDocs.map((doc) => (
                  <div
                    key={doc.id}
                    data-tree-kind="doc"
                    className="sidebar-tree-item"
                  >
                    {renderDocRow(doc, true)}
                  </div>
                ))}
                {nestedFolders.length === 0 && directDocs.length === 0 ? (
                  <div data-tree-kind="empty" className="sidebar-tree-item">
                    <div className="px-2 py-1 text-[11px] text-muted-foreground/80 italic">
                      Empty folder
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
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
      onScroll={hideDocTooltip}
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
              <button
                type="button"
                aria-label={`Edit ${space.name}`}
                title="Edit Space name & icon"
                onClick={() => onRenameSpace(space)}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Delete ${space.name}`}
                title="Delete Space"
                onClick={() => onDeleteSpace(space)}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-destructive-bg hover:text-destructive"
              >
                <Trash className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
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
          {renderSubfolderTree(spaceId, false)}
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

      {docTooltip
        ? createPortal(
            <div
              role="tooltip"
              style={
                docTooltip.placement === "right"
                  ? {
                      left: docTooltip.x,
                      top: docTooltip.y,
                      transform: "translateY(-50%)",
                    }
                  : {
                      left: docTooltip.x,
                      top: docTooltip.y,
                      transform: "translate(-50%, -100%)",
                    }
              }
              className="pointer-events-none fixed z-[100] max-w-[280px] rounded-md border border-border-strong bg-surface-elevated px-2.5 py-1.5 text-[11.5px] leading-snug font-medium break-words text-foreground shadow-md"
            >
              {docTooltip.title}
            </div>,
            document.body,
          )
        : null}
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
  onUploadFolder,
  onCreateDeck,
  onCreateNote,
  onOpenAiBridge,
  onImportFlashcards,
  onOpenCameraSnap,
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
  onNewMenuOpenChange,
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

  const spaceOrderRef = useRef(spaceOrder);
  const activeSpaceIndexRef = useRef(activeSpaceIndex);
  const onSelectSpaceRef = useRef(onSelectSpace);
  spaceOrderRef.current = spaceOrder;
  activeSpaceIndexRef.current = activeSpaceIndex;
  onSelectSpaceRef.current = onSelectSpace;

  const syncedIndexRef = useRef(activeSpaceIndex);
  const prevActiveSpaceIdRef = useRef(activeSpaceId);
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

  const scrollToIndex = useCallback(
    (index: number, behavior: "instant" | "smooth") => {
      const track = carouselRef.current;
      if (!track) return;
      const width = track.clientWidth;
      if (width <= 0) return;

      cancelProgrammaticScroll();

      const targetLeft = getPaneOffsetLeft(track, index);
      syncedIndexRef.current = index;

      if (
        behavior === "instant" ||
        Math.abs(track.scrollLeft - targetLeft) < 1 ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        track.scrollLeft = targetLeft;
        return;
      }

      const startLeft = track.scrollLeft;
      const delta = targetLeft - startLeft;
      const paneSteps = Math.max(1, Math.abs(delta) / width);
      const duration = Math.min(340, 210 + (paneSteps - 1) * 55);
      const startTime = performance.now();

      isProgrammaticRef.current = true;
      track.style.scrollSnapType = "none";

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - progress, 4);
        track.scrollLeft = startLeft + delta * eased;

        if (progress < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else {
          track.scrollLeft = targetLeft;
          track.style.scrollSnapType = "";
          isProgrammaticRef.current = false;
          animFrameRef.current = null;
        }
      };

      animFrameRef.current = requestAnimationFrame(tick);
    },
    [cancelProgrammaticScroll],
  );

  // Sync carousel position with external activeSpaceId changes (dot click,
  // keyboard, CommandMenu, Space creation/deletion, initial hydration).
  useLayoutEffect(() => {
    if (mode !== "library") {
      hasMountedCarouselRef.current = false;
      return;
    }

    const prevSpaceId = prevActiveSpaceIdRef.current;
    prevActiveSpaceIdRef.current = activeSpaceId;
    setVisualSpaceId(activeSpaceId);

    const track = carouselRef.current;
    if (!track) return;

    if (!hasMountedCarouselRef.current) {
      hasMountedCarouselRef.current = true;
      scrollToIndex(activeSpaceIndex, "instant");
      return;
    }

    if (prevSpaceId === activeSpaceId) {
      const targetLeft = getPaneOffsetLeft(track, activeSpaceIndex);
      if (
        !isProgrammaticRef.current &&
        Math.abs(track.scrollLeft - targetLeft) > 1
      ) {
        scrollToIndex(activeSpaceIndex, "instant");
      } else {
        syncedIndexRef.current = activeSpaceIndex;
      }
      return;
    }

    if (syncedIndexRef.current === activeSpaceIndex) {
      return;
    }

    scrollToIndex(activeSpaceIndex, "smooth");
  }, [mode, activeSpaceId, activeSpaceIndex, scrollToIndex]);

  // Listen to native compositor horizontal scroll & snap settlement.
  useEffect(() => {
    if (mode !== "library") return;
    const track = carouselRef.current;
    if (!track) return;

    const supportsScrollEnd = "onscrollend" in window;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let lastWidth = track.clientWidth;

    const clearSettleTimer = () => {
      if (settleTimer !== null) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
    };

    const getNearestIndex = (): number => {
      const width = track.clientWidth;
      const order = spaceOrderRef.current;
      if (width <= 0 || order.length <= 1) return 0;
      const raw = Math.round(track.scrollLeft / width);
      return Math.max(0, Math.min(order.length - 1, raw));
    };

    const commitSettled = () => {
      clearSettleTimer();
      if (isProgrammaticRef.current) return;
      const order = spaceOrderRef.current;
      if (order.length <= 1) return;
      const settledIndex = getNearestIndex();
      const targetSpaceId = order[settledIndex] ?? null;
      setVisualSpaceId((prev) =>
        prev === targetSpaceId ? prev : targetSpaceId,
      );
      syncedIndexRef.current = settledIndex;
      if (settledIndex !== activeSpaceIndexRef.current) {
        onSelectSpaceRef.current(targetSpaceId);
      }
    };

    const handleScroll = () => {
      if (isProgrammaticRef.current) return;
      const order = spaceOrderRef.current;
      if (order.length <= 1) return;

      const width = track.clientWidth;
      if (width <= 0) return;

      const nearestIndex = getNearestIndex();
      const nearestSpaceId = order[nearestIndex] ?? null;
      setVisualSpaceId((prev) =>
        prev === nearestSpaceId ? prev : nearestSpaceId,
      );

      const targetLeft = getPaneOffsetLeft(track, nearestIndex);
      if (Math.abs(track.scrollLeft - targetLeft) <= 1) {
        commitSettled();
        return;
      }

      if (!supportsScrollEnd) {
        clearSettleTimer();
        settleTimer = setTimeout(commitSettled, 130);
      }
    };

    const handleUserInterrupt = () => {
      if (isProgrammaticRef.current) {
        cancelProgrammaticScroll();
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = track.clientWidth;
      if (nextWidth <= 0 || nextWidth === lastWidth) return;
      lastWidth = nextWidth;
      if (!isProgrammaticRef.current) {
        const targetIndex = activeSpaceIndexRef.current;
        track.scrollLeft = getPaneOffsetLeft(track, targetIndex);
        syncedIndexRef.current = targetIndex;
      }
    });
    resizeObserver.observe(track);

    track.addEventListener("scroll", handleScroll, { passive: true });
    track.addEventListener("scrollend", commitSettled, { passive: true });
    track.addEventListener("wheel", handleUserInterrupt, { passive: true });
    track.addEventListener("touchstart", handleUserInterrupt, {
      passive: true,
    });
    track.addEventListener("pointerdown", handleUserInterrupt, {
      passive: true,
    });

    return () => {
      clearSettleTimer();
      resizeObserver.disconnect();
      cancelProgrammaticScroll();
      track.removeEventListener("scroll", handleScroll);
      track.removeEventListener("scrollend", commitSettled);
      track.removeEventListener("wheel", handleUserInterrupt);
      track.removeEventListener("touchstart", handleUserInterrupt);
      track.removeEventListener("pointerdown", handleUserInterrupt);
    };
  }, [mode, cancelProgrammaticScroll]);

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
          className="flex min-w-0 items-center gap-2 rounded-md py-1 pr-2 pl-1 text-[14.5px] font-semibold tracking-[-0.3px] text-foreground no-underline transition-colors hover:bg-surface-hover"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/95 p-0.5 ring-1 ring-black/10">
            <BonsaiMark className="h-5 w-5" />
          </span>
          <span className="font-wordmark truncate text-[15.5px]">Bonsai</span>
        </a>

        <NewActionMenu
          variant="header"
          emphasis={selectedId ? "default" : "primary"}
          align="right"
          id={activeIds ? "upload" : undefined}
          testId={activeIds ? "sidebar-new-btn" : undefined}
          menuTestIdPrefix="sidebar-new-menu"
          isUploading={isUploading}
          currentFolderName={
            (activeDriveFolderId ?? activeSpaceId)
              ? (folderTree.byId.get((activeDriveFolderId ?? activeSpaceId)!)
                  ?.name ?? null)
              : null
          }
          onCreateSpace={onCreateSpace}
          onCreateFolder={
            (activeDriveFolderId ?? activeSpaceId) && onCreateSubfolder
              ? () => onCreateSubfolder((activeDriveFolderId ?? activeSpaceId)!)
              : undefined
          }
          onCreateDeck={onCreateDeck}
          onCreateNote={onCreateNote}
          onOpenAiBridge={onOpenAiBridge}
          onUploadFiles={onUpload}
          onUploadFolder={onUploadFolder}
          onImportFlashcards={onImportFlashcards}
          onOpenCameraSnap={onOpenCameraSnap}
          onOpenChange={onNewMenuOpenChange}
          className="ml-auto"
        />
      </div>

      <div className="flex shrink-0 items-center gap-1.5 border-b border-border px-2.5 py-2.5">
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

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 space-y-0.5 px-2 pt-2 pb-1.5">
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
            <span>Greenhouse</span>
          </button>

          {/* Arc-style Grouped Split View Tab Pill */}
          {splitPair ? (
            <div
              data-testid={activeIds ? "sidebar-split-pill" : undefined}
              className="mt-2 flex items-center gap-1 rounded-xl border border-border-strong bg-surface-elevated/90 p-1 shadow-xs"
            >
              {(["left", "right"] as const).map((side) => {
                const paneDoc = splitPair[side];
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
                      <DocumentCategoryIcon
                        doc={paneDoc}
                        className="h-3.5 w-3.5"
                      />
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
          {spacePanes.map((paneSpace, index) => {
            const paneId = paneSpace?.id ?? null;
            return (
              <SpacePane
                key={paneId ?? "__all__"}
                space={paneSpace}
                folderTree={folderTree}
                activeDriveFolderId={activeDriveFolderId}
                canFetch={canFetch}
                shouldFetch={
                  isVisible &&
                  (index === visualIndex ||
                    (warmAdjacentPanes && Math.abs(index - visualIndex) === 1))
                }
                search={search}
                debouncedSearch={debouncedSearch}
                activeIds={activeIds}
                isActiveSpace={index === activeSpaceIndex}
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
  const peekNewMenuOpenRef = useRef(false);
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
      peekNewMenuOpenRef.current = false;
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
    disabled: () => peekAccountMenuOpenRef.current || peekNewMenuOpenRef.current,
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
        !peekNewMenuOpenRef.current &&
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
              if (
                !hoveredRef.current &&
                !peekAccountMenuOpenRef.current &&
                !peekNewMenuOpenRef.current
              ) {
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
                onUploadFolder={
                  props.onUploadFolder
                    ? () => {
                        setPeeking(false);
                        props.onUploadFolder?.();
                      }
                    : undefined
                }
                onCreateDeck={
                  props.onCreateDeck
                    ? () => {
                        setPeeking(false);
                        props.onCreateDeck?.();
                      }
                    : undefined
                }
                onCreateNote={
                  props.onCreateNote
                    ? () => {
                        setPeeking(false);
                        props.onCreateNote?.();
                      }
                    : undefined
                }
                onOpenAiBridge={
                  props.onOpenAiBridge
                    ? () => {
                        setPeeking(false);
                        props.onOpenAiBridge?.();
                      }
                    : undefined
                }
                onImportFlashcards={
                  props.onImportFlashcards
                    ? () => {
                        setPeeking(false);
                        props.onImportFlashcards?.();
                      }
                    : undefined
                }
                onOpenCameraSnap={
                  props.onOpenCameraSnap
                    ? () => {
                        setPeeking(false);
                        props.onOpenCameraSnap?.();
                      }
                    : undefined
                }
                onCreateSpace={() => {
                  setPeeking(false);
                  props.onCreateSpace();
                }}
                onCreateSubfolder={
                  props.onCreateSubfolder
                    ? (parentId) => {
                        setPeeking(false);
                        props.onCreateSubfolder?.(parentId);
                      }
                    : undefined
                }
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
                onNewMenuOpenChange={(isOpen) => {
                  peekNewMenuOpenRef.current = isOpen;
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
