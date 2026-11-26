import { useEffect, useRef, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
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
}: DocumentSidebarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root || !hasNextPage || isFetchingNextPage) return;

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
    <aside
      id="library"
      aria-label="Documents"
      aria-hidden={collapsed}
      data-collapsed={collapsed}
      data-animate={animate}
      className="sidebar-shell bg-surface"
    >
      <div className="sidebar-inner">
        <div className="shrink-0 border-b border-border px-3 pt-3 pb-2.5">
          <div className="flex items-center justify-between px-0.5 pb-2.5">
            <h2 className="m-0 text-xs font-semibold tracking-[0.8px] text-secondary uppercase">
              Documents
              <span
                id="count"
                className="pl-1.5 text-[11px] font-medium tracking-normal text-muted-foreground"
              >
                {countLabel}
              </span>
            </h2>
            <Button
              id="refresh"
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Refresh documents"
              title="Refresh documents"
              tabIndex={collapsed ? -1 : undefined}
              onClick={onRefresh}
              className="h-6 w-6"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
                aria-hidden="true"
              />
            </Button>
          </div>

          <label className="flex items-center gap-[7px] rounded-md border border-border-strong bg-background px-2.5 py-[7px] text-muted-foreground focus-within:border-border-focus">
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <input
              id="search"
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search documents..."
              aria-label="Search documents"
              tabIndex={collapsed ? -1 : undefined}
              className="w-full min-w-0 border-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
            />
            {!search ? (
              <button
                type="button"
                aria-label="Open command menu"
                title="Open command menu (⌘K)"
                tabIndex={collapsed ? -1 : undefined}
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
          id="library-scroll"
          ref={scrollRef}
          className="library-scroll min-h-0 flex-1 overflow-y-auto p-2 max-md:max-h-[240px]"
        >
          <div id="documents" className="flex flex-col gap-0.5">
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
                    tabIndex={collapsed ? -1 : undefined}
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
                      {formatBytes(item.sizeBytes)} ·{" "}
                      {formatDate(item.updatedAt)}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <Button
            id="more"
            type="button"
            hidden={!hasNextPage}
            disabled={isFetchingNextPage}
            tabIndex={collapsed ? -1 : undefined}
            onClick={onLoadMore}
            className="mt-2 w-full text-[11.5px] text-secondary"
          >
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
          <div id="sentinel" ref={sentinelRef} className="h-px w-full" />
        </div>
      </div>
    </aside>
  );
}
