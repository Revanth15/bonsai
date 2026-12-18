import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { Moon, Sun } from "kubai-icons-react/line";
import { Toaster, toast } from "sonner";
import type {
  DocumentMetadata,
  DocumentStateList,
  DocumentStateSummary,
  FolderList,
  FolderRecord,
  SessionResponse,
  WorkspaceMembershipSummary,
  WorkspaceTagSummary,
} from "../../../../../packages/contracts/src/index";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button } from "@/components/ui/button";
import { SidebarIcon } from "@/components/ui/sidebar-icon";
import { CommandMenu } from "@/components/command-menu";
import { NotFoundState } from "@/components/not-found-state";
import { DocumentSidebar } from "@/components/document-sidebar";
import { DocumentDetail } from "@/components/document-detail";
import { DropUploadOverlay } from "@/components/drop-upload-overlay";
import {
  HashtagNavigationProvider,
  normalizeHashtag,
} from "@/components/hashtag";
import {
  HashtagRepositoryPage,
  type HashtagRepositoryFilters,
} from "@/components/hashtag-repository-page";
import type { WizardStagedFile } from "@/components/create-space-wizard";
import { HomeFoldersShowcase } from "@/components/home-folders-showcase";
import { NewActionMenu } from "@/components/new-action-menu";
import { SpaceDriveView } from "@/components/space-drive-view";
import {
  DeleteDialog,
  DeleteStateDialog,
  RenameDialog,
} from "@/components/document-dialogs";
import {
  CreateSpaceDialog,
  CreateSubfolderDialog,
  DeleteSpaceDialog,
  DeleteSubfolderDialog,
  MoveToSpaceDialog,
  RenameSpaceDialog,
} from "@/components/space-dialogs";

import { lazyWithRetry } from "@/lib/lazy-import";

const SettingsPage = lazyWithRetry(() =>
  import("@/components/settings-page").then((m) => ({
    default: m.SettingsPage,
  })),
);
const ShareDialog = lazyWithRetry(() =>
  import("@/components/share-dialog").then((m) => ({ default: m.ShareDialog })),
);
const VersionHistoryDialog = lazyWithRetry(() =>
  import("@/components/version-history-dialog").then((m) => ({
    default: m.VersionHistoryDialog,
  })),
);
const StudyInsights = lazyWithRetry(() =>
  import("@/components/quiz/study-insights").then((m) => ({
    default: m.StudyInsights,
  })),
);
const DueReviewSession = lazyWithRetry(() =>
  import("@/components/deck/due-review-session").then((m) => ({
    default: m.DueReviewSession,
  })),
);
const ImportExamPlanDialog = lazyWithRetry(() =>
  import("@/components/import-exam-plan-dialog").then((m) => ({
    default: m.ImportExamPlanDialog,
  })),
);
const ImportFlashcardsDialog = lazyWithRetry(() =>
  import("@/components/import-flashcards-dialog").then((m) => ({
    default: m.ImportFlashcardsDialog,
  })),
);
import type {
  FlashcardImportTab,
  ImportFlashcardsConfirmPayload,
} from "@/components/import-flashcards-dialog";
const CreateDeckDialog = lazyWithRetry(() =>
  import("@/components/create-deck-dialog").then((m) => ({
    default: m.CreateDeckDialog,
  })),
);
import type { CreateBlankDeckPayload } from "@/components/create-deck-dialog";
const CreateNoteDialog = lazyWithRetry(() =>
  import("@/components/create-note-dialog").then((m) => ({
    default: m.CreateNoteDialog,
  })),
);
import type { CreateNoteConfirmPayload } from "@/components/create-note-dialog";
const AiBridgeDialog = lazyWithRetry(() =>
  import("@/components/ai-bridge-dialog").then((m) => ({
    default: m.AiBridgeDialog,
  })),
);
import type {
  AiBridgeImportPayload,
  AiBridgeStep,
} from "@/components/ai-bridge-dialog";
const QuickCameraSnapDialog = lazyWithRetry(() =>
  import("@/components/quick-camera-snap-dialog").then((m) => ({
    default: m.QuickCameraSnapDialog,
  })),
);
const OnboardingDialog = lazyWithRetry(() =>
  import("@/components/onboarding-dialog").then((m) => ({
    default: m.OnboardingDialog,
  })),
);
const PostValueReferralPrompt = lazyWithRetry(() =>
  import("@/components/post-value-referral-prompt").then((m) => ({
    default: m.PostValueReferralPrompt,
  })),
);

let quizPlayerPreloaded = false;
function preloadQuizPlayerChunk() {
  if (quizPlayerPreloaded) return;
  quizPlayerPreloaded = true;
  void import("@/components/quiz/quiz-player").catch(() => {
    quizPlayerPreloaded = false;
  });
}

let deckPlayerPreloaded = false;
function preloadDeckPlayerChunk() {
  if (deckPlayerPreloaded) return;
  deckPlayerPreloaded = true;
  void import("@/components/deck/deck-player").catch(() => {
    deckPlayerPreloaded = false;
  });
}

let dueReviewPreloaded = false;
function preloadDueReviewChunk() {
  if (dueReviewPreloaded) return;
  dueReviewPreloaded = true;
  void import("@/components/deck/due-review-session").catch(() => {
    dueReviewPreloaded = false;
  });
}
import type { BillingSyncState } from "@/components/billing-tab";
import { usePreviewZoom } from "@/hooks/use-preview-zoom";
import { useQuizPreferences } from "@/hooks/use-quiz-preferences";
import { useSidebar } from "@/hooks/use-sidebar";
import { useTextSize } from "@/hooks/use-text-size";
import { useTheme } from "@/hooks/use-theme";
import {
  ApiClientError,
  confirmBillingCheckout,
  createDeck,
  createDocument,
  createExam,
  createFolder,
  createQuiz,
  deleteDocument,
  deleteDocumentState,
  deleteFolder,
  documentKeys,
  getBillingStatus,
  getDeck,
  getDocument,
  getDueFlashcards,
  getQuizDocument,
  listDocumentStates,
  listDocuments,
  listFolders,
  listWorkspaceTags,
  mintDocumentViewerToken,
  replaceDocumentContent,
  replaceFileContent,
  setActiveWorkspaceId,
  updateDocumentDetails,
  updateFolder,
  uploadFile,
} from "@/lib/api";
import {
  buildFolderTreeIndex,
  DRIVE_FILE_ACCEPT,
  extractDroppedFiles,
  type DroppedFileEntry,
} from "@/lib/folder-tree";
import {
  buildExamRubricNotes,
  buildExamScheduleHtml,
  type ImportedExamPlan,
} from "@/lib/exam-plan-import";
import type { AppRoute, StudyDaysWindow } from "@/lib/router";
import {
  DEFAULT_SETTINGS_SECTION,
  getSettingsNavItem,
  type SettingsSectionId,
} from "@/lib/sidebar-config";
import {
  useViewerToken,
  VIEWER_TOKEN_STALE_MS,
} from "@/lib/viewer-token";
import {
  applyDocumentPatchToCache,
  clearFolderFromDocumentsInCache,
  DocumentMutationQueue,
  insertOptimisticFolderInCache,
  reconcileServerDocumentInCache,
  removeDocumentFromCache,
  removeDocumentStateFromCache,
  removeFolderFromCache,
  replaceTempFolderIdInCache,
  restoreDocumentLists,
  snapshotDocumentLists,
  updateFolderInCache,
} from "@/lib/optimistic-cache";
import { cn, readHtmlFile } from "@/lib/utils";

const TEMP_SPACE_PREFIX = "__optimistic_space_:";

function isTempSpaceId(spaceId: string | null | undefined): boolean {
  return Boolean(spaceId && spaceId.startsWith(TEMP_SPACE_PREFIX));
}

function makeTempSpaceId(): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${TEMP_SPACE_PREFIX}${rand}`;
}

interface LibraryPageProps {
  session: SessionResponse | null;
  canFetch?: boolean;
  route: AppRoute;
  onNavigate: (route: AppRoute, options?: { replace?: boolean }) => void;
  onSignOut: () => Promise<void>;
  onAccountDeleted: () => Promise<void>;
}

export function LibraryPage({
  session,
  canFetch = Boolean(session?.authenticated),
  route,
  onNavigate,
  onSignOut,
  onAccountDeleted,
}: LibraryPageProps) {
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const { collapsed, setCollapsed, toggleSidebar, isMobile } = useSidebar();
  const [animateLayout, setAnimateLayout] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimateLayout(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const selectedId = route.kind === "document" ? route.documentId : null;
  const activeAttemptId =
    route.kind === "document" ? route.attemptId : undefined;
  const selectedStateId =
    route.kind === "document" ? (route.stateId ?? null) : null;
  const splitDocumentId =
    route.kind === "document" ? (route.splitDocumentId ?? null) : null;
  const splitSide: "left" | "right" =
    route.kind === "document" && route.splitSide === "left" ? "left" : "right";
  const [draggingDocId, setDraggingDocId] = useState<string | null>(null);

  useEffect(() => {
    if (!draggingDocId) return;
    const clear = () => setDraggingDocId(null);
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, [draggingDocId]);
  const insightsOpen = route.kind === "study";
  const tagsRoute = route.kind === "tags" ? route : null;
  const reviewOpen = route.kind === "review";
  const reviewSubject = route.kind === "review" ? route.subject : undefined;
  const settingsOpen = route.kind === "settings";

  const dueFlashcardsQuery = useQuery({
    queryKey: [...documentKeys.dueDecks(), "summary"],
    queryFn: ({ signal }) =>
      getDueFlashcards({ includeNew: true, summaryOnly: true }, signal),
    enabled: canFetch,
    staleTime: 60_000,
  });
  const totalDueFlashcards = dueFlashcardsQuery.data?.totalDue ?? 0;

  const handlePrefetchReviewDue = useCallback(
    (subject?: string) => {
      preloadDueReviewChunk();
      if (!canFetch) return;
      void queryClient.prefetchQuery({
        queryKey: [...documentKeys.dueDecks(), subject ?? "all", 100],
        queryFn: ({ signal }) =>
          getDueFlashcards(
            { subject, includeNew: true, limit: 100 },
            signal,
          ),
        staleTime: 60_000,
      });
    },
    [canFetch, queryClient],
  );

  const handleOpenReviewDue = useCallback(
    (subject?: string) => {
      handlePrefetchReviewDue(subject);
      onNavigate({
        kind: "review",
        ...(subject ? { subject } : {}),
      });
      if (isMobile) setCollapsed(true);
    },
    [handlePrefetchReviewDue, onNavigate, isMobile, setCollapsed],
  );
  const driveRoute = route.kind === "drive" ? route : null;
  const settingsSection: SettingsSectionId =
    route.kind === "settings" ? route.section : DEFAULT_SETTINGS_SECTION;
  const studyDays: StudyDaysWindow = route.kind === "study" ? route.days : 30;
  const studySubject = route.kind === "study" ? route.subject : undefined;
  const studyTags = useMemo(
    () => (route.kind === "study" ? (route.tags ?? []) : []),
    [route],
  );
  const studyTopic = route.kind === "study" ? route.topic : undefined;
  const lastNonSettingsRouteRef = useRef<AppRoute>({ kind: "home" });
  if (route.kind !== "settings") {
    lastNonSettingsRouteRef.current = route;
  }
  const [reloadNonce, setReloadNonce] = useState(0);
  const [manualLocalDocId, setManualLocalDocId] = useState<string | null>(null);
  const [isSyncingState, setIsSyncingState] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [deleteStateTarget, setDeleteStateTarget] =
    useState<DocumentStateSummary | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [cameraSnapOpen, setCameraSnapOpen] = useState(false);
  const [flashcardImportState, setFlashcardImportState] = useState<{
    open: boolean;
    initialTab: FlashcardImportTab;
    initialFile: File | null;
    targetFolderId: string | null;
  }>({
    open: false,
    initialTab: "anki",
    initialFile: null,
    targetFolderId: null,
  });
  const [createDeckState, setCreateDeckState] = useState<{
    open: boolean;
    targetFolderId: string | null;
  }>({ open: false, targetFolderId: null });
  const [createNoteState, setCreateNoteState] = useState<{
    open: boolean;
    targetFolderId: string | null;
  }>({ open: false, targetFolderId: null });
  const [aiBridgeState, setAiBridgeState] = useState<{
    open: boolean;
    initialStep: AiBridgeStep;
    sourceDoc: DocumentMetadata | null;
    targetFolderId: string | null;
  }>({
    open: false,
    initialStep: "copy",
    sourceDoc: null,
    targetFolderId: null,
  });
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    const pathname = window.location.pathname.replace(/\/+$/, "");
    if (pathname === "/onboarding") return true;
    const param = new URLSearchParams(window.location.search).get("onboarding");
    return param === "1" || param === "true";
  });
  const [cameraSnapDefaultFolderId, setCameraSnapDefaultFolderId] = useState<
    string | null
  >(null);
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(() => {
    if (route.kind === "drive") return route.spaceId;
    try {
      const wsId =
        session?.activeWorkspace?.id ??
        window.localStorage.getItem("bonsai:last-workspace-id");
      if (wsId) {
        const saved = window.localStorage.getItem(`bonsai:active-space:${wsId}`);
        if (saved) return saved;
      }
      return window.localStorage.getItem("bonsai:last-active-space") || null;
    } catch {
      return null;
    }
  });
  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);
  const [createSubfolderParentId, setCreateSubfolderParentId] = useState<
    string | null
  >(null);
  const [renameSpaceTarget, setRenameSpaceTarget] =
    useState<FolderRecord | null>(null);
  const [deleteSpaceTarget, setDeleteSpaceTarget] =
    useState<FolderRecord | null>(null);
  const [deleteSubfolderTarget, setDeleteSubfolderTarget] =
    useState<FolderRecord | null>(null);
  const [moveDocTarget, setMoveDocTarget] = useState<DocumentMetadata | null>(
    null,
  );
  const [deleteDocTarget, setDeleteDocTarget] =
    useState<DocumentMetadata | null>(null);
  const [globalFileDragOver, setGlobalFileDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    completed: number;
    total: number;
    currentName: string;
  } | null>(null);
  const pendingUploadFolderRef = useRef<string | null | undefined>(undefined);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const folderUploadInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const docMutationQueueRef = useRef<DocumentMutationQueue | null>(null);
  if (!docMutationQueueRef.current) {
    docMutationQueueRef.current = new DocumentMutationQueue();
  }
  const activeSpaceIdRef = useRef<string | null>(activeSpaceId);
  activeSpaceIdRef.current = activeSpaceId;
  const tempSpaceResolversRef = useRef(
    new Map<
      string,
      {
        promise: Promise<FolderRecord>;
        resolve: (folder: FolderRecord) => void;
        reject: (err: unknown) => void;
      }
    >(),
  );
  const tempSpaceIdMapRef = useRef(new Map<string, string>());

  const resolveFolderId = useCallback(
    async (folderId: string | null): Promise<string | null> => {
      if (!folderId) return null;
      const mapped = tempSpaceIdMapRef.current.get(folderId);
      if (mapped) return mapped;
      const pending = tempSpaceResolversRef.current.get(folderId);
      if (pending) {
        const real = await pending.promise;
        return real.id;
      }
      return folderId;
    },
    [],
  );

  const [billingSyncState, setBillingSyncState] =
    useState<BillingSyncState | null>(null);
  const billingSyncRunRef = useRef(0);

  const runBillingCheckoutSync = useCallback(
    async (sessionId: string | null) => {
      const runId = ++billingSyncRunRef.current;
      const isStale = () => billingSyncRunRef.current !== runId;

      setBillingSyncState({ status: "confirming", sessionId });
      toast.loading("Confirming your payment with Stripe…", {
        id: "billing-checkout-sync",
      });

      const maxAttempts = 12;
      const pollDelayMs = 1500;
      let lastErrorMessage: string | null = null;

      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (isStale()) return;

        try {
          if (sessionId) {
            const res = await confirmBillingCheckout({ sessionId });
            if (isStale()) return;

            queryClient.setQueryData(documentKeys.billing(), res.billing);

            if (res.status === "activated") {
              await Promise.all([
                queryClient.invalidateQueries({
                  queryKey: documentKeys.session(),
                }),
                queryClient.invalidateQueries({
                  queryKey: documentKeys.billing(),
                }),
              ]);
              if (isStale()) return;
              setBillingSyncState({ status: "activated", sessionId });
              toast.success("Welcome to Bloom! Your workspace is now active.", {
                id: "billing-checkout-sync",
              });
              return;
            }

            if (res.status === "expired") {
              setBillingSyncState({
                status: "error",
                sessionId,
                message:
                  "This checkout session expired before payment completed.",
              });
              toast.dismiss("billing-checkout-sync");
              return;
            }
          } else {
            const billing = await getBillingStatus();
            if (isStale()) return;
            queryClient.setQueryData(documentKeys.billing(), billing);
            if (billing.planTier !== "free") {
              await queryClient.invalidateQueries({
                queryKey: documentKeys.session(),
              });
              if (isStale()) return;
              setBillingSyncState({ status: "activated", sessionId: null });
              toast.success("Welcome to Bloom! Your workspace is now active.", {
                id: "billing-checkout-sync",
              });
              return;
            }
          }
          lastErrorMessage = null;
        } catch (err) {
          if (isStale()) return;
          if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
            setBillingSyncState({
              status: "error",
              sessionId,
              message: err.message,
            });
            toast.error(err.message, { id: "billing-checkout-sync" });
            return;
          }
          lastErrorMessage =
            err instanceof Error
              ? err.message
              : "Unable to verify payment status with Stripe.";
        }

        if (attempt < maxAttempts - 1) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, pollDelayMs);
          });
        }
      }

      if (isStale()) return;
      void queryClient.invalidateQueries({ queryKey: documentKeys.session() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.billing() });

      if (lastErrorMessage) {
        setBillingSyncState({
          status: "error",
          sessionId,
          message: lastErrorMessage,
        });
        toast.error(lastErrorMessage, { id: "billing-checkout-sync" });
      } else {
        setBillingSyncState({ status: "pending", sessionId });
        toast.info("Payment received — finalizing your Bloom upgrade…", {
          id: "billing-checkout-sync",
        });
      }
    },
    [queryClient],
  );

  useEffect(() => {
    return () => {
      billingSyncRunRef.current += 1;
    };
  }, []);

  // Handle return query parameters from Stripe Checkout / Billing Portal.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const billingStatus = params.get("billing");
    if (!billingStatus) return;
    const checkoutSessionId = params.get("session_id")?.trim() || null;
    params.delete("billing");
    params.delete("session_id");
    const nextSearch = params.toString();
    const cleanedUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", cleanedUrl);

    if (billingStatus === "success") {
      void runBillingCheckoutSync(checkoutSessionId);
    } else if (billingStatus === "canceled") {
      toast.info("Checkout canceled — your plan was not changed.");
    } else if (
      billingStatus === "portal" ||
      billingStatus === "portal_return"
    ) {
      void queryClient.invalidateQueries({ queryKey: documentKeys.session() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.billing() });
    }
  }, [queryClient, runBillingCheckoutSync]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const workspaceId = session?.activeWorkspace?.id ?? null;

  useEffect(() => {
    if (!workspaceId) return;
    try {
      window.localStorage.setItem("bonsai:last-workspace-id", workspaceId);
      if (route.kind === "drive") return;
      const saved =
        window.localStorage.getItem(`bonsai:active-space:${workspaceId}`) ||
        null;
      setActiveSpaceId((prev) => (prev === saved ? prev : saved));
      if (saved) {
        window.localStorage.setItem("bonsai:last-active-space", saved);
      } else {
        window.localStorage.removeItem("bonsai:last-active-space");
      }
    } catch {
      setActiveSpaceId(null);
    }
  }, [workspaceId, route.kind]);

  const handleSelectSpace = useCallback(
    (spaceId: string | null) => {
      setActiveSpaceId(spaceId);
      if (!isTempSpaceId(spaceId)) {
        try {
          if (spaceId) {
            window.localStorage.setItem("bonsai:last-active-space", spaceId);
          } else {
            window.localStorage.removeItem("bonsai:last-active-space");
          }
          if (workspaceId) {
            if (spaceId) {
              window.localStorage.setItem(
                `bonsai:active-space:${workspaceId}`,
                spaceId,
              );
            } else {
              window.localStorage.removeItem(
                `bonsai:active-space:${workspaceId}`,
              );
            }
          }
        } catch {
          // Ignore storage errors.
        }
      }
    },
    [workspaceId],
  );

  const handleSelectSpaceFromSidebar = useCallback(
    (spaceId: string | null) => {
      handleSelectSpace(spaceId);
      if (driveRoute) {
        if (spaceId) {
          if (spaceId !== driveRoute.spaceId) {
            onNavigate({ kind: "drive", spaceId });
          }
        } else {
          onNavigate({ kind: "home" });
        }
      }
    },
    [handleSelectSpace, driveRoute, onNavigate],
  );

  const foldersQuery = useQuery({
    queryKey: documentKeys.folders(),
    queryFn: ({ signal }) => listFolders(signal),
    enabled: canFetch,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const tagsQuery = useQuery({
    queryKey: documentKeys.tags(),
    queryFn: ({ signal }) => listWorkspaceTags(signal),
    enabled: canFetch,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const workspaceTags = useMemo<WorkspaceTagSummary[]>(
    () => tagsQuery.data?.tags ?? [],
    [tagsQuery.data],
  );

  const allFolders = useMemo<FolderRecord[]>(
    () => foldersQuery.data?.folders ?? [],
    [foldersQuery.data],
  );

  const folderTree = useMemo(
    () => buildFolderTreeIndex(allFolders),
    [allFolders],
  );

  const spaces = folderTree.spaces;

  const activeDriveSpace = useMemo<FolderRecord | null>(
    () =>
      driveRoute
        ? (folderTree.byId.get(driveRoute.spaceId) ?? null)
        : null,
    [driveRoute, folderTree],
  );

  const activeDriveFolderId = useMemo<string | null>(() => {
    if (!driveRoute) return null;
    if (driveRoute.folderId && folderTree.byId.has(driveRoute.folderId)) {
      return driveRoute.folderId;
    }
    return driveRoute.spaceId;
  }, [driveRoute, folderTree]);

  const prevDriveSpaceIdRef = useRef<string | undefined>(driveRoute?.spaceId);

  useEffect(() => {
    const nextDriveSpaceId = driveRoute?.spaceId;
    if (nextDriveSpaceId === prevDriveSpaceIdRef.current) return;
    prevDriveSpaceIdRef.current = nextDriveSpaceId;
    if (nextDriveSpaceId && nextDriveSpaceId !== activeSpaceId) {
      handleSelectSpace(nextDriveSpaceId);
    }
  }, [driveRoute?.spaceId, activeSpaceId, handleSelectSpace]);

  useEffect(() => {
    if (!foldersQuery.data || !activeSpaceId) return;
    if (!spaces.some((s) => s.id === activeSpaceId)) {
      handleSelectSpace(null);
    }
  }, [foldersQuery.data, spaces, activeSpaceId, handleSelectSpace]);

  const listQuery = useInfiniteQuery({
    queryKey: documentKeys.list(
      debouncedSearch,
      activeSpaceId,
      Boolean(activeSpaceId),
    ),
    queryFn: ({ pageParam, signal }) =>
      listDocuments(debouncedSearch, pageParam, signal, activeSpaceId, {
        includeSubfolders: Boolean(activeSpaceId),
      }),
    enabled: canFetch && !isTempSpaceId(activeSpaceId),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  // Defer background Space warmups until the active sidebar list is loaded and the
  // browser is idle (and skip on document routes so they never contend with opening a quiz/deck).
  const hasActiveListData = Boolean(listQuery.data);
  const isDocumentRoute = route.kind === "document";
  useEffect(() => {
    if (
      !canFetch ||
      !hasActiveListData ||
      isDocumentRoute ||
      debouncedSearch ||
      spaces.length === 0
    ) {
      return;
    }
    const runWarmup = () => {
      const warmIds = [null, ...spaces.slice(0, 6).map((s) => s.id)];
      for (const spaceId of warmIds) {
        if (spaceId === activeSpaceId || isTempSpaceId(spaceId)) continue;
        void queryClient.prefetchInfiniteQuery({
          queryKey: documentKeys.list("", spaceId, Boolean(spaceId)),
          queryFn: ({ pageParam, signal }) =>
            listDocuments("", pageParam, signal, spaceId, {
              includeSubfolders: Boolean(spaceId),
            }),
          initialPageParam: null as string | null,
          getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
          staleTime: 60_000,
        });
      }
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(runWarmup, { timeout: 1000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(runWarmup, 300);
    return () => window.clearTimeout(timer);
  }, [
    canFetch,
    hasActiveListData,
    isDocumentRoute,
    debouncedSearch,
    spaces,
    activeSpaceId,
    queryClient,
  ]);

  const allFetchedDocuments = useMemo(
    () => listQuery.data?.pages.flatMap((page) => page.documents) ?? [],
    [listQuery.data],
  );

  // Keep auto-generated root-level retry drills out of the sidebar & command menu
  // so repeated drilling never clutters the student's Spaces/library.
  const documents = useMemo(
    () =>
      allFetchedDocuments.filter(
        (doc) =>
          !(
            doc.kind === "quiz" &&
            !doc.folderId &&
            doc.tags?.some((t) => t.toLowerCase() === "retry-drill")
          ),
      ),
    [allFetchedDocuments],
  );

  useEffect(() => {
    setDeleteStateTarget(null);
  }, [selectedId]);

  const detailQuery = useQuery({
    queryKey: documentKeys.detail(selectedId ?? ""),
    queryFn: ({ signal }) => getDocument(selectedId!, signal),
    enabled: canFetch && Boolean(selectedId),
    initialData: () => allFetchedDocuments.find((doc) => doc.id === selectedId),
    initialDataUpdatedAt: () => listQuery.dataUpdatedAt,
  });

  const selectedKind = useMemo(
    () =>
      allFetchedDocuments.find((doc) => doc.id === selectedId)?.kind ??
      detailQuery.data?.kind,
    [allFetchedDocuments, selectedId, detailQuery.data?.kind],
  );
  const isHtmlSelected = Boolean(selectedId) && selectedKind === "html";

  // Overlap quiz/deck API data fetches with lazy JS chunk loading on direct deep links.
  useEffect(() => {
    if (!canFetch || !selectedId) return;
    if (selectedKind === "quiz") {
      preloadQuizPlayerChunk();
      if (!activeAttemptId) {
        void queryClient.prefetchQuery({
          queryKey: documentKeys.quiz(selectedId),
          queryFn: async ({ signal }) => {
            const res = await getQuizDocument(
              selectedId,
              { includeAttempts: true },
              signal,
            );
            if (res.attempts) {
              queryClient.setQueryData(documentKeys.attempts(selectedId), {
                attempts: res.attempts,
              });
            }
            return res;
          },
          staleTime: 60_000,
        });
      }
    } else if (selectedKind === "deck") {
      preloadDeckPlayerChunk();
      void queryClient.prefetchQuery({
        queryKey: documentKeys.deck(selectedId),
        queryFn: ({ signal }) => getDeck(selectedId, signal),
        staleTime: 60_000,
      });
    }
  }, [canFetch, selectedId, selectedKind, activeAttemptId, queryClient]);

  const statesQuery = useQuery({
    queryKey: documentKeys.states(selectedId ?? ""),
    queryFn: ({ signal }) => listDocumentStates(selectedId!, signal),
    enabled: canFetch && isHtmlSelected,
  });

  const viewerTokenQuery = useViewerToken({
    queryKey: documentKeys.viewerToken(selectedId ?? ""),
    documentId: selectedId ?? "",
    enabled: canFetch && isHtmlSelected && Boolean(selectedId),
    mode: "view",
  });

  const documentStates = useMemo(
    () => statesQuery.data?.states ?? [],
    [statesQuery.data],
  );

  useEffect(() => {
    if (manualLocalDocId && manualLocalDocId !== selectedId) {
      setManualLocalDocId(null);
    }
  }, [manualLocalDocId, selectedId]);

  useEffect(() => {
    if (!selectedId || !isHtmlSelected || !statesQuery.data) return;
    const states = statesQuery.data.states;
    if (
      selectedStateId &&
      !states.some((item) => item.id === selectedStateId)
    ) {
      const fallback =
        states.find((item) => item.mode === "account") ?? states[0];
      onNavigate(
        {
          kind: "document",
          documentId: selectedId,
          ...(fallback && manualLocalDocId !== selectedId
            ? { stateId: fallback.id }
            : {}),
        },
        { replace: true },
      );
      return;
    }
    if (
      !selectedStateId &&
      manualLocalDocId !== selectedId &&
      states.length > 0
    ) {
      const preferred =
        states.find((item) => item.mode === "account") ?? states[0];
      onNavigate(
        {
          kind: "document",
          documentId: selectedId,
          stateId: preferred.id,
        },
        { replace: true },
      );
    }
  }, [
    selectedId,
    isHtmlSelected,
    selectedStateId,
    manualLocalDocId,
    statesQuery.data,
    onNavigate,
  ]);

  useEffect(() => {
    if (!selectedId) return;
    const onMessage = (event: MessageEvent) => {
      if (
        !event.data ||
        typeof event.data !== "object" ||
        (event.data as { type?: unknown }).type !== "html-daemon:state-changed"
      ) {
        return;
      }
      const preview = document.getElementById("preview");
      if (
        !(preview instanceof HTMLIFrameElement) ||
        event.source !== preview.contentWindow
      ) {
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: documentKeys.states(selectedId),
      });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [queryClient, selectedId]);

  useEffect(() => {
    if (
      listQuery.error &&
      !(
        listQuery.error instanceof ApiClientError &&
        listQuery.error.status === 401
      )
    ) {
      toast.error(
        listQuery.error instanceof Error
          ? listQuery.error.message
          : "Something went wrong.",
      );
    }
  }, [listQuery.error]);

  useEffect(() => {
    if (
      detailQuery.error &&
      !(
        detailQuery.error instanceof ApiClientError &&
        (detailQuery.error.status === 404 || detailQuery.error.status === 401)
      )
    ) {
      toast.error(
        detailQuery.error instanceof Error
          ? detailQuery.error.message
          : "Something went wrong.",
      );
    }
  }, [detailQuery.error]);

  const selected = useMemo<DocumentMetadata | undefined>(() => {
    if (!selectedId) return undefined;
    if (detailQuery.data?.id === selectedId) return detailQuery.data;
    return documents.find((doc) => doc.id === selectedId);
  }, [selectedId, detailQuery.data, documents]);

  const isQuizOrDeckSelected =
    selected?.kind === "quiz" || selected?.kind === "deck";

  const {
    zoom: previewZoom,
    canZoomIn,
    canZoomOut,
    zoomIn,
    zoomOut,
    setZoom,
    resetZoom,
    clearDocumentZoom,
  } = usePreviewZoom(isQuizOrDeckSelected ? undefined : selected?.id);

  const {
    textSize,
    canIncreaseTextSize,
    canDecreaseTextSize,
    setTextSize,
    increaseTextSize,
    decreaseTextSize,
    resetTextSize,
  } = useTextSize({
    authenticated: Boolean(session?.authenticated),
    serverTextSize: session?.settings?.textSize,
    enableShortcuts: isQuizOrDeckSelected || route.kind === "review",
  });

  const {
    showFlagButton: quizShowFlag,
    showConfidenceButtons: quizShowConfidence,
    toggleShowFlagButton: toggleQuizShowFlag,
    toggleShowConfidenceButtons: toggleQuizShowConfidence,
  } = useQuizPreferences({
    authenticated: Boolean(session?.authenticated),
    serverQuizShowFlag: session?.settings?.quizShowFlag,
    serverQuizShowConfidence: session?.settings?.quizShowConfidence,
  });

  const handleQuizStart = useCallback(() => {
    setCollapsed(true);
  }, [setCollapsed]);

  const selectedState = useMemo(
    () =>
      selectedStateId
        ? documentStates.find((item) => item.id === selectedStateId)
        : undefined,
    [selectedStateId, documentStates],
  );
  const viewerUrl = viewerTokenQuery.viewerUrl;
  const activePreviewUrl = useMemo<string | null>(() => {
    if (!selected) return null;
    if (
      isHtmlSelected &&
      !selectedStateId &&
      manualLocalDocId !== selected.id &&
      statesQuery.isPending
    ) {
      return null;
    }
    if (selectedState && selectedState.mode === "link") {
      if (viewerUrl) return `${viewerUrl}#sid=${selectedState.id}`;
      return selected.visibility === "unlisted" ? selectedState.viewUrl : null;
    }
    return viewerUrl;
  }, [
    selected,
    isHtmlSelected,
    selectedStateId,
    manualLocalDocId,
    statesQuery.isPending,
    selectedState,
    viewerUrl,
  ]);

  const activeOpenUrl = useMemo<string>(() => {
    if (!selected) return "";
    if (selected.kind === "quiz") {
      return selected.visibility === "unlisted"
        ? `${window.location.origin}/q/${encodeURIComponent(selected.id)}`
        : `${window.location.origin}/documents/${encodeURIComponent(selected.id)}`;
    }
    if (selected.kind === "deck") {
      return `${window.location.origin}/documents/${encodeURIComponent(selected.id)}`;
    }
    if (selectedState && selectedState.mode === "link") {
      if (selected.visibility === "unlisted") return selectedState.viewUrl;
      return viewerUrl
        ? `${viewerUrl}#sid=${selectedState.id}`
        : selectedState.viewUrl;
    }
    return viewerUrl ?? selected.viewUrl;
  }, [selected, selectedState, viewerUrl]);

  const activeViewUrl = activeOpenUrl || undefined;

  useEffect(() => {
    const openActivePage = () => {
      if (!activeViewUrl) return;
      window.open(activeViewUrl, "_blank", "noopener,noreferrer");
    };
    const reloadActiveDocument = () => {
      if (!selected) return;
      setReloadNonce((n) => n + 1);
      void queryClient.invalidateQueries({
        queryKey: documentKeys.detail(selected.id),
      });
      if (selected.kind !== "quiz" && selected.kind !== "deck") {
        void queryClient.invalidateQueries({
          queryKey: documentKeys.states(selected.id),
        });
      }
      if (selected.kind === "deck") {
        void queryClient.invalidateQueries({
          queryKey: documentKeys.deck(selected.id),
        });
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "m") {
        if (!activeViewUrl) return;
        event.preventDefault();
        openActivePage();
      } else if (key === "r") {
        if (!selected) return;
        event.preventDefault();
        if (!event.repeat) {
          reloadActiveDocument();
        }
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== "object") {
        return;
      }
      const type = (event.data as { type?: unknown }).type;
      if (
        type !== "html-daemon:open-page" &&
        type !== "html-daemon:reload-preview"
      ) {
        return;
      }
      const preview = document.getElementById("preview");
      if (
        !(preview instanceof HTMLIFrameElement) ||
        event.source !== preview.contentWindow
      ) {
        return;
      }
      if (type === "html-daemon:open-page") {
        openActivePage();
      } else {
        reloadActiveDocument();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
    };
  }, [activeViewUrl, selected, queryClient]);

  const uploadSingleSmartFile = useCallback(
    async (
      file: File,
      targetFolderId: string | null,
    ): Promise<DocumentMetadata> => {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".html") || lower.endsWith(".htm")) {
        const html = await readHtmlFile(file);
        const normalizedFilename = lower.endsWith(".html")
          ? file.name
          : file.name.replace(/\.htm$/i, ".html");
        return createDocument({
          title: file.name.replace(/\.html?$/i, "") || file.name,
          filename: normalizedFilename,
          html,
          ...(targetFolderId ? { folderId: targetFolderId } : {}),
        });
      }
      if (lower.endsWith(".json")) {
        const text = await file.text();
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(text);
        } catch {
          // If it's malformed JSON, still allow uploading or throw clear message for quiz files
          throw new Error("Quiz file must be valid JSON.");
        }
        const looksLikeDeck =
          Boolean(parsed) &&
          typeof parsed === "object" &&
          !Array.isArray(parsed) &&
          ((parsed as Record<string, unknown>).kind === "deck" ||
            Array.isArray((parsed as Record<string, unknown>).cards));
        if (looksLikeDeck) {
          const created = await createDeck({
            deck: parsed,
            filename: file.name,
            ...(targetFolderId ? { folderId: targetFolderId } : {}),
          });
          return created.document;
        }
        const looksLikeQuiz =
          Boolean(parsed) &&
          typeof parsed === "object" &&
          !Array.isArray(parsed) &&
          ((parsed as Record<string, unknown>).kind === "quiz" ||
            Array.isArray((parsed as Record<string, unknown>).items));
        if (looksLikeQuiz) {
          const created = await createQuiz({
            quiz: parsed,
            filename: file.name,
            ...(targetFolderId ? { folderId: targetFolderId } : {}),
          });
          return created.document;
        }
        // Non-quiz JSON (e.g. rubric schema or dataset) uploads cleanly as a Study Drive file
        return uploadFile({
          file,
          ...(targetFolderId ? { folderId: targetFolderId } : {}),
        });
      }
      return uploadFile({
        file,
        ...(targetFolderId ? { folderId: targetFolderId } : {}),
      });
    },
    [],
  );

  const uploadBatchMutation = useMutation({
    mutationFn: async ({
      entries,
      baseFolderId,
      navigateOnSingle,
    }: {
      entries: DroppedFileEntry[];
      baseFolderId: string | null;
      navigateOnSingle: boolean;
    }): Promise<{
      uploaded: DocumentMetadata[];
      errors: string[];
      createdFolderCount: number;
      navigateOnSingle: boolean;
    }> => {
      const resolvedBaseId = await resolveFolderId(baseFolderId);
      // Local mirror of folders so nested dropped directories reuse existing or just-created folders
      const knownFolders = [...(queryClient.getQueryData<FolderList>(documentKeys.folders())?.folders ?? [])];
      const ensureFolderPath = async (
        parentStart: string | null,
        segments: string[],
      ): Promise<{ folderId: string | null; created: number }> => {
        let currentParent = parentStart;
        let createdCount = 0;
        for (const rawSeg of segments) {
          const seg = rawSeg.trim().slice(0, 100);
          if (!seg) continue;
          const existing = knownFolders.find(
            (f) =>
              f.parentId === currentParent &&
              f.name.toLowerCase() === seg.toLowerCase(),
          );
          if (existing) {
            currentParent = existing.id;
          } else {
            const created = await createFolder({
              name: seg,
              parentId: currentParent,
            });
            knownFolders.push(created);
            currentParent = created.id;
            createdCount += 1;
          }
        }
        return { folderId: currentParent, created: createdCount };
      };

      const uploaded: DocumentMetadata[] = [];
      const errors: string[] = [];
      let createdFolderCount = 0;

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        setUploadProgress({
          completed: i,
          total: entries.length,
          currentName: entry.file.name,
        });
        try {
          const { folderId, created } = await ensureFolderPath(
            resolvedBaseId,
            entry.relativeFolderPath,
          );
          createdFolderCount += created;
          const item = await uploadSingleSmartFile(entry.file, folderId);
          docMutationQueueRef.current!.recordVersion(item.id, item.version);
          queryClient.setQueryData(documentKeys.detail(item.id), item);
          uploaded.push(item);
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Upload failed.";
          errors.push(`${entry.file.name}: ${msg}`);
        }
      }

      setUploadProgress(null);
      return { uploaded, errors, createdFolderCount, navigateOnSingle };
    },
    onSuccess: ({
      uploaded,
      errors,
      createdFolderCount,
      navigateOnSingle,
    }) => {
      if (createdFolderCount > 0) {
        void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      }
      if (uploaded.length > 0) {
        void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
        void queryClient.invalidateQueries({ queryKey: documentKeys.tags() });
        void queryClient.invalidateQueries({
          queryKey: documentKeys.tagSearches(),
        });
      }
      if (uploaded.length === 1 && navigateOnSingle && errors.length === 0) {
        const item = uploaded[0];
        onNavigate({ kind: "document", documentId: item.id });
        if (isMobile) setCollapsed(true);
        toast.success(
          item.kind === "quiz"
            ? "Quiz saved."
            : item.kind === "deck"
              ? "Flashcard deck saved."
              : item.kind === "file"
                ? `Uploaded ${item.filename} to Study Drive.`
                : "Document saved.",
        );
      } else if (uploaded.length > 0) {
        const folderNote =
          createdFolderCount > 0
            ? ` and ${createdFolderCount} ${createdFolderCount === 1 ? "folder" : "folders"}`
            : "";
        toast.success(
          `Uploaded ${uploaded.length} ${uploaded.length === 1 ? "file" : "files"}${folderNote} to Study Drive.`,
        );
      }
      if (errors.length > 0) {
        toast.error(errors[0]);
      }
    },
    onError: (err) => {
      setUploadProgress(null);
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const handleUploadEntries = useCallback(
    (
      entries: DroppedFileEntry[],
      targetFolderId: string | null,
      navigateOnSingle = false,
    ) => {
      if (entries.length === 0) return;
      const ankiEntry = entries.find((entry) => {
        const lower = entry.file.name.toLowerCase();
        return lower.endsWith(".apkg") || lower.endsWith(".colpkg");
      });
      if (ankiEntry) {
        setFlashcardImportState({
          open: true,
          initialTab: "anki",
          initialFile: ankiEntry.file,
          targetFolderId,
        });
        const remaining = entries.filter((entry) => entry !== ankiEntry);
        if (remaining.length === 0) return;
        uploadBatchMutation.mutate({
          entries: remaining,
          baseFolderId: targetFolderId,
          navigateOnSingle: false,
        });
        return;
      }
      uploadBatchMutation.mutate({
        entries,
        baseFolderId: targetFolderId,
        navigateOnSingle,
      });
    },
    [uploadBatchMutation],
  );

  // Global window OS file drag-and-drop so dropping files anywhere uploads into
  // the current Drive folder, active Space, or workspace root.
  const activeDriveFolderIdRef = useRef<string | null>(activeDriveFolderId);
  activeDriveFolderIdRef.current = activeDriveFolderId;
  const handleUploadEntriesRef = useRef(handleUploadEntries);
  handleUploadEntriesRef.current = handleUploadEntries;

  // Handle PWA manifest shortcut (/?action=snap) to launch quick camera snap immediately.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get("action")?.trim().toLowerCase();
    if (action !== "snap" && action !== "camera") return;
    params.delete("action");
    const nextSearch = params.toString();
    const cleanedUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", cleanedUrl);
    setCameraSnapDefaultFolderId(
      activeDriveFolderIdRef.current ?? activeSpaceIdRef.current ?? null,
    );
    setCameraSnapOpen(true);
  }, []);

  useEffect(() => {
    if (!canFetch) return;
    let dragDepth = 0;
    const isOsFileDrag = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");

    const resetDragState = () => {
      dragDepth = 0;
      setGlobalFileDragOver(false);
    };

    const onDragEnter = (event: DragEvent) => {
      if (!isOsFileDrag(event)) return;
      event.preventDefault();
      dragDepth += 1;
      setGlobalFileDragOver(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!isOsFileDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onDragLeave = (event: DragEvent) => {
      if (!isOsFileDrag(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        setGlobalFileDragOver(false);
      }
    };
    // Capture phase ensures global overlay ALWAYS clears even if a child drop target calls stopPropagation().
    const onDropCapture = () => {
      resetDragState();
    };
    const onDrop = (event: DragEvent) => {
      if (!isOsFileDrag(event)) return;
      event.preventDefault();
      resetDragState();
      if (!event.dataTransfer) return;
      void extractDroppedFiles(event.dataTransfer).then((entries) => {
        if (entries.length === 0) return;
        const targetId =
          activeDriveFolderIdRef.current ?? activeSpaceIdRef.current ?? null;
        handleUploadEntriesRef.current(entries, targetId, false);
      });
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDropCapture, { capture: true });
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragend", resetDragState);
    window.addEventListener("blur", resetDragState);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDropCapture, { capture: true });
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragend", resetDragState);
      window.removeEventListener("blur", resetDragState);
    };
  }, [canFetch]);

  const createSubfolderMutation = useMutation({
    mutationFn: async ({
      parentId,
      name,
      icon,
    }: {
      parentId: string;
      name: string;
      icon: string | null;
      stagedFiles?: WizardStagedFile[];
    }) => {
      const resolvedParent = await resolveFolderId(parentId);
      if (!resolvedParent) throw new Error("Parent folder not found.");
      return createFolder({ name, parentId: resolvedParent, icon });
    },
    onSuccess: (folder, vars) => {
      setCreateSubfolderParentId(null);
      queryClient.setQueryData<FolderList>(documentKeys.folders(), (prev) => ({
        folders: [...(prev?.folders ?? []), folder],
      }));
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      toast.success(`Folder "${folder.name}" created.`);
      if (vars.stagedFiles && vars.stagedFiles.length > 0) {
        const entries: DroppedFileEntry[] = vars.stagedFiles.map((item) => ({
          file: item.file,
          relativeFolderPath: [],
        }));
        handleUploadEntries(entries, folder.id, false);
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const deleteSubfolderMutation = useMutation({
    mutationFn: async (folder: FolderRecord) => {
      const resolvedId = await resolveFolderId(folder.id);
      if (!resolvedId) return;
      await deleteFolder(resolvedId, "reparent");
    },
    onMutate: (folder) => {
      setDeleteSubfolderTarget(null);
      if (driveRoute?.folderId === folder.id) {
        const nextFolderId =
          folder.parentId && folder.parentId !== driveRoute.spaceId
            ? folder.parentId
            : undefined;
        onNavigate(
          {
            kind: "drive",
            spaceId: driveRoute.spaceId,
            ...(nextFolderId ? { folderId: nextFolderId } : {}),
          },
          { replace: true },
        );
      }
      removeFolderFromCache(queryClient, folder.id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      toast.success("Folder deleted. Contents moved up to parent folder.");
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const moveFolderMutation = useMutation({
    mutationFn: async ({
      folder,
      parentId,
    }: {
      folder: FolderRecord;
      parentId: string | null;
    }) => {
      const resolvedId = await resolveFolderId(folder.id);
      const resolvedParent = await resolveFolderId(parentId);
      if (!resolvedId) throw new Error("Folder not found.");
      return updateFolder({ id: resolvedId, parentId: resolvedParent });
    },
    onSuccess: (updated) => {
      updateFolderInCache(queryClient, updated.id, updated);
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      toast.success(`Moved folder "${updated.name}".`);
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const updateDescriptionMutation = useMutation({
    mutationFn: ({
      doc,
      description,
    }: {
      doc: DocumentMetadata;
      description: string | null;
    }) =>
      docMutationQueueRef.current!.enqueue(
        doc.id,
        doc.version,
        (expectedVersion) =>
          updateDocumentDetails({
            id: doc.id,
            version: expectedVersion,
            description,
          }),
        (updated) => updated.version,
      ),
    onMutate: ({ doc, description }) => {
      applyDocumentPatchToCache(queryClient, doc.id, { description }, doc);
    },
    onSuccess: (updated) => {
      const hasMore = docMutationQueueRef.current!.hasPending(updated.id);
      reconcileServerDocumentInCache(queryClient, updated, hasMore);
      toast.success("Notes saved.");
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const updateTagsMutation = useMutation({
    mutationFn: ({
      doc,
      tags,
    }: {
      doc: DocumentMetadata;
      tags: string[];
    }) =>
      docMutationQueueRef.current!.enqueue(
        doc.id,
        doc.version,
        (expectedVersion) =>
          updateDocumentDetails({
            id: doc.id,
            version: expectedVersion,
            tags,
          }),
        (updated) => updated.version,
      ),
    onMutate: ({ doc, tags }) => {
      void queryClient.cancelQueries({ queryKey: documentKeys.detail(doc.id) });
      const listsSnapshot = snapshotDocumentLists(queryClient);
      const prevDetail = queryClient.getQueryData<DocumentMetadata>(
        documentKeys.detail(doc.id),
      );
      applyDocumentPatchToCache(queryClient, doc.id, { tags }, doc);
      return { listsSnapshot, prevDetail };
    },
    onSuccess: (updated) => {
      const hasMore = docMutationQueueRef.current!.hasPending(updated.id);
      reconcileServerDocumentInCache(queryClient, updated, hasMore);
      if (!hasMore) {
        void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
        void queryClient.invalidateQueries({ queryKey: documentKeys.tags() });
        void queryClient.invalidateQueries({
          queryKey: documentKeys.tagSearches(),
        });
      }
      toast.success("Hashtags saved.");
    },
    onError: (err, { doc }, ctx) => {
      if (ctx && !docMutationQueueRef.current!.hasPending(doc.id)) {
        restoreDocumentLists(queryClient, ctx.listsSnapshot);
        if (ctx.prevDetail !== undefined) {
          queryClient.setQueryData(documentKeys.detail(doc.id), ctx.prevDetail);
        }
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.tags() });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const createSpaceMutation = useMutation({
    onMutate: ({
      name,
      icon,
    }: {
      name: string;
      icon: string | null;
      starterFolders?: Array<{ name: string; icon: string | null }>;
      stagedFiles?: WizardStagedFile[];
    }) => {
      void queryClient.cancelQueries({ queryKey: documentKeys.folders() });
      const prevFolders = queryClient.getQueryData<FolderList>(
        documentKeys.folders(),
      );
      const prevActiveSpaceId = activeSpaceIdRef.current;
      const tempId = makeTempSpaceId();
      const now = new Date().toISOString();
      const tempFolder: FolderRecord = {
        id: tempId,
        workspaceId: workspaceId ?? "",
        parentId: null,
        name,
        icon,
        createdAt: now,
        updatedAt: now,
      };

      let resolvePromise!: (folder: FolderRecord) => void;
      let rejectPromise!: (err: unknown) => void;
      const promise = new Promise<FolderRecord>((resolve, reject) => {
        resolvePromise = resolve;
        rejectPromise = reject;
      });
      // Prevent unhandled rejection warnings if no dependent mutation awaits it.
      void promise.catch(() => {});
      tempSpaceResolversRef.current.set(tempId, {
        promise,
        resolve: resolvePromise,
        reject: rejectPromise,
      });

      setCreateSpaceOpen(false);
      insertOptimisticFolderInCache(queryClient, tempFolder);
      handleSelectSpace(tempId);
      const toastId = toast.success(`Space "${name}" created.`);

      return { tempId, prevFolders, prevActiveSpaceId, toastId };
    },
    mutationFn: ({
      name,
      icon,
    }: {
      name: string;
      icon: string | null;
      starterFolders?: Array<{ name: string; icon: string | null }>;
      stagedFiles?: WizardStagedFile[];
    }) => createFolder({ name, icon }),
    onSuccess: async (folder, vars, ctx) => {
      if (ctx) {
        tempSpaceIdMapRef.current.set(ctx.tempId, folder.id);
        const resolver = tempSpaceResolversRef.current.get(ctx.tempId);
        resolver?.resolve(folder);
        tempSpaceResolversRef.current.delete(ctx.tempId);
        replaceTempFolderIdInCache(queryClient, ctx.tempId, folder);
        if (activeSpaceIdRef.current === ctx.tempId) {
          handleSelectSpace(folder.id);
        }
      }

      if (vars.starterFolders && vars.starterFolders.length > 0) {
        const createdSubs: FolderRecord[] = [];
        for (const sub of vars.starterFolders) {
          try {
            const created = await createFolder({
              name: sub.name,
              parentId: folder.id,
              icon: sub.icon,
            });
            createdSubs.push(created);
          } catch {
            // Continue creating remaining starter folders even if one fails
          }
        }
        if (createdSubs.length > 0) {
          queryClient.setQueryData<FolderList>(
            documentKeys.folders(),
            (prev) => ({
              folders: [...(prev?.folders ?? []), ...createdSubs],
            }),
          );
        }
      }

      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });

      if (vars.stagedFiles && vars.stagedFiles.length > 0) {
        const entries: DroppedFileEntry[] = vars.stagedFiles.map((item) => ({
          file: item.file,
          relativeFolderPath: item.folderName ? [item.folderName] : [],
        }));
        handleUploadEntries(entries, folder.id, false);
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx) {
        const resolver = tempSpaceResolversRef.current.get(ctx.tempId);
        resolver?.reject(err);
        tempSpaceResolversRef.current.delete(ctx.tempId);
        toast.dismiss(ctx.toastId);
        queryClient.setQueryData(documentKeys.folders(), ctx.prevFolders);
        queryClient.removeQueries({
          queryKey: documentKeys.list("", ctx.tempId),
          exact: true,
        });
        if (activeSpaceIdRef.current === ctx.tempId) {
          handleSelectSpace(ctx.prevActiveSpaceId);
        }
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const renameSpaceMutation = useMutation({
    onMutate: ({
      id,
      name,
      icon,
    }: {
      id: string;
      name: string;
      icon: string | null;
    }) => {
      void queryClient.cancelQueries({ queryKey: documentKeys.folders() });
      const prevFolders = queryClient.getQueryData<FolderList>(
        documentKeys.folders(),
      );
      setRenameSpaceTarget(null);
      updateFolderInCache(queryClient, id, {
        name,
        icon,
        updatedAt: new Date().toISOString(),
      });
      const toastId = toast.success(`Updated Space "${name}".`);
      return { prevFolders, toastId };
    },
    mutationFn: async ({
      id,
      name,
      icon,
    }: {
      id: string;
      name: string;
      icon: string | null;
    }) => {
      const resolvedId = await resolveFolderId(id);
      if (!resolvedId) throw new Error("Space not found.");
      return updateFolder({ id: resolvedId, name, icon });
    },
    onSuccess: (folder) => {
      updateFolderInCache(queryClient, folder.id, folder);
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
    },
    onError: (err, _vars, ctx) => {
      if (ctx) {
        toast.dismiss(ctx.toastId);
        queryClient.setQueryData(documentKeys.folders(), ctx.prevFolders);
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const deleteSpaceMutation = useMutation({
    onMutate: (id: string) => {
      void queryClient.cancelQueries({ queryKey: documentKeys.folders() });
      void queryClient.cancelQueries({ queryKey: documentKeys.lists() });
      const prevFolders = queryClient.getQueryData<FolderList>(
        documentKeys.folders(),
      );
      const listsSnapshot = snapshotDocumentLists(queryClient);
      const prevActiveSpaceId = activeSpaceIdRef.current;

      setDeleteSpaceTarget(null);
      if (activeSpaceIdRef.current === id) {
        handleSelectSpace(null);
      }
      if (driveRoute?.spaceId === id) {
        onNavigate({ kind: "home" }, { replace: true });
      }
      removeFolderFromCache(queryClient, id);
      clearFolderFromDocumentsInCache(queryClient, id);
      const toastId = toast.success("Space deleted.");

      return { prevFolders, listsSnapshot, prevActiveSpaceId, toastId };
    },
    mutationFn: async (id: string) => {
      const resolvedId = await resolveFolderId(id);
      if (!resolvedId) return;
      return deleteFolder(resolvedId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
    },
    onError: (err, _id, ctx) => {
      if (ctx) {
        toast.dismiss(ctx.toastId);
        queryClient.setQueryData(documentKeys.folders(), ctx.prevFolders);
        restoreDocumentLists(queryClient, ctx.listsSnapshot);
        handleSelectSpace(ctx.prevActiveSpaceId);
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const moveToSpaceMutation = useMutation({
    onMutate: ({
      doc,
      folderId,
    }: {
      doc: DocumentMetadata;
      folderId: string | null;
    }) => {
      setMoveDocTarget(null);
      void queryClient.cancelQueries({ queryKey: documentKeys.lists() });
      void queryClient.cancelQueries({ queryKey: documentKeys.detail(doc.id) });

      const listsSnapshot = snapshotDocumentLists(queryClient);
      const prevDetail = queryClient.getQueryData<DocumentMetadata>(
        documentKeys.detail(doc.id),
      );
      applyDocumentPatchToCache(queryClient, doc.id, { folderId }, doc);

      const targetName = folderId
        ? (folderTree.byId.get(folderId)?.name ?? "Folder")
        : null;
      const toastId = toast.success(
        targetName ? `Moved to ${targetName}.` : "Moved to All Documents.",
      );
      return { listsSnapshot, prevDetail, toastId };
    },
    mutationFn: async ({
      doc,
      folderId,
    }: {
      doc: DocumentMetadata;
      folderId: string | null;
    }) => {
      const resolvedFolderId = await resolveFolderId(folderId);
      return docMutationQueueRef.current!.enqueue(
        doc.id,
        doc.version,
        (expectedVersion) =>
          updateDocumentDetails({
            id: doc.id,
            version: expectedVersion,
            folderId: resolvedFolderId,
          }),
        (updated) => updated.version,
      );
    },
    onSuccess: (updated) => {
      const hasMore = docMutationQueueRef.current!.hasPending(updated.id);
      reconcileServerDocumentInCache(queryClient, updated, hasMore);
      if (!hasMore) {
        void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      }
    },
    onError: (err, { doc }, ctx) => {
      if (ctx) {
        toast.dismiss(ctx.toastId);
        if (!docMutationQueueRef.current!.hasPending(doc.id)) {
          restoreDocumentLists(queryClient, ctx.listsSnapshot);
          if (ctx.prevDetail !== undefined) {
            queryClient.setQueryData(
              documentKeys.detail(doc.id),
              ctx.prevDetail,
            );
          }
        }
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      void queryClient.invalidateQueries({
        queryKey: documentKeys.detail(doc.id),
      });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const handlePrefetchSpace = useCallback(
    (spaceId: string | null) => {
      if (!canFetch || isTempSpaceId(spaceId)) return;
      void queryClient.prefetchInfiniteQuery({
        queryKey: documentKeys.list(debouncedSearch, spaceId, Boolean(spaceId)),
        queryFn: ({ pageParam, signal }) =>
          listDocuments(debouncedSearch, pageParam, signal, spaceId, {
            includeSubfolders: Boolean(spaceId),
          }),
        initialPageParam: null as string | null,
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      });
    },
    [canFetch, debouncedSearch, queryClient],
  );

  const handleOpenDrive = useCallback(
    (spaceId: string, folderId?: string) => {
      handleSelectSpace(spaceId);
      onNavigate({
        kind: "drive",
        spaceId,
        ...(folderId && folderId !== spaceId ? { folderId } : {}),
      });
      if (isMobile) setCollapsed(true);
    },
    [handleSelectSpace, onNavigate, isMobile, setCollapsed],
  );

  const replaceMutation = useMutation({
    onMutate: ({ target }) => {
      void queryClient.cancelQueries({
        queryKey: documentKeys.detail(target.id),
      });
    },
    mutationFn: async ({
      file,
      target,
    }: {
      file: File;
      target: DocumentMetadata;
    }) => {
      if (target.kind === "file") {
        return docMutationQueueRef.current!.enqueue(
          target.id,
          target.version,
          (expectedVersion) =>
            replaceFileContent({
              id: target.id,
              version: expectedVersion,
              file,
            }),
          (updated) => updated.version,
        );
      }
      const html = await readHtmlFile(file);
      return docMutationQueueRef.current!.enqueue(
        target.id,
        target.version,
        (expectedVersion) =>
          replaceDocumentContent({
            id: target.id,
            version: expectedVersion,
            html,
          }),
        (updated) => updated.version,
      );
    },
    onSuccess: (item) => {
      const hasMore = docMutationQueueRef.current!.hasPending(item.id);
      reconcileServerDocumentInCache(queryClient, item, hasMore);
      onNavigate(
        {
          kind: "document",
          documentId: item.id,
          ...(selectedStateId ? { stateId: selectedStateId } : {}),
        },
        { replace: true },
      );
      setReloadNonce((n) => n + 1);
      void queryClient.invalidateQueries({
        queryKey: documentKeys.viewerToken(item.id),
      });
      if (!hasMore) {
        void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      }
      toast.success("Document replaced.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const renameMutation = useMutation({
    onMutate: ({
      target,
      title,
      filename,
      tags,
    }: {
      target: DocumentMetadata;
      title: string;
      filename: string;
      tags: string[];
    }) => {
      setRenameOpen(false);
      void queryClient.cancelQueries({
        queryKey: documentKeys.detail(target.id),
      });
      void queryClient.cancelQueries({ queryKey: documentKeys.lists() });

      const listsSnapshot = snapshotDocumentLists(queryClient);
      const prevDetail = queryClient.getQueryData<DocumentMetadata>(
        documentKeys.detail(target.id),
      );
      applyDocumentPatchToCache(
        queryClient,
        target.id,
        { title, filename, tags },
        target,
      );
      const toastId = toast.success("Document details saved.");
      return { listsSnapshot, prevDetail, toastId };
    },
    mutationFn: ({
      target,
      title,
      filename,
      tags,
    }: {
      target: DocumentMetadata;
      title: string;
      filename: string;
      tags: string[];
    }) =>
      docMutationQueueRef.current!.enqueue(
        target.id,
        target.version,
        (expectedVersion) =>
          updateDocumentDetails({
            id: target.id,
            version: expectedVersion,
            title,
            filename,
            tags,
          }),
        (updated) => updated.version,
      ),
    onSuccess: (item) => {
      const hasMore = docMutationQueueRef.current!.hasPending(item.id);
      reconcileServerDocumentInCache(queryClient, item, hasMore);
      if (!hasMore) {
        void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
        void queryClient.invalidateQueries({ queryKey: documentKeys.tags() });
        void queryClient.invalidateQueries({
          queryKey: documentKeys.tagSearches(),
        });
      }
    },
    onError: (err, { target }, ctx) => {
      if (ctx) {
        toast.dismiss(ctx.toastId);
        if (!docMutationQueueRef.current!.hasPending(target.id)) {
          restoreDocumentLists(queryClient, ctx.listsSnapshot);
          if (ctx.prevDetail !== undefined) {
            queryClient.setQueryData(
              documentKeys.detail(target.id),
              ctx.prevDetail,
            );
          }
        }
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      void queryClient.invalidateQueries({
        queryKey: documentKeys.detail(target.id),
      });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const visibilityMutation = useMutation({
    onMutate: (target: DocumentMetadata) => {
      void queryClient.cancelQueries({
        queryKey: documentKeys.detail(target.id),
      });
      void queryClient.cancelQueries({ queryKey: documentKeys.lists() });

      const nextVisibility =
        target.visibility === "unlisted" ? "private" : "unlisted";
      const listsSnapshot = snapshotDocumentLists(queryClient);
      const prevDetail = queryClient.getQueryData<DocumentMetadata>(
        documentKeys.detail(target.id),
      );
      applyDocumentPatchToCache(
        queryClient,
        target.id,
        { visibility: nextVisibility },
        target,
      );
      const toastId = toast.success(
        nextVisibility === "unlisted"
          ? "Unlisted share link enabled."
          : "Document set to private.",
      );
      return { listsSnapshot, prevDetail, toastId };
    },
    mutationFn: (target: DocumentMetadata) =>
      docMutationQueueRef.current!.enqueue(
        target.id,
        target.version,
        (expectedVersion) =>
          updateDocumentDetails({
            id: target.id,
            version: expectedVersion,
            visibility:
              target.visibility === "unlisted" ? "private" : "unlisted",
          }),
        (updated) => updated.version,
      ),
    onSuccess: (item) => {
      const hasMore = docMutationQueueRef.current!.hasPending(item.id);
      reconcileServerDocumentInCache(queryClient, item, hasMore);
      if (!hasMore) {
        void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      }
    },
    onError: (err, target, ctx) => {
      if (ctx) {
        toast.dismiss(ctx.toastId);
        if (!docMutationQueueRef.current!.hasPending(target.id)) {
          restoreDocumentLists(queryClient, ctx.listsSnapshot);
          if (ctx.prevDetail !== undefined) {
            queryClient.setQueryData(
              documentKeys.detail(target.id),
              ctx.prevDetail,
            );
          }
        }
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      void queryClient.invalidateQueries({
        queryKey: documentKeys.detail(target.id),
      });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const deleteMutation = useMutation({
    onMutate: (target: DocumentMetadata) => {
      setDeleteOpen(false);
      void queryClient.cancelQueries({
        queryKey: documentKeys.detail(target.id),
      });
      void queryClient.cancelQueries({ queryKey: documentKeys.lists() });

      const listsSnapshot = snapshotDocumentLists(queryClient);
      const prevDetail = queryClient.getQueryData<DocumentMetadata>(
        documentKeys.detail(target.id),
      );
      const prevRoute = route;
      const wasSelected = selectedId === target.id;

      removeDocumentFromCache(queryClient, target.id);
      clearDocumentZoom(target.id);
      if (wasSelected) {
        onNavigate({ kind: "home" }, { replace: true });
      }
      return { listsSnapshot, prevDetail, prevRoute, wasSelected };
    },
    mutationFn: (target: DocumentMetadata) =>
      docMutationQueueRef.current!.enqueue(
        target.id,
        target.version,
        (expectedVersion) =>
          deleteDocument({ id: target.id, version: expectedVersion }),
      ),
    onSuccess: (_, target) => {
      docMutationQueueRef.current!.clear(target.id);
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.tags() });
      void queryClient.invalidateQueries({
        queryKey: documentKeys.tagSearches(),
      });
      toast.success("Document deleted.");
    },
    onError: (err, target, ctx) => {
      if (ctx) {
        restoreDocumentLists(queryClient, ctx.listsSnapshot);
        if (ctx.prevDetail !== undefined) {
          queryClient.setQueryData(
            documentKeys.detail(target.id),
            ctx.prevDetail,
          );
        }
        if (ctx.wasSelected) {
          onNavigate(ctx.prevRoute, { replace: true });
        }
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const deleteStateMutation = useMutation({
    onMutate: (target: DocumentStateSummary) => {
      setDeleteStateTarget(null);
      void queryClient.cancelQueries({
        queryKey: documentKeys.states(target.documentId),
      });
      const prevStates = queryClient.getQueryData<DocumentStateList>(
        documentKeys.states(target.documentId),
      );
      const prevRoute = route;
      const wasSelectedState =
        selectedStateId === target.id && selectedId === target.documentId;

      removeDocumentStateFromCache(queryClient, target.documentId, target.id);
      if (wasSelectedState && selectedId) {
        onNavigate(
          { kind: "document", documentId: selectedId },
          { replace: true },
        );
      }
      return { prevStates, prevRoute, wasSelectedState };
    },
    mutationFn: (target: DocumentStateSummary) =>
      deleteDocumentState({
        documentId: target.documentId,
        stateId: target.id,
        version: target.version,
      }),
    onSuccess: (_, target) => {
      void queryClient.invalidateQueries({
        queryKey: documentKeys.states(target.documentId),
      });
      toast.success("Cloud synced version deleted.");
    },
    onError: (err, target, ctx) => {
      if (ctx) {
        if (ctx.prevStates !== undefined) {
          queryClient.setQueryData(
            documentKeys.states(target.documentId),
            ctx.prevStates,
          );
        }
        if (ctx.wasSelectedState) {
          onNavigate(ctx.prevRoute, { replace: true });
        }
      }
      void queryClient.invalidateQueries({
        queryKey: documentKeys.states(target.documentId),
      });
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    },
  });

  const { refetch: refetchStates } = statesQuery;

  const hoverPrefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  useEffect(() => {
    return () => {
      if (hoverPrefetchTimerRef.current !== null) {
        clearTimeout(hoverPrefetchTimerRef.current);
      }
    };
  }, []);

  const handlePrefetchImmediate = useCallback(
    (doc: DocumentMetadata) => {
      queryClient.setQueryData(documentKeys.detail(doc.id), doc);
      if (doc.kind === "html") {
        void queryClient.prefetchQuery({
          queryKey: documentKeys.viewerToken(doc.id),
          queryFn: ({ signal }) =>
            mintDocumentViewerToken(doc.id, { mode: "view" }, signal),
          staleTime: VIEWER_TOKEN_STALE_MS,
        });
        void queryClient.prefetchQuery({
          queryKey: documentKeys.states(doc.id),
          queryFn: ({ signal }) => listDocumentStates(doc.id, signal),
          staleTime: 60_000,
        });
      } else if (doc.kind === "quiz") {
        preloadQuizPlayerChunk();
        void queryClient.prefetchQuery({
          queryKey: documentKeys.quiz(doc.id),
          queryFn: async ({ signal }) => {
            const res = await getQuizDocument(
              doc.id,
              { includeAttempts: true },
              signal,
            );
            if (res.attempts) {
              queryClient.setQueryData(documentKeys.attempts(doc.id), {
                attempts: res.attempts,
              });
            }
            return res;
          },
          staleTime: 60_000,
        });
      } else if (doc.kind === "deck") {
        preloadDeckPlayerChunk();
        void queryClient.prefetchQuery({
          queryKey: documentKeys.deck(doc.id),
          queryFn: ({ signal }) => getDeck(doc.id, signal),
          staleTime: 60_000,
        });
      }
    },
    [queryClient],
  );

  // Short hover-intent debounce prevents rapid mouse sweeps across the sidebar
  // or Drive from firing bursts of unnecessary read requests.
  const handlePrefetch = useCallback(
    (doc: DocumentMetadata) => {
      if (hoverPrefetchTimerRef.current !== null) {
        clearTimeout(hoverPrefetchTimerRef.current);
      }
      hoverPrefetchTimerRef.current = setTimeout(() => {
        hoverPrefetchTimerRef.current = null;
        handlePrefetchImmediate(doc);
      }, 90);
    },
    [handlePrefetchImmediate],
  );

  const handleSelect = useCallback(
    (doc: DocumentMetadata) => {
      if (hoverPrefetchTimerRef.current !== null) {
        clearTimeout(hoverPrefetchTimerRef.current);
        hoverPrefetchTimerRef.current = null;
      }
      handlePrefetchImmediate(doc);
      onNavigate({ kind: "document", documentId: doc.id });
      if (isMobile) setCollapsed(true);
    },
    [handlePrefetchImmediate, onNavigate, isMobile, setCollapsed],
  );

  const handleOpenInsights = useCallback(() => {
    onNavigate({
      kind: "study",
      days: studyDays,
      subject: studySubject,
      tags: studyTags.length > 0 ? studyTags : undefined,
      topic: studyTopic,
    });
    if (isMobile) setCollapsed(true);
  }, [
    onNavigate,
    studyDays,
    studySubject,
    studyTags,
    studyTopic,
    isMobile,
    setCollapsed,
  ]);

  const handleOpenTagRepository = useCallback(
    (options?: { tags?: string[]; query?: string }) => {
      const cleanedTags = (options?.tags ?? [])
        .map((t) => normalizeHashtag(t))
        .filter(Boolean);
      const cleanedQuery = options?.query?.trim() || undefined;
      onNavigate({
        kind: "tags",
        ...(cleanedTags.length > 0 ? { tags: cleanedTags } : {}),
        ...(cleanedQuery ? { query: cleanedQuery } : {}),
      });
      if (isMobile) setCollapsed(true);
    },
    [onNavigate, isMobile, setCollapsed],
  );

  const handleNavigateToTag = useCallback(
    (tag: string) => {
      const cleaned = normalizeHashtag(tag);
      handleOpenTagRepository(cleaned ? { tags: [cleaned] } : undefined);
    },
    [handleOpenTagRepository],
  );

  const handleChangeTagFilters = useCallback(
    (next: HashtagRepositoryFilters) => {
      onNavigate(
        {
          kind: "tags",
          ...(next.tags && next.tags.length > 0 ? { tags: next.tags } : {}),
          ...(next.query?.trim() ? { query: next.query.trim() } : {}),
          ...(next.kindFilter ? { kindFilter: next.kindFilter } : {}),
          ...(next.spaceId ? { spaceId: next.spaceId } : {}),
        },
        { replace: true },
      );
    },
    [onNavigate],
  );

  const handleChangeStudyFilters = useCallback(
    (next: {
      days: StudyDaysWindow;
      subject?: string;
      tags?: string[];
      topic?: string;
    }) => {
      onNavigate(
        {
          kind: "study",
          days: next.days,
          subject: next.subject,
          tags: next.tags && next.tags.length > 0 ? next.tags : undefined,
          topic: next.topic,
        },
        { replace: true },
      );
    },
    [onNavigate],
  );

  const handleSelectState = useCallback(
    (stateId: string | null) => {
      if (!selectedId) return;
      setManualLocalDocId(stateId === null ? selectedId : null);
      onNavigate(
        {
          kind: "document",
          documentId: selectedId,
          ...(stateId ? { stateId } : {}),
        },
        { replace: true },
      );
    },
    [selectedId, onNavigate],
  );

  const handleSyncNow = useCallback(() => {
    if (!selectedId || isSyncingState) return;
    const preview = document.getElementById("preview");
    if (!(preview instanceof HTMLIFrameElement) || !preview.contentWindow) {
      toast.error("Preview is still loading. Try again in a moment.");
      return;
    }
    const targetWindow = preview.contentWindow;
    const requestId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    setIsSyncingState(true);
    let settled = false;

    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timeoutId);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== targetWindow) return;
      if (
        !event.data ||
        typeof event.data !== "object" ||
        (event.data as { type?: unknown }).type !==
          "html-daemon:trigger-sync-result"
      ) {
        return;
      }
      const data = event.data as {
        requestId?: unknown;
        ok?: unknown;
        error?: unknown;
      };
      if (data.requestId !== requestId) return;
      if (settled) return;
      settled = true;
      cleanup();
      setIsSyncingState(false);

      if (data.ok) {
        setManualLocalDocId(null);
        void queryClient.invalidateQueries({
          queryKey: documentKeys.states(selectedId),
        });
        toast.success("Synced to cloud.");
      } else {
        toast.error(
          typeof data.error === "string" && data.error
            ? data.error
            : "Failed to sync to cloud.",
        );
      }
    };

    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      setIsSyncingState(false);
      toast.error("Cloud sync timed out. Try again in a moment.");
    }, 15000);

    window.addEventListener("message", onMessage);
    try {
      targetWindow.postMessage(
        { type: "html-daemon:trigger-sync", requestId },
        "*",
      );
    } catch {
      settled = true;
      cleanup();
      setIsSyncingState(false);
      toast.error("Unable to communicate with preview.");
    }
  }, [selectedId, isSyncingState, queryClient]);

  const handleChangeAttemptId = useCallback(
    (attemptId: string | null) => {
      if (!selectedId) return;
      onNavigate({
        kind: "document",
        documentId: selectedId,
        ...(attemptId ? { attemptId } : {}),
        ...(splitDocumentId && splitDocumentId !== selectedId
          ? { splitDocumentId, splitSide }
          : {}),
      });
    },
    [selectedId, splitDocumentId, splitSide, onNavigate],
  );

  const handleOpenSplit = useCallback(
    (targetDocId: string, side: "left" | "right") => {
      if (!selectedId || !targetDocId || targetDocId === selectedId) return;
      onNavigate({
        kind: "document",
        documentId: selectedId,
        ...(activeAttemptId ? { attemptId: activeAttemptId } : {}),
        ...(selectedStateId && !activeAttemptId
          ? { stateId: selectedStateId }
          : {}),
        splitDocumentId: targetDocId,
        splitSide: side,
      });
    },
    [selectedId, activeAttemptId, selectedStateId, onNavigate],
  );

  const handleSwapSplit = useCallback(() => {
    if (!selectedId || !splitDocumentId) return;
    onNavigate({
      kind: "document",
      documentId: selectedId,
      ...(activeAttemptId ? { attemptId: activeAttemptId } : {}),
      ...(selectedStateId && !activeAttemptId
        ? { stateId: selectedStateId }
        : {}),
      splitDocumentId,
      splitSide: splitSide === "left" ? "right" : "left",
    });
  }, [selectedId, splitDocumentId, splitSide, activeAttemptId, selectedStateId, onNavigate]);

  const handleSplitDocuments = useCallback(
    (leftDocId: string, rightDocId: string) => {
      if (!leftDocId || !rightDocId || leftDocId === rightDocId) return;
      const preserveAttempt =
        leftDocId === selectedId && activeAttemptId
          ? { attemptId: activeAttemptId }
          : {};
      onNavigate({
        kind: "document",
        documentId: leftDocId,
        ...preserveAttempt,
        splitDocumentId: rightDocId,
        splitSide: "right",
      });
    },
    [selectedId, activeAttemptId, onNavigate],
  );

  const handleCloseSplit = useCallback(() => {
    if (!selectedId) return;
    onNavigate({
      kind: "document",
      documentId: selectedId,
      ...(activeAttemptId ? { attemptId: activeAttemptId } : {}),
      ...(selectedStateId && !activeAttemptId
        ? { stateId: selectedStateId }
        : {}),
    });
  }, [selectedId, activeAttemptId, selectedStateId, onNavigate]);

  const splitDocQuery = useQuery({
    queryKey: documentKeys.detail(splitDocumentId ?? ""),
    queryFn: ({ signal }) => getDocument(splitDocumentId!, signal),
    enabled: canFetch && Boolean(splitDocumentId && splitDocumentId !== selectedId),
    initialData: () =>
      splitDocumentId
        ? documents.find((d) => d.id === splitDocumentId)
        : undefined,
  });

  const splitDocument =
    splitDocumentId && splitDocumentId !== selectedId
      ? (splitDocQuery.data ??
        documents.find((d) => d.id === splitDocumentId) ??
        null)
      : null;

  const sidebarSplitPair = useMemo(() => {
    if (!selected || !splitDocument) return null;
    return splitSide === "left"
      ? { left: splitDocument, right: selected }
      : { left: selected, right: splitDocument };
  }, [selected, splitDocument, splitSide]);

  const handleCloseSplitSide = useCallback(
    (side: "left" | "right") => {
      if (!selected || !splitDocument) return;
      const closingPrimary =
        (splitSide === "right" && side === "left") ||
        (splitSide === "left" && side === "right");
      if (closingPrimary) {
        onNavigate({ kind: "document", documentId: splitDocument.id });
      } else {
        handleCloseSplit();
      }
    },
    [selected, splitDocument, splitSide, onNavigate, handleCloseSplit],
  );

  const handleReplaceSplitSide = useCallback(
    (side: "left" | "right", nextDocId: string) => {
      if (!selected || !splitDocument || !nextDocId) return;
      const replacingPrimary =
        (splitSide === "right" && side === "left") ||
        (splitSide === "left" && side === "right");
      if (replacingPrimary) {
        if (nextDocId === splitDocument.id) return;
        onNavigate({
          kind: "document",
          documentId: nextDocId,
          splitDocumentId: splitDocument.id,
          splitSide,
        });
      } else {
        if (nextDocId === selected.id) return;
        handleOpenSplit(nextDocId, splitSide);
      }
    },
    [selected, splitDocument, splitSide, onNavigate, handleOpenSplit],
  );

  const handleOpenAttempt = useCallback(
    (documentId: string, attemptId: string) => {
      onNavigate({ kind: "document", documentId, attemptId });
      if (isMobile) setCollapsed(true);
    },
    [onNavigate, isMobile, setCollapsed],
  );

  useEffect(() => {
    if (settingsOpen) {
      document.title = `${getSettingsNavItem(settingsSection).title} · Settings · Bonsai`;
    } else if (tagsRoute) {
      document.title =
        tagsRoute.tags && tagsRoute.tags.length > 0
          ? `${tagsRoute.tags.map((t) => `#${t}`).join(" ")} · Search · Bonsai`
          : "Search · Bonsai";
    } else if (insightsOpen) {
      document.title = "Greenhouse · Bonsai";
    } else if (activeDriveSpace) {
      const folderName =
        (activeDriveFolderId && folderTree.byId.get(activeDriveFolderId)?.name) ||
        activeDriveSpace.name;
      document.title = `${folderName} · Study Drive · Bonsai`;
    } else if (selected?.title) {
      document.title = `${selected.title} · Bonsai`;
    } else {
      document.title = "Bonsai";
    }
  }, [
    settingsOpen,
    settingsSection,
    tagsRoute,
    insightsOpen,
    activeDriveSpace,
    activeDriveFolderId,
    folderTree,
    selected?.title,
  ]);

  const handleRefresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
    void queryClient.invalidateQueries({ queryKey: documentKeys.tags() });
    void queryClient.invalidateQueries({ queryKey: documentKeys.tagSearches() });
  }, [queryClient]);

  const handleRefreshStates = useCallback(() => {
    if (selectedId) {
      void refetchStates();
    }
  }, [refetchStates, selectedId]);

  const handleCopy = useCallback(
    async (field: "viewUrl" | "id") => {
      if (!selected) return;
      try {
        const shareableUrl =
          selected.kind === "quiz"
            ? `${window.location.origin}/q/${encodeURIComponent(selected.id)}`
            : selectedState?.mode === "link"
              ? selectedState.viewUrl
              : selected.viewUrl;
        const value = field === "viewUrl" ? shareableUrl : selected.id;
        await navigator.clipboard.writeText(value);
        if (field === "id") {
          toast.success("Document ID copied.");
        } else if (selected.visibility === "unlisted") {
          toast.success("Viewing link copied.");
        } else {
          toast.success(
            "Link copied (document is private — enable Unlisted link to share).",
          );
        }
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Failed to copy to clipboard.",
        );
      }
    },
    [selected, selectedState],
  );

  const handleOpenAccountSettings = useCallback(
    (section: SettingsSectionId) => {
      setShareOpen(false);
      setVersionHistoryOpen(false);
      onNavigate({ kind: "settings", section });
      if (isMobile) setCollapsed(true);
    },
    [onNavigate, isMobile, setCollapsed],
  );

  const handleOpenUpgrade = useCallback(() => {
    setShareOpen(false);
    setVersionHistoryOpen(false);
    onNavigate({ kind: "settings", section: "billing" });
    if (isMobile) setCollapsed(true);
  }, [onNavigate, isMobile, setCollapsed]);

  const handleSelectSettingsSection = useCallback(
    (section: SettingsSectionId) => {
      onNavigate({ kind: "settings", section });
      if (isMobile) setCollapsed(true);
    },
    [onNavigate, isMobile, setCollapsed],
  );

  const handleExitSettings = useCallback(() => {
    onNavigate(lastNonSettingsRouteRef.current);
  }, [onNavigate]);

  const handleSwitchWorkspace = useCallback(
    (workspace: WorkspaceMembershipSummary) => {
      setActiveWorkspaceId(workspace.id);
      setActiveSpaceId(null);
      if (lastNonSettingsRouteRef.current.kind === "document") {
        lastNonSettingsRouteRef.current = { kind: "home" };
      }
      if (route.kind === "document") {
        onNavigate({ kind: "home" }, { replace: true });
      }
      void queryClient.invalidateQueries({ queryKey: documentKeys.session() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.billing() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.tags() });
      void queryClient.invalidateQueries({ queryKey: documentKeys.all });
      void queryClient.invalidateQueries({ queryKey: documentKeys.apiKeys() });
      toast.success(`Switched to ${workspace.name}.`);
    },
    [queryClient, route.kind, onNavigate],
  );

  const importExamPlanMutation = useMutation({
    mutationFn: async (payload: {
      mode: "new" | "existing";
      spaceName: string;
      existingSpaceId: string;
      createScheduleDoc: boolean;
      imported: ImportedExamPlan;
    }) => {
      let targetSpaceId = payload.existingSpaceId;
      let targetSpaceName =
        spaces.find((s) => s.id === targetSpaceId)?.name ?? payload.spaceName;

      if (payload.mode === "new") {
        const createdSpace = await createFolder({
          name: payload.spaceName,
          icon: "book",
        });
        targetSpaceId = createdSpace.id;
        targetSpaceName = createdSpace.name;
      }

      const rubricNotes = buildExamRubricNotes(payload.imported);
      await createExam({
        spaceId: targetSpaceId,
        title: payload.imported.params.examTitle,
        examDate: payload.imported.params.examDate,
        status: "upcoming",
        rubricNotes,
        topics: payload.imported.topics.map((topic) => ({
          title: topic.title,
          description:
            topic.reviewDates.length > 0
              ? `First study ${topic.learnDate} · Reviews: ${topic.reviewDates.join(", ")}`
              : `First study ${topic.learnDate}`,
        })),
      });

      if (payload.createScheduleDoc) {
        const slug = payload.imported.params.examTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "");
        await createDocument({
          title: `${payload.imported.params.examTitle} — Spaced-Repetition Schedule`,
          filename: `${slug || "exam-plan"}-schedule.html`,
          html: buildExamScheduleHtml(payload.imported),
          folderId: targetSpaceId,
        });
      }

      return { targetSpaceId, targetSpaceName };
    },
    onSuccess: async ({ targetSpaceId, targetSpaceName }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.folders() }),
        queryClient.invalidateQueries({
          queryKey: documentKeys.exams(targetSpaceId),
        }),
        queryClient.invalidateQueries({ queryKey: documentKeys.exams() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
      ]);
      toast.success(`Loaded exam schedule into "${targetSpaceName}"`);
      onNavigate({ kind: "drive", spaceId: targetSpaceId }, { replace: true });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to load exam schedule into Space.",
      );
    },
  });

  const importFlashcardsMutation = useMutation({
    mutationFn: async (payload: ImportFlashcardsConfirmPayload) => {
      const targetFolderId = payload.targetFolderId;
      const targetSpaceName = targetFolderId
        ? (folderTree.byId.get(targetFolderId)?.name ?? null)
        : null;

      const createdDocs: DocumentMetadata[] = [];
      for (const deck of payload.decks) {
        const slug = deck.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 80);
        const created = await createDeck({
          deck,
          filename: `${slug || "flashcards"}.deck.json`,
          ...(targetFolderId ? { folderId: targetFolderId } : {}),
        });
        docMutationQueueRef.current!.recordVersion(
          created.document.id,
          created.document.version,
        );
        queryClient.setQueryData(
          documentKeys.detail(created.document.id),
          created.document,
        );
        createdDocs.push(created.document);
      }

      const totalCards = payload.decks.reduce(
        (sum, d) => sum + d.cards.length,
        0,
      );
      return {
        createdDocs,
        totalCards,
        targetFolderId,
        targetSpaceName,
      };
    },
    onSuccess: async ({
      createdDocs,
      totalCards,
      targetFolderId,
      targetSpaceName,
    }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.folders() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.tags() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.tagSearches() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.dueDecks() }),
      ]);
      setFlashcardImportState({
        open: false,
        initialTab: "anki",
        initialFile: null,
        targetFolderId: null,
      });
      const destLabel = targetSpaceName ? ` into "${targetSpaceName}"` : "";
      if (createdDocs.length === 1) {
        toast.success(
          `Imported ${totalCards.toLocaleString()} ${totalCards === 1 ? "card" : "cards"}${destLabel}.`,
        );
        onNavigate(
          { kind: "document", documentId: createdDocs[0].id },
          { replace: route.kind === "importDeck" },
        );
        if (isMobile) setCollapsed(true);
      } else {
        toast.success(
          `Imported ${createdDocs.length} decks (${totalCards.toLocaleString()} cards)${destLabel}.`,
        );
        if (targetFolderId) {
          onNavigate(
            { kind: "drive", spaceId: targetFolderId },
            { replace: route.kind === "importDeck" },
          );
        } else if (route.kind === "importDeck") {
          onNavigate({ kind: "home" }, { replace: true });
        }
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to import flashcard deck.",
      );
    },
  });

  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  const handleGoHome = useCallback(() => {
    onNavigate({ kind: "home" });
    if (isMobile) setCollapsed(true);
  }, [onNavigate, isMobile, setCollapsed]);
  const handleTriggerUpload = useCallback(() => {
    pendingUploadFolderRef.current = undefined;
    uploadInputRef.current?.click();
  }, []);
  const handleTriggerUploadToFolder = useCallback(
    (targetFolderId: string | null) => {
      pendingUploadFolderRef.current = targetFolderId;
      uploadInputRef.current?.click();
    },
    [],
  );
  const handleTriggerFolderUpload = useCallback(() => {
    pendingUploadFolderRef.current = undefined;
    folderUploadInputRef.current?.click();
  }, []);
  const handleTriggerFolderUploadToFolder = useCallback(
    (targetFolderId: string | null) => {
      pendingUploadFolderRef.current = targetFolderId;
      folderUploadInputRef.current?.click();
    },
    [],
  );
  const handleOpenCameraSnap = useCallback((targetFolderId?: string | null) => {
    const resolvedTarget =
      targetFolderId !== undefined
        ? targetFolderId
        : (activeDriveFolderIdRef.current ?? activeSpaceIdRef.current ?? null);
    setCameraSnapDefaultFolderId(resolvedTarget);
    setCameraSnapOpen(true);
  }, []);
  const handleOpenFlashcardImport = useCallback(
    (targetFolderId?: string | null, initialTab: FlashcardImportTab = "anki") => {
      const resolvedTarget =
        targetFolderId !== undefined
          ? targetFolderId
          : (activeDriveFolderIdRef.current ?? activeSpaceIdRef.current ?? null);
      setFlashcardImportState({
        open: true,
        initialTab,
        initialFile: null,
        targetFolderId: resolvedTarget,
      });
    },
    [],
  );

  const handleOpenCreateDeck = useCallback((targetFolderId?: string | null) => {
    const resolvedTarget =
      targetFolderId !== undefined
        ? targetFolderId
        : (activeDriveFolderIdRef.current ?? activeSpaceIdRef.current ?? null);
    setCreateDeckState({ open: true, targetFolderId: resolvedTarget });
  }, []);

  const handleOpenCreateNote = useCallback((targetFolderId?: string | null) => {
    const resolvedTarget =
      targetFolderId !== undefined
        ? targetFolderId
        : (activeDriveFolderIdRef.current ?? activeSpaceIdRef.current ?? null);
    setCreateNoteState({ open: true, targetFolderId: resolvedTarget });
  }, []);

  const handleOpenAiBridge = useCallback(
    (options?: {
      targetFolderId?: string | null;
      sourceDoc?: DocumentMetadata | null;
      initialStep?: AiBridgeStep;
    }) => {
      const resolvedTarget =
        options?.targetFolderId !== undefined
          ? options.targetFolderId
          : (options?.sourceDoc?.folderId ??
            activeDriveFolderIdRef.current ??
            activeSpaceIdRef.current ??
            null);
      setAiBridgeState({
        open: true,
        initialStep: options?.initialStep ?? "copy",
        sourceDoc: options?.sourceDoc ?? null,
        targetFolderId: resolvedTarget,
      });
    },
    [],
  );

  const createBlankDeckMutation = useMutation({
    mutationFn: async (payload: CreateBlankDeckPayload) => {
      const slug = payload.deck.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80);
      const created = await createDeck({
        deck: payload.deck,
        title: payload.deck.title,
        filename: `${slug || "flashcards"}.deck.json`,
        ...(payload.targetFolderId ? { folderId: payload.targetFolderId } : {}),
        ...(payload.deck.subject ? { subject: payload.deck.subject } : {}),
      });
      return { created, openInEditMode: payload.openInEditMode };
    },
    onSuccess: async ({ created, openInEditMode }) => {
      setCreateDeckState({ open: false, targetFolderId: null });
      queryClient.setQueryData(
        documentKeys.detail(created.document.id),
        created.document,
      );
      queryClient.setQueryData(documentKeys.deck(created.document.id), created);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.dueDecks() }),
      ]);
      toast.success(`Created "${created.document.title}"`);
      if (openInEditMode) {
        window.history.pushState(
          null,
          "",
          `/documents/${encodeURIComponent(created.document.id)}?mode=edit`,
        );
      }
      onNavigate(
        { kind: "document", documentId: created.document.id },
        { replace: openInEditMode },
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not create flashcard deck.",
      );
    },
  });

  const createMarkdownNoteMutation = useMutation({
    mutationFn: async (payload: CreateNoteConfirmPayload) => {
      const file = new File([payload.content], payload.filename, {
        type: "text/markdown",
      });
      return uploadFile({
        file,
        title: payload.title,
        folderId: payload.targetFolderId,
        ...(payload.subject ? { subject: payload.subject } : {}),
      });
    },
    onSuccess: async (created) => {
      setCreateNoteState({ open: false, targetFolderId: null });
      queryClient.setQueryData(documentKeys.detail(created.id), created);
      await queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      toast.success(`Created note "${created.title}"`);
      window.history.pushState(
        null,
        "",
        `/documents/${encodeURIComponent(created.id)}?mode=edit`,
      );
      onNavigate({ kind: "document", documentId: created.id }, { replace: true });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not create Markdown note.",
      );
    },
  });

  const aiBridgeImportMutation = useMutation({
    mutationFn: async (payload: AiBridgeImportPayload) => {
      if (payload.kind === "quiz") {
        const created = await createQuiz({
          quiz: payload.quiz,
          title: payload.quiz.title,
          folderId: payload.targetFolderId,
        });
        return { kind: "quiz" as const, doc: created.document };
      }
      const slug = payload.deck.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80);
      const created = await createDeck({
        deck: payload.deck,
        title: payload.deck.title,
        filename: `${slug || "flashcards"}.deck.json`,
        ...(payload.targetFolderId ? { folderId: payload.targetFolderId } : {}),
        ...(payload.deck.subject ? { subject: payload.deck.subject } : {}),
      });
      return { kind: "deck" as const, doc: created.document };
    },
    onSuccess: async ({ kind, doc }) => {
      setAiBridgeState({
        open: false,
        initialStep: "copy",
        sourceDoc: null,
        targetFolderId: null,
      });
      queryClient.setQueryData(documentKeys.detail(doc.id), doc);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.dueDecks() }),
      ]);
      toast.success(
        kind === "quiz"
          ? `Imported quiz "${doc.title}"`
          : `Imported flashcard deck "${doc.title}"`,
      );
      onNavigate({ kind: "document", documentId: doc.id });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not import AI output.",
      );
    },
  });
  const handleUploadCameraPhoto = useCallback(
    async (input: {
      file: File;
      title: string;
      folderId: string | null;
      tags?: string[];
      description?: string;
    }) => {
      const resolvedFolderId = await resolveFolderId(input.folderId);
      const created = await uploadFile({
        file: input.file,
        title: input.title,
        ...(resolvedFolderId ? { folderId: resolvedFolderId } : {}),
        ...(input.tags && input.tags.length > 0 ? { tags: input.tags } : {}),
        ...(input.description ? { description: input.description } : {}),
      });
      docMutationQueueRef.current!.recordVersion(created.id, created.version);
      queryClient.setQueryData(documentKeys.detail(created.id), created);
      return created;
    },
    [resolveFolderId, queryClient],
  );
  const handleCameraSnapComplete = useCallback(
    (uploaded: DocumentMetadata[], targetFolderId: string | null) => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      const targetName = targetFolderId
        ? folderTree.byId.get(targetFolderId)?.name || "Space"
        : "All Documents";
      const firstDoc = uploaded[0];
      const countText =
        uploaded.length === 1
          ? `Snapped "${firstDoc.title}" into ${targetName}.`
          : `Snapped ${uploaded.length} handwritten pages into ${targetName}.`;
      toast.success(countText, {
        duration: 6000,
        action: firstDoc
          ? {
              label: "Open",
              onClick: () => {
                onNavigate({ kind: "document", documentId: firstDoc.id });
                if (isMobile) setCollapsed(true);
              },
            }
          : undefined,
      });
    },
    [queryClient, folderTree, onNavigate, isMobile, setCollapsed],
  );
  const dropTargetLabel = useMemo(() => {
    const targetId = activeDriveFolderId ?? activeSpaceId;
    if (!targetId) return "All Documents";
    return folderTree.getPathLabel(targetId) || "Selected Space";
  }, [activeDriveFolderId, activeSpaceId, folderTree]);
  const showWelcomeHeader = isMobile || collapsed;

  return (
    <HashtagNavigationProvider
      onNavigateToTag={handleNavigateToTag}
      onOpenTagRepository={handleOpenTagRepository}
    >
    <div className="flex h-full min-h-0 flex-col">
      <Toaster
        position="top-center"
        theme={theme}
        offset={14}
        toastOptions={{
          classNames: {
            toast: "hd-sonner-toast",
            success: "hd-sonner-success",
            error: "hd-sonner-error",
          },
        }}
      />

      <main
        id="workspace"
        className="relative flex min-h-0 w-full flex-1 flex-row overflow-hidden"
      >
        <DocumentSidebar
          mode={settingsOpen ? "settings" : "library"}
          collapsed={collapsed}
          isMobile={isMobile}
          animate={animateLayout}
          canFetch={canFetch}
          documents={documents}
          spaces={spaces}
          allFolders={allFolders}
          activeSpaceId={activeSpaceId}
          activeDriveFolderId={activeDriveFolderId}
          selectedId={selectedId ?? undefined}
          insightsOpen={insightsOpen}
          settingsSection={settingsSection}
          search={searchInput}
          debouncedSearch={debouncedSearch}
          onSearchChange={setSearchInput}
          isRefreshing={listQuery.isRefetching}
          isUploading={uploadBatchMutation.isPending}
          session={session}
          theme={theme}
          onRefresh={handleRefresh}
          onSelect={handleSelect}
          onPrefetch={handlePrefetch}
          onOpenInsights={handleOpenInsights}
          onOpenCommandMenu={() => setCommandOpen(true)}
          onToggleSidebar={toggleSidebar}
          onUpload={handleTriggerUpload}
          onUploadFolder={handleTriggerFolderUpload}
          onCreateDeck={() => handleOpenCreateDeck()}
          onCreateNote={() => handleOpenCreateNote()}
          onOpenAiBridge={() => handleOpenAiBridge()}
          onImportFlashcards={() => handleOpenFlashcardImport()}
          onOpenCameraSnap={() => handleOpenCameraSnap()}
          onToggleTheme={toggleTheme}
          onGoHome={handleGoHome}
          onOpenPlanBilling={handleOpenUpgrade}
          onOpenAccountSettings={handleOpenAccountSettings}
          onSelectSettingsSection={handleSelectSettingsSection}
          onExitSettings={handleExitSettings}
          onSelectSpace={handleSelectSpaceFromSidebar}
          onOpenDrive={handleOpenDrive}
          onPrefetchSpace={handlePrefetchSpace}
          onCreateSpace={() => setCreateSpaceOpen(true)}
          onCreateSubfolder={(parentId) => setCreateSubfolderParentId(parentId)}
          onRenameSpace={(space) => setRenameSpaceTarget(space)}
          onDeleteSpace={(space) => setDeleteSpaceTarget(space)}
          onDeleteSubfolder={(folder) => setDeleteSubfolderTarget(folder)}
          onMoveDocumentToSpace={(doc, targetSpaceId) =>
            moveToSpaceMutation.mutate({ doc, folderId: targetSpaceId })
          }
          onOpenMoveDocumentDialog={(doc) => setMoveDocTarget(doc)}
          onUploadEntriesToFolder={(entries, targetId) =>
            handleUploadEntries(entries, targetId, false)
          }
          splitPair={sidebarSplitPair}
          onFocusSplitPair={() => {
            if (selectedId && splitDocumentId) {
              onNavigate({
                kind: "document",
                documentId: selectedId,
                ...(activeAttemptId ? { attemptId: activeAttemptId } : {}),
                splitDocumentId,
                splitSide,
              });
            }
          }}
          onCloseSplitSide={handleCloseSplitSide}
          onReplaceSplitSide={handleReplaceSplitSide}
          onSplitDocuments={handleSplitDocuments}
          onDocDragStateChange={setDraggingDocId}
          onSignOut={() => void onSignOut()}
        />

        <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-frame">
          {settingsOpen ? (
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center bg-frame p-6 text-[13px] text-muted-foreground">
                  Loading settings…
                </div>
              }
            >
              <SettingsPage
                section={settingsSection}
                session={session}
                sidebarCollapsed={collapsed}
                isMobile={isMobile}
                onToggleSidebar={toggleSidebar}
                onExitSettings={handleExitSettings}
                onSwitchWorkspace={handleSwitchWorkspace}
                onAccountDeleted={onAccountDeleted}
                billingSyncState={billingSyncState}
                onRetryBillingSync={() =>
                  void runBillingCheckoutSync(
                    billingSyncState?.sessionId ?? null,
                  )
                }
                onDismissBillingSync={() => {
                  billingSyncRunRef.current += 1;
                  setBillingSyncState(null);
                }}
                theme={theme}
                onToggleTheme={toggleTheme}
                textSize={textSize}
                canIncreaseTextSize={canIncreaseTextSize}
                canDecreaseTextSize={canDecreaseTextSize}
                onSetTextSize={setTextSize}
                onIncreaseTextSize={increaseTextSize}
                onDecreaseTextSize={decreaseTextSize}
                onResetTextSize={resetTextSize}
                quizShowFlag={quizShowFlag}
                onToggleQuizShowFlag={toggleQuizShowFlag}
                quizShowConfidence={quizShowConfidence}
                onToggleQuizShowConfidence={toggleQuizShowConfidence}
              />
            </Suspense>
          ) : selected ? (
            <DocumentDetail
              document={selected}
              allFolders={allFolders}
              workspaceTags={workspaceTags}
              entitlements={session?.entitlements}
              featureUsage={session?.featureUsage}
              attemptId={activeAttemptId}
              states={documentStates}
              isLoadingStates={statesQuery.isFetching}
              isSyncing={isSyncingState}
              selectedStateId={selectedStateId}
              previewUrl={activePreviewUrl}
              openUrl={activeOpenUrl}
              reloadNonce={reloadNonce}
              previewZoom={previewZoom}
              canZoomIn={canZoomIn}
              canZoomOut={canZoomOut}
              textSize={textSize}
              canIncreaseTextSize={canIncreaseTextSize}
              canDecreaseTextSize={canDecreaseTextSize}
              quizShowFlag={quizShowFlag}
              quizShowConfidence={quizShowConfidence}
              onToggleQuizShowFlag={toggleQuizShowFlag}
              onToggleQuizShowConfidence={toggleQuizShowConfidence}
              onQuizStart={handleQuizStart}
              isReplacing={replaceMutation.isPending}
              isUploading={uploadBatchMutation.isPending}
              isUpdatingVisibility={visibilityMutation.isPending}
              sidebarCollapsed={collapsed}
              isMobile={isMobile}
              animateHeader={animateLayout}
              theme={theme}
              onSelectState={handleSelectState}
              onRefreshStates={handleRefreshStates}
              onSyncNow={handleSyncNow}
              onRequestDeleteState={setDeleteStateTarget}
              onToggleVisibility={() => visibilityMutation.mutate(selected)}
              onOpenShare={() => setShareOpen(true)}
              onOpenVersionHistory={() => setVersionHistoryOpen(true)}
              onOpenUpgrade={handleOpenUpgrade}
              onOpenDocument={(documentId) =>
                onNavigate({ kind: "document", documentId })
              }
              onOpenMcpSettings={() =>
                onNavigate({ kind: "settings", section: "integrations" })
              }
              onToggleSidebar={toggleSidebar}
              onGoHome={handleGoHome}
              onOpenStudyInsights={() => onNavigate({ kind: "study", days: 30 })}
              currentFolderName={
                (selected.folderId ?? activeDriveFolderId ?? activeSpaceId)
                  ? (folderTree.byId.get(
                      (selected.folderId ?? activeDriveFolderId ?? activeSpaceId)!,
                    )?.name ?? null)
                  : null
              }
              onCreateSpace={() => setCreateSpaceOpen(true)}
              onCreateFolder={
                (selected.folderId ?? activeDriveFolderId ?? activeSpaceId)
                  ? () =>
                      setCreateSubfolderParentId(
                        (selected.folderId ??
                          activeDriveFolderId ??
                          activeSpaceId)!,
                      )
                  : undefined
              }
              onUpload={handleTriggerUpload}
              onUploadFolder={handleTriggerFolderUpload}
              onCreateDeck={() =>
                handleOpenCreateDeck(
                  selected.folderId ?? activeDriveFolderId ?? activeSpaceId,
                )
              }
              onCreateNote={() =>
                handleOpenCreateNote(
                  selected.folderId ?? activeDriveFolderId ?? activeSpaceId,
                )
              }
              onOpenAiBridge={(sourceDoc, initialStep) =>
                handleOpenAiBridge({
                  sourceDoc: sourceDoc ?? null,
                  initialStep: initialStep ?? "copy",
                  targetFolderId:
                    sourceDoc?.folderId ??
                    selected.folderId ??
                    activeDriveFolderId ??
                    activeSpaceId,
                })
              }
              onImportFlashcards={() =>
                handleOpenFlashcardImport(
                  selected.folderId ?? activeDriveFolderId ?? activeSpaceId,
                )
              }
              onOpenCameraSnap={() =>
                handleOpenCameraSnap(
                  selected.folderId ?? activeDriveFolderId ?? activeSpaceId,
                )
              }
              onToggleTheme={toggleTheme}
              onZoomIn={zoomIn}
              onZoomOut={zoomOut}
              onSetZoom={setZoom}
              onResetZoom={resetZoom}
              onIncreaseTextSize={increaseTextSize}
              onDecreaseTextSize={decreaseTextSize}
              onSetTextSize={setTextSize}
              onResetTextSize={resetTextSize}
              onOpenRename={() => setRenameOpen(true)}
              onOpenMoveToSpace={() => setMoveDocTarget(selected)}
              onTriggerReplace={() => replaceInputRef.current?.click()}
              onCopyUrl={() => void handleCopy("viewUrl")}
              onCopyId={() => void handleCopy("id")}
              onOpenDelete={() => setDeleteOpen(true)}
              onChangeAttemptId={handleChangeAttemptId}
              onNavigateFolder={handleOpenDrive}
              onUpdateDescription={(doc, description) =>
                updateDescriptionMutation.mutate({ doc, description })
              }
              onUpdateTags={(doc, tags) =>
                updateTagsMutation.mutate({ doc, tags })
              }
              splitDocumentId={splitDocumentId}
              splitSide={splitSide}
              splitInitialDocument={splitDocument ?? undefined}
              availableSplitDocs={documents}
              isDraggingBonsaiDoc={Boolean(draggingDocId)}
              onOpenSplit={handleOpenSplit}
              onSwapSplit={handleSwapSplit}
              onFocusSplitDoc={handleSelect}
              onCloseSplit={handleCloseSplit}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div
                data-open={showWelcomeHeader}
                data-animate={animateLayout}
                aria-hidden={!showWelcomeHeader}
                inert={!showWelcomeHeader}
                className="header-collapse-shell"
              >
                <div className="header-collapse-inner">
                  <header className="flex h-[50px] shrink-0 items-center justify-between gap-2 bg-frame px-2.5 sm:gap-3 sm:px-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Button
                        id={collapsed ? "toggle-sidebar" : undefined}
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={
                          collapsed ? "Expand sidebar" : "Collapse sidebar"
                        }
                        aria-expanded={!collapsed}
                        aria-controls="library"
                        title={
                          collapsed
                            ? "Expand sidebar (⌘B)"
                            : "Collapse sidebar (⌘B)"
                        }
                        onClick={toggleSidebar}
                        className="shrink-0"
                      >
                        <SidebarIcon
                          open={!collapsed}
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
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
                            handleGoHome();
                          }
                        }}
                        className="flex min-w-0 items-center gap-2 text-[14.5px] font-semibold tracking-[-0.3px] text-foreground no-underline"
                      >
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/95 p-0.5 ring-1 ring-black/10">
                          <BonsaiMark className="h-5 w-5" />
                        </span>
                        <span className="font-wordmark truncate text-[15.5px]">Bonsai</span>
                      </a>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        id={collapsed ? "toggle-theme" : undefined}
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={themeLabel}
                        title={themeLabel}
                        onClick={toggleTheme}
                      >
                        {theme === "light" ? (
                          <Moon className="h-4 w-4" trigger="parent" aria-hidden="true" />
                        ) : (
                          <Sun className="h-4 w-4" trigger="parent" aria-hidden="true" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="default"
                        size="icon"
                        data-testid="mobile-quick-snap-btn"
                        aria-label="Quick camera snap to Space"
                        title="Quick camera snap"
                        disabled={uploadBatchMutation.isPending}
                        onClick={() => handleOpenCameraSnap()}
                      >
                        <Camera className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <NewActionMenu
                        variant="header"
                        emphasis="primary"
                        align="right"
                        id={collapsed ? "upload" : undefined}
                        testId="welcome-header-new-btn"
                        menuTestIdPrefix="welcome-header-new-menu"
                        isUploading={uploadBatchMutation.isPending}
                        currentFolderName={
                          (activeDriveFolderId ?? activeSpaceId)
                            ? (folderTree.byId.get(
                                (activeDriveFolderId ?? activeSpaceId)!,
                              )?.name ?? null)
                            : null
                        }
                        onCreateSpace={() => setCreateSpaceOpen(true)}
                        onCreateFolder={
                          (activeDriveFolderId ?? activeSpaceId)
                            ? () =>
                                setCreateSubfolderParentId(
                                  (activeDriveFolderId ?? activeSpaceId)!,
                                )
                            : undefined
                        }
                        onUploadFiles={handleTriggerUpload}
                        onUploadFolder={handleTriggerFolderUpload}
                        onCreateDeck={() => handleOpenCreateDeck()}
                        onCreateNote={() => handleOpenCreateNote()}
                        onOpenAiBridge={() => handleOpenAiBridge()}
                        onImportFlashcards={() => handleOpenFlashcardImport()}
                        onOpenCameraSnap={() => handleOpenCameraSnap()}
                      />
                    </div>
                  </header>
                </div>
              </div>

              <div
                className={cn(
                  "flex min-h-0 flex-1 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] transition-[padding] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:pb-2.5",
                  showWelcomeHeader ? "pt-0" : "pt-2.5",
                )}
              >
                {selectedId ? (
                  detailQuery.isError ? (
                    <NotFoundState
                      code="404"
                      badge="404 · Not found or no access"
                      heading="This isn’t the document you’re looking for"
                      description="This document doesn’t exist in your active workspace, was deleted, or belongs to an account you don’t have access to."
                      footnote="If this document belongs to a different workspace you’re a member of, switch workspaces from the sidebar menu."
                      primaryAction={{
                        label: "Back to Library",
                        onClick: handleGoHome,
                      }}
                    />
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-background p-6 text-center sm:p-10">
                      <p className="m-0 text-[13px] text-muted-foreground">
                        {activeAttemptId
                          ? "Loading attempt…"
                          : "Loading document…"}
                      </p>
                    </div>
                  )
                ) : reviewOpen ? (
                  <Suspense
                    fallback={
                      <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background text-[13px] text-muted-foreground">
                        Loading daily review…
                      </div>
                    }
                  >
                    <DueReviewSession
                      initialSubject={reviewSubject}
                      onBack={handleGoHome}
                      onOpenDeck={(documentId) => {
                        onNavigate({ kind: "document", documentId });
                        if (isMobile) setCollapsed(true);
                      }}
                      onOpenStudyInsights={() => {
                        onNavigate({ kind: "study", days: 30 });
                        if (isMobile) setCollapsed(true);
                      }}
                    />
                  </Suspense>
                ) : insightsOpen ? (
                  <Suspense
                    fallback={
                      <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background text-[13px] text-muted-foreground">
                        Loading insights…
                      </div>
                    }
                  >
                    <StudyInsights
                      days={studyDays}
                      selectedSubject={studySubject}
                      selectedTags={studyTags}
                      selectedTopic={studyTopic}
                      entitlements={session?.entitlements}
                      featureUsage={session?.featureUsage}
                      canFetch={canFetch}
                      dueFlashcardsCount={totalDueFlashcards}
                      onOpenReviewDue={handleOpenReviewDue}
                      onPrefetchReviewDue={handlePrefetchReviewDue}
                      onChangeFilters={handleChangeStudyFilters}
                      onOpenQuiz={handleSelect}
                      onOpenAttempt={handleOpenAttempt}
                      onOpenUpgrade={handleOpenUpgrade}
                    />
                  </Suspense>
                ) : tagsRoute ? (
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background">
                    <HashtagRepositoryPage
                      selectedTags={tagsRoute.tags ?? []}
                      query={tagsRoute.query ?? ""}
                      kindFilter={tagsRoute.kindFilter}
                      spaceId={tagsRoute.spaceId}
                      spaces={spaces}
                      allFolders={allFolders}
                      workspaceTags={workspaceTags}
                      isLoadingTags={tagsQuery.isPending}
                      canFetch={canFetch}
                      onChangeFilters={handleChangeTagFilters}
                      onGoHome={handleGoHome}
                      onOpenDrive={handleOpenDrive}
                      onSelectDocument={handleSelect}
                      onPrefetchDocument={handlePrefetch}
                      onOpenMoveDocumentDialog={(doc) => setMoveDocTarget(doc)}
                      onDeleteDocument={(doc) => setDeleteDocTarget(doc)}
                      onRefresh={handleRefresh}
                    />
                  </div>
                ) : driveRoute && activeDriveSpace && activeDriveFolderId ? (
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background">
                    <SpaceDriveView
                      key={activeDriveSpace.id}
                      space={activeDriveSpace}
                      currentFolderId={activeDriveFolderId}
                      allFolders={allFolders}
                      canFetch={canFetch}
                      isUploading={uploadBatchMutation.isPending}
                      onGoHome={handleGoHome}
                      onNavigateFolder={handleOpenDrive}
                      onSelectDocument={handleSelect}
                      onPrefetchDocument={handlePrefetch}
                      onCreateSubfolder={(parentId) =>
                        setCreateSubfolderParentId(parentId)
                      }
                      onQuickCreateSubfolder={(parentId, name, icon) =>
                        createSubfolderMutation.mutate({ parentId, name, icon })
                      }
                      onRenameFolder={(folder) => setRenameSpaceTarget(folder)}
                      onDeleteFolder={(folder) =>
                        setDeleteSubfolderTarget(folder)
                      }
                      onMoveDocumentToFolder={(doc, targetFolderId) =>
                        moveToSpaceMutation.mutate({
                          doc,
                          folderId: targetFolderId,
                        })
                      }
                      onMoveFolderToParent={(folder, targetParentId) =>
                        moveFolderMutation.mutate({
                          folder,
                          parentId: targetParentId,
                        })
                      }
                      onOpenMoveDocumentDialog={(doc) => setMoveDocTarget(doc)}
                      onDeleteDocument={(doc) => setDeleteDocTarget(doc)}
                      onUploadEntries={(entries, targetId) =>
                        handleUploadEntries(entries, targetId, false)
                      }
                      onTriggerUploadToFolder={(targetId) =>
                        handleTriggerUploadToFolder(targetId)
                      }
                      onTriggerFolderUploadToFolder={(targetId) =>
                        handleTriggerFolderUploadToFolder(targetId)
                      }
                      onCreateDeck={(targetId) =>
                        handleOpenCreateDeck(targetId)
                      }
                      onCreateNote={(targetId) =>
                        handleOpenCreateNote(targetId)
                      }
                      onOpenAiBridge={(targetId) =>
                        handleOpenAiBridge({ targetFolderId: targetId })
                      }
                      onImportFlashcards={(targetId) =>
                        handleOpenFlashcardImport(targetId)
                      }
                      onOpenCameraSnap={(targetId) =>
                        handleOpenCameraSnap(targetId)
                      }
                    />
                  </div>
                ) : (
                  <div
                    id="welcome"
                    className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background"
                  >
                    <HomeFoldersShowcase
                      spaces={spaces}
                      allFolders={allFolders}
                      activeSpaceId={activeSpaceId}
                      canFetch={canFetch}
                      isFoldersLoading={foldersQuery.isPending}
                      isUploading={uploadBatchMutation.isPending}
                      userName={session?.user?.name ?? null}
                      dueFlashcardsCount={totalDueFlashcards}
                      onOpenReviewDue={() => handleOpenReviewDue()}
                      onPrefetchReviewDue={() => handlePrefetchReviewDue()}
                      onOpenTagsRepository={(tag) =>
                        handleOpenTagRepository(tag ? { tags: [tag] } : undefined)
                      }
                      onSelectSpace={(spaceId) => {
                        handleSelectSpace(spaceId);
                        if (collapsed) {
                          setCollapsed(false);
                        }
                      }}
                      onOpenDrive={handleOpenDrive}
                      onPrefetchSpace={handlePrefetchSpace}
                      onSelectDocument={handleSelect}
                      onPrefetchDocument={handlePrefetch}
                      onCreateSpace={() => setCreateSpaceOpen(true)}
                      onUploadEntries={(entries, targetId) =>
                        handleUploadEntries(entries, targetId, false)
                      }
                      onTriggerUploadToFolder={(targetId) =>
                        handleTriggerUploadToFolder(targetId)
                      }
                      onTriggerFolderUploadToFolder={(targetId) =>
                        handleTriggerFolderUploadToFolder(targetId)
                      }
                      onCreateDeck={(targetId) =>
                        handleOpenCreateDeck(targetId)
                      }
                      onCreateNote={(targetId) =>
                        handleOpenCreateNote(targetId)
                      }
                      onOpenAiBridge={(targetId) =>
                        handleOpenAiBridge({ targetFolderId: targetId })
                      }
                      onImportFlashcards={(targetId) =>
                        handleOpenFlashcardImport(targetId)
                      }
                      onOpenCameraSnap={(targetId) =>
                        handleOpenCameraSnap(targetId)
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      <DropUploadOverlay
        visible={globalFileDragOver && !driveRoute}
        targetLabel={dropTargetLabel}
      />

      {uploadProgress ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex items-center gap-3 rounded-xl border border-primary-border bg-surface-elevated/95 px-4 py-2.5 text-[12.5px] text-foreground shadow-lg backdrop-blur-md"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
          <span className="max-w-[220px] truncate font-medium">
            Uploading {uploadProgress.currentName}
          </span>
          <span className="font-mono text-[11px] text-secondary tabular-nums">
            {uploadProgress.completed + 1}/{uploadProgress.total}
          </span>
        </div>
      ) : null}

      <input
        ref={uploadInputRef}
        id="upload-file"
        type="file"
        multiple
        accept={DRIVE_FILE_ACCEPT}
        hidden
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (picked.length === 0) return;
          const explicitTarget = pendingUploadFolderRef.current;
          pendingUploadFolderRef.current = undefined;
          const targetId =
            explicitTarget !== undefined
              ? explicitTarget
              : (activeDriveFolderIdRef.current ??
                activeSpaceIdRef.current ??
                null);
          const entries: DroppedFileEntry[] = picked.map((file) => ({
            file,
            relativeFolderPath: [],
          }));
          // Navigate directly to single HTML/quiz uploads from the global picker (preserves existing UX/tests)
          const singleInteractive =
            entries.length === 1 &&
            explicitTarget === undefined &&
            /\.(html?|json)$/i.test(entries[0].file.name);
          handleUploadEntries(entries, targetId, singleInteractive);
        }}
      />

      <input
        ref={folderUploadInputRef}
        id="upload-folder"
        type="file"
        multiple
        hidden
        {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (picked.length === 0) return;
          const explicitTarget = pendingUploadFolderRef.current;
          pendingUploadFolderRef.current = undefined;
          const targetId =
            explicitTarget !== undefined
              ? explicitTarget
              : (activeDriveFolderIdRef.current ??
                activeSpaceIdRef.current ??
                null);
          const entries: DroppedFileEntry[] = picked
            .filter(
              (file) =>
                file.size > 0 &&
                !file.name.startsWith(".") &&
                file.name !== "Thumbs.db",
            )
            .map((file) => {
              const relPath =
                (file as File & { webkitRelativePath?: string })
                  .webkitRelativePath ?? "";
              const segments = relPath
                .split("/")
                .filter(
                  (seg) =>
                    Boolean(seg) && !seg.startsWith(".") && seg !== "__MACOSX",
                );
              return {
                file,
                relativeFolderPath:
                  segments.length > 1 ? segments.slice(0, -1) : [],
              };
            });
          handleUploadEntries(entries, targetId, false);
        }}
      />

      <input
        ref={replaceInputRef}
        id="replace-file"
        type="file"
        accept={
          selected?.kind === "file" ? DRIVE_FILE_ACCEPT : ".html,text/html"
        }
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file && selected) {
            replaceMutation.mutate({ file, target: selected });
          }
        }}
      />

      <CommandMenu
        open={commandOpen}
        onOpenChange={setCommandOpen}
        documents={documents}
        spaces={spaces}
        workspaceTags={workspaceTags}
        activeSpaceId={activeSpaceId}
        selected={selected}
        activeViewUrl={activeViewUrl}
        previewZoom={previewZoom}
        canZoomIn={canZoomIn}
        canZoomOut={canZoomOut}
        theme={theme}
        sidebarCollapsed={collapsed}
        onSelectDocument={handleSelect}
        onSelectSpace={handleSelectSpaceFromSidebar}
        onOpenTags={(tag) =>
          handleOpenTagRepository(tag ? { tags: [tag] } : undefined)
        }
        onCreateSpace={() => setCreateSpaceOpen(true)}
        onOpenMoveToSpace={
          selected ? () => setMoveDocTarget(selected) : undefined
        }
        onUpload={handleTriggerUpload}
        onOpenCameraSnap={() => handleOpenCameraSnap()}
        onRefresh={handleRefresh}
        onToggleSidebar={toggleSidebar}
        onToggleTheme={toggleTheme}
        onGoHome={handleGoHome}
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        onResetZoom={resetZoom}
        onOpenRename={() => setRenameOpen(true)}
        onReplaceFile={() => replaceInputRef.current?.click()}
        onCopyUrl={() => void handleCopy("viewUrl")}
        onCopyId={() => void handleCopy("id")}
        onOpenDelete={() => setDeleteOpen(true)}
      />

      <RenameDialog
        open={renameOpen}
        document={selected}
        workspaceTags={workspaceTags}
        isPending={false}
        onOpenChange={setRenameOpen}
        onSubmit={({ title, filename, tags }) => {
          if (selected) {
            renameMutation.mutate({ target: selected, title, filename, tags });
          }
        }}
      />

      <DeleteDialog
        open={deleteOpen || Boolean(deleteDocTarget)}
        document={deleteDocTarget ?? selected}
        isPending={false}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteOpen(false);
            setDeleteDocTarget(null);
          }
        }}
        onConfirm={() => {
          const target = deleteDocTarget ?? selected;
          if (target) {
            setDeleteDocTarget(null);
            deleteMutation.mutate(target);
          }
        }}
      />

      <DeleteStateDialog
        open={Boolean(deleteStateTarget)}
        state={deleteStateTarget ?? undefined}
        isPending={false}
        onOpenChange={(open) => {
          if (!open) setDeleteStateTarget(null);
        }}
        onConfirm={() => {
          if (deleteStateTarget) deleteStateMutation.mutate(deleteStateTarget);
        }}
      />

      <CreateSpaceDialog
        open={createSpaceOpen}
        isPending={false}
        onOpenChange={setCreateSpaceOpen}
        onSubmit={(values) => createSpaceMutation.mutate(values)}
      />

      <RenameSpaceDialog
        open={Boolean(renameSpaceTarget)}
        space={renameSpaceTarget ?? undefined}
        isPending={false}
        onOpenChange={(open) => {
          if (!open) setRenameSpaceTarget(null);
        }}
        onSubmit={(values) => {
          if (renameSpaceTarget) {
            renameSpaceMutation.mutate({
              id: renameSpaceTarget.id,
              name: values.name,
              icon: values.icon,
            });
          }
        }}
      />

      <DeleteSpaceDialog
        open={Boolean(deleteSpaceTarget)}
        space={deleteSpaceTarget ?? undefined}
        isPending={false}
        onOpenChange={(open) => {
          if (!open) setDeleteSpaceTarget(null);
        }}
        onConfirm={() => {
          if (deleteSpaceTarget) {
            deleteSpaceMutation.mutate(deleteSpaceTarget.id);
          }
        }}
      />

      <CreateSubfolderDialog
        open={Boolean(createSubfolderParentId)}
        parentFolderName={
          createSubfolderParentId
            ? folderTree.byId.get(createSubfolderParentId)?.name
            : undefined
        }
        isPending={createSubfolderMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setCreateSubfolderParentId(null);
        }}
        onSubmit={(values) => {
          if (createSubfolderParentId) {
            createSubfolderMutation.mutate({
              parentId: createSubfolderParentId,
              name: values.name,
              icon: values.icon,
              stagedFiles: values.stagedFiles,
            });
          }
        }}
      />

      <DeleteSubfolderDialog
        open={Boolean(deleteSubfolderTarget)}
        folder={deleteSubfolderTarget ?? undefined}
        parentFolderName={
          deleteSubfolderTarget?.parentId
            ? folderTree.byId.get(deleteSubfolderTarget.parentId)?.name
            : undefined
        }
        isPending={deleteSubfolderMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setDeleteSubfolderTarget(null);
        }}
        onConfirm={() => {
          if (deleteSubfolderTarget) {
            deleteSubfolderMutation.mutate(deleteSubfolderTarget);
          }
        }}
      />

      <MoveToSpaceDialog
        open={Boolean(moveDocTarget)}
        document={moveDocTarget ?? undefined}
        spaces={spaces}
        allFolders={allFolders}
        isPending={false}
        onOpenChange={(open) => {
          if (!open) setMoveDocTarget(null);
        }}
        onSelectSpace={(folderId) => {
          if (moveDocTarget) {
            if (moveDocTarget.folderId === folderId) {
              setMoveDocTarget(null);
              return;
            }
            moveToSpaceMutation.mutate({ doc: moveDocTarget, folderId });
          }
        }}
        onCreateSpace={() => setCreateSpaceOpen(true)}
      />

      {versionHistoryOpen ? (
        <Suspense fallback={null}>
          <VersionHistoryDialog
            open={versionHistoryOpen}
            document={selected}
            entitlements={session?.entitlements}
            onOpenChange={setVersionHistoryOpen}
            onRestored={() => {
              setReloadNonce((n) => n + 1);
              if (selected) {
                void queryClient.invalidateQueries({
                  queryKey: documentKeys.viewerToken(selected.id),
                });
              }
              setVersionHistoryOpen(false);
            }}
            onOpenUpgrade={handleOpenUpgrade}
          />
        </Suspense>
      ) : null}

      {shareOpen ? (
        <Suspense fallback={null}>
          <ShareDialog
            open={shareOpen}
            document={selected}
            entitlements={session?.entitlements}
            shareUrl={
              selected
                ? selected.kind === "quiz"
                  ? `${window.location.origin}/q/${encodeURIComponent(selected.id)}`
                  : `${window.location.origin}/s/${encodeURIComponent(selected.id)}`
                : ""
            }
            onOpenChange={setShareOpen}
            onUpdated={(updated) => {
              docMutationQueueRef.current!.recordVersion(
                updated.id,
                updated.version,
              );
            }}
            onOpenUpgrade={handleOpenUpgrade}
          />
        </Suspense>
      ) : null}
      {cameraSnapOpen ? (
        <Suspense fallback={null}>
          <QuickCameraSnapDialog
            open={cameraSnapOpen}
            onOpenChange={setCameraSnapOpen}
            spaces={spaces}
            allFolders={allFolders}
            defaultFolderId={cameraSnapDefaultFolderId}
            onRequestCreateSpace={() => setCreateSpaceOpen(true)}
            onUploadPhoto={handleUploadCameraPhoto}
            onUploadComplete={handleCameraSnapComplete}
          />
        </Suspense>
      ) : null}
      {onboardingOpen ? (
        <Suspense fallback={null}>
          <OnboardingDialog
            open={onboardingOpen}
            userName={session?.user?.name ?? null}
            onOpenChange={setOnboardingOpen}
            onReplay={() => setOnboardingOpen(true)}
          />
        </Suspense>
      ) : null}
      {typeof session?.settings?.onboardingCompletedAt === "string" &&
      session.settings.referralSource === undefined ? (
        <Suspense fallback={null}>
          <PostValueReferralPrompt session={session} />
        </Suspense>
      ) : null}
      {route.kind === "importExamPlan" ? (
        <Suspense fallback={null}>
          <ImportExamPlanDialog
            open
            plan={route.plan}
            spaces={spaces}
            isPending={importExamPlanMutation.isPending}
            onCancel={() => onNavigate({ kind: "home" }, { replace: true })}
            onConfirm={(payload) => importExamPlanMutation.mutate(payload)}
          />
        </Suspense>
      ) : null}
      {flashcardImportState.open || route.kind === "importDeck" ? (
        <Suspense fallback={null}>
          <ImportFlashcardsDialog
            key={
              route.kind === "importDeck"
                ? `staged-${route.token ?? "direct"}-${route.tab ?? "anki"}`
                : `modal-${flashcardImportState.initialFile?.name ?? flashcardImportState.initialTab}-${flashcardImportState.targetFolderId ?? "root"}`
            }
            open
            initialTab={
              route.kind === "importDeck"
                ? (route.tab ?? "anki")
                : flashcardImportState.initialTab
            }
            initialFile={
              route.kind === "importDeck"
                ? null
                : flashcardImportState.initialFile
            }
            stagedToken={route.kind === "importDeck" ? (route.token ?? null) : null}
            spaces={spaces}
            defaultFolderId={
              route.kind === "importDeck"
                ? null
                : flashcardImportState.targetFolderId
            }
            defaultFolderLabel={
              route.kind !== "importDeck" && flashcardImportState.targetFolderId
                ? (folderTree.byId.get(flashcardImportState.targetFolderId)
                    ?.name ?? null)
                : null
            }
            isPending={importFlashcardsMutation.isPending}
            onCancel={() => {
              setFlashcardImportState({
                open: false,
                initialTab: "anki",
                initialFile: null,
                targetFolderId: null,
              });
              if (route.kind === "importDeck") {
                onNavigate({ kind: "home" }, { replace: true });
              }
            }}
            onConfirm={(payload) => importFlashcardsMutation.mutate(payload)}
          />
        </Suspense>
      ) : null}
      {createDeckState.open ? (
        <Suspense fallback={null}>
          <CreateDeckDialog
            open
            spaces={spaces}
            defaultFolderId={createDeckState.targetFolderId}
            defaultFolderLabel={
              createDeckState.targetFolderId
                ? (folderTree.byId.get(createDeckState.targetFolderId)?.name ??
                  null)
                : null
            }
            isPending={createBlankDeckMutation.isPending}
            onCancel={() =>
              setCreateDeckState({ open: false, targetFolderId: null })
            }
            onConfirm={(payload) => createBlankDeckMutation.mutate(payload)}
          />
        </Suspense>
      ) : null}
      {createNoteState.open ? (
        <Suspense fallback={null}>
          <CreateNoteDialog
            open
            spaces={spaces}
            defaultFolderId={createNoteState.targetFolderId}
            defaultFolderLabel={
              createNoteState.targetFolderId
                ? (folderTree.byId.get(createNoteState.targetFolderId)?.name ??
                  null)
                : null
            }
            isPending={createMarkdownNoteMutation.isPending}
            onCancel={() =>
              setCreateNoteState({ open: false, targetFolderId: null })
            }
            onConfirm={(payload) => createMarkdownNoteMutation.mutate(payload)}
          />
        </Suspense>
      ) : null}
      {aiBridgeState.open ? (
        <Suspense fallback={null}>
          <AiBridgeDialog
            open
            initialStep={aiBridgeState.initialStep}
            initialSourceDoc={aiBridgeState.sourceDoc}
            spaces={spaces}
            defaultFolderId={aiBridgeState.targetFolderId}
            defaultFolderLabel={
              aiBridgeState.targetFolderId
                ? (folderTree.byId.get(aiBridgeState.targetFolderId)?.name ??
                  null)
                : null
            }
            isPending={aiBridgeImportMutation.isPending}
            onCancel={() =>
              setAiBridgeState({
                open: false,
                initialStep: "copy",
                sourceDoc: null,
                targetFolderId: null,
              })
            }
            onConfirmImport={(payload) =>
              aiBridgeImportMutation.mutate(payload)
            }
          />
        </Suspense>
      ) : null}
    </div>
    </HashtagNavigationProvider>
  );
}
