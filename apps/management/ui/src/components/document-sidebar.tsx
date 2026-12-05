import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Folder,
  FolderInput,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import type {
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
  documents: DocumentMetadata[];
  spaces: FolderRecord[];
  activeSpaceId: string | null;
  selectedId?: string;
  insightsOpen?: boolean;
  settingsSection?: SettingsSectionId;
  search: string;
  onSearchChange: (value: string) => void;
  hasNextPage: boolean;
  isLoadingDocuments: boolean;
  isFetchingNextPage: boolean;
  isRefreshing: boolean;
  isUploading: boolean;
  session: SessionResponse | null;
  theme: Theme;
  onRefresh: () => void;
  onSelect: (doc: DocumentMetadata) => void;
  onPrefetch?: (doc: DocumentMetadata) => void;
  onOpenInsights: () => void;
  onLoadMore: () => void;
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
  onPrefetchSpace?: (spaceId: string | null) => void;
  onCreateSpace: () => void;
  onRenameSpace: (space: FolderRecord) => void;
  onDeleteSpace: (space: FolderRecord) => void;
  onMoveDocumentToSpace: (
    doc: DocumentMetadata,
    targetSpaceId: string | null,
  ) => void;
  onOpenMoveDocumentDialog: (doc: DocumentMetadata) => void;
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
                        id={
                          activeIds ? `settings-nav-${item.id}` : undefined
                        }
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

function SidebarContent({
  mode,
  variant,
  activeIds,
  isVisible,
  documents,
  spaces,
  activeSpaceId,
  selectedId,
  insightsOpen,
  settingsSection,
  search,
  onSearchChange,
  hasNextPage,
  isLoadingDocuments,
  isFetchingNextPage,
  isRefreshing,
  isUploading,
  session,
  theme,
  onRefresh,
  onSelect,
  onPrefetch,
  onOpenInsights,
  onLoadMore,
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
  onPrefetchSpace,
  onCreateSpace,
  onRenameSpace,
  onDeleteSpace,
  onMoveDocumentToSpace,
  onOpenMoveDocumentDialog,
  onSignOut,
  onAccountMenuOpenChange,
}: SidebarContentProps) {
  const swipeAreaRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const isDocked = variant === "docked";

  const spaceOrder = useMemo<Array<string | null>>(
    () => [null, ...spaces.map((f) => f.id)],
    [spaces],
  );
  const activeSpaceIndex = useMemo(() => {
    const idx = spaceOrder.indexOf(activeSpaceId);
    return idx === -1 ? 0 : idx;
  }, [spaceOrder, activeSpaceId]);
  const activeSpace = useMemo(
    () =>
      activeSpaceId
        ? (spaces.find((f) => f.id === activeSpaceId) ?? null)
        : null,
    [spaces, activeSpaceId],
  );
  const spaceById = useMemo(
    () => new Map(spaces.map((f) => [f.id, f])),
    [spaces],
  );

  // Track directional slide animation when switching Spaces (via swipe or dot click).
  const prevSpaceIndexRef = useRef(activeSpaceIndex);
  const [slideDir, setSlideDir] = useState<"left" | "right" | null>(null);
  const [swipeDragX, setSwipeDragX] = useState(0);
  const [isDraggingDoc, setIsDraggingDoc] = useState(false);

  useEffect(() => {
    if (prevSpaceIndexRef.current !== activeSpaceIndex) {
      setSlideDir(
        activeSpaceIndex > prevSpaceIndexRef.current ? "right" : "left",
      );
      prevSpaceIndexRef.current = activeSpaceIndex;
      const timer = setTimeout(() => setSlideDir(null), 220);
      return () => clearTimeout(timer);
    }
  }, [activeSpaceIndex]);

  // Two-finger horizontal trackpad swipe & touch swipe between Spaces.
  const spaceOrderRef = useRef(spaceOrder);
  const activeSpaceIndexRef = useRef(activeSpaceIndex);
  const onSelectSpaceRef = useRef(onSelectSpace);
  spaceOrderRef.current = spaceOrder;
  activeSpaceIndexRef.current = activeSpaceIndex;
  onSelectSpaceRef.current = onSelectSpace;

  useEffect(() => {
    if (mode !== "library") return;
    const el = swipeAreaRef.current;
    if (!el) return;

    let accumX = 0;
    let locked = false;
    let lastSwitchAt = 0;
    let lastAbsDeltaX = 0;
    let unlockTimer: ReturnType<typeof setTimeout> | null = null;
    let resetAccumTimer: ReturnType<typeof setTimeout> | null = null;

    const clearTimers = () => {
      if (unlockTimer) {
        clearTimeout(unlockTimer);
        unlockTimer = null;
      }
      if (resetAccumTimer) {
        clearTimeout(resetAccumTimer);
        resetAccumTimer = null;
      }
    };

    const scheduleUnlock = () => {
      if (unlockTimer) clearTimeout(unlockTimer);
      unlockTimer = setTimeout(() => {
        locked = false;
        accumX = 0;
        lastAbsDeltaX = 0;
        setSwipeDragX(0);
      }, 160);
    };

    const handleWheel = (event: WheelEvent) => {
      const order = spaceOrderRef.current;
      if (order.length <= 1) return;

      const absX = Math.abs(event.deltaX);
      const absY = Math.abs(event.deltaY);
      // Only intercept clearly horizontal 2-finger trackpad gestures.
      if (absX <= absY || absX < 2) return;

      // Prevent macOS Chrome/Safari browser back/forward history swipe.
      event.preventDefault();

      if (locked) {
        const elapsed = Date.now() - lastSwitchAt;
        // Allow an intentional rapid second swipe if delta spikes clearly after deceleration.
        if (elapsed > 200 && absX > Math.max(18, lastAbsDeltaX * 1.9)) {
          locked = false;
          accumX = 0;
        } else {
          lastAbsDeltaX = absX;
          scheduleUnlock();
          return;
        }
      }

      const currentIdx = activeSpaceIndexRef.current;
      const nextAccumX = accumX + event.deltaX;
      const atStart = currentIdx === 0 && nextAccumX < 0;
      const atEnd = currentIdx === order.length - 1 && nextAccumX > 0;
      if (atStart || atEnd) {
        accumX = 0;
        setSwipeDragX(0);
        return;
      }

      lastAbsDeltaX = absX;
      accumX = nextAccumX;

      const clamped = Math.max(-28, Math.min(28, -accumX * 0.45));
      setSwipeDragX(clamped);

      if (resetAccumTimer) clearTimeout(resetAccumTimer);
      resetAccumTimer = setTimeout(() => {
        accumX = 0;
        setSwipeDragX(0);
      }, 150);

      const threshold = 44;
      if (Math.abs(accumX) >= threshold) {
        const step = accumX > 0 ? 1 : -1;
        const targetIdx = currentIdx + step;
        if (targetIdx >= 0 && targetIdx < order.length) {
          onSelectSpaceRef.current(order[targetIdx]);
        }
        accumX = 0;
        setSwipeDragX(0);
        locked = true;
        lastSwitchAt = Date.now();
        scheduleUnlock();
      }
    };

    let touchStartX = 0;
    let touchStartY = 0;
    let touchSwiping: boolean | null = null;

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      touchStartX = event.touches[0].clientX;
      touchStartY = event.touches[0].clientY;
      touchSwiping = null;
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 1 || spaceOrderRef.current.length <= 1) {
        return;
      }
      const dx = event.touches[0].clientX - touchStartX;
      const dy = event.touches[0].clientY - touchStartY;
      if (touchSwiping === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        touchSwiping = Math.abs(dx) > Math.abs(dy);
      }
      if (!touchSwiping) return;
      const currentIdx = activeSpaceIndexRef.current;
      const order = spaceOrderRef.current;
      const atStart = currentIdx === 0 && dx > 0;
      const atEnd = currentIdx === order.length - 1 && dx < 0;
      if (atStart || atEnd) {
        setSwipeDragX(0);
        return;
      }
      setSwipeDragX(Math.max(-32, Math.min(32, dx * 0.4)));
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (!touchSwiping) {
        setSwipeDragX(0);
        return;
      }
      const dx = (event.changedTouches[0]?.clientX ?? touchStartX) - touchStartX;
      setSwipeDragX(0);
      touchSwiping = null;
      if (Math.abs(dx) < 42) return;
      const order = spaceOrderRef.current;
      const currentIdx = activeSpaceIndexRef.current;
      const targetIdx = currentIdx + (dx < 0 ? 1 : -1);
      if (targetIdx >= 0 && targetIdx < order.length) {
        onSelectSpaceRef.current(order[targetIdx]);
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchmove", handleTouchMove, { passive: true });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });

    return () => {
      clearTimers();
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
    };
  }, [mode]);

  const handleDropDocOnSpace = useCallback(
    (docId: string, targetSpaceId: string | null) => {
      setIsDraggingDoc(false);
      const doc = documents.find((d) => d.id === docId);
      if (!doc || doc.folderId === targetSpaceId) return;
      onMoveDocumentToSpace(doc, targetSpaceId);
    },
    [documents, onMoveDocumentToSpace],
  );

  useEffect(() => {
    if (mode !== "library") return;
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root || !hasNextPage || isFetchingNextPage) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMore();
        }
      },
      { root, rootMargin: "160px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [mode, hasNextPage, isFetchingNextPage, onLoadMore]);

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

  const countLabel = documents.length
    ? `${documents.length}${hasNextPage ? "+" : ""}`
    : "";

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
          disabled={isUploading}
          onClick={onUpload}
          className="w-full justify-center"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Upload HTML</span>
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
            <RefreshCw
              className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>

      <div
        ref={swipeAreaRef}
        className="relative flex min-h-0 flex-1 flex-col overscroll-x-contain"
      >
        <div
          id={activeIds ? "library-scroll" : undefined}
          ref={scrollRef}
          className="library-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-2 pb-[108px]"
        >
          <div className="mb-2">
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
          </div>

          <div
            key={activeSpaceId ?? "__all__"}
            style={
              swipeDragX !== 0
                ? {
                    transform: `translateX(${swipeDragX}px)`,
                    transition: "none",
                  }
                : undefined
            }
            className={cn(
              swipeDragX === 0 &&
                slideDir === "right" &&
                "space-enter-right",
              swipeDragX === 0 && slideDir === "left" && "space-enter-left",
            )}
          >
            <div className="group/space-hdr flex items-center justify-between gap-1.5 px-2 pt-0.5 pb-1.5">
              <span className="flex min-w-0 items-center gap-1.5">
                {activeSpace ? (
                  <span className="inline-flex shrink-0 items-center justify-center text-primary-text">
                    <SpaceIcon
                      icon={activeSpace.icon}
                      className="h-3 w-3"
                      emojiClassName="text-[12px] leading-none"
                      showFallbackFolder
                    />
                  </span>
                ) : null}
                <span
                  data-testid={activeIds ? "active-space-name" : undefined}
                  className="truncate text-[10.5px] font-semibold tracking-[0.7px] text-muted-foreground uppercase"
                >
                  {activeSpace ? activeSpace.name : "Documents"}
                </span>
              </span>

              <div className="flex shrink-0 items-center gap-1">
                {activeSpace ? (
                  <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover/space-hdr:opacity-100 focus-within:opacity-100">
                    <button
                      type="button"
                      aria-label={`Edit ${activeSpace.name}`}
                      title="Edit Space name & icon"
                      onClick={() => onRenameSpace(activeSpace)}
                      className="flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${activeSpace.name}`}
                      title="Delete Space"
                      onClick={() => onDeleteSpace(activeSpace)}
                      className="flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground transition-colors hover:bg-destructive-bg hover:text-destructive"
                    >
                      <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
                <span
                  id={activeIds ? "count" : undefined}
                  className="text-[10.5px] font-medium text-muted-foreground tabular-nums"
                >
                  {countLabel}
                </span>
              </div>
            </div>

            <div
              id={activeIds ? "documents" : undefined}
              className="flex flex-col gap-0.5"
            >
              {isLoadingDocuments && documents.length === 0 ? (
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
              ) : documents.length === 0 ? (
                <div className="px-3 py-8 text-center">
                  <p className="m-0 text-[12.5px] leading-[1.6] text-muted-foreground">
                    {search
                      ? activeSpace
                        ? `No matching files in ${activeSpace.name}.`
                        : "No matching documents."
                      : activeSpace
                        ? `No files in ${activeSpace.name} yet. Upload here or drag a file onto this Space dot.`
                        : "Your library is ready. Upload an HTML or quiz JSON file to get started."}
                  </p>
                  {activeSpace && search ? (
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
                documents.map((item) => {
                  const active = item.id === selectedId && !insightsOpen;
                  const isQuiz = item.kind === "quiz";
                  const itemSpace =
                    !activeSpace && item.folderId
                      ? spaceById.get(item.folderId)
                      : undefined;
                  return (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData(
                          "application/x-bonsai-doc-id",
                          item.id,
                        );
                        event.dataTransfer.setData("text/plain", item.id);
                        event.dataTransfer.effectAllowed = "move";
                        setIsDraggingDoc(true);
                      }}
                      onDragEnd={() => setIsDraggingDoc(false)}
                      className="group/doc relative"
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelect(item)}
                        onMouseEnter={() => onPrefetch?.(item)}
                        onFocus={() => onPrefetch?.(item)}
                        className={cn(
                          "block w-full cursor-pointer rounded-[7px] border px-2.5 py-[9px] pr-8 text-left whitespace-normal transition-colors",
                          active
                            ? "border-border-strong bg-surface-active"
                            : "border-transparent bg-transparent hover:bg-surface-elevated",
                        )}
                      >
                        <span className="flex items-center gap-[9px] text-[12.5px] leading-[1.35] font-medium [overflow-wrap:anywhere] text-foreground">
                          <span
                            className={cn(
                              "shrink-0 rounded-[4px] border px-1 py-1 font-mono text-[10px] leading-none",
                              active || isQuiz
                                ? "border-primary-border bg-primary-soft text-primary-text"
                                : "border-border bg-surface-elevated text-secondary",
                            )}
                          >
                            {isQuiz ? "Q" : "</>"}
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
                          ) : null}
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-label={`Move ${item.title} to a Space`}
                        title="Move to Space"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenMoveDocumentDialog(item);
                        }}
                        className="absolute top-2 right-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground opacity-0 transition-opacity group-hover/doc:opacity-100 hover:bg-surface-hover hover:text-foreground focus:opacity-100"
                      >
                        <FolderInput
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <Button
            id={activeIds ? "more" : undefined}
            type="button"
            hidden={!hasNextPage}
            disabled={isFetchingNextPage}
            onClick={onLoadMore}
            className="mt-2 w-full text-[11.5px]! text-secondary!"
          >
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
          <div
            id={activeIds ? "sentinel" : undefined}
            ref={sentinelRef}
            className="h-px w-full"
          />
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
              activeSpaceId={activeSpaceId}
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
