import { Fragment, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Columns2, Hash } from "lucide-react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FolderInput,
  Globe,
  History,
  KeyRound,
  Laptop,
  Link2,
  Lock,
  Minus,
  Moon,
  MoreVertical,
  Pencil,
  Plus,
  Sun,
  Sync,
  Trash,
  Upload,
} from "kubai-icons-react/line";
import type {
  DocumentMetadata,
  DocumentStateSummary,
  FolderRecord,
  WorkspaceEntitlementsSummary,
  WorkspaceFeatureUsageSummary,
  WorkspaceTagSummary,
} from "../../../../../packages/contracts/src/index";
import { HashtagEditor, HashtagList } from "@/components/hashtag";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button, buttonVariants } from "@/components/ui/button";
import { SidebarIcon } from "@/components/ui/sidebar-icon";
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLink,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FilePreviewStage } from "@/components/file-preview-stage";
import { NewActionMenu } from "@/components/new-action-menu";
import { PreviewStage } from "@/components/preview-stage";
import { SpaceIcon } from "@/components/space-icon";
import { SplitReferencePane } from "@/components/split-reference-pane";
import { buildFolderTreeIndex, getFileBadge } from "@/lib/folder-tree";
import { lazyWithRetry } from "@/lib/lazy-import";
const QuizPlayer = lazyWithRetry(() =>
  import("@/components/quiz/quiz-player").then((m) => ({
    default: m.QuizPlayer,
  })),
);
const StarterQuizHandoffCard = lazyWithRetry(() =>
  import("@/components/quiz/starter-quiz-handoff-card").then((m) => ({
    default: m.StarterQuizHandoffCard,
  })),
);
const DeckPlayer = lazyWithRetry(() =>
  import("@/components/deck/deck-player").then((m) => ({
    default: m.DeckPlayer,
  })),
);
import { useDismissable } from "@/hooks/use-dismissable";
import {
  clampPreviewZoom,
  MAX_PREVIEW_ZOOM,
  MIN_PREVIEW_ZOOM,
} from "@/hooks/use-preview-zoom";
import {
  clampTextSize,
  DEFAULT_TEXT_SIZE,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
} from "@/hooks/use-text-size";
import {
  DEFAULT_QUIZ_SHOW_CONFIDENCE,
  DEFAULT_QUIZ_SHOW_FLAG,
} from "@/hooks/use-quiz-preferences";
import type { Theme } from "@/hooks/use-theme";
import { cn, formatBytes, formatDate, formatDateTime } from "@/lib/utils";

interface DocumentDetailProps {
  document: DocumentMetadata;
  allFolders?: FolderRecord[];
  workspaceTags?: WorkspaceTagSummary[];
  entitlements?: WorkspaceEntitlementsSummary;
  featureUsage?: WorkspaceFeatureUsageSummary;
  attemptId?: string;
  states: DocumentStateSummary[];
  isLoadingStates: boolean;
  isSyncing: boolean;
  selectedStateId: string | null;
  previewUrl: string | null;
  openUrl: string;
  reloadNonce: number;
  previewZoom: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  textSize?: number;
  canIncreaseTextSize?: boolean;
  canDecreaseTextSize?: boolean;
  quizShowFlag?: boolean;
  quizShowConfidence?: boolean;
  onToggleQuizShowFlag?: () => void;
  onToggleQuizShowConfidence?: () => void;
  onQuizStart?: () => void;
  isReplacing: boolean;
  isUploading: boolean;
  isUpdatingVisibility: boolean;
  sidebarCollapsed: boolean;
  isMobile: boolean;
  animateHeader: boolean;
  theme: Theme;
  onSelectState: (stateId: string | null) => void;
  onRefreshStates: () => void;
  onSyncNow: () => void;
  onRequestDeleteState: (state: DocumentStateSummary) => void;
  onToggleVisibility: () => void;
  onOpenShare: () => void;
  onOpenVersionHistory: () => void;
  onOpenUpgrade: () => void;
  onToggleSidebar: () => void;
  onGoHome: () => void;
  onOpenStudyInsights?: () => void;
  currentFolderName?: string | null;
  onCreateSpace?: () => void;
  onCreateFolder?: () => void;
  onCreateDeck?: () => void;
  onCreateNote?: () => void;
  onOpenAiBridge?: (
    sourceDoc?: DocumentMetadata | null,
    initialStep?: "copy" | "paste",
  ) => void;
  onUpload: () => void;
  onUploadFolder?: () => void;
  onImportFlashcards?: () => void;
  onOpenCameraSnap?: () => void;
  onToggleTheme: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoom: (zoom: number) => void;
  onResetZoom: () => void;
  onIncreaseTextSize?: () => void;
  onDecreaseTextSize?: () => void;
  onSetTextSize?: (size: number) => void;
  onResetTextSize?: () => void;
  onOpenRename: () => void;
  onOpenMoveToSpace?: () => void;
  onTriggerReplace: () => void;
  onCopyUrl: () => void;
  onCopyId: () => void;
  onOpenDelete: () => void;
  onChangeAttemptId: (attemptId: string | null) => void;
  onNavigateFolder?: (spaceId: string, folderId?: string) => void;
  onOpenDocument?: (documentId: string) => void;
  onOpenMcpSettings?: () => void;
  onUpdateDescription?: (
    doc: DocumentMetadata,
    description: string | null,
  ) => void;
  onUpdateTags?: (doc: DocumentMetadata, tags: string[]) => void;
  splitDocumentId?: string | null;
  splitSide?: "left" | "right";
  splitInitialDocument?: DocumentMetadata;
  availableSplitDocs?: DocumentMetadata[];
  isDraggingBonsaiDoc?: boolean;
  onOpenSplit?: (documentId: string, side: "left" | "right") => void;
  onSwapSplit?: () => void;
  onFocusSplitDoc?: (doc: DocumentMetadata) => void;
  onCloseSplit?: () => void;
}

export function DocumentDetail({
  document: doc,
  allFolders = [],
  workspaceTags = [],
  entitlements,
  featureUsage,
  attemptId,
  states,
  isLoadingStates,
  isSyncing,
  selectedStateId,
  previewUrl,
  openUrl,
  reloadNonce,
  previewZoom,
  canZoomIn,
  canZoomOut,
  textSize = DEFAULT_TEXT_SIZE,
  canIncreaseTextSize = true,
  canDecreaseTextSize = true,
  quizShowFlag = DEFAULT_QUIZ_SHOW_FLAG,
  quizShowConfidence = DEFAULT_QUIZ_SHOW_CONFIDENCE,
  onToggleQuizShowFlag,
  onToggleQuizShowConfidence,
  onQuizStart,
  isReplacing,
  isUploading,
  isUpdatingVisibility,
  sidebarCollapsed,
  isMobile,
  animateHeader,
  theme,
  onSelectState,
  onRefreshStates,
  onSyncNow,
  onRequestDeleteState,
  onToggleVisibility,
  onOpenShare,
  onOpenVersionHistory,
  onOpenUpgrade,
  onToggleSidebar,
  onGoHome,
  onOpenStudyInsights,
  currentFolderName,
  onCreateSpace,
  onCreateFolder,
  onCreateDeck,
  onCreateNote,
  onOpenAiBridge,
  onUpload,
  onUploadFolder,
  onImportFlashcards,
  onOpenCameraSnap,
  onToggleTheme,
  onZoomIn,
  onZoomOut,
  onSetZoom,
  onResetZoom,
  onIncreaseTextSize,
  onDecreaseTextSize,
  onSetTextSize,
  onResetTextSize,
  onOpenRename,
  onOpenMoveToSpace,
  onTriggerReplace,
  onCopyUrl,
  onCopyId,
  onOpenDelete,
  onChangeAttemptId,
  onNavigateFolder,
  onOpenDocument,
  onOpenMcpSettings,
  onUpdateDescription,
  onUpdateTags,
  splitDocumentId = null,
  splitSide = "right",
  splitInitialDocument,
  availableSplitDocs = [],
  isDraggingBonsaiDoc = false,
  onOpenSplit,
  onSwapSplit,
  onFocusSplitDoc,
  onCloseSplit,
}: DocumentDetailProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [splitPickerOpen, setSplitPickerOpen] = useState(false);
  const [syncMenuOpen, setSyncMenuOpen] = useState(false);
  const [metaOpen, setMetaOpen] = useState(false);
  const [editingMetaTags, setEditingMetaTags] = useState(false);
  const [metaTagsDraft, setMetaTagsDraft] = useState<string[]>(doc.tags);
  const [zoomDraft, setZoomDraft] = useState(String(previewZoom));
  const [textSizeDraft, setTextSizeDraft] = useState(String(textSize));
  const [quizViewMode, setQuizViewMode] = useState<"single" | "all">(() => {
    try {
      const raw = window.localStorage.getItem("hd-quiz-view-mode");
      if (raw === "all" || raw === "single") return raw;
    } catch {
      // ignore storage errors
    }
    return "single";
  });
  const handleChangeQuizViewMode = (nextMode: "single" | "all") => {
    setQuizViewMode(nextMode);
    try {
      window.localStorage.setItem("hd-quiz-view-mode", nextMode);
    } catch {
      // ignore storage errors
    }
  };
  const [dropSide, setDropSide] = useState<"left" | "right" | null>(null);
  const [splitRatio, setSplitRatio] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("bonsai.splitRatio"));
      if (Number.isFinite(saved) && saved >= 28 && saved <= 72) return saved;
    } catch {
      // ignore storage errors
    }
    return 50;
  });
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const metaWrapRef = useRef<HTMLDivElement>(null);

  const hasSplit = Boolean(splitDocumentId && splitDocumentId !== doc.id);

  useEffect(() => {
    if (!isDraggingBonsaiDoc) {
      setDropSide(null);
    }
  }, [isDraggingBonsaiDoc]);

  useEffect(() => {
    if (!isResizingSplit) return;
    const handlePointerMove = (event: PointerEvent) => {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((event.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(72, Math.max(28, pct));
      setSplitRatio(clamped);
    };
    const handlePointerUp = () => {
      setIsResizingSplit(false);
      try {
        localStorage.setItem("bonsai.splitRatio", String(Math.round(splitRatio)));
      } catch {
        // ignore
      }
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isResizingSplit, splitRatio]);

  useEffect(() => {
    setZoomDraft(String(previewZoom));
  }, [previewZoom, menuOpen]);

  useEffect(() => {
    setTextSizeDraft(String(textSize));
  }, [textSize, menuOpen]);

  const commitTextSizeDraft = () => {
    if (!onSetTextSize) return;
    const cleaned = textSizeDraft.replace(/%/g, "").trim();
    if (!cleaned) {
      setTextSizeDraft(String(textSize));
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      setTextSizeDraft(String(textSize));
      return;
    }
    const clamped = clampTextSize(parsed);
    onSetTextSize(clamped);
    setTextSizeDraft(String(clamped));
  };

  const commitZoomDraft = () => {
    const cleaned = zoomDraft.replace(/%/g, "").trim();
    if (!cleaned) {
      setZoomDraft(String(previewZoom));
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      setZoomDraft(String(previewZoom));
      return;
    }
    const clamped = clampPreviewZoom(parsed);
    onSetZoom(clamped);
    setZoomDraft(String(clamped));
  };

  useEffect(() => {
    setMenuOpen(false);
    setSyncMenuOpen(false);
    setMetaOpen(false);
    setEditingMetaTags(false);
    setMetaTagsDraft(doc.tags);
  }, [doc.id]);

  useEffect(() => {
    if (!editingMetaTags) {
      setMetaTagsDraft(doc.tags);
    }
  }, [doc.tags, editingMetaTags]);

  useDismissable({
    open: metaOpen,
    refs: [metaWrapRef],
    onClose: () => setMetaOpen(false),
    restoreFocus: () =>
      metaWrapRef.current?.querySelector<HTMLButtonElement>("button")?.focus(),
  });

  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  const formattedSize = formatBytes(doc.sizeBytes);
  const formattedUpdated = formatDate(doc.updatedAt);
  const selectedState = selectedStateId
    ? states.find((item) => item.id === selectedStateId)
    : undefined;
  const isUnlisted = doc.visibility === "unlisted";
  const isQuiz = doc.kind === "quiz";
  const isDeck = doc.kind === "deck";
  const isStudyFile = doc.kind === "file";
  const showLeftControls = isMobile || sidebarCollapsed;
  const showRightControls = !isMobile && sidebarCollapsed;

  const folderTree = useMemo(
    () => buildFolderTreeIndex(allFolders),
    [allFolders],
  );
  const folderPath = useMemo(
    () => (doc.folderId ? folderTree.getPath(doc.folderId) : []),
    [folderTree, doc.folderId],
  );
  const rootSpace = folderPath[0] ?? null;
  const parentFolder = folderPath[folderPath.length - 1] ?? null;
  const visibleCrumbs = useMemo<Array<FolderRecord | "ellipsis">>(() => {
    if (folderPath.length <= 3) return folderPath;
    return [folderPath[0], "ellipsis", ...folderPath.slice(-2)];
  }, [folderPath]);

  const isRetryDrill =
    isQuiz &&
    !doc.folderId &&
    Boolean(doc.tags?.some((t) => t.toLowerCase() === "retry-drill"));

  const handleGoBack = () => {
    if (isQuiz && attemptId) {
      onChangeAttemptId(null);
      return;
    }
    if (isRetryDrill && onOpenStudyInsights) {
      onOpenStudyInsights();
      return;
    }
    if (rootSpace && parentFolder && onNavigateFolder) {
      onNavigateFolder(
        rootSpace.id,
        parentFolder.id === rootSpace.id ? undefined : parentFolder.id,
      );
      return;
    }
    onGoHome();
  };

  return (
    <div id="selected" className="flex h-full min-h-0 flex-1 flex-col bg-frame">
      <header className="flex h-[50px] shrink-0 items-center justify-between gap-2 bg-frame px-2.5 sm:gap-3 sm:px-3">
        <div className="flex min-w-0 flex-1 items-center">
          <div
            data-open={showLeftControls}
            data-animate={animateHeader}
            aria-hidden={!showLeftControls}
            inert={!showLeftControls}
            className={cn(
              "header-slot",
              showLeftControls ? "mr-1.5 sm:mr-2" : "mr-0",
            )}
          >
            <div className="header-slot-inner gap-1.5 sm:gap-2">
              <Button
                id={sidebarCollapsed ? "toggle-sidebar" : undefined}
                type="button"
                variant="ghost"
                size="icon"
                aria-label={
                  sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
                }
                aria-expanded={!sidebarCollapsed}
                aria-controls="library"
                title={
                  sidebarCollapsed
                    ? "Expand sidebar (⌘B)"
                    : "Collapse sidebar (⌘B)"
                }
                onClick={onToggleSidebar}
                className="shrink-0"
              >
                <SidebarIcon
                  open={!sidebarCollapsed}
                  className="h-4 w-4"
                  aria-hidden="true"
                />
              </Button>
              <a
                href="/"
                aria-label="Bonsai home"
                title="Bonsai home"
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
                className="hidden shrink-0 items-center rounded-md p-0.5 no-underline transition-colors hover:bg-surface-hover sm:flex"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/95 p-0.5 ring-1 ring-black/10">
                  <BonsaiMark className="h-5 w-5" />
                </span>
              </a>
              <span
                aria-hidden="true"
                className="hidden shrink-0 text-[15px] text-border-hover select-none sm:inline"
              >
                /
              </span>
            </div>
          </div>

          <nav
            aria-label="Document location"
            className={cn(
              "flex min-w-0 items-center gap-0.5 transition-[padding] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] sm:gap-1",
              !showLeftControls && "pl-0.5",
            )}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={
                isQuiz && attemptId
                  ? `Back to ${doc.title}`
                  : parentFolder
                    ? `Back to ${parentFolder.name}`
                    : "Back to Spaces"
              }
              title={
                isQuiz && attemptId
                  ? `Back to ${doc.title}`
                  : parentFolder
                    ? `Back to ${parentFolder.name}`
                    : "Back to Spaces"
              }
              onClick={handleGoBack}
              className="shrink-0 text-muted-foreground hover:text-foreground sm:hidden"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>

            {visibleCrumbs.length > 0 && rootSpace && onNavigateFolder ? (
              <div className="hidden min-w-0 shrink items-center gap-0.5 sm:flex">
                {visibleCrumbs.map((crumb, idx) => (
                  <Fragment
                    key={crumb === "ellipsis" ? `ellipsis-${idx}` : crumb.id}
                  >
                    {idx > 0 ? (
                      <span
                        aria-hidden="true"
                        className="shrink-0 px-0.5 text-[14px] text-muted-foreground/45 select-none"
                      >
                        /
                      </span>
                    ) : null}
                    {crumb === "ellipsis" ? (
                      <span
                        aria-hidden="true"
                        className="shrink-0 px-1 text-[13px] text-muted-foreground select-none"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        type="button"
                        title={`Open ${crumb.name}`}
                        onClick={() =>
                          onNavigateFolder(
                            rootSpace.id,
                            crumb.id === rootSpace.id ? undefined : crumb.id,
                          )
                        }
                        className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-1.5 py-1 text-[13.5px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                      >
                        <SpaceIcon
                          icon={crumb.icon}
                          className="h-3.5 w-3.5 shrink-0"
                          emojiClassName="text-[13px] leading-none"
                          showFallbackFolder={false}
                        />
                        <span className="max-w-[140px] truncate">
                          {crumb.name}
                        </span>
                      </button>
                    )}
                  </Fragment>
                ))}
                <span
                  aria-hidden="true"
                  className="shrink-0 px-0.5 text-[14px] text-muted-foreground/45 select-none"
                >
                  /
                </span>
              </div>
            ) : isRetryDrill && onOpenStudyInsights ? (
              <div className="hidden shrink-0 items-center gap-0.5 sm:flex">
                <button
                  type="button"
                  title="Back to Greenhouse"
                  onClick={onOpenStudyInsights}
                  className="inline-flex cursor-pointer items-center rounded-md border-0 bg-transparent px-1.5 py-1 text-[13.5px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  Greenhouse
                </button>
                <span
                  aria-hidden="true"
                  className="shrink-0 px-0.5 text-[14px] text-muted-foreground/45 select-none"
                >
                  /
                </span>
              </div>
            ) : !showLeftControls ? (
              <div className="hidden shrink-0 items-center gap-0.5 sm:flex">
                <button
                  type="button"
                  title="Back to Spaces"
                  onClick={onGoHome}
                  className="inline-flex cursor-pointer items-center rounded-md border-0 bg-transparent px-1.5 py-1 text-[13.5px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  Spaces
                </button>
                <span
                  aria-hidden="true"
                  className="shrink-0 px-0.5 text-[14px] text-muted-foreground/45 select-none"
                >
                  /
                </span>
              </div>
            ) : null}

            <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
              {isQuiz && attemptId ? (
                <button
                  type="button"
                  onClick={() => onChangeAttemptId(null)}
                  title={`Back to ${doc.title} overview`}
                  className="inline-flex min-w-0 cursor-pointer items-center rounded-md border-0 bg-transparent px-1.5 py-1 text-left transition-colors hover:bg-surface-hover"
                >
                  <h2
                    id="title"
                    title={doc.title}
                    className="m-0 truncate text-[14px] font-semibold tracking-[-0.25px] text-foreground sm:text-[14.5px]"
                  >
                    {doc.title}
                  </h2>
                </button>
              ) : (
                <h2
                  id="title"
                  title={doc.title}
                  className="m-0 truncate px-1 text-[14px] font-semibold tracking-[-0.25px] sm:text-[14.5px]"
                >
                  {doc.title}
                </h2>
              )}
              <Button
                id="rename"
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Rename document"
                title="Rename document"
                onClick={onOpenRename}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>

              <div
                ref={metaWrapRef}
                className="relative hidden shrink-0 sm:block"
              >
              <button
                id="meta"
                type="button"
                aria-label="Document details"
                aria-expanded={metaOpen}
                aria-controls="meta-popover"
                title={`${doc.filename} · ${formattedSize} · v${doc.version} · Updated ${formattedUpdated}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuOpen(false);
                  setSyncMenuOpen(false);
                  setMetaOpen((prev) => !prev);
                }}
                className={cn(
                  "ml-0.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-[11px] leading-none font-medium whitespace-nowrap transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-secondary",
                  metaOpen
                    ? "border-border-hover bg-surface-hover text-secondary"
                    : "border-border bg-surface-elevated text-muted-foreground",
                )}
              >
                <span>v{doc.version}</span>
                <span aria-hidden="true">·</span>
                <span>{formattedSize}</span>
              </button>

              <div
                id="meta-popover"
                role="region"
                aria-label="Document metadata"
                aria-hidden={!metaOpen}
                inert={!metaOpen}
                data-open={metaOpen}
                data-origin="top-left"
                className="hd-popover actions-menu-surface absolute top-[calc(100%+6px)] left-0 z-30 min-w-[260px] rounded-lg border border-border-strong bg-surface-elevated px-3 py-2.5"
              >
                <dl className="m-0 grid grid-cols-[68px_1fr] gap-x-2.5 gap-y-1.5 text-[11.5px]">
                  <dt className="text-muted-foreground">Filename</dt>
                  <dd className="m-0 font-mono text-[11px] break-all text-foreground">
                    {doc.filename}
                  </dd>
                  <dt className="text-muted-foreground">Size</dt>
                  <dd className="m-0 text-foreground">{formattedSize}</dd>
                  <dt className="text-muted-foreground">Version</dt>
                  <dd className="m-0 text-foreground">v{doc.version}</dd>
                  <dt className="text-muted-foreground">Access</dt>
                  <dd className="m-0 text-foreground capitalize">
                    {doc.visibility}
                  </dd>
                  <dt className="text-muted-foreground">Updated</dt>
                  <dd className="m-0 text-foreground">{formattedUpdated}</dd>
                  <dt className="text-muted-foreground">Doc ID</dt>
                  <dd className="m-0 font-mono text-[11px] break-all text-foreground">
                    {doc.id}
                  </dd>
                </dl>
                <div className="mt-2.5 border-t border-border pt-2">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <Hash className="h-3 w-3" aria-hidden="true" />
                      Hashtags
                    </span>
                    {onUpdateTags && !editingMetaTags ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMetaTagsDraft(doc.tags);
                          setEditingMetaTags(true);
                        }}
                        className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-medium text-primary-text hover:underline"
                      >
                        {doc.tags.length > 0 ? "Edit" : "+ Add"}
                      </button>
                    ) : null}
                  </div>
                  {editingMetaTags && onUpdateTags ? (
                    <div className="flex flex-col gap-2">
                      <HashtagEditor
                        tags={metaTagsDraft}
                        onChange={setMetaTagsDraft}
                        suggestions={workspaceTags.map((t) => t.tag)}
                        compact
                      />
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setMetaTagsDraft(doc.tags);
                            setEditingMetaTags(false);
                          }}
                          className="h-6 px-2 text-[11px]"
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            onUpdateTags(doc, metaTagsDraft);
                            setEditingMetaTags(false);
                          }}
                          className="h-6 px-2 text-[11px]"
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  ) : doc.tags.length > 0 ? (
                    <HashtagList tags={doc.tags} size="xs" />
                  ) : (
                    <p className="m-0 text-[11px] text-muted-foreground">
                      No hashtags yet.
                    </p>
                  )}
                </div>
                <div className="mt-2.5 border-t border-border pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMetaOpen(false);
                      onOpenVersionHistory();
                    }}
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-[11.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
                  >
                    <History className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>Version history</span>
                  </button>
                </div>
              </div>
            </div>
            </div>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div
            data-side="right"
            data-open={showRightControls}
            data-animate={animateHeader}
            aria-hidden={!showRightControls}
            inert={!showRightControls}
            className="header-slot hidden md:grid"
          >
            <div className="header-slot-inner gap-1.5">
              <NewActionMenu
                variant="icon"
                align="right"
                id={showRightControls ? "upload" : undefined}
                testId="document-header-new-btn"
                menuTestIdPrefix="document-header-new-menu"
                isUploading={isUploading}
                currentFolderName={currentFolderName}
                onCreateSpace={onCreateSpace}
                onCreateFolder={onCreateFolder}
                onCreateDeck={onCreateDeck}
                onCreateNote={onCreateNote}
                onOpenAiBridge={
                  onOpenAiBridge ? () => onOpenAiBridge(null, "copy") : undefined
                }
                onUploadFiles={onUpload}
                onUploadFolder={onUploadFolder}
                onImportFlashcards={onImportFlashcards}
                onOpenCameraSnap={onOpenCameraSnap}
              />
              <Button
                id={showRightControls ? "toggle-theme" : undefined}
                type="button"
                variant="ghost"
                size="icon"
                aria-label={themeLabel}
                title={themeLabel}
                onClick={onToggleTheme}
              >
                {theme === "light" ? (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
              <span
                aria-hidden="true"
                className="mx-0.5 h-[18px] w-px bg-border"
              />
            </div>
          </div>

          {!isQuiz && !isDeck && !isStudyFile ? (
            <>
              <DropdownMenu
                id="sync-versions-menu-wrap"
            menuId="sync-versions-menu"
            open={syncMenuOpen}
            onOpenChange={setSyncMenuOpen}
            menuClassName="w-[min(310px,calc(100vw-20px))]"
            trigger={
              <Button
                id="sync-versions"
                type="button"
                variant="default"
                aria-label="Cloud synced versions"
                aria-haspopup="menu"
                aria-expanded={syncMenuOpen}
                aria-controls="sync-versions-menu"
                title="View cloud-synced versions"
                onClick={(event) => {
                  event.stopPropagation();
                  setMetaOpen(false);
                  setMenuOpen(false);
                  const next = !syncMenuOpen;
                  setSyncMenuOpen(next);
                  if (next) onRefreshStates();
                }}
                className={cn(
                  "h-[30px] gap-1.5 px-2 sm:px-2.5",
                  selectedState
                    ? "border-primary-border! bg-primary-soft! text-primary-text!"
                    : syncMenuOpen
                      ? "border-border-hover! bg-surface-hover! text-foreground!"
                      : "text-secondary! hover:text-foreground!",
                )}
              >
                <Cloud className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {selectedState
                    ? `Synced · ${selectedState.id.slice(0, 6)}`
                    : "Cloud sync"}
                </span>
                {!selectedState && states.length > 0 ? (
                  <span className="rounded-full bg-surface-hover px-1.5 py-0.5 font-mono text-[10px] leading-none text-foreground">
                    {states.length}
                  </span>
                ) : null}
                <ChevronDown
                  className="h-3 w-3 shrink-0 opacity-70"
                  aria-hidden="true"
                />
              </Button>
            }
          >
            <div className="mb-1 flex items-center justify-between gap-2 border-b border-border px-2.5 pt-1.5 pb-2">
              <div className="min-w-0">
                <div className="text-[11.5px] font-semibold text-foreground">
                  Cloud synced versions
                </div>
                <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                  {states.length === 0
                    ? "No synced states yet"
                    : `${states.length} synced ${states.length === 1 ? "version" : "versions"}`}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Refresh synced versions"
                title="Refresh synced versions"
                onClick={(event) => {
                  event.stopPropagation();
                  onRefreshStates();
                }}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                <Sync
                  className={cn(
                    "h-3.5 w-3.5",
                    isLoadingStates && "animate-spin",
                  )}
                  trigger="parent"
                  aria-hidden="true"
                />
              </Button>
            </div>

            <DropdownMenuItem
              id="sync-version-local"
              onClick={() => {
                setSyncMenuOpen(false);
                onSelectState(null);
              }}
              className="justify-between py-2"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Laptop
                  className="h-3.5 w-3.5 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-foreground">
                    Local (this device)
                  </span>
                  <span className="block truncate text-[10.5px] font-normal text-muted-foreground">
                    Default browser storage
                  </span>
                </span>
              </span>
              {!selectedState ? (
                <Check
                  className="h-3.5 w-3.5 shrink-0 text-primary-text"
                  aria-hidden="true"
                />
              ) : null}
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <div className="library-scroll flex max-h-[260px] flex-col gap-0.5 overflow-y-auto">
              {isLoadingStates && states.length === 0 ? (
                <div className="px-2.5 py-4 text-center text-[11.5px] text-muted-foreground">
                  Loading synced versions…
                </div>
              ) : states.length === 0 ? (
                <div className="px-2.5 py-3 text-center text-[11.5px] leading-[1.5] whitespace-normal text-muted-foreground">
                  No cloud-synced versions yet. Sync now to save your progress
                  to the cloud.
                </div>
              ) : (
                states.map((item) => {
                  const active = item.id === selectedState?.id;
                  const shortId = item.id.slice(0, 8);
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "flex items-center gap-1 rounded-[5px] transition-colors",
                        active ? "bg-primary-soft" : "hover:bg-surface-hover",
                      )}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setSyncMenuOpen(false);
                          onSelectState(item.id);
                        }}
                        className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 border-0 bg-transparent px-2.5 py-2 text-left"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Cloud
                            className={cn(
                              "h-3.5 w-3.5 shrink-0",
                              active ? "text-primary-text" : "text-secondary",
                            )}
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate font-mono text-[11.5px] font-medium text-foreground">
                                {item.mode === "account"
                                  ? "Account sync"
                                  : shortId}
                              </span>
                              <span className="shrink-0 rounded border border-border bg-surface px-1 py-[1px] font-mono text-[10px] leading-none text-muted-foreground">
                                v{item.version}
                              </span>
                            </span>
                            <span className="mt-0.5 block truncate text-[10.5px] font-normal text-muted-foreground">
                              {formatBytes(item.sizeBytes)} ·{" "}
                              {formatDateTime(item.updatedAt)}
                            </span>
                          </span>
                        </span>
                        {active ? (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-primary-text"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                      <div className="mr-1 flex shrink-0 items-center gap-0.5">
                        <a
                          href={item.viewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open synced version ${shortId} in new tab`}
                          title="Open synced version in new tab"
                          onClick={() => setSyncMenuOpen(false)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-muted-foreground no-underline transition-colors hover:bg-surface-active hover:text-foreground"
                        >
                          <ExternalLink
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </a>
                        <button
                          type="button"
                          aria-label={`Delete synced version ${shortId}`}
                          title="Delete synced version"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSyncMenuOpen(false);
                            onRequestDeleteState(item);
                          }}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent text-muted-foreground transition-colors hover:bg-destructive-bg hover:text-destructive"
                        >
                          <Trash className="h-3 w-3" trigger="parent" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <DropdownMenuSeparator />

            <div className="p-1.5">
              <Button
                id="sync-now-btn"
                type="button"
                variant="primary"
                disabled={isSyncing || !previewUrl}
                onClick={(event) => {
                  event.stopPropagation();
                  onSyncNow();
                }}
                className="h-8 w-full justify-center gap-1.5 text-xs"
              >
                <Cloud className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isSyncing
                    ? "Syncing…"
                    : selectedState
                      ? "Sync now"
                      : "Sync to cloud"}
                </span>
              </Button>
            </div>
          </DropdownMenu>

          <a
            id="open"
            href={openUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open page"
            title="Open page in new tab (⌘M)"
            className={cn(
              buttonVariants({ variant: "primary" }),
              "h-[30px] w-[30px] p-0 no-underline sm:h-auto sm:w-auto sm:px-3 sm:py-[7px]",
            )}
          >
            <span className="hidden sm:inline">Open page</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
            </>
          ) : isStudyFile ? (
            <a
              id="download-primary"
              href={doc.downloadUrl}
              download={doc.filename}
              aria-label="Download file"
              title={`Download ${doc.filename}`}
              className={cn(
                buttonVariants({ variant: "primary" }),
                "h-[30px] gap-1.5 px-2.5 no-underline",
              )}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Download</span>
            </a>
          ) : isUnlisted ? (
            <a
              id="open"
              href={openUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open public quiz"
              title="Open unlisted quiz link in new tab"
              className={cn(
                buttonVariants({ variant: "default" }),
                "h-[30px] gap-1.5 px-2.5 no-underline",
              )}
            >
              <Globe className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
              <span className="hidden sm:inline">Public link</span>
              <ExternalLink className="h-3 w-3 opacity-75" aria-hidden="true" />
            </a>
          ) : null}

          <DropdownMenu
            id="split-picker-wrap"
            menuId="split-picker-menu"
            open={splitPickerOpen}
            onOpenChange={setSplitPickerOpen}
            menuClassName="min-w-[256px] max-w-[calc(100vw-20px)]"
            trigger={
              <Button
                id="split-view-btn"
                type="button"
                variant="default"
                size="icon"
                aria-label={hasSplit ? "Split view options" : "Open split view"}
                title={
                  hasSplit
                    ? "Split view active (click to switch or close)"
                    : "Open a reference side-by-side (or drag any file onto the screen)"
                }
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuOpen(false);
                  setMetaOpen(false);
                  setSyncMenuOpen(false);
                  setSplitPickerOpen((prev) => !prev);
                }}
                className={cn(
                  "hidden md:inline-flex",
                  hasSplit || splitPickerOpen
                    ? "border-primary-border! bg-primary-soft! text-primary-text!"
                    : "text-secondary! hover:text-foreground!",
                )}
              >
                <Columns2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            }
          >
            <div className="mb-1 border-b border-border px-2.5 pt-1.5 pb-2">
              <div className="text-[11.5px] font-semibold text-foreground">
                Split View Reference
              </div>
              <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                Pick a file or drag any sidebar file onto the screen.
              </div>
            </div>
            {hasSplit && onCloseSplit ? (
              <>
                <DropdownMenuItem
                  onClick={() => {
                    setSplitPickerOpen(false);
                    onCloseSplit();
                  }}
                >
                  <span>Close split view</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            ) : null}
            <div className="max-h-60 overflow-y-auto py-0.5">
              {availableSplitDocs.filter((d) => d.id !== doc.id).length ===
              0 ? (
                <div className="px-2.5 py-2 text-[11.5px] text-muted-foreground">
                  No other files available yet.
                </div>
              ) : (
                availableSplitDocs
                  .filter((d) => d.id !== doc.id)
                  .slice(0, 14)
                  .map((item) => {
                    const badge = getFileBadge(item);
                    const active = splitDocumentId === item.id;
                    return (
                      <DropdownMenuItem
                        key={item.id}
                        onClick={() => {
                          setSplitPickerOpen(false);
                          onOpenSplit?.(item.id, "right");
                        }}
                      >
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center rounded px-1 py-0.5 font-mono text-[9px] font-semibold",
                            badge.className,
                          )}
                        >
                          {badge.shortLabel}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {item.title}
                        </span>
                        {active ? (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-primary-text"
                            aria-hidden="true"
                          />
                        ) : null}
                      </DropdownMenuItem>
                    );
                  })
              )}
            </div>
          </DropdownMenu>

          <DropdownMenu
            id="actions-menu-wrap"
            menuId="actions-menu"
            open={menuOpen}
            onOpenChange={setMenuOpen}
            menuClassName="min-w-[224px] max-w-[calc(100vw-20px)]"
            trigger={
              <Button
                id="more-actions"
                type="button"
                variant="default"
                size="icon"
                aria-label="Document options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls="actions-menu"
                title="Document options"
                onClick={(event) => {
                  event.stopPropagation();
                  setMetaOpen(false);
                  setSyncMenuOpen(false);
                  setMenuOpen((prev) => !prev);
                }}
                className={cn(
                  menuOpen
                    ? "border-border-hover! bg-surface-hover! text-foreground!"
                    : "text-secondary! hover:text-foreground!",
                )}
              >
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </Button>
            }
          >
            <div className="mb-1 border-b border-border px-2.5 pt-1.5 pb-2">
              <div className="font-mono text-[11px] break-all text-foreground">
                {doc.filename}
              </div>
              <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                {formattedSize} · v{doc.version} · Updated {formattedUpdated}
              </div>
            </div>
            {isQuiz || isDeck ? (
              onSetTextSize ? (
                <>
                  <div
                    role="group"
                    aria-label="Text size"
                    className="flex flex-col gap-1.5 px-2 py-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Text size
                      </span>
                      {textSize !== DEFAULT_TEXT_SIZE ? (
                        <button
                          id="text-size-reset"
                          type="button"
                          aria-label="Reset text size"
                          title="Reset text size to 100% (⌘⇧0)"
                          onClick={onResetTextSize}
                          className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-medium text-primary-text transition-colors hover:underline"
                        >
                          Reset
                        </button>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="font-mono text-[10px] text-muted-foreground"
                        >
                          ⌘⇧−/+
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        id="text-size-decrease"
                        type="button"
                        disabled={!canDecreaseTextSize}
                        aria-label="Decrease text size"
                        title="Decrease text size (⌘⇧-)"
                        onClick={onDecreaseTextSize}
                        className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border disabled:hover:bg-surface disabled:hover:text-secondary"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <label className="flex h-7 min-w-0 flex-1 items-center rounded-md border border-border-strong bg-background px-2 transition-colors focus-within:border-border-focus">
                        <input
                          id="text-size-input"
                          type="text"
                          inputMode="numeric"
                          aria-label="Text size percentage"
                          title={`Enter text size percentage (${MIN_TEXT_SIZE}%–${MAX_TEXT_SIZE}%)`}
                          value={textSizeDraft}
                          onFocus={(event) => event.currentTarget.select()}
                          onChange={(event) =>
                            setTextSizeDraft(event.target.value)
                          }
                          onBlur={commitTextSizeDraft}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              commitTextSizeDraft();
                              event.currentTarget.blur();
                            } else if (event.key === "Escape") {
                              setTextSizeDraft(String(textSize));
                            } else if (event.key === "ArrowUp") {
                              event.preventDefault();
                              const step = event.shiftKey ? 10 : 5;
                              onSetTextSize(textSize + step);
                            } else if (event.key === "ArrowDown") {
                              event.preventDefault();
                              const step = event.shiftKey ? 10 : 5;
                              onSetTextSize(textSize - step);
                            }
                          }}
                          className="w-full min-w-0 border-0 bg-transparent text-center font-mono text-xs font-medium text-foreground tabular-nums outline-none"
                        />
                        <span
                          aria-hidden="true"
                          className="shrink-0 font-mono text-[11px] text-muted-foreground select-none"
                        >
                          %
                        </span>
                      </label>
                      <button
                        id="text-size-increase"
                        type="button"
                        disabled={!canIncreaseTextSize}
                        aria-label="Increase text size"
                        title="Increase text size (⌘⇧+)"
                        onClick={onIncreaseTextSize}
                        className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border disabled:hover:bg-surface disabled:hover:text-secondary"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {isQuiz ? (
                    <>
                      <div
                        role="group"
                        aria-label="Question view mode"
                        data-testid="quiz-view-mode-toggle"
                        className="flex flex-col gap-1.5 px-2 pt-0.5 pb-1.5"
                      >
                        <span className="px-0.5 text-[11px] font-medium text-muted-foreground">
                          Question view
                        </span>
                        <SegmentedControl
                          value={quizViewMode}
                          onChange={handleChangeQuizViewMode}
                          ariaLabel="Question view mode"
                          fullWidth
                          className="bg-surface text-[11.5px]"
                          buttonClassName="px-2 py-1"
                          options={[
                            {
                              value: "single",
                              label: "One by one",
                              testId: "view-mode-single",
                            },
                            {
                              value: "all",
                              label: "All",
                              testId: "view-mode-all",
                            },
                          ]}
                        />
                      </div>
                      {onToggleQuizShowFlag || onToggleQuizShowConfidence ? (
                        <div
                          role="group"
                          aria-label="Quiz controls"
                          className="flex flex-col gap-1 px-2 pt-0.5 pb-1.5"
                        >
                          <span className="px-0.5 text-[11px] font-medium text-muted-foreground">
                            Question buttons
                          </span>
                          {onToggleQuizShowFlag ? (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={quizShowFlag}
                              data-testid="menu-quiz-show-flag"
                              onClick={onToggleQuizShowFlag}
                              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-left text-[12px] text-foreground transition-colors hover:bg-surface-hover"
                            >
                              <span>Flag button</span>
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors",
                                  quizShowFlag
                                    ? "border-primary bg-primary"
                                    : "border-border-strong bg-surface-elevated",
                                )}
                              >
                                <span
                                  className={cn(
                                    "inline-block h-2.5 w-2.5 rounded-full bg-background shadow-xs transition-transform",
                                    quizShowFlag
                                      ? "translate-x-3.5"
                                      : "translate-x-0.5",
                                  )}
                                />
                              </span>
                            </button>
                          ) : null}
                          {onToggleQuizShowConfidence ? (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={quizShowConfidence}
                              data-testid="menu-quiz-show-confidence"
                              onClick={onToggleQuizShowConfidence}
                              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-left text-[12px] text-foreground transition-colors hover:bg-surface-hover"
                            >
                              <span>Confidence ratings</span>
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors",
                                  quizShowConfidence
                                    ? "border-primary bg-primary"
                                    : "border-border-strong bg-surface-elevated",
                                )}
                              >
                                <span
                                  className={cn(
                                    "inline-block h-2.5 w-2.5 rounded-full bg-background shadow-xs transition-transform",
                                    quizShowConfidence
                                      ? "translate-x-3.5"
                                      : "translate-x-0.5",
                                  )}
                                />
                              </span>
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                  <DropdownMenuSeparator />
                </>
              ) : null
            ) : (
              <>
                <div
                  role="group"
                  aria-label="Preview zoom"
                  className="flex flex-col gap-1.5 px-2 py-1.5"
                >
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Zoom
                </span>
                {previewZoom !== 100 ? (
                  <button
                    id="zoom-reset"
                    type="button"
                    aria-label="Reset preview zoom"
                    title="Reset preview zoom to 100% (⌘⇧0)"
                    onClick={onResetZoom}
                    className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-medium text-primary-text transition-colors hover:underline"
                  >
                    Reset
                  </button>
                ) : (
                  <span
                    aria-hidden="true"
                    className="font-mono text-[10px] text-muted-foreground"
                  >
                    ⌘⇧−/+
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  id="zoom-out"
                  type="button"
                  disabled={!canZoomOut}
                  aria-label="Zoom out preview"
                  title="Zoom out preview (⌘⇧-)"
                  onClick={onZoomOut}
                  className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border disabled:hover:bg-surface disabled:hover:text-secondary"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <label className="flex h-7 min-w-0 flex-1 items-center rounded-md border border-border-strong bg-background px-2 transition-colors focus-within:border-border-focus">
                  <input
                    id="zoom-input"
                    type="text"
                    inputMode="numeric"
                    aria-label="Preview zoom percentage"
                    title={`Enter zoom percentage (${MIN_PREVIEW_ZOOM}%–${MAX_PREVIEW_ZOOM}%)`}
                    value={zoomDraft}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setZoomDraft(event.target.value)}
                    onBlur={commitZoomDraft}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        commitZoomDraft();
                        event.currentTarget.blur();
                      } else if (event.key === "Escape") {
                        setZoomDraft(String(previewZoom));
                      } else if (event.key === "ArrowUp") {
                        event.preventDefault();
                        const step = event.shiftKey ? 10 : 1;
                        onSetZoom(previewZoom + step);
                      } else if (event.key === "ArrowDown") {
                        event.preventDefault();
                        const step = event.shiftKey ? 10 : 1;
                        onSetZoom(previewZoom - step);
                      }
                    }}
                    className="w-full min-w-0 border-0 bg-transparent text-center font-mono text-xs font-medium text-foreground tabular-nums outline-none"
                  />
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-mono text-[11px] text-muted-foreground select-none"
                  >
                    %
                  </span>
                </label>
                <button
                  id="zoom-in"
                  type="button"
                  disabled={!canZoomIn}
                  aria-label="Zoom in preview"
                  title="Zoom in preview (⌘⇧+)"
                  onClick={onZoomIn}
                  className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border disabled:hover:bg-surface disabled:hover:text-secondary"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem
              id="toggle-visibility"
              disabled={isUpdatingVisibility}
              onClick={() => {
                setMenuOpen(false);
                onToggleVisibility();
              }}
            >
              {isUnlisted ? (
                <Lock
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
              ) : (
                <Globe
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
              )}
              <span>
                {isUnlisted ? "Make private" : "Enable unlisted link"}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              id="share-access"
              onClick={() => {
                setMenuOpen(false);
                onOpenShare();
              }}
            >
              <KeyRound
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>
                Share &amp; passcode{doc.hasPasscode ? " (On)" : "…"}
              </span>
            </DropdownMenuItem>
            {onOpenMoveToSpace ? (
              <DropdownMenuItem
                id="move-to-space"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenMoveToSpace();
                }}
              >
                <FolderInput
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Move to Folder…</span>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              id="version-history"
              onClick={() => {
                setMenuOpen(false);
                onOpenVersionHistory();
              }}
            >
              <History
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Version history</span>
            </DropdownMenuItem>
            {!isQuiz && !isDeck ? (
              <DropdownMenuItem
                id="replace"
                disabled={isReplacing}
                onClick={() => {
                  setMenuOpen(false);
                  onTriggerReplace();
                }}
              >
                <Upload
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Replace file</span>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuLink
              id="download"
              href={doc.downloadUrl}
              onClick={() => setMenuOpen(false)}
            >
              <Download
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Download</span>
            </DropdownMenuLink>
            <DropdownMenuItem
              id="copy-url"
              onClick={() => {
                setMenuOpen(false);
                onCopyUrl();
              }}
            >
              <Link2
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Copy link</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              id="copy-id"
              onClick={() => {
                setMenuOpen(false);
                onCopyId();
              }}
            >
              <Copy className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
              <span>Copy ID</span>
            </DropdownMenuItem>
            <div className="md:hidden">
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={isUploading}
                onClick={() => {
                  setMenuOpen(false);
                  onUpload();
                }}
              >
                <Plus
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Upload HTML</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setMenuOpen(false);
                  onToggleTheme();
                }}
              >
                {theme === "light" ? (
                  <Moon
                    className="h-3.5 w-3.5 text-secondary"
                    aria-hidden="true"
                  />
                ) : (
                  <Sun
                    className="h-3.5 w-3.5 text-secondary"
                    aria-hidden="true"
                  />
                )}
                <span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
              </DropdownMenuItem>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              id="delete"
              destructive
              onClick={() => {
                setMenuOpen(false);
                onOpenDelete();
              }}
            >
              <Trash className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
              <span>Delete document</span>
            </DropdownMenuItem>
          </DropdownMenu>
        </div>
      </header>

      <div
        ref={stageRef}
        data-testid="document-stage"
        onDragOver={(event) => {
          const types = Array.from(event.dataTransfer?.types ?? []);
          if (!types.includes("application/x-bonsai-doc-id")) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "move";
          const rect = event.currentTarget.getBoundingClientRect();
          const side: "left" | "right" =
            event.clientX < rect.left + rect.width / 2 ? "left" : "right";
          setDropSide(side);
        }}
        onDragLeave={(event) => {
          if (
            event.relatedTarget &&
            event.currentTarget.contains(event.relatedTarget as Node)
          ) {
            return;
          }
          setDropSide(null);
        }}
        onDrop={(event) => {
          const types = Array.from(event.dataTransfer?.types ?? []);
          if (!types.includes("application/x-bonsai-doc-id")) return;
          event.preventDefault();
          event.stopPropagation();
          const droppedId = event.dataTransfer.getData(
            "application/x-bonsai-doc-id",
          );
          const rect = event.currentTarget.getBoundingClientRect();
          const side: "left" | "right" =
            event.clientX < rect.left + rect.width / 2 ? "left" : "right";
          setDropSide(null);
          if (droppedId && droppedId !== doc.id) {
            onOpenSplit?.(droppedId, side);
          }
        }}
        className="relative flex min-h-0 flex-1 p-0 md:px-2.5 md:pb-2.5"
      >
        {(() => {
          const disableInteractivePointers =
            isResizingSplit || isDraggingBonsaiDoc || dropSide !== null;
          const primaryPane = (
            <div
              className={cn(
                "flex min-h-0 min-w-0 flex-1 flex-col",
                disableInteractivePointers && "pointer-events-none select-none",
              )}
            >
              {isQuiz ? (
                <Suspense
                  fallback={
                    <div className="flex flex-1 items-center justify-center rounded-none border-t border-border bg-background text-[13px] text-muted-foreground md:rounded-2xl md:border">
                      Loading quiz…
                    </div>
                  }
                >
                  <QuizPlayer
                    key={`${doc.id}:${reloadNonce}`}
                    document={doc}
                    entitlements={entitlements}
                    featureUsage={featureUsage}
                    attemptId={attemptId ?? null}
                    onChangeAttemptId={onChangeAttemptId}
                    onOpenUpgrade={onOpenUpgrade}
                    onQuizStart={onQuizStart}
                    showFlagButton={quizShowFlag}
                    showConfidenceButtons={quizShowConfidence}
                    viewMode={quizViewMode}
                    renderSubmittedSummary={(summary) => {
                      const isStarterQuiz =
                        doc.filename === "bonsai-quick-start.quiz.json" ||
                        doc.tags?.includes("starter") ||
                        summary.quizTags.includes("starter");
                      if (!isStarterQuiz) return null;
                      return (
                        <Suspense fallback={null}>
                          <StarterQuizHandoffCard
                            document={doc}
                            attempt={summary.attempt}
                            spaceId={doc.folderId ?? null}
                            spaceName={currentFolderName ?? null}
                            pendingManualCount={summary.pendingManualCount}
                            durationLabel={summary.durationLabel}
                            isRefreshingAttempt={summary.isRefreshing}
                            onRefreshAttempt={summary.onRefresh}
                            onRetake={summary.onRetake}
                            onCopyPrompt={summary.onCopyPrompt}
                            copiedPrompt={summary.copiedPrompt}
                            topicReviewRows={summary.topicReviewRows}
                            onJumpToQuestion={summary.onJumpToQuestion}
                            onOpenDocument={onOpenDocument}
                            onOpenSpace={
                              onNavigateFolder
                                ? (targetSpaceId) =>
                                    onNavigateFolder(targetSpaceId)
                                : undefined
                            }
                            onUploadFile={onUpload}
                            onOpenMcpSettings={onOpenMcpSettings}
                          />
                        </Suspense>
                      );
                    }}
                  />
                </Suspense>
              ) : isDeck ? (
                <Suspense
                  fallback={
                    <div className="flex flex-1 items-center justify-center rounded-none border-t border-border bg-background text-[13px] text-muted-foreground md:rounded-2xl md:border">
                      Loading flashcard deck…
                    </div>
                  }
                >
                  <DeckPlayer key={`${doc.id}:${reloadNonce}`} document={doc} />
                </Suspense>
              ) : isStudyFile ? (
                <FilePreviewStage
                  document={doc}
                  allFolders={allFolders}
                  workspaceTags={workspaceTags}
                  previewZoom={previewZoom}
                  reloadNonce={reloadNonce}
                  onNavigateFolder={(spaceId, folderId) =>
                    onNavigateFolder?.(spaceId, folderId)
                  }
                  onUpdateDescription={onUpdateDescription}
                  onUpdateTags={onUpdateTags}
                  onOpenAiBridge={
                    onOpenAiBridge
                      ? (sourceDoc, initialStep) =>
                          onOpenAiBridge(sourceDoc, initialStep)
                      : undefined
                  }
                />
              ) : (
                <PreviewStage
                  document={doc}
                  previewUrl={previewUrl}
                  stateKey={selectedState?.id ?? "account"}
                  reloadNonce={reloadNonce}
                  zoom={previewZoom}
                />
              )}
            </div>
          );

          if (!hasSplit || !splitDocumentId) {
            return primaryPane;
          }

          const secondaryPane = (
            <SplitReferencePane
              documentId={splitDocumentId}
              initialDocument={splitInitialDocument}
              allFolders={allFolders}
              entitlements={entitlements}
              featureUsage={featureUsage}
              disablePointerEvents={disableInteractivePointers}
              onSwapSides={() => onSwapSplit?.()}
              onFocusFull={(targetDoc) => onFocusSplitDoc?.(targetDoc)}
              onClose={() => onCloseSplit?.()}
              onNavigateFolder={onNavigateFolder}
              onOpenUpgrade={onOpenUpgrade}
            />
          );

          const leftNode = splitSide === "left" ? secondaryPane : primaryPane;
          const rightNode = splitSide === "left" ? primaryPane : secondaryPane;

          return (
            <div
              data-testid="split-view-container"
              className="flex min-h-0 flex-1 flex-col gap-2 md:flex-row md:gap-0"
            >
              <div
                className="flex min-h-0 min-w-0 flex-1 md:flex-none"
                style={{ width: isMobile ? undefined : `${splitRatio}%` }}
              >
                {leftNode}
              </div>

              {/* Arc-style Resizable Split Divider */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize split view"
                title="Drag to resize · Double-click to reset 50/50"
                onPointerDown={(event) => {
                  event.preventDefault();
                  setIsResizingSplit(true);
                }}
                onDoubleClick={() => {
                  setSplitRatio(50);
                  try {
                    localStorage.setItem("bonsai.splitRatio", "50");
                  } catch {
                    // ignore
                  }
                }}
                className="group hidden w-2.5 shrink-0 cursor-col-resize items-center justify-center md:flex"
              >
                <div
                  className={cn(
                    "h-12 w-1 rounded-full transition-all duration-150",
                    isResizingSplit
                      ? "h-20 bg-primary"
                      : "bg-border-strong group-hover:h-16 group-hover:bg-primary/80",
                  )}
                />
              </div>

              <div className="flex min-h-0 min-w-0 flex-1">{rightNode}</div>
            </div>
          );
        })()}

        {/* Arc-style Drag & Drop Split View Overlay */}
        {dropSide ? (
          <div
            data-testid="split-drop-overlay"
            className="pointer-events-none absolute inset-0 z-30 flex gap-2.5 p-2.5"
          >
            <div
              className={cn(
                "flex flex-1 flex-col items-center justify-center rounded-xl border-2 transition-all duration-150",
                dropSide === "left"
                  ? "border-primary bg-primary-soft/40 backdrop-blur-[2px]"
                  : "border-dashed border-border-strong/50 bg-background/20",
              )}
            >
              {dropSide === "left" ? (
                <div className="flex flex-col items-center gap-1.5 rounded-xl border border-primary-border bg-surface-elevated/95 px-4 py-2.5 shadow-lg">
                  <Columns2
                    className="h-5 w-5 text-primary-text"
                    aria-hidden="true"
                  />
                  <span className="text-[12.5px] font-semibold text-foreground">
                    Open in Split View · Left
                  </span>
                </div>
              ) : null}
            </div>
            <div
              className={cn(
                "flex flex-1 flex-col items-center justify-center rounded-xl border-2 transition-all duration-150",
                dropSide === "right"
                  ? "border-primary bg-primary-soft/40 backdrop-blur-[2px]"
                  : "border-dashed border-border-strong/50 bg-background/20",
              )}
            >
              {dropSide === "right" ? (
                <div className="flex flex-col items-center gap-1.5 rounded-xl border border-primary-border bg-surface-elevated/95 px-4 py-2.5 shadow-lg">
                  <Columns2
                    className="h-5 w-5 text-primary-text"
                    aria-hidden="true"
                  />
                  <span className="text-[12.5px] font-semibold text-foreground">
                    Open in Split View · Right
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
