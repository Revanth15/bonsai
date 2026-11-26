import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Copy,
  Download,
  ExternalLink,
  Home,
  Link2,
  Moon,
  PanelLeft,
  Pencil,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import type { Theme } from "@/hooks/use-theme";
import { documentKeys, listDocuments } from "@/lib/api";

interface CommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documents: DocumentMetadata[];
  selected?: DocumentMetadata;
  theme: Theme;
  sidebarCollapsed: boolean;
  onSelectDocument: (doc: DocumentMetadata) => void;
  onUpload: () => void;
  onRefresh: () => void;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
  onGoHome: () => void;
  onOpenRename: () => void;
  onReplaceFile: () => void;
  onCopyUrl: () => void;
  onCopyId: () => void;
  onOpenDelete: () => void;
}

export function CommandMenu({
  open,
  onOpenChange,
  documents,
  selected,
  theme,
  sidebarCollapsed,
  onSelectDocument,
  onUpload,
  onRefresh,
  onToggleSidebar,
  onToggleTheme,
  onGoHome,
  onOpenRename,
  onReplaceFile,
  onCopyUrl,
  onCopyId,
  onOpenDelete,
}: CommandMenuProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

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
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setDebouncedQuery("");
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [open, query]);

  const remoteSearchQuery = useQuery({
    queryKey: documentKeys.list(`cmdk:${debouncedQuery}`),
    queryFn: () => listDocuments(debouncedQuery),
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

  return (
    <CommandDialog
      id="command-dialog"
      open={open}
      onOpenChange={onOpenChange}
      label="Command menu"
    >
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Type a command or search documents…"
      />
      <CommandList>
        <CommandEmpty>No matching commands or documents.</CommandEmpty>

        {selected ? (
          <>
            <CommandGroup heading="Current document">
              <CommandItem
                value={`open page ${selected.title}`}
                keywords={["view", "preview", "tab", "external"]}
                onSelect={() =>
                  run(() => {
                    window.open(
                      selected.viewUrl,
                      "_blank",
                      "noopener,noreferrer",
                    );
                  })
                }
              >
                <ExternalLink
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Open page in new tab</span>
                <CommandShortcut>⌘M</CommandShortcut>
              </CommandItem>
              <CommandItem
                value="rename document"
                keywords={["edit", "title", "filename"]}
                onSelect={() => run(onOpenRename)}
              >
                <Pencil
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Rename document</span>
              </CommandItem>
              <CommandItem
                value="replace file"
                keywords={["update", "upload", "overwrite", "html"]}
                onSelect={() => run(onReplaceFile)}
              >
                <Upload
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Replace HTML file</span>
              </CommandItem>
              <CommandItem
                value="download html"
                keywords={["export", "save"]}
                onSelect={() =>
                  run(() => {
                    const link = document.createElement("a");
                    link.href = selected.downloadUrl;
                    link.download = selected.filename;
                    link.click();
                  })
                }
              >
                <Download
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Download HTML</span>
              </CommandItem>
              <CommandItem
                value="copy link"
                keywords={["url", "share", "clipboard"]}
                onSelect={() => run(onCopyUrl)}
              >
                <Link2
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Copy viewing link</span>
              </CommandItem>
              <CommandItem
                value="copy id"
                keywords={["uuid", "identifier", "clipboard"]}
                onSelect={() => run(onCopyId)}
              >
                <Copy
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>Copy document ID</span>
              </CommandItem>
              <CommandItem
                value="delete document"
                keywords={["remove", "trash"]}
                destructive
                onSelect={() => run(onOpenDelete)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete document</span>
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
          </>
        ) : null}

        <CommandGroup heading="Actions">
          <CommandItem
            value="upload html"
            keywords={["new", "create", "add", "file", "import"]}
            onSelect={() => run(onUpload)}
          >
            <Plus className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            <span>Upload HTML file</span>
          </CommandItem>
          <CommandItem
            value="refresh documents"
            keywords={["reload", "sync", "fetch"]}
            onSelect={() => run(onRefresh)}
          >
            <RefreshCw
              className="h-3.5 w-3.5 text-secondary"
              aria-hidden="true"
            />
            <span>Refresh documents</span>
          </CommandItem>
          <CommandItem
            value={sidebarCollapsed ? "expand sidebar" : "collapse sidebar"}
            keywords={["toggle", "sidebar", "panel", "navigation"]}
            onSelect={() => run(onToggleSidebar)}
          >
            <PanelLeft
              className="h-3.5 w-3.5 text-secondary"
              aria-hidden="true"
            />
            <span>
              {sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            </span>
            <CommandShortcut>⌘B</CommandShortcut>
          </CommandItem>
          <CommandItem
            value={
              theme === "light" ? "switch to dark mode" : "switch to light mode"
            }
            keywords={["theme", "dark", "light", "appearance", "color"]}
            onSelect={() => run(onToggleTheme)}
          >
            {theme === "light" ? (
              <Moon className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            )}
            <span>
              {theme === "light"
                ? "Switch to dark mode"
                : "Switch to light mode"}
            </span>
          </CommandItem>
          {selected ? (
            <CommandItem
              value="go home close preview"
              keywords={["welcome", "clear", "deselect"]}
              onSelect={() => run(onGoHome)}
            >
              <Home className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
              <span>Close preview</span>
            </CommandItem>
          ) : null}
        </CommandGroup>

        {mergedDocuments.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Documents">
              {mergedDocuments.map((doc) => (
                <CommandItem
                  key={doc.id}
                  value={`${doc.title} ${doc.filename} ${doc.id}`}
                  onSelect={() => run(() => onSelectDocument(doc))}
                >
                  <span className="shrink-0 rounded-[4px] border border-border bg-surface px-1 py-0.5 font-mono text-[10px] leading-none text-secondary">
                    &lt;/&gt;
                  </span>
                  <span className="truncate">{doc.title}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                    {doc.filename}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}
