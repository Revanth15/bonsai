import { useCallback, useEffect, useRef, useState } from "react";
import { PanelLeft, RefreshCw, Search } from "lucide-react";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { cn, formatBytes, formatDate } from "@/lib/utils";

interface DocumentSidebarProps {
  collapsed: boolean;
  documents: DocumentMetadata[];
  selectedId?: string;
  search: string;
  onSearchChange: (value: string) => void;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onSelect: (doc: DocumentMetadata) => void;
  onLoadMore: () => void;
  onOpenCommandMenu: () => void;
  onExpandSidebar: () => void;
}

interface SidebarContentProps {
  variant: "docked" | "peek";
  inactive: boolean;
  documents: DocumentMetadata[];
  selectedId?: string;
  search: string;
  onSearchChange: (value: string) => void;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onSelect: (doc: DocumentMetadata) => void;
  onLoadMore: () => void;
  onOpenCommandMenu: () => void;
  onExpandSidebar?: () => void;
}

function SidebarContent({
  variant,
  inactive,
  documents,
  selectedId,
  search,
  onSearchChange,
  hasNextPage,
  isFetchingNextPage,
  isRefreshing,
  onRefresh,
  onSelect,
  onLoadMore,
  onOpenCommandMenu,
  onExpandSidebar,
}: SidebarContentProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const isDocked = variant === "docked";

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root || inactive || !hasNextPage || isFetchingNextPage) {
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
  }, [inactive, hasNextPage, isFetchingNextPage, onLoadMore]);

  const countLabel = documents.length
    ? `${documents.length}${hasNextPage ? "+" : ""}`
    : "";

  return (
    <>
      <div className="shrink-0 border-b border-border px-3 pt-3 pb-2.5">
        <div className="flex items-center justify-between px-0.5 pb-2.5">
          <h2 className="m-0 text-xs font-semibold tracking-[0.8px] text-secondary uppercase">
            Documents
            <span
              id={isDocked ? "count" : undefined}
              className="pl-1.5 text-[11px] font-medium tracking-normal text-muted-foreground"
            >
              {countLabel}
            </span>
          </h2>
          <div className="flex items-center gap-1">
            {!isDocked && onExpandSidebar ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Dock sidebar"
                title="Dock sidebar (⌘B)"
                tabIndex={inactive ? -1 : undefined}
                onClick={onExpandSidebar}
                className="h-6 w-6"
              >
                <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : null}
            <Button
              id={isDocked ? "refresh" : undefined}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Refresh documents"
              title="Refresh documents"
              tabIndex={inactive ? -1 : undefined}
              onClick={onRefresh}
              className="h-6 w-6"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
                aria-hidden="true"
              />
            </Button>
          </div>
        </div>

        <label className="flex items-center gap-[7px] rounded-md border border-border-strong bg-background px-2.5 py-[7px] text-muted-foreground focus-within:border-border-focus">
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <input
            id={isDocked ? "search" : undefined}
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search documents..."
            aria-label="Search documents"
            tabIndex={inactive ? -1 : undefined}
            className="w-full min-w-0 border-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          {!search ? (
            <button
              type="button"
              aria-label="Open command menu"
              title="Open command menu (⌘K)"
              tabIndex={inactive ? -1 : undefined}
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
      </div>

      <div
        id={isDocked ? "library-scroll" : undefined}
        ref={scrollRef}
        className="library-scroll min-h-0 flex-1 overflow-y-auto p-2 max-md:max-h-[240px]"
      >
        <div
          id={isDocked ? "documents" : undefined}
          className="flex flex-col gap-0.5"
        >
          {documents.length === 0 ? (
            <p className="m-0 px-3 py-8 text-center text-[12.5px] leading-[1.6] text-muted-foreground">
              {search
                ? "No matching documents."
                : "Your library is ready. Upload an HTML file to get started."}
            </p>
          ) : (
            documents.map((item) => {
              const active = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  tabIndex={inactive ? -1 : undefined}
                  onClick={() => onSelect(item)}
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
                        active
                          ? "border-primary-border bg-primary-soft text-primary-text"
                          : "border-border bg-surface-elevated text-secondary",
                      )}
                    >
                      &lt;/&gt;
                    </span>
                    <span>{item.title}</span>
                  </span>
                  <div className="mt-1 ml-[34px] text-[10.5px] text-muted-foreground">
                    {formatBytes(item.sizeBytes)} · {formatDate(item.updatedAt)}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <Button
          id={isDocked ? "more" : undefined}
          type="button"
          hidden={!hasNextPage}
          disabled={isFetchingNextPage}
          tabIndex={inactive ? -1 : undefined}
          onClick={onLoadMore}
          className="mt-2 w-full text-[11.5px] text-secondary"
        >
          {isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
        <div
          id={isDocked ? "sentinel" : undefined}
          ref={sentinelRef}
          className="h-px w-full"
        />
      </div>
    </>
  );
}

export function DocumentSidebar({
  collapsed,
  documents,
  selectedId,
  search,
  onSearchChange,
  hasNextPage,
  isFetchingNextPage,
  isRefreshing,
  onRefresh,
  onSelect,
  onLoadMore,
  onOpenCommandMenu,
  onExpandSidebar,
}: DocumentSidebarProps) {
  const [animate, setAnimate] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const peekRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== undefined) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  }, []);

  useEffect(() => {
    if (!collapsed) {
      clearCloseTimer();
      hoveredRef.current = false;
      setPeeking(false);
    }
  }, [collapsed, clearCloseTimer]);

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  useEffect(() => {
    if (!peeking) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clearCloseTimer();
        hoveredRef.current = false;
        setPeeking(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [peeking, clearCloseTimer]);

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
        !(
          activeEl instanceof HTMLInputElement &&
          peekRef.current?.contains(activeEl)
        )
      ) {
        setPeeking(false);
      }
    }, 160);
  }, [clearCloseTimer]);

  return (
    <>
      <aside
        id="library"
        aria-label="Documents"
        aria-hidden={collapsed}
        data-collapsed={collapsed}
        data-animate={animate}
        className="sidebar-shell bg-surface"
      >
        <div className="sidebar-inner">
          <SidebarContent
            variant="docked"
            inactive={collapsed}
            documents={documents}
            selectedId={selectedId}
            search={search}
            onSearchChange={onSearchChange}
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            isRefreshing={isRefreshing}
            onRefresh={onRefresh}
            onSelect={onSelect}
            onLoadMore={onLoadMore}
            onOpenCommandMenu={onOpenCommandMenu}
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
            data-open={peeking}
            onMouseEnter={openPeek}
            onMouseLeave={scheduleClosePeek}
            onBlurCapture={() => {
              if (!hoveredRef.current) scheduleClosePeek();
            }}
            className="sidebar-peek hidden md:flex"
          >
            <SidebarContent
              variant="peek"
              inactive={!peeking}
              documents={documents}
              selectedId={selectedId}
              search={search}
              onSearchChange={onSearchChange}
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              isRefreshing={isRefreshing}
              onRefresh={onRefresh}
              onSelect={onSelect}
              onLoadMore={onLoadMore}
              onOpenCommandMenu={() => {
                setPeeking(false);
                onOpenCommandMenu();
              }}
              onExpandSidebar={() => {
                setPeeking(false);
                onExpandSidebar();
              }}
            />
          </div>
        </>
      ) : null}
    </>
  );
}
