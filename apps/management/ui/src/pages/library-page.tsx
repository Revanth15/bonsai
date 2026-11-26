import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Moon, PanelLeft, Plus, Search, Sun } from "lucide-react";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { CommandMenu } from "@/components/command-menu";
import { DocumentSidebar } from "@/components/document-sidebar";
import { DocumentDetail } from "@/components/document-detail";
import { DeleteDialog, RenameDialog } from "@/components/document-dialogs";
import { useSidebar } from "@/hooks/use-sidebar";
import { useTheme } from "@/hooks/use-theme";
import {
  createDocument,
  deleteDocument,
  documentKeys,
  getDocument,
  listDocuments,
  replaceDocumentContent,
  updateDocumentDetails,
} from "@/lib/api";
import { cn, readHtmlFile } from "@/lib/utils";

interface ToastState {
  text: string;
  error: boolean;
}

interface LibraryPageProps {
  initialDocumentId?: string;
}

export function LibraryPage({ initialDocumentId }: LibraryPageProps) {
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const { collapsed, toggleSidebar } = useSidebar();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    initialDocumentId ?? null,
  );
  const [cachedSelected, setCachedSelected] = useState<DocumentMetadata | null>(
    null,
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialDocumentId !== undefined) {
      setSelectedId(initialDocumentId);
    }
  }, [initialDocumentId]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const showMessage = useCallback((text: string, error = false) => {
    setToast(text ? { text, error } : null);
  }, []);

  const listQuery = useInfiniteQuery({
    queryKey: documentKeys.list(debouncedSearch),
    queryFn: ({ pageParam }) => listDocuments(debouncedSearch, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const documents = useMemo(
    () => listQuery.data?.pages.flatMap((page) => page.documents) ?? [],
    [listQuery.data],
  );

  const detailQuery = useQuery({
    queryKey: documentKeys.detail(selectedId ?? ""),
    queryFn: () => getDocument(selectedId!),
    enabled: Boolean(selectedId),
    initialData: () =>
      documents.find((doc) => doc.id === selectedId) ??
      (cachedSelected?.id === selectedId ? cachedSelected : undefined),
    initialDataUpdatedAt: 0,
  });

  useEffect(() => {
    if (listQuery.error) {
      showMessage(
        listQuery.error instanceof Error
          ? listQuery.error.message
          : "Something went wrong.",
        true,
      );
    }
  }, [listQuery.error, showMessage]);

  useEffect(() => {
    if (detailQuery.error) {
      showMessage(
        detailQuery.error instanceof Error
          ? detailQuery.error.message
          : "Something went wrong.",
        true,
      );
    }
  }, [detailQuery.error, showMessage]);

  const selected = useMemo<DocumentMetadata | undefined>(() => {
    if (!selectedId) return undefined;
    if (detailQuery.data?.id === selectedId) return detailQuery.data;
    if (cachedSelected?.id === selectedId) return cachedSelected;
    return documents.find((doc) => doc.id === selectedId);
  }, [selectedId, detailQuery.data, cachedSelected, documents]);

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const html = await readHtmlFile(file);
      return createDocument({
        title: file.name.replace(/\.html$/i, ""),
        filename: file.name,
        html,
      });
    },
    onSuccess: async (item) => {
      setCachedSelected(item);
      setSelectedId(item.id);
      queryClient.setQueryData(documentKeys.detail(item.id), item);
      await queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      showMessage("Document saved.");
    },
    onError: (err) => {
      showMessage(
        err instanceof Error ? err.message : "Something went wrong.",
        true,
      );
    },
  });

  const replaceMutation = useMutation({
    onMutate: async ({ target }) => {
      await queryClient.cancelQueries({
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
      const html = await readHtmlFile(file);
      return replaceDocumentContent({
        id: target.id,
        version: target.version,
        html,
      });
    },
    onSuccess: async (item) => {
      setCachedSelected(item);
      setSelectedId(item.id);
      setReloadNonce((n) => n + 1);
      queryClient.setQueryData(documentKeys.detail(item.id), item);
      await queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      showMessage("Document replaced.");
    },
    onError: (err) => {
      showMessage(
        err instanceof Error ? err.message : "Something went wrong.",
        true,
      );
    },
  });

  const renameMutation = useMutation({
    onMutate: async ({ target }) => {
      await queryClient.cancelQueries({
        queryKey: documentKeys.detail(target.id),
      });
    },
    mutationFn: async ({
      target,
      title,
      filename,
    }: {
      target: DocumentMetadata;
      title: string;
      filename: string;
    }) =>
      updateDocumentDetails({
        id: target.id,
        version: target.version,
        title,
        filename,
      }),
    onSuccess: async (item) => {
      setRenameOpen(false);
      setCachedSelected(item);
      queryClient.setQueryData(documentKeys.detail(item.id), item);
      await queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      showMessage("Document details saved.");
    },
    onError: (err) => {
      showMessage(
        err instanceof Error ? err.message : "Something went wrong.",
        true,
      );
    },
  });

  const deleteMutation = useMutation({
    onMutate: async (target) => {
      await queryClient.cancelQueries({
        queryKey: documentKeys.detail(target.id),
      });
    },
    mutationFn: (target: DocumentMetadata) =>
      deleteDocument({ id: target.id, version: target.version }),
    onSuccess: async (_, target) => {
      setDeleteOpen(false);
      setSelectedId(null);
      setCachedSelected(null);
      queryClient.removeQueries({ queryKey: documentKeys.detail(target.id) });
      await queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      showMessage("Document deleted.");
    },
    onError: (err) => {
      showMessage(
        err instanceof Error ? err.message : "Something went wrong.",
        true,
      );
    },
  });

  const handleSelect = useCallback(
    (doc: DocumentMetadata) => {
      setCachedSelected(doc);
      setSelectedId(doc.id);
      void queryClient.invalidateQueries({
        queryKey: documentKeys.detail(doc.id),
      });
    },
    [queryClient],
  );

  const handleRefresh = useCallback(() => {
    void listQuery.refetch();
    if (selectedId) {
      setReloadNonce((n) => n + 1);
      void detailQuery.refetch();
    }
  }, [listQuery, detailQuery, selectedId]);

  const handleLoadMore = useCallback(() => {
    if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) {
      void listQuery.fetchNextPage();
    }
  }, [listQuery]);

  const handleCopy = useCallback(
    async (field: "viewUrl" | "id") => {
      if (!selected) return;
      try {
        await navigator.clipboard.writeText(selected[field]);
        showMessage(
          field === "id" ? "Document ID copied." : "Viewing link copied.",
        );
      } catch (err) {
        showMessage(
          err instanceof Error ? err.message : "Failed to copy to clipboard.",
          true,
        );
      }
    },
    [selected, showMessage],
  );

  const sidebarLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-border bg-surface px-4">
        <div className="flex items-center gap-2.5">
          <Button
            id="toggle-sidebar"
            type="button"
            variant="ghost"
            size="icon"
            aria-label={sidebarLabel}
            aria-expanded={!collapsed}
            aria-controls="library"
            title={sidebarLabel}
            onClick={toggleSidebar}
          >
            <PanelLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <a
            href="/"
            aria-label="HTML Daemon home"
            onClick={(event) => {
              if (
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
              ) {
                event.preventDefault();
                setSelectedId(null);
                setCachedSelected(null);
              }
            }}
            className="flex items-center gap-2.5 text-[15px] font-semibold tracking-[-0.3px] text-foreground no-underline"
          >
            <span className="rounded-md bg-primary px-1.5 py-1 font-mono text-[13px] leading-none font-semibold text-white">
              &lt;/&gt;
            </span>
            <span>HTML Daemon</span>
          </a>
        </div>

        <div className="flex items-center gap-2">
          <Button
            id="open-command-menu"
            type="button"
            variant="default"
            aria-label="Open command menu"
            title="Command menu (⌘K)"
            onClick={() => setCommandOpen(true)}
            className="h-[30px] gap-2 px-2.5 text-secondary hover:text-foreground"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden text-xs sm:inline">Search…</span>
            <kbd className="hidden rounded border border-border bg-surface px-1 py-0.5 font-mono text-[10px] leading-none text-muted-foreground sm:inline-block">
              ⌘K
            </kbd>
          </Button>
          <Button
            id="toggle-theme"
            type="button"
            variant="ghost"
            size="icon"
            aria-label={themeLabel}
            title={themeLabel}
            onClick={toggleTheme}
          >
            {theme === "light" ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          <Button
            id="upload"
            type="button"
            variant="primary"
            disabled={uploadMutation.isPending}
            onClick={() => uploadInputRef.current?.click()}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Upload HTML</span>
          </Button>
          <input
            ref={uploadInputRef}
            id="upload-file"
            type="file"
            accept=".html,text/html"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) uploadMutation.mutate(file);
            }}
          />
        </div>
      </header>

      <div
        id="message"
        role="status"
        aria-live="polite"
        hidden={!toast}
        onClick={() => showMessage("")}
        className={cn(
          "toast-banner fixed right-4 bottom-4 z-50 cursor-pointer rounded-lg px-3.5 py-2.5 text-[12.5px]",
          toast?.error && "error",
        )}
      >
        {toast?.text}
      </div>

      <main
        id="workspace"
        className={cn(
          "grid min-h-0 w-full flex-1 overflow-hidden max-md:grid-cols-1 max-md:overflow-visible",
          collapsed
            ? "md:grid-cols-[minmax(0,1fr)]"
            : "md:grid-cols-[230px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)]",
        )}
      >
        <DocumentSidebar
          collapsed={collapsed}
          documents={documents}
          selectedId={selected?.id}
          search={searchInput}
          onSearchChange={setSearchInput}
          hasNextPage={Boolean(listQuery.hasNextPage)}
          isFetchingNextPage={listQuery.isFetchingNextPage}
          isRefreshing={listQuery.isRefetching || detailQuery.isRefetching}
          onRefresh={handleRefresh}
          onSelect={handleSelect}
          onLoadMore={handleLoadMore}
        />

        <section className="flex min-h-0 min-w-0 flex-col bg-background">
          {selected ? (
            <DocumentDetail
              document={selected}
              reloadNonce={reloadNonce}
              isReplacing={replaceMutation.isPending}
              onOpenRename={() => setRenameOpen(true)}
              onTriggerReplace={() => replaceInputRef.current?.click()}
              onCopyUrl={() => void handleCopy("viewUrl")}
              onCopyId={() => void handleCopy("id")}
              onOpenDelete={() => setDeleteOpen(true)}
            />
          ) : (
            <div
              id="welcome"
              className="flex flex-1 flex-col items-center justify-center p-10 text-center max-md:min-h-[320px]"
            >
              <div className="mb-5 rounded-[14px] border border-border bg-surface-elevated px-5 py-6 font-mono text-[22px] text-secondary">
                &lt;html&gt;
              </div>
              <h2 className="mt-0 mb-2 text-xl font-medium tracking-[-0.3px]">
                One file, ready to run.
              </h2>
              <p className="m-0 text-[13px] leading-[1.7] text-secondary">
                Select a document from the sidebar to preview it here,
                <br />
                or upload an HTML file from the top right.
              </p>
              <p className="mt-5 mb-0 text-[11px] leading-[1.5] text-muted-foreground">
                HTML, CSS, and JavaScript in a single file. Up to 1 MiB.
              </p>
            </div>
          )}
        </section>
      </main>

      <input
        ref={replaceInputRef}
        id="replace-file"
        type="file"
        accept=".html,text/html"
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
        selected={selected}
        theme={theme}
        sidebarCollapsed={collapsed}
        onSelectDocument={handleSelect}
        onUpload={() => uploadInputRef.current?.click()}
        onRefresh={handleRefresh}
        onToggleSidebar={toggleSidebar}
        onToggleTheme={toggleTheme}
        onGoHome={() => {
          setSelectedId(null);
          setCachedSelected(null);
        }}
        onOpenRename={() => setRenameOpen(true)}
        onReplaceFile={() => replaceInputRef.current?.click()}
        onCopyUrl={() => void handleCopy("viewUrl")}
        onCopyId={() => void handleCopy("id")}
        onOpenDelete={() => setDeleteOpen(true)}
      />

      <RenameDialog
        open={renameOpen}
        document={selected}
        isPending={renameMutation.isPending}
        onOpenChange={setRenameOpen}
        onSubmit={({ title, filename }) => {
          if (selected) {
            renameMutation.mutate({ target: selected, title, filename });
          }
        }}
      />

      <DeleteDialog
        open={deleteOpen}
        document={selected}
        isPending={deleteMutation.isPending}
        onOpenChange={setDeleteOpen}
        onConfirm={() => {
          if (selected) deleteMutation.mutate(selected);
        }}
      />
    </div>
  );
}
