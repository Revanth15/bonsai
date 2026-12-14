import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, Hash, Sparkles } from "lucide-react";
import { Layers } from "kubai-icons-react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderInput,
  Home,
  Link2,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Sync,
  Trash,
  Upload,
  ZoomIn,
  ZoomOut,
} from "kubai-icons-react/line";
import type {
  DocumentMetadata,
  FolderRecord,
  WorkspaceTagSummary,
} from "../../../../../packages/contracts/src/index";
import { Dialog } from "@/components/ui/dialog";
import { SpaceIcon } from "@/components/space-icon";
import { SidebarIcon } from "@/components/ui/sidebar-icon";
import type { Theme } from "@/hooks/use-theme";
import { documentKeys, listDocuments } from "@/lib/api";
import { cn } from "@/lib/utils";

interface CommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documents: DocumentMetadata[];
  spaces: FolderRecord[];
  workspaceTags?: WorkspaceTagSummary[];
  activeSpaceId: string | null;
  selected?: DocumentMetadata;
  activeViewUrl?: string;
  previewZoom: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  theme: Theme;
  sidebarCollapsed: boolean;
  onSelectDocument: (doc: DocumentMetadata) => void;
  onSelectSpace: (spaceId: string | null) => void;
  onOpenTags?: (tag?: string) => void;
  onCreateSpace: () => void;
  onOpenMoveToSpace?: () => void;
  onUpload: () => void;
  onOpenCameraSnap?: () => void;
  onOpenOnboarding?: () => void;
  onRefresh: () => void;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
  onGoHome: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onOpenRename: () => void;
  onReplaceFile: () => void;
  onCopyUrl: () => void;
  onCopyId: () => void;
  onOpenDelete: () => void;
}

interface PaletteItem {
  id: string;
  group: "Current document" | "Hashtags" | "Spaces" | "Actions" | "Documents";
  searchText: string;
  destructive?: boolean;
  onSelect: () => void;
  render: () => ReactNode;
}

function matchesQuery(searchText: string, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  const haystack = searchText.toLowerCase();
  const tokens = trimmed.split(/\s+/);
  return tokens.every((token) => haystack.includes(token));
}

export function CommandMenu({
  open,
  onOpenChange,
  documents,
  spaces,
  workspaceTags = [],
  activeSpaceId,
  selected,
  activeViewUrl,
  previewZoom,
  canZoomIn,
  canZoomOut,
  theme,
  sidebarCollapsed,
  onSelectDocument,
  onSelectSpace,
  onOpenTags,
  onCreateSpace,
  onOpenMoveToSpace,
  onUpload,
  onOpenCameraSnap,
  onOpenOnboarding,
  onRefresh,
  onToggleSidebar,
  onToggleTheme,
  onGoHome,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onOpenRename,
  onReplaceFile,
  onCopyUrl,
  onCopyId,
  onOpenDelete,
}: CommandMenuProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listboxId = useId();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (
        !event.data ||
        typeof event.data !== "object" ||
        (event.data as { type?: unknown }).type !==
          "html-daemon:toggle-command-menu"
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
      if (!open) {
        window.focus();
      }
      onOpenChange(!open);
    };
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setDebouncedQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [open, query]);

  const remoteSearchQuery = useQuery({
    queryKey: [...documentKeys.lists(), "palette", debouncedQuery] as const,
    queryFn: ({ signal }) => listDocuments(debouncedQuery, undefined, signal),
    enabled: open && debouncedQuery.length > 0,
  });

  const mergedDocuments = useMemo(() => {
    const byId = new Map<string, DocumentMetadata>();
    for (const doc of documents) byId.set(doc.id, doc);
    for (const doc of remoteSearchQuery.data?.documents ?? []) {
      byId.set(doc.id, doc);
    }
    return Array.from(byId.values());
  }, [documents, remoteSearchQuery.data]);

  const run = (action: () => void) => {
    onOpenChange(false);
    action();
  };

  const filteredGroups = useMemo(() => {
    const allItems: PaletteItem[] = [];

    if (selected) {
      allItems.push(
        {
          id: "doc-open",
          group: "Current document",
          searchText: `open page in new tab ${selected.title} view preview external`,
          onSelect: () =>
            run(() => {
              window.open(
                activeViewUrl ?? selected.viewUrl,
                "_blank",
                "noopener,noreferrer",
              );
            }),
          render: () => (
            <>
              <ExternalLink
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Open page in new tab</span>
              <span className="ml-auto font-mono text-[10.5px] tracking-wider text-muted-foreground">
                ⌘M
              </span>
            </>
          ),
        },
        {
          id: "doc-rename",
          group: "Current document",
          searchText: "rename document edit title filename",
          onSelect: () => run(onOpenRename),
          render: () => (
            <>
              <Pencil
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Rename document</span>
            </>
          ),
        },
        ...(onOpenMoveToSpace
          ? [
              {
                id: "doc-move-space",
                group: "Current document" as const,
                searchText: "move to space folder organize assign",
                onSelect: () => run(onOpenMoveToSpace),
                render: () => (
                  <>
                    <FolderInput
                      className="h-3.5 w-3.5 text-secondary"
                      aria-hidden="true"
                    />
                    <span>Move to Space…</span>
                  </>
                ),
              },
            ]
          : []),
        {
          id: "doc-replace",
          group: "Current document",
          searchText: "replace html file update upload overwrite",
          onSelect: () => run(onReplaceFile),
          render: () => (
            <>
              <Upload
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Replace HTML file</span>
            </>
          ),
        },
        {
          id: "doc-download",
          group: "Current document",
          searchText: "download html export save",
          onSelect: () =>
            run(() => {
              const link = document.createElement("a");
              link.href = selected.downloadUrl;
              link.download = selected.filename;
              link.click();
            }),
          render: () => (
            <>
              <Download
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Download HTML</span>
            </>
          ),
        },
        {
          id: "doc-copy-url",
          group: "Current document",
          searchText: "copy viewing link url share clipboard",
          onSelect: () => run(onCopyUrl),
          render: () => (
            <>
              <Link2
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Copy viewing link</span>
            </>
          ),
        },
        {
          id: "doc-copy-id",
          group: "Current document",
          searchText: "copy document id uuid identifier clipboard",
          onSelect: () => run(onCopyId),
          render: () => (
            <>
              <Copy className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
              <span>Copy document ID</span>
            </>
          ),
        },
        ...(canZoomIn
          ? [
              {
                id: "doc-zoom-in",
                group: "Current document" as const,
                searchText: "zoom in preview larger bigger magnify scale",
                onSelect: () => run(onZoomIn),
                render: () => (
                  <>
                    <ZoomIn
                      className="h-3.5 w-3.5 text-secondary"
                      aria-hidden="true"
                    />
                    <span>Zoom in preview</span>
                    <span className="ml-auto font-mono text-[10.5px] tracking-wider text-muted-foreground">
                      ⌘⇧+
                    </span>
                  </>
                ),
              },
            ]
          : []),
        ...(canZoomOut
          ? [
              {
                id: "doc-zoom-out",
                group: "Current document" as const,
                searchText: "zoom out preview smaller shrink scale",
                onSelect: () => run(onZoomOut),
                render: () => (
                  <>
                    <ZoomOut
                      className="h-3.5 w-3.5 text-secondary"
                      aria-hidden="true"
                    />
                    <span>Zoom out preview</span>
                    <span className="ml-auto font-mono text-[10.5px] tracking-wider text-muted-foreground">
                      ⌘⇧−
                    </span>
                  </>
                ),
              },
            ]
          : []),
        ...(previewZoom !== 100
          ? [
              {
                id: "doc-zoom-reset",
                group: "Current document" as const,
                searchText: "reset preview zoom 100% actual size default scale",
                onSelect: () => run(onResetZoom),
                render: () => (
                  <>
                    <RotateCcw
                      className="h-3.5 w-3.5 text-secondary"
                      aria-hidden="true"
                    />
                    <span>Reset preview zoom ({previewZoom}% → 100%)</span>
                    <span className="ml-auto font-mono text-[10.5px] tracking-wider text-muted-foreground">
                      ⌘⇧0
                    </span>
                  </>
                ),
              },
            ]
          : []),
        {
          id: "doc-delete",
          group: "Current document",
          searchText: "delete document remove trash",
          destructive: true,
          onSelect: () => run(onOpenDelete),
          render: () => (
            <>
              <Trash className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete document</span>
            </>
          ),
        },
      );
    }

    const sidebarActionLabel = sidebarCollapsed
      ? "Expand sidebar"
      : "Collapse sidebar";
    const themeActionLabel =
      theme === "light" ? "Switch to dark mode" : "Switch to light mode";

    allItems.push(
      {
        id: "action-upload",
        group: "Actions",
        searchText: "upload html file new create add import",
        onSelect: () => run(onUpload),
        render: () => (
          <>
            <Plus className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            <span>Upload HTML file</span>
          </>
        ),
      },
      ...(onOpenCameraSnap
        ? [
            {
              id: "action-camera-snap",
              group: "Actions" as const,
              searchText:
                "camera snap photo handwritten tutorial notes scan upload space",
              onSelect: () => run(onOpenCameraSnap),
              render: () => (
                <>
                  <Camera
                    className="h-3.5 w-3.5 text-secondary"
                    aria-hidden="true"
                  />
                  <span>Quick camera snap to Space</span>
                </>
              ),
            },
          ]
        : []),
      ...(onOpenOnboarding
        ? [
            {
              id: "action-onboarding-preview",
              group: "Actions" as const,
              searchText:
                "onboarding setup guide preview wizard first space mcp agent",
              onSelect: () => run(onOpenOnboarding),
              render: () => (
                <>
                  <Sparkles
                    className="h-3.5 w-3.5 text-secondary"
                    aria-hidden="true"
                  />
                  <span>Open onboarding preview</span>
                </>
              ),
            },
          ]
        : []),
      {
        id: "action-refresh",
        group: "Actions",
        searchText: "refresh documents reload sync fetch",
        onSelect: () => run(onRefresh),
        render: () => (
          <>
            <Sync
              className="h-3.5 w-3.5 text-secondary"
              aria-hidden="true"
            />
            <span>Refresh documents</span>
          </>
        ),
      },
      {
        id: "action-sidebar",
        group: "Actions",
        searchText: `${sidebarActionLabel} toggle sidebar panel navigation`,
        onSelect: () => run(onToggleSidebar),
        render: () => (
          <>
            <SidebarIcon
              open={!sidebarCollapsed}
              className="h-3.5 w-3.5 text-secondary"
              aria-hidden="true"
            />
            <span>{sidebarActionLabel}</span>
            <span className="ml-auto font-mono text-[10.5px] tracking-wider text-muted-foreground">
              ⌘B
            </span>
          </>
        ),
      },
      {
        id: "action-theme",
        group: "Actions",
        searchText: `${themeActionLabel} theme dark light appearance color`,
        onSelect: () => run(onToggleTheme),
        render: () => (
          <>
            {theme === "light" ? (
              <Moon className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            )}
            <span>{themeActionLabel}</span>
          </>
        ),
      },
    );

    if (selected) {
      allItems.push({
        id: "action-home",
        group: "Actions",
        searchText: "go home close preview welcome clear deselect",
        onSelect: () => run(onGoHome),
        render: () => (
          <>
            <Home className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            <span>Close preview</span>
          </>
        ),
      });
    }

    allItems.push({
      id: "space:__all__",
      group: "Spaces",
      searchText: "all documents space folder switch home library",
      onSelect: () => run(() => onSelectSpace(null)),
      render: () => (
        <>
          <Layers className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
          <span>All Documents</span>
          {activeSpaceId === null ? (
            <Check
              className="ml-auto h-3.5 w-3.5 text-primary-text"
              aria-hidden="true"
            />
          ) : null}
        </>
      ),
    });

    for (const space of spaces) {
      const isCurrent = activeSpaceId === space.id;
      allItems.push({
        id: `space:${space.id}`,
        group: "Spaces",
        searchText: `space folder switch ${space.name}`,
        onSelect: () => run(() => onSelectSpace(space.id)),
        render: () => (
          <>
            <span
              className={cn(
                "inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center",
                isCurrent ? "text-primary-text" : "text-secondary",
              )}
            >
              <SpaceIcon
                icon={space.icon}
                className="h-3.5 w-3.5"
                emojiClassName="text-[13px] leading-none"
                showFallbackFolder
              />
            </span>
            <span className="truncate">{space.name}</span>
            {isCurrent ? (
              <Check
                className="ml-auto h-3.5 w-3.5 shrink-0 text-primary-text"
                aria-hidden="true"
              />
            ) : null}
          </>
        ),
      });
    }

    allItems.push({
      id: "space:__create__",
      group: "Spaces",
      searchText: "new space create folder add space organize",
      onSelect: () => run(onCreateSpace),
      render: () => (
        <>
          <Plus className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
          <span>New Space…</span>
        </>
      ),
    });

    if (onOpenTags) {
      allItems.push({
        id: "action-hashtags-repo",
        group: "Actions",
        searchText: "hashtags tags search repository #tags filter files",
        onSelect: () => run(() => onOpenTags()),
        render: () => (
          <>
            <Search className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            <span>Search files &amp; hashtags</span>
          </>
        ),
      });

      for (const item of workspaceTags) {
        allItems.push({
          id: `tag:${item.tag.toLowerCase()}`,
          group: "Hashtags",
          searchText: `#${item.tag} ${item.tag} hashtag tag`,
          onSelect: () => run(() => onOpenTags(item.tag)),
          render: () => (
            <>
              <Hash
                className="h-3.5 w-3.5 shrink-0 text-primary-text"
                aria-hidden="true"
              />
              <span className="truncate font-medium">#{item.tag}</span>
              <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                {item.documentCount} {item.documentCount === 1 ? "file" : "files"}
              </span>
            </>
          ),
        });
      }
    }

    for (const doc of mergedDocuments) {
      const tagsText = doc.tags.map((t) => `#${t} ${t}`).join(" ");
      allItems.push({
        id: `doc:${doc.id}`,
        group: "Documents",
        searchText: `${doc.title} ${doc.filename} ${doc.subject ?? ""} ${tagsText} ${doc.id}`,
        onSelect: () => run(() => onSelectDocument(doc)),
        render: () => (
          <>
            <span className="shrink-0 rounded-[4px] border border-border bg-surface px-1 py-0.5 font-mono text-[10px] leading-none text-secondary">
              &lt;/&gt;
            </span>
            <span className="truncate">{doc.title}</span>
            <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
              {doc.filename}
            </span>
          </>
        ),
      });
    }

    const matched = allItems.filter((item) =>
      matchesQuery(item.searchText, query),
    );
    const groups: {
      heading: PaletteItem["group"];
      items: (PaletteItem & { index: number })[];
    }[] = [];
    for (let i = 0; i < matched.length; i++) {
      const item = matched[i];
      let group = groups.at(-1);
      if (!group || group.heading !== item.group) {
        group = { heading: item.group, items: [] };
        groups.push(group);
      }
      group.items.push({ ...item, index: i });
    }
    return { groups, flat: matched };
  }, [
    selected,
    activeViewUrl,
    previewZoom,
    canZoomIn,
    canZoomOut,
    sidebarCollapsed,
    theme,
    mergedDocuments,
    spaces,
    workspaceTags,
    activeSpaceId,
    query,
    onOpenChange,
    onZoomIn,
    onZoomOut,
    onResetZoom,
    onOpenRename,
    onOpenMoveToSpace,
    onReplaceFile,
    onCopyUrl,
    onCopyId,
    onOpenDelete,
    onUpload,
    onOpenCameraSnap,
    onOpenOnboarding,
    onRefresh,
    onToggleSidebar,
    onToggleTheme,
    onGoHome,
    onSelectDocument,
    onSelectSpace,
    onOpenTags,
    onCreateSpace,
  ]);

  const clampedActiveIndex =
    filteredGroups.flat.length === 0
      ? -1
      : Math.min(activeIndex, filteredGroups.flat.length - 1);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open || clampedActiveIndex < 0) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-index="${clampedActiveIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [open, clampedActiveIndex]);

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const total = filteredGroups.flat.length;
    if (total === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % total);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + total) % total);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(total - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = filteredGroups.flat[clampedActiveIndex];
      item?.onSelect();
    }
  };

  const activeItemId =
    clampedActiveIndex >= 0
      ? `${listboxId}-opt-${clampedActiveIndex}`
      : undefined;

  return (
    <Dialog
      id="command-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="hd-command-dialog"
    >
      {open ? (
        <div className="flex h-full w-full flex-col overflow-hidden rounded-[10px] bg-surface-elevated text-foreground">
          <div className="flex items-center gap-2.5 border-b border-border px-3.5">
            <Search
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              role="combobox"
              aria-label="Command menu"
              aria-expanded={true}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={activeItemId}
              data-autofocus=""
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Type a command or search documents…"
              className="flex h-11 w-full bg-transparent py-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>

          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="Command suggestions"
            className="library-scroll max-h-[340px] overflow-x-hidden overflow-y-auto p-1.5"
          >
            {filteredGroups.flat.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No matching commands or documents.
              </div>
            ) : (
              filteredGroups.groups.map((group, groupIdx) => (
                <Fragment key={group.heading}>
                  {groupIdx > 0 ? (
                    <div
                      role="separator"
                      className="-mx-1 my-1 h-px bg-border"
                    />
                  ) : null}
                  <div
                    role="group"
                    aria-label={group.heading}
                    className="overflow-hidden p-1 text-foreground"
                  >
                    <div className="px-2 py-1.5 text-[10.5px] font-semibold tracking-[0.6px] text-muted-foreground uppercase">
                      {group.heading}
                    </div>
                    {group.items.map((item) => {
                      const isSelected = item.index === clampedActiveIndex;
                      return (
                        <div
                          key={item.id}
                          id={`${listboxId}-opt-${item.index}`}
                          role="option"
                          aria-selected={isSelected}
                          data-palette-index={item.index}
                          onMouseMove={() => {
                            if (activeIndex !== item.index) {
                              setActiveIndex(item.index);
                            }
                          }}
                          onClick={item.onSelect}
                          className={cn(
                            "relative flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[12.5px] font-medium outline-none select-none",
                            item.destructive
                              ? isSelected
                                ? "bg-destructive-bg text-destructive"
                                : "text-destructive"
                              : isSelected
                                ? "bg-surface-active text-foreground"
                                : "text-foreground",
                          )}
                        >
                          {item.render()}
                        </div>
                      );
                    })}
                  </div>
                </Fragment>
              ))
            )}
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
