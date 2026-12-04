import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, Plus, RefreshCw, Search } from "lucide-react";
import type {
  DocumentMetadata,
  SessionResponse,
} from "../../../../../packages/contracts/src/index";
import { AccountMenu } from "@/components/account-menu";
import type { AccountDialogTab } from "@/components/account-settings-dialog";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button } from "@/components/ui/button";
import { SidebarIcon } from "@/components/ui/sidebar-icon";
import { useDismissable } from "@/hooks/use-dismissable";
import type { Theme } from "@/hooks/use-theme";
import { cn, formatBytes, formatDate } from "@/lib/utils";

interface DocumentSidebarProps {
  collapsed: boolean;
  isMobile: boolean;
  animate: boolean;
  documents: DocumentMetadata[];
  selectedId?: string;
  insightsOpen?: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isRefreshing: boolean;
  isUploading: boolean;
  session: SessionResponse;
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
  onOpenAccountSettings: (tab: AccountDialogTab) => void;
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

function SidebarContent({
  variant,
  activeIds,
  isVisible,
  documents,
  selectedId,
  insightsOpen,
  search,
  onSearchChange,
  hasNextPage,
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
  onSignOut,
  onAccountMenuOpenChange,
}: SidebarContentProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const isDocked = variant === "docked";

  useEffect(() => {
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
  }, [hasNextPage, isFetchingNextPage, onLoadMore]);

  const countLabel = documents.length
    ? `${documents.length}${hasNextPage ? "+" : ""}`
    : "";

  return (
    <>
      <div className="flex h-[50px] shrink-0 items-center justify-between border-b border-border pr-2.5 pl-3">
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
          className="flex items-center gap-2 rounded-md py-1 pr-1.5 pl-0.5 text-[14.5px] font-semibold tracking-[-0.3px] text-foreground no-underline transition-colors hover:bg-surface-hover"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-white">
            <BonsaiMark className="h-3.5 w-3.5" />
          </span>
          <span>Bonsai</span>
        </a>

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
        >
          <SidebarIcon open={isDocked} className="h-4 w-4" aria-hidden="true" />
        </Button>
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

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          id={activeIds ? "library-scroll" : undefined}
          ref={scrollRef}
          className="library-scroll min-h-0 flex-1 overflow-y-auto p-2 pb-[68px]"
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

          <div className="flex items-center justify-between px-2 pt-0.5 pb-1.5">
            <span className="text-[10.5px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
              Documents
            </span>
            <span
              id={activeIds ? "count" : undefined}
              className="text-[10.5px] font-medium text-muted-foreground"
            >
              {countLabel}
            </span>
          </div>

          <div
            id={activeIds ? "documents" : undefined}
            className="flex flex-col gap-0.5"
          >
            {documents.length === 0 ? (
              <p className="m-0 px-3 py-8 text-center text-[12.5px] leading-[1.6] text-muted-foreground">
                {search
                  ? "No matching documents."
                  : "Your library is ready. Upload an HTML or quiz JSON file to get started."}
              </p>
            ) : (
              documents.map((item) => {
                const active = item.id === selectedId && !insightsOpen;
                const isQuiz = item.kind === "quiz";
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelect(item)}
                    onMouseEnter={() => onPrefetch?.(item)}
                    onFocus={() => onPrefetch?.(item)}
                    className={cn(
                      "block w-full cursor-pointer rounded-[7px] border px-2.5 py-[9px] text-left whitespace-normal transition-colors",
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
                    <div className="mt-1 ml-[34px] text-[10.5px] text-muted-foreground">
                      {isQuiz && item.questionCount !== null
                        ? `${item.questionCount} Qs`
                        : formatBytes(item.sizeBytes)}{" "}
                      · {formatDate(item.updatedAt)}
                    </div>
                  </button>
                );
              })
            )}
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
                onOpenAccountSettings={(tab) => {
                  setPeeking(false);
                  props.onOpenAccountSettings(tab);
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
