import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import {
  ChevronRight,
  Grid,
  Home,
  List,
  Sync,
} from "kubai-icons-react/line";
import type {
  DocumentKind,
  DocumentMetadata,
  FolderRecord,
  WorkspaceTagSummary,
} from "../../../../../packages/contracts/src/index";
import { DriveFileCollection } from "@/components/drive-file-collection";
import { EmptyBonsaiState } from "@/components/empty-bonsai-state";
import { normalizeHashtag } from "@/components/hashtag";
import { Button } from "@/components/ui/button";
import { HashtagFilterDropdown } from "@/components/ui/hashtag-filter-dropdown";
import {
  FileTypeFilterDropdown,
  SpaceFilterDropdown,
} from "@/components/ui/search-filter-dropdowns";
import { documentKeys, listDocuments } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface HashtagRepositoryFilters {
  tags?: string[];
  query?: string;
  kindFilter?: DocumentKind;
  spaceId?: string;
}

interface HashtagRepositoryPageProps {
  selectedTags: string[];
  query: string;
  kindFilter?: DocumentKind;
  spaceId?: string;
  spaces: FolderRecord[];
  allFolders: FolderRecord[];
  workspaceTags: WorkspaceTagSummary[];
  isLoadingTags: boolean;
  canFetch: boolean;
  onChangeFilters: (next: HashtagRepositoryFilters) => void;
  onGoHome: () => void;
  onOpenDrive: (spaceId: string, folderId?: string) => void;
  onSelectDocument: (doc: DocumentMetadata) => void;
  onPrefetchDocument?: (doc: DocumentMetadata) => void;
  onOpenMoveDocumentDialog?: (doc: DocumentMetadata) => void;
  onDeleteDocument?: (doc: DocumentMetadata) => void;
  onRefresh?: () => void;
}

const SEARCH_PAGE_SIZE = 20;

export const HashtagRepositoryPage = memo(function HashtagRepositoryPage({
  selectedTags,
  query,
  kindFilter,
  spaceId,
  spaces,
  workspaceTags,
  canFetch,
  onChangeFilters,
  onGoHome,
  onSelectDocument,
  onPrefetchDocument,
  onOpenMoveDocumentDialog,
  onDeleteDocument,
  onRefresh,
}: HashtagRepositoryPageProps) {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [searchInput, setSearchInput] = useState(query);
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchInput(query);
    setDebouncedQuery(query);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedQuery(trimmed);
      if (trimmed !== query.trim()) {
        onChangeFilters({
          tags: selectedTags.length > 0 ? selectedTags : undefined,
          query: trimmed || undefined,
          kindFilter,
          spaceId,
        });
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput, query, selectedTags, kindFilter, spaceId, onChangeFilters]);

  const selectedTagSet = useMemo(
    () =>
      new Set(
        selectedTags.map((t) => normalizeHashtag(t).toLowerCase()).filter(Boolean),
      ),
    [selectedTags],
  );

  const tagOptions = useMemo(
    () =>
      workspaceTags.map((item) => ({
        tag: item.tag,
        count: item.documentCount,
      })),
    [workspaceTags],
  );

  const effectiveFileSearch = useMemo(() => {
    const trimmed = debouncedQuery.trim();
    if (!trimmed) return "";
    // Allow users typing "#CS2030S" in the search box to immediately see matching files too.
    return trimmed.startsWith("#") ? normalizeHashtag(trimmed) : trimmed;
  }, [debouncedQuery]);

  const docsQuery = useInfiniteQuery({
    queryKey: documentKeys.tagSearch({
      tags: selectedTags,
      search: effectiveFileSearch,
      kind: kindFilter,
      folderId: spaceId ?? null,
    }),
    queryFn: ({ pageParam, signal }) =>
      listDocuments(effectiveFileSearch, pageParam, signal, spaceId ?? null, {
        includeSubfolders: Boolean(spaceId),
        kind: kindFilter,
        tags: selectedTags.length > 0 ? selectedTags : undefined,
        limit: SEARCH_PAGE_SIZE,
      }),
    enabled: canFetch,
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 15_000,
  });

  const documents = useMemo(
    () => docsQuery.data?.pages.flatMap((page) => page.documents) ?? [],
    [docsQuery.data],
  );

  const toggleTag = useCallback(
    (tag: string) => {
      const cleaned = normalizeHashtag(tag);
      if (!cleaned) return;
      const lower = cleaned.toLowerCase();
      const exists = selectedTags.some(
        (t) => normalizeHashtag(t).toLowerCase() === lower,
      );
      const nextTags = exists
        ? selectedTags.filter(
            (t) => normalizeHashtag(t).toLowerCase() !== lower,
          )
        : [...selectedTags, cleaned];
      onChangeFilters({
        tags: nextTags.length > 0 ? nextTags : undefined,
        query: searchInput.trim() || undefined,
        kindFilter,
        spaceId,
      });
    },
    [selectedTags, searchInput, kindFilter, spaceId, onChangeFilters],
  );

  const handleSelectAllTags = useCallback(
    (tags: string[]) => {
      onChangeFilters({
        tags: tags.length > 0 ? tags : undefined,
        query: searchInput.trim() || undefined,
        kindFilter,
        spaceId,
      });
    },
    [searchInput, kindFilter, spaceId, onChangeFilters],
  );

  const handleClearTags = useCallback(() => {
    onChangeFilters({
      tags: undefined,
      query: searchInput.trim() || undefined,
      kindFilter,
      spaceId,
    });
  }, [searchInput, kindFilter, spaceId, onChangeFilters]);

  const handleClearAll = useCallback(() => {
    setSearchInput("");
    setDebouncedQuery("");
    onChangeFilters({});
  }, [onChangeFilters]);

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    const raw = searchInput.trim();
    if (!raw) return;

    const candidateTag = normalizeHashtag(raw);
    const exactMatch = workspaceTags.find(
      (item) => item.tag.toLowerCase() === candidateTag.toLowerCase(),
    );
    if (raw.startsWith("#") && candidateTag) {
      const tagToAdd = exactMatch?.tag ?? candidateTag;
      if (!selectedTagSet.has(tagToAdd.toLowerCase())) {
        onChangeFilters({
          tags: [...selectedTags, tagToAdd],
          query: undefined,
          kindFilter,
          spaceId,
        });
      }
      setSearchInput("");
      setDebouncedQuery("");
      return;
    }
    if (exactMatch && !selectedTagSet.has(exactMatch.tag.toLowerCase())) {
      onChangeFilters({
        tags: [...selectedTags, exactMatch.tag],
        query: undefined,
        kindFilter,
        spaceId,
      });
      setSearchInput("");
      setDebouncedQuery("");
      return;
    }

    setDebouncedQuery(raw);
    onChangeFilters({
      tags: selectedTags.length > 0 ? selectedTags : undefined,
      query: raw,
      kindFilter,
      spaceId,
    });
  };

  const handleRefreshAll = () => {
    void docsQuery.refetch();
    onRefresh?.();
  };

  const hasActiveFilters =
    selectedTags.length > 0 ||
    Boolean(searchInput.trim()) ||
    Boolean(kindFilter) ||
    Boolean(spaceId);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = docsQuery;

  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchNextPage();
        }
      },
      {
        root: scrollContainerRef.current,
        rootMargin: "320px 0px",
      },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, documents.length]);

  const isLoading = docsQuery.isPending && documents.length === 0;

  return (
    <div
      ref={scrollContainerRef}
      data-testid="hashtag-repository-page"
      className="library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-6 sm:px-8 sm:py-8 lg:px-10"
    >
      <div className="bonsai-text-scale mx-auto flex w-full max-w-[1160px] flex-col gap-6 pb-8">
        {/* Compact Breadcrumb + Search & Filter Bar Header */}
        <header className="flex flex-col gap-3 border-b border-border/70 pb-4">
          {/* Top Row: Breadcrumb (left) + Refresh & View Switcher (right) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav
              aria-label="Search breadcrumb"
              className="flex min-w-0 flex-wrap items-center gap-1 text-[12px] text-muted-foreground"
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
              <span className="px-1.5 py-1 font-semibold text-foreground">
                Search
              </span>
            </nav>

            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Refresh search results"
                title="Refresh"
                onClick={handleRefreshAll}
                className="text-muted-foreground hover:text-foreground"
              >
                <Sync
                  className={cn(
                    "h-3.5 w-3.5",
                    docsQuery.isRefetching && "animate-spin",
                  )}
                  trigger="parent"
                  aria-hidden="true"
                />
              </Button>
              <div
                role="group"
                aria-label="Result view mode"
                className="inline-flex items-center rounded-md border border-border bg-surface p-0.5"
              >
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
                  <Grid
                    className="h-3.5 w-3.5"
                    trigger="parent"
                    aria-hidden="true"
                  />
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
                  <List
                    className="h-3.5 w-3.5"
                    trigger="parent"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Search Input + Spaces, File Type, and Tags Dropdowns */}
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col gap-2 md:flex-row md:items-center"
          >
            <div className="relative w-full md:min-w-[200px] md:flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                data-testid="hashtag-repo-search"
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search subjects, topics, #tags…"
                aria-label="Search files, topics, or hashtags"
                className="h-9 w-full rounded-xl border border-border bg-surface pr-8 pl-8.5 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-primary-border focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {searchInput ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchInput("");
                    setDebouncedQuery("");
                    onChangeFilters({
                      tags: selectedTags.length > 0 ? selectedTags : undefined,
                      query: undefined,
                      kindFilter,
                      spaceId,
                    });
                  }}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-2 md:flex md:shrink-0 md:items-center">
              <SpaceFilterDropdown
                spaces={spaces}
                value={spaceId}
                className="min-w-0"
                triggerClassName="w-full md:w-auto"
                onChange={(nextSpaceId) =>
                  onChangeFilters({
                    tags: selectedTags.length > 0 ? selectedTags : undefined,
                    query: searchInput.trim() || undefined,
                    kindFilter,
                    spaceId: nextSpaceId,
                  })
                }
              />

              <FileTypeFilterDropdown
                value={kindFilter}
                className="min-w-0"
                triggerClassName="w-full md:w-auto"
                onChange={(nextKind) =>
                  onChangeFilters({
                    tags: selectedTags.length > 0 ? selectedTags : undefined,
                    query: searchInput.trim() || undefined,
                    kindFilter: nextKind,
                    spaceId,
                  })
                }
              />

              <HashtagFilterDropdown
                data-testid="hashtag-repo-tags-filter"
                options={tagOptions}
                selectedTags={selectedTags}
                className="min-w-0"
                triggerClassName="w-full md:w-auto"
                onToggleTag={toggleTag}
                onSelectAllTags={handleSelectAllTags}
                onClearTags={handleClearTags}
              />
            </div>
          </form>
        </header>

        {/* Files Section */}
        <section
          aria-label="Matching files"
          data-testid="hashtag-repo-results"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h2 className="m-0 text-[11px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
              Files ({documents.length}
              {docsQuery.hasNextPage ? "+" : ""})
            </h2>
            {hasActiveFilters ? (
              <button
                type="button"
                data-testid="hashtag-repo-clear-filters"
                onClick={handleClearAll}
                className="cursor-pointer border-0 bg-transparent px-1 py-0.5 text-[11.5px] font-medium text-primary-text hover:underline"
              >
                Clear filters
              </button>
            ) : null}
          </div>

          {!isLoading && documents.length === 0 ? (
            <EmptyBonsaiState
              testId="hashtag-repo-empty"
              title={
                selectedTags.length > 0
                  ? `No files tagged ${selectedTags.map((t) => `#${t}`).join(" + ")}`
                  : "No matching files"
              }
              subtitle={
                hasActiveFilters
                  ? "Try clearing a filter or searching with a different keyword."
                  : "Upload files to your spaces to search them here."
              }
              footer={
                hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="default"
                    onClick={handleClearAll}
                  >
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <DriveFileCollection
              documents={documents}
              viewMode={viewMode}
              canFetch={canFetch}
              isLoading={isLoading}
              cardTestIdPrefix="hashtag-file-card"
              rowTestIdPrefix="hashtag-file-row"
              activeTags={selectedTags}
              onTagClick={toggleTag}
              onSelectDocument={onSelectDocument}
              onPrefetchDocument={onPrefetchDocument}
              onOpenMoveDocumentDialog={onOpenMoveDocumentDialog}
              onDeleteDocument={onDeleteDocument}
            />
          )}

          {hasNextPage ? (
            <div
              ref={loadMoreSentinelRef}
              data-testid="hashtag-repo-load-more-sentinel"
              className="mt-4"
            >
              {isFetchingNextPage ? (
                viewMode === "grid" ? (
                  <div
                    aria-label="Loading more files"
                    className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
                  >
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
                ) : (
                  <div className="py-3 text-center text-[12px] text-muted-foreground">
                    Loading more files…
                  </div>
                )
              ) : (
                <div className="flex justify-center">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => void fetchNextPage()}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Load more files
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
});
