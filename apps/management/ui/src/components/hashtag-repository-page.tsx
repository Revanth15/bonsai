import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Hash, X } from "lucide-react";
import {
  ChevronRight,
  Download,
  FolderInput,
  Grid,
  Home,
  List,
  Search,
  Sync,
  Trash,
} from "kubai-icons-react/line";
import type {
  DocumentKind,
  DocumentMetadata,
  FolderRecord,
  WorkspaceTagSummary,
} from "../../../../../packages/contracts/src/index";
import {
  HashtagChip,
  HashtagList,
  normalizeHashtag,
} from "@/components/hashtag";
import { MiniFilePreview } from "@/components/mini-file-preview";
import { SpaceIcon } from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import { documentKeys, listDocuments } from "@/lib/api";
import { buildFolderTreeIndex, getFileBadge } from "@/lib/folder-tree";
import { cn, formatBytes, formatDate } from "@/lib/utils";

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

const KIND_FILTER_OPTIONS: ReadonlyArray<{
  value: "all" | DocumentKind;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "file", label: "Files" },
  { value: "quiz", label: "Quizzes" },
  { value: "deck", label: "Decks" },
  { value: "html", label: "HTML" },
];

export const HashtagRepositoryPage = memo(function HashtagRepositoryPage({
  selectedTags,
  query,
  kindFilter,
  spaceId,
  spaces,
  allFolders,
  workspaceTags,
  isLoadingTags,
  canFetch,
  onChangeFilters,
  onGoHome,
  onOpenDrive,
  onSelectDocument,
  onPrefetchDocument,
  onOpenMoveDocumentDialog,
  onDeleteDocument,
  onRefresh,
}: HashtagRepositoryPageProps) {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [searchInput, setSearchInput] = useState(query);
  const [debouncedQuery, setDebouncedQuery] = useState(query);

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

  const folderTree = useMemo(
    () => buildFolderTreeIndex(allFolders),
    [allFolders],
  );

  const selectedTagSet = useMemo(
    () =>
      new Set(
        selectedTags.map((t) => normalizeHashtag(t).toLowerCase()).filter(Boolean),
      ),
    [selectedTags],
  );

  const normalizedTagNeedle = useMemo(
    () => normalizeHashtag(searchInput).toLowerCase(),
    [searchInput],
  );

  const matchingWorkspaceTags = useMemo(() => {
    if (!normalizedTagNeedle) return workspaceTags;
    return workspaceTags.filter((item) =>
      item.tag.toLowerCase().includes(normalizedTagNeedle),
    );
  }, [workspaceTags, normalizedTagNeedle]);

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
        limit: 40,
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

  const handleRemoveTag = useCallback(
    (tag: string) => {
      const lower = normalizeHashtag(tag).toLowerCase();
      const nextTags = selectedTags.filter(
        (t) => normalizeHashtag(t).toLowerCase() !== lower,
      );
      onChangeFilters({
        tags: nextTags.length > 0 ? nextTags : undefined,
        query: searchInput.trim() || undefined,
        kindFilter,
        spaceId,
      });
    },
    [selectedTags, searchInput, kindFilter, spaceId, onChangeFilters],
  );

  const handleClearAll = useCallback(() => {
    setSearchInput("");
    setDebouncedQuery("");
    onChangeFilters({});
  }, [onChangeFilters]);

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    const raw = searchInput.trim();
    if (!raw) return;

    // If the user explicitly typed a #hashtag or matched an existing tag exactly, activate it as a hashtag filter.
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

  const getFolderBreadcrumb = useCallback(
    (folderId: string | null) => {
      if (!folderId) return null;
      const path = folderTree.getPath(folderId);
      if (path.length === 0) return null;
      return {
        rootSpace: path[0],
        leaf: path[path.length - 1],
        label: path.map((f) => f.name).join(" / "),
      };
    },
    [folderTree],
  );

  const resultSummaryLabel =
    selectedTags.length > 0
      ? `Files tagged ${selectedTags.map((t) => `#${t}`).join(" + ")}`
      : effectiveFileSearch
        ? `Search results for "${effectiveFileSearch}"`
        : "All files";

  return (
    <div
      data-testid="hashtag-repository-page"
      className="library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-6 sm:px-8 sm:py-8 lg:px-10"
    >
      <div className="bonsai-text-scale mx-auto flex w-full max-w-[1160px] flex-col gap-6">
        {/* Top Breadcrumb + Title Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5">
          <nav
            aria-label="Repository breadcrumb"
            className="flex items-center gap-1 text-[12px] text-secondary"
          >
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-0.5 text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Your Spaces</span>
            </button>
            <ChevronRight
              className="h-3 w-3 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="font-medium text-foreground">Search</span>
          </nav>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary-border bg-primary-soft text-primary-text">
                <Search className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="m-0 truncate text-[18px] font-semibold tracking-[-0.02em] text-foreground">
                  Search
                </h1>
                <p className="m-0 mt-0.5 truncate text-[12.5px] text-secondary tabular-nums">
                  {workspaceTags.length}{" "}
                  {workspaceTags.length === 1 ? "hashtag" : "hashtags"} across
                  your spaces · {documents.length}
                  {docsQuery.hasNextPage ? "+" : ""}{" "}
                  {documents.length === 1 ? "file" : "files"} shown
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <div
                role="group"
                aria-label="Result view mode"
                className="inline-flex rounded-lg border border-border bg-surface p-0.5"
              >
                <button
                  type="button"
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 transition-colors",
                    viewMode === "grid"
                      ? "bg-surface-active text-foreground"
                      : "bg-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Grid className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 transition-colors",
                    viewMode === "list"
                      ? "bg-surface-active text-foreground"
                      : "bg-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Refresh hashtag results"
                title="Refresh"
                onClick={handleRefreshAll}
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
            </div>
          </div>
        </header>

        {/* Search & Filter Panel (outer rounded-2xl 16px, p-3 12px -> inner controls rounded-lg / pills) */}
        <section
          aria-label="Search hashtags and files"
          className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4"
        >
          <form onSubmit={handleSearchSubmit} className="flex flex-wrap gap-2">
            <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border-strong bg-background px-3 py-2 text-muted-foreground focus-within:border-border-focus">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <input
                data-testid="hashtag-repo-search"
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search #hashtags (e.g. #CS2030S) or files by title, subject, or filename…"
                aria-label="Search hashtags or files"
                className="w-full min-w-0 border-0 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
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
                  className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </label>

            {spaces.length > 0 ? (
              <select
                aria-label="Filter by Space"
                data-testid="hashtag-repo-space-filter"
                value={spaceId ?? ""}
                onChange={(event) => {
                  const nextSpace = event.target.value || undefined;
                  onChangeFilters({
                    tags: selectedTags.length > 0 ? selectedTags : undefined,
                    query: searchInput.trim() || undefined,
                    kindFilter,
                    spaceId: nextSpace,
                  });
                }}
                className="h-[38px] cursor-pointer rounded-lg border border-border-strong bg-background px-3 text-[12.5px] font-medium text-foreground outline-none focus:border-border-focus"
              >
                <option value="">All Spaces</option>
                {spaces.map((space) => (
                  <option key={space.id} value={space.id}>
                    {space.name}
                  </option>
                ))}
              </select>
            ) : null}
          </form>

          {/* Type filter pills + active hashtag filter pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Filter by file type"
              className="flex flex-wrap items-center gap-1.5"
            >
              {KIND_FILTER_OPTIONS.map((option) => {
                const isSelected =
                  (option.value === "all" && !kindFilter) ||
                  kindFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      onChangeFilters({
                        tags: selectedTags.length > 0 ? selectedTags : undefined,
                        query: searchInput.trim() || undefined,
                        kindFilter:
                          option.value === "all" ? undefined : option.value,
                        spaceId,
                      })
                    }
                    className={cn(
                      "cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                      isSelected
                        ? "border-primary-border bg-primary-soft text-primary-text"
                        : "border-border bg-background text-secondary hover:border-border-hover hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {hasActiveFilters ? (
              <button
                type="button"
                data-testid="hashtag-repo-clear-filters"
                onClick={handleClearAll}
                className="cursor-pointer border-0 bg-transparent px-1 py-0.5 text-[12px] font-medium text-primary-text hover:underline"
              >
                Clear all filters
              </button>
            ) : null}
          </div>

          {selectedTags.length > 0 ? (
            <div
              data-testid="hashtag-repo-active-tags"
              className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3"
            >
              <span className="text-[11.5px] font-medium text-muted-foreground">
                Active hashtags:
              </span>
              {selectedTags.map((tag) => (
                <HashtagChip
                  key={tag.toLowerCase()}
                  tag={tag}
                  active
                  size="sm"
                  interactive={false}
                  onRemove={handleRemoveTag}
                />
              ))}
            </div>
          ) : null}
        </section>

        {/* Workspace Hashtags Directory */}
        <section
          aria-label="All workspace hashtags"
          data-testid="hashtag-repo-directory"
          className="flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-[11px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
              Hashtags ({matchingWorkspaceTags.length}
              {normalizedTagNeedle &&
              matchingWorkspaceTags.length !== workspaceTags.length
                ? ` of ${workspaceTags.length}`
                : ""}
              )
            </h2>
            {selectedTags.length > 0 ? (
              <span className="text-[11.5px] text-muted-foreground">
                Click multiple hashtags to narrow results
              </span>
            ) : (
              <span className="text-[11.5px] text-muted-foreground">
                Click any hashtag to view all matching files
              </span>
            )}
          </div>

          {isLoadingTags && workspaceTags.length === 0 ? (
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="skeleton-block h-7 w-24 rounded-full"
                />
              ))}
            </div>
          ) : matchingWorkspaceTags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {matchingWorkspaceTags.map((item) => {
                const isSelected = selectedTagSet.has(item.tag.toLowerCase());
                return (
                  <HashtagChip
                    key={item.tag.toLowerCase()}
                    tag={item.tag}
                    count={item.documentCount}
                    active={isSelected}
                    size="md"
                    onClick={toggleTag}
                  />
                );
              })}
            </div>
          ) : workspaceTags.length > 0 ? (
            <p className="m-0 text-[12.5px] text-muted-foreground">
              No hashtags matching &ldquo;{searchInput.trim()}&rdquo;.
            </p>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-surface/60 px-4 py-3 text-[12.5px] text-secondary">
              No hashtags yet. Open any document, PDF, quiz, or flashcard deck
              and add hashtags (like <span className="font-medium text-foreground">#CS2030S</span>,{" "}
              <span className="font-medium text-foreground">#NUS</span>, or{" "}
              <span className="font-medium text-foreground">#Java</span>) to organize and search across all your spaces.
            </div>
          )}
        </section>

        {/* Matching Files Results */}
        <section
          aria-label="Matching files"
          data-testid="hashtag-repo-results"
          className="pb-6"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-[11px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
              {resultSummaryLabel} ({documents.length}
              {docsQuery.hasNextPage ? "+" : ""})
            </h2>
          </div>

          {docsQuery.isPending ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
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
          ) : documents.length === 0 ? (
            <div
              data-testid="hashtag-repo-empty"
              className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/50 px-6 py-12 text-center"
            >
              <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-elevated text-muted-foreground">
                <Hash className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="m-0 text-[15px] font-medium text-foreground">
                {selectedTags.length > 0
                  ? `No files tagged with ${selectedTags.map((t) => `#${t}`).join(" and ")}`
                  : "No matching files found"}
              </p>
              <p className="mt-1.5 mb-0 max-w-[420px] text-[13px] text-secondary">
                {hasActiveFilters
                  ? "Try removing a hashtag filter, changing the file type, or searching with a different keyword."
                  : "Upload files or add hashtags to your documents to discover them here."}
              </p>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="default"
                  onClick={handleClearAll}
                  className="mt-4"
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {documents.map((doc) => {
                const badge = getFileBadge(doc);
                const folderInfo = getFolderBreadcrumb(doc.folderId);
                return (
                  <article
                    key={doc.id}
                    data-testid={`hashtag-file-card-${doc.id}`}
                    className="group/file relative isolate flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-all hover:border-border-hover hover:bg-surface-elevated hover:shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDocument(doc)}
                      onMouseEnter={() => onPrefetchDocument?.(doc)}
                      onFocus={() => onPrefetchDocument?.(doc)}
                      className="flex flex-1 cursor-pointer flex-col border-0 bg-transparent p-0 text-left"
                    >
                      <div className="relative h-[132px] w-full overflow-hidden border-b border-border/70 bg-background">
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

                      <div className="flex flex-1 flex-col gap-1 px-3 pt-3 pb-2">
                        <h3 className="m-0 line-clamp-2 text-[13px] leading-[1.35] font-medium text-foreground">
                          {doc.title}
                        </h3>
                        {doc.description ? (
                          <p className="m-0 line-clamp-1 text-[11.5px] text-secondary">
                            {doc.description}
                          </p>
                        ) : null}
                      </div>
                    </button>

                    <div className="flex flex-col gap-2 px-3 pb-3">
                      {doc.tags.length > 0 ? (
                        <HashtagList
                          tags={doc.tags}
                          activeTags={selectedTags}
                          size="xs"
                          maxVisible={4}
                          onTagClick={toggleTag}
                        />
                      ) : null}

                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                        {folderInfo ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDrive(
                                folderInfo.rootSpace.id,
                                folderInfo.leaf.id === folderInfo.rootSpace.id
                                  ? undefined
                                  : folderInfo.leaf.id,
                              )
                            }
                            title={`Open ${folderInfo.label}`}
                            className="inline-flex min-w-0 cursor-pointer items-center gap-1 rounded border-0 bg-transparent p-0 text-[11px] text-secondary transition-colors hover:text-foreground hover:underline"
                          >
                            <SpaceIcon
                              icon={folderInfo.rootSpace.icon}
                              className="h-3 w-3 shrink-0"
                              emojiClassName="text-[11px] leading-none"
                              showFallbackFolder={false}
                            />
                            <span className="truncate">{folderInfo.label}</span>
                          </button>
                        ) : (
                          <span>Unfiled</span>
                        )}
                        <span className="shrink-0">
                          {formatDate(doc.updatedAt)}
                        </span>
                      </div>
                    </div>

                    {/* Hover Quick Actions */}
                    <div className="absolute top-2 right-2 flex items-center gap-0.5 rounded-lg border border-border/80 bg-surface-elevated/95 p-0.5 opacity-0 shadow-xs backdrop-blur-xs transition-opacity group-hover/file:opacity-100 focus-within:opacity-100">
                      {onOpenMoveDocumentDialog ? (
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
                          <FolderInput
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                      ) : null}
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
                      {onDeleteDocument ? (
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
                          <Trash
                            className="h-3.5 w-3.5"
                            trigger="parent"
                            aria-hidden="true"
                          />
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="divide-y divide-border/70">
                {documents.map((doc) => {
                  const badge = getFileBadge(doc);
                  const folderInfo = getFolderBreadcrumb(doc.folderId);
                  return (
                    <div
                      key={doc.id}
                      data-testid={`hashtag-file-row-${doc.id}`}
                      className="group/row flex flex-wrap items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface-elevated"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectDocument(doc)}
                        onMouseEnter={() => onPrefetchDocument?.(doc)}
                        className="flex min-w-[200px] flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left"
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
                            {folderInfo ? `${folderInfo.label} · ` : ""}
                            {doc.description || doc.filename}
                          </span>
                        </span>
                      </button>

                      {doc.tags.length > 0 ? (
                        <HashtagList
                          tags={doc.tags}
                          activeTags={selectedTags}
                          size="xs"
                          maxVisible={4}
                          onTagClick={toggleTag}
                          className="shrink-0"
                        />
                      ) : null}

                      <span className="hidden w-16 shrink-0 text-right text-[11.5px] text-muted-foreground tabular-nums sm:inline">
                        {formatBytes(doc.sizeBytes)}
                      </span>
                      <span className="hidden w-24 shrink-0 text-right text-[11.5px] text-muted-foreground tabular-nums md:inline">
                        {formatDate(doc.updatedAt)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {docsQuery.hasNextPage ? (
            <div className="mt-4 flex justify-center">
              <Button
                type="button"
                variant="default"
                disabled={docsQuery.isFetchingNextPage}
                onClick={() => void docsQuery.fetchNextPage()}
                className="text-xs"
              >
                {docsQuery.isFetchingNextPage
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
