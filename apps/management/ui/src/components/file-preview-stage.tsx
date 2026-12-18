import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCode, FileText } from "kubai-icons-react";
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Pencil,
  Table,
  X,
} from "kubai-icons-react/line";
import {
  Hash,
  Highlighter,
  MessageSquare,
  MoreHorizontal,
  RefreshCw,
  Save,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import type {
  DocumentMetadata,
  FileAnnotationColor,
  FileAnnotationListResponse,
  FileAnnotationRecord,
  FileAnnotationSummary,
  FolderRecord,
  WorkspaceTagSummary,
} from "../../../../../packages/contracts/src/index";
import { buildZeroMcpStudyPackPrompt } from "../../../../../packages/contracts/src/ai-bridge";
import {
  ActiveReadingPanel,
  ANNOTATION_COLOR_META,
  type AnnotationDraftPrefill,
} from "@/components/active-reading-panel";
import { HashtagEditor, HashtagList } from "@/components/hashtag";
import { SpaceIcon } from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLink,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  createFileAnnotation,
  deleteFileAnnotation,
  documentKeys,
  fetchDocumentBlob,
  getDocumentText,
  listFileAnnotations,
  reextractDocumentText,
  replaceFileContent,
  updateFileAnnotation,
  type CreateFileAnnotationInput,
  type UpdateFileAnnotationInput,
} from "@/lib/api";
import { applyDocumentPatchToCache } from "@/lib/optimistic-cache";
import {
  buildFolderTreeIndex,
  getFileBadge,
  getFileCategory,
  getFileExtension,
} from "@/lib/folder-tree";
import { lazyWithRetry } from "@/lib/lazy-import";
import { cn, formatBytes } from "@/lib/utils";

const RichMarkdown = lazyWithRetry(() =>
  import("@/components/quiz/rich-content").then((m) => ({
    default: m.RichMarkdown,
  })),
);

const CodeBlock = lazyWithRetry(() =>
  import("@/components/quiz/rich-content").then((m) => ({
    default: m.CodeBlock,
  })),
);

const InteractivePdfViewer = lazyWithRetry(() =>
  import("@/components/interactive-pdf-viewer").then((m) => ({
    default: m.InteractivePdfViewer,
  })),
);

function parsePptxSlides(
  raw: string,
): Array<{ slideNumber: number; body: string }> | null {
  const normalized = raw.replace(/\r\n/g, "\n");
  const matches = Array.from(
    normalized.matchAll(/^---\s*Slide\s+(\d+)\s*---\s*$/gm),
  );
  if (matches.length === 0) return null;

  const slides: Array<{ slideNumber: number; body: string }> = [];
  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const start = (current.index ?? 0) + current[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length;
    const body = normalized.slice(start, end).trim();
    slides.push({
      slideNumber: Number(current[1]),
      body,
    });
  }
  return slides;
}

function parseDelimitedRows(raw: string, delimiter: string): string[][] {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .slice(0, 200);
  return lines.map((line) => {
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

function computeAnnotationSummary(
  annotations: ReadonlyArray<FileAnnotationRecord>,
): FileAnnotationSummary {
  let bookmarks = 0;
  let highlights = 0;
  let notes = 0;
  const pages = new Set<number>();
  for (const ann of annotations) {
    if (ann.kind === "bookmark") bookmarks++;
    else if (ann.kind === "highlight") highlights++;
    else if (ann.kind === "note") notes++;
    if (ann.pageNumber !== null) pages.add(ann.pageNumber);
  }
  return {
    total: annotations.length,
    bookmarks,
    highlights,
    notes,
    flaggedPages: Array.from(pages).sort((a, b) => a - b),
  };
}

interface HighlightSpan {
  start: number;
  end: number;
  annotation: FileAnnotationRecord;
}

function buildHighlightedNodes(
  text: string,
  annotations: ReadonlyArray<FileAnnotationRecord>,
  onClickHighlight: () => void,
): ReactNode {
  const spans: HighlightSpan[] = [];
  for (const ann of annotations) {
    if (!ann.quote) continue;
    let start: number | null = null;
    let end: number | null = null;
    if (
      ann.charStart !== null &&
      ann.charEnd !== null &&
      ann.charStart >= 0 &&
      ann.charEnd > ann.charStart &&
      ann.charEnd <= text.length
    ) {
      start = ann.charStart;
      end = ann.charEnd;
    } else {
      const idx = text.indexOf(ann.quote);
      if (idx >= 0) {
        start = idx;
        end = idx + ann.quote.length;
      }
    }
    if (start !== null && end !== null && end > start) {
      spans.push({ start, end, annotation: ann });
    }
  }

  if (spans.length === 0) return text;
  spans.sort((a, b) => a.start - b.start || b.end - a.end);

  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start < cursor) continue;
    if (span.start > cursor) {
      nodes.push(text.slice(cursor, span.start));
    }
    const colorMeta =
      ANNOTATION_COLOR_META[span.annotation.color] ?? ANNOTATION_COLOR_META.amber;
    nodes.push(
      <mark
        key={span.annotation.id}
        onClick={onClickHighlight}
        title={span.annotation.note ?? "Highlighted passage — click to open Active Reading"}
        className={cn("cursor-pointer", colorMeta.mark)}
      >
        {text.slice(span.start, span.end)}
      </mark>,
    );
    cursor = span.end;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

interface FilePreviewStageProps {
  document: DocumentMetadata;
  allFolders: FolderRecord[];
  workspaceTags?: WorkspaceTagSummary[];
  previewZoom: number;
  reloadNonce: number;
  onNavigateFolder: (spaceId: string, folderId?: string) => void;
  onUpdateDescription?: (doc: DocumentMetadata, description: string | null) => void;
  onUpdateTags?: (doc: DocumentMetadata, tags: string[]) => void;
  onOpenAiBridge?: (
    sourceDoc: DocumentMetadata,
    initialStep?: "copy" | "paste",
  ) => void;
}

export function FilePreviewStage({
  document: doc,
  allFolders,
  workspaceTags = [],
  previewZoom,
  reloadNonce,
  onNavigateFolder,
  onUpdateDescription,
  onUpdateTags,
  onOpenAiBridge,
}: FilePreviewStageProps) {
  const category = useMemo(() => getFileCategory(doc), [doc]);
  const badge = useMemo(() => getFileBadge(doc), [doc]);
  const tree = useMemo(() => buildFolderTreeIndex(allFolders), [allFolders]);
  const breadcrumbs = useMemo(
    () => tree.getPath(doc.folderId),
    [tree, doc.folderId],
  );
  const rootSpace = breadcrumbs[0] ?? null;

  const queryClient = useQueryClient();
  const textViewportRef = useRef<HTMLDivElement>(null);

  const [pdfTab, setPdfTab] = useState<"pdf" | "text">("pdf");
  const [markdownTab, setMarkdownTab] = useState<
    "rendered" | "edit" | "split" | "raw"
  >(() => {
    try {
      if (
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("mode") === "edit"
      ) {
        return "edit";
      }
    } catch {
      // ignore
    }
    return "rendered";
  });
  const [markdownDraft, setMarkdownDraft] = useState("");
  const [markdownDirty, setMarkdownDirty] = useState(false);
  const [copyingStudyPack, setCopyingStudyPack] = useState(false);
  const markdownTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [csvTab, setCsvTab] = useState<"table" | "raw">("table");
  const [copiedText, setCopiedText] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(doc.description ?? "");
  const [editingTags, setEditingTags] = useState(false);
  const [tagsDraft, setTagsDraft] = useState<string[]>(doc.tags);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [draftPrefill, setDraftPrefill] =
    useState<AnnotationDraftPrefill | null>(null);
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(
    null,
  );
  const [currentPdfPage, setCurrentPdfPage] = useState(1);
  const [selectionDraft, setSelectionDraft] = useState<{
    quote: string;
    charStart?: number;
    charEnd?: number;
    commentMode?: boolean;
    noteDraft?: string;
    color?: FileAnnotationColor;
  } | null>(null);
  const [pdfJumpRequest, setPdfJumpRequest] = useState<{
    pageNumber: number;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    setNotesDraft(doc.description ?? "");
    setEditingNotes(false);
    setTagsDraft(doc.tags);
    setEditingTags(false);
    setMoreMenuOpen(false);
    setPdfTab("pdf");
    let openInEdit = false;
    try {
      openInEdit =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("mode") === "edit";
    } catch {
      openInEdit = false;
    }
    setMarkdownTab(openInEdit ? "edit" : "rendered");
    setMarkdownDirty(false);
    setCsvTab("table");
    setDraftPrefill(null);
    setActiveAnnotationId(null);
    setCurrentPdfPage(1);
    setSelectionDraft(null);
    setPdfJumpRequest(null);
  }, [doc.id, doc.description]);

  useEffect(() => {
    if (!editingTags) {
      setTagsDraft(doc.tags);
    }
  }, [doc.tags, editingTags]);

  const annotationsQuery = useQuery({
    queryKey: documentKeys.annotations(doc.id),
    queryFn: ({ signal }) => listFileAnnotations(doc.id, signal),
    staleTime: 60 * 1000,
  });

  const annotations = annotationsQuery.data?.annotations ?? [];
  const annotationSummary: FileAnnotationSummary =
    annotationsQuery.data?.summary ?? {
      total: 0,
      bookmarks: 0,
      highlights: 0,
      notes: 0,
      flaggedPages: [],
    };

  const createAnnotationMutation = useMutation({
    mutationFn: (input: CreateFileAnnotationInput) =>
      createFileAnnotation(doc.id, input),
    onSuccess: (created) => {
      queryClient.setQueryData<FileAnnotationListResponse>(
        documentKeys.annotations(doc.id),
        (prev) => {
          const existing = prev?.annotations ?? [];
          const hasExisting = existing.some((item) => item.id === created.id);
          const nextList = (
            hasExisting
              ? existing.map((item) => (item.id === created.id ? created : item))
              : [...existing, created]
          ).sort((a, b) => {
            const pa = a.pageNumber ?? Number.MAX_SAFE_INTEGER;
            const pb = b.pageNumber ?? Number.MAX_SAFE_INTEGER;
            if (pa !== pb) return pa - pb;
            return a.createdAt.localeCompare(b.createdAt);
          });
          return {
            documentId: doc.id,
            annotations: nextList,
            summary: computeAnnotationSummary(nextList),
          };
        },
      );
      toast.success(
        created.kind === "bookmark"
          ? "Page bookmarked."
          : created.kind === "highlight"
            ? "Passage highlighted."
            : "Margin note saved.",
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not save annotation.",
      );
    },
  });

  const updateAnnotationMutation = useMutation({
    mutationFn: ({
      annotationId,
      input,
    }: {
      annotationId: string;
      input: UpdateFileAnnotationInput;
    }) => updateFileAnnotation(doc.id, annotationId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData<FileAnnotationListResponse>(
        documentKeys.annotations(doc.id),
        (prev) => {
          const nextList = (prev?.annotations ?? []).map((item) =>
            item.id === updated.id ? updated : item,
          );
          return {
            documentId: doc.id,
            annotations: nextList,
            summary: computeAnnotationSummary(nextList),
          };
        },
      );
      toast.success("Annotation updated.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not update annotation.",
      );
    },
  });

  const deleteAnnotationMutation = useMutation({
    mutationFn: (annotationId: string) =>
      deleteFileAnnotation(doc.id, annotationId),
    onSuccess: (_data, annotationId) => {
      queryClient.setQueryData<FileAnnotationListResponse>(
        documentKeys.annotations(doc.id),
        (prev) => {
          const nextList = (prev?.annotations ?? []).filter(
            (item) => item.id !== annotationId,
          );
          return {
            documentId: doc.id,
            annotations: nextList,
            summary: computeAnnotationSummary(nextList),
          };
        },
      );
      toast.success("Annotation removed.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not remove annotation.",
      );
    },
  });

  const reextractMutation = useMutation({
    mutationFn: () => reextractDocumentText(doc.id),
    onSuccess: (refreshed) => {
      queryClient.setQueryData(
        [...documentKeys.text(doc.id, doc.version), reloadNonce],
        refreshed,
      );
      toast.success(
        refreshed.text
          ? "Re-extracted clean text from file."
          : "No embedded text layer found in this file.",
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not re-extract file text.",
      );
    },
  });

  const handleCreateAnnotation = useCallback(
    async (input: CreateFileAnnotationInput) => {
      await createAnnotationMutation.mutateAsync(input);
    },
    [createAnnotationMutation],
  );

  const handleUpdateAnnotation = useCallback(
    async (annotationId: string, input: UpdateFileAnnotationInput) => {
      await updateAnnotationMutation.mutateAsync({ annotationId, input });
    },
    [updateAnnotationMutation],
  );

  const handleDeleteAnnotation = useCallback(
    async (annotationId: string) => {
      await deleteAnnotationMutation.mutateAsync(annotationId);
    },
    [deleteAnnotationMutation],
  );

  const handleJumpToPage = useCallback((pageNumber: number) => {
    setPdfTab("pdf");
    setPdfJumpRequest((prev) => ({
      pageNumber,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  }, []);

  const handleSelectAnnotation = useCallback((ann: FileAnnotationRecord) => {
    setActiveAnnotationId(ann.id);
    setPanelOpen(true);
  }, []);

  const handleCurrentPageChange = useCallback((pageNumber: number) => {
    setCurrentPdfPage(pageNumber);
  }, []);

  const handleQuickHighlight = useCallback(
    async (color: FileAnnotationColor) => {
      if (!selectionDraft) return;
      const draft = selectionDraft;
      setSelectionDraft(null);
      window.getSelection()?.removeAllRanges();
      await createAnnotationMutation.mutateAsync({
        kind: "highlight",
        quote: draft.quote,
        color,
        charStart: draft.charStart ?? null,
        charEnd: draft.charEnd ?? null,
      });
    },
    [selectionDraft, createAnnotationMutation],
  );

  const handleSubmitTextComment = useCallback(async () => {
    if (!selectionDraft) return;
    const trimmed = selectionDraft.noteDraft?.trim();
    if (!trimmed) return;
    const draft = selectionDraft;
    setSelectionDraft(null);
    window.getSelection()?.removeAllRanges();
    await createAnnotationMutation.mutateAsync({
      kind: "note",
      quote: draft.quote,
      note: trimmed,
      color: draft.color ?? "amber",
      charStart: draft.charStart ?? null,
      charEnd: draft.charEnd ?? null,
    });
  }, [selectionDraft, createAnnotationMutation]);

  const needsBlob = category === "pdf" || category === "image";
  const needsText =
    category !== "image" && (category !== "pdf" || pdfTab === "text");

  const blobQuery = useQuery({
    queryKey: [...documentKeys.blob(doc.id, doc.version), reloadNonce],
    queryFn: ({ signal }) => fetchDocumentBlob(doc.id, signal),
    enabled: needsBlob,
    staleTime: 10 * 60 * 1000,
  });

  const textQuery = useQuery({
    queryKey: [...documentKeys.text(doc.id, doc.version), reloadNonce],
    queryFn: ({ signal }) =>
      getDocumentText(doc.id, { maxChars: 120_000 }, signal),
    enabled: needsText,
    staleTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    if (category === "markdown" && textQuery.data && !markdownDirty) {
      setMarkdownDraft(textQuery.data.text ?? "");
    }
  }, [category, textQuery.data, markdownDirty]);

  const saveMarkdownMutation = useMutation({
    mutationFn: async (nextContent: string) => {
      const file = new File([nextContent], doc.filename, {
        type: "text/markdown",
      });
      return replaceFileContent({
        id: doc.id,
        version: doc.version,
        file,
        changeSummary: "Edited Markdown note",
      });
    },
    onSuccess: (updated, savedContent) => {
      applyDocumentPatchToCache(queryClient, updated.id, updated, updated);
      queryClient.setQueryData(
        [...documentKeys.text(updated.id, updated.version), reloadNonce],
        {
          documentId: updated.id,
          version: updated.version,
          mimeType: updated.mimeType ?? "text/markdown",
          text: savedContent,
          totalChars: savedContent.length,
          offset: 0,
          truncated: false,
          source: "r2",
        },
      );
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      setMarkdownDirty(false);
      toast.success(`Note saved (v${updated.version}).`);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not save Markdown note.",
      );
    },
  });

  const insertMarkdownSnippet = useCallback(
    (prefix: string, suffix = "", placeholder = "") => {
      const el = markdownTextareaRef.current;
      if (!el) {
        setMarkdownDraft((prev) => `${prev}${prefix}${placeholder}${suffix}`);
        setMarkdownDirty(true);
        return;
      }
      const start = el.selectionStart ?? markdownDraft.length;
      const end = el.selectionEnd ?? markdownDraft.length;
      const selected = markdownDraft.slice(start, end) || placeholder;
      const next =
        markdownDraft.slice(0, start) +
        prefix +
        selected +
        suffix +
        markdownDraft.slice(end);
      setMarkdownDraft(next);
      setMarkdownDirty(true);
      requestAnimationFrame(() => {
        el.focus();
        const cursorStart = start + prefix.length;
        el.setSelectionRange(cursorStart, cursorStart + selected.length);
      });
    },
    [markdownDraft],
  );

  const handleQuickCopyStudyPack = useCallback(async () => {
    setCopyingStudyPack(true);
    try {
      let extractedText = textQuery.data?.text ?? null;
      if (!extractedText) {
        const res = await getDocumentText(doc.id, { maxChars: 60_000 });
        extractedText = res.text ?? "";
      }
      if (!extractedText.trim() && annotations.length === 0) {
        toast.error(
          "No extracted text found yet. Try Re-extract or open Study with AI to paste notes.",
        );
        return;
      }
      const built = buildZeroMcpStudyPackPrompt({
        target: "quiz",
        title: doc.title || doc.filename,
        subject: doc.subject ?? undefined,
        sources: [
          {
            title: doc.title || doc.filename,
            text: extractedText,
            highlights: annotations,
          },
        ],
      });
      await navigator.clipboard.writeText(built.prompt);
      toast.success(
        "Study Pack copied! Paste into ChatGPT, Gemini, Claude, or NotebookLM — then paste the AI's reply back.",
        {
          duration: 6000,
          ...(onOpenAiBridge
            ? {
                action: {
                  label: "Paste AI output",
                  onClick: () => onOpenAiBridge(doc, "paste"),
                },
              }
            : {}),
        },
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not copy Study Pack.",
      );
    } finally {
      setCopyingStudyPack(false);
    }
  }, [textQuery.data?.text, doc, annotations, onOpenAiBridge]);

  const handleTextMouseUp = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      setSelectionDraft(null);
      return;
    }
    const container = textViewportRef.current;
    if (
      container &&
      selection.anchorNode &&
      !container.contains(selection.anchorNode)
    ) {
      return;
    }
    const raw = selection.toString().trim();
    if (raw.length < 3 || raw.length > 2000) {
      setSelectionDraft(null);
      return;
    }
    const fullText = textQuery.data?.text ?? "";
    const idx = fullText ? fullText.indexOf(raw) : -1;
    setSelectionDraft({
      quote: raw,
      ...(idx >= 0 ? { charStart: idx, charEnd: idx + raw.length } : {}),
    });
  }, [textQuery.data?.text]);

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    const blob = blobQuery.data;
    if (!blob) {
      setBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [blobQuery.data]);

  const handleCopyText = useCallback(async () => {
    const text = textQuery.data?.text;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      toast.success("File text copied to clipboard.");
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      toast.error("Failed to copy text.");
    }
  }, [textQuery.data?.text]);

  const handleSaveNotes = () => {
    const trimmed = notesDraft.trim();
    onUpdateDescription?.(doc, trimmed || null);
    setEditingNotes(false);
  };

  const csvRows = useMemo(() => {
    if (category !== "csv" || !textQuery.data?.text) return [];
    const delimiter = doc.filename.toLowerCase().endsWith(".tsv") ? "\t" : ",";
    return parseDelimitedRows(textQuery.data.text, delimiter);
  }, [category, textQuery.data?.text, doc.filename]);

  const pptxSlides = useMemo(() => {
    if (category !== "office" || !textQuery.data?.text) return null;
    return parsePptxSlides(textQuery.data.text);
  }, [category, textQuery.data?.text]);

  const highlightedPreNodes = useMemo(() => {
    const text = textQuery.data?.text;
    if (!text) return null;
    return buildHighlightedNodes(text, annotations, () => setPanelOpen(true));
  }, [textQuery.data?.text, annotations]);

  const hasMetadataRow =
    Boolean(doc.description) ||
    doc.tags.length > 0 ||
    editingNotes ||
    editingTags;
  const hasAiMenuItems = category !== "image";

  return (
    <div
      data-testid="file-preview-stage"
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border-t border-border bg-background md:rounded-2xl md:border"
    >
      {/* Unified Stage Header Bar */}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-sub px-3.5 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
              badge.className,
            )}
          >
            {badge.label}
          </span>

          {breadcrumbs.length > 0 && rootSpace ? (
            <nav
              aria-label="File location"
              className="flex min-w-0 flex-wrap items-center gap-0.5 text-[12px] text-secondary"
            >
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb.id} className="inline-flex items-center gap-0.5">
                  {idx > 0 ? (
                    <ChevronRight
                      className="h-3 w-3 opacity-45"
                      aria-hidden="true"
                    />
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateFolder(
                        rootSpace.id,
                        crumb.id === rootSpace.id ? undefined : crumb.id,
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-0.5 text-[12px] text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    <SpaceIcon
                      icon={crumb.icon}
                      className="h-3 w-3 shrink-0"
                      emojiClassName="text-[11px] leading-none"
                      showFallbackFolder={idx > 0}
                    />
                    <span className="max-w-[140px] truncate">{crumb.name}</span>
                  </button>
                </span>
              ))}
            </nav>
          ) : (
            <span className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All Documents</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {category === "pdf" ? (
            <div
              data-side="right"
              data-open={pdfTab === "text"}
              aria-hidden={pdfTab !== "text"}
              inert={pdfTab !== "text"}
              className="header-slot"
            >
              <div className="header-slot-inner gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={reextractMutation.isPending}
                  onClick={() => reextractMutation.mutate()}
                  title="Re-run PDF text extraction"
                  className="h-7 px-2 text-[11.5px]"
                >
                  <RefreshCw
                    className={cn(
                      "h-3 w-3",
                      reextractMutation.isPending && "animate-spin",
                    )}
                  />
                  <span>
                    {reextractMutation.isPending ? "Extracting…" : "Re-extract"}
                  </span>
                </Button>

                <div
                  data-side="right"
                  data-open={Boolean(textQuery.data?.text)}
                  aria-hidden={!textQuery.data?.text}
                  inert={!textQuery.data?.text}
                  className="header-slot"
                >
                  <div className="header-slot-inner">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => void handleCopyText()}
                      className="h-7 px-2 text-[11.5px]"
                    >
                      {copiedText ? (
                        <Check className="h-3 w-3 text-primary-text" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedText ? "Copied" : "Copy text"}</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ) : textQuery.data?.text ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void handleCopyText()}
              className="h-7 px-2 text-[11.5px]"
            >
              {copiedText ? (
                <Check className="h-3 w-3 text-primary-text" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copiedText ? "Copied" : "Copy text"}</span>
            </Button>
          ) : null}

          {category === "markdown" ? (
            <div
              data-side="right"
              data-open={markdownTab === "edit" || markdownTab === "split"}
              aria-hidden={markdownTab !== "edit" && markdownTab !== "split"}
              inert={markdownTab !== "edit" && markdownTab !== "split"}
              className="header-slot"
            >
              <div className="header-slot-inner">
                <Button
                  type="button"
                  variant={markdownDirty ? "primary" : "default"}
                  data-testid="save-markdown-note-btn"
                  disabled={!markdownDirty || saveMarkdownMutation.isPending}
                  onClick={() => saveMarkdownMutation.mutate(markdownDraft)}
                  className="h-7 px-2.5 text-[11.5px]"
                >
                  <Save className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {saveMarkdownMutation.isPending
                      ? "Saving…"
                      : markdownDirty
                        ? "Save"
                        : "Saved"}
                  </span>
                </Button>
              </div>
            </div>
          ) : null}

          {category === "pdf" ? (
            <SegmentedControl
              value={pdfTab}
              onChange={setPdfTab}
              ariaLabel="PDF display mode"
              options={[
                { value: "pdf", label: "PDF View" },
                { value: "text", label: "Extracted Text" },
              ]}
            />
          ) : null}

          {category === "markdown" ? (
            <SegmentedControl
              value={markdownTab}
              onChange={setMarkdownTab}
              ariaLabel="Markdown display mode"
              options={[
                {
                  value: "rendered",
                  label: "Preview",
                  testId: "markdown-tab-rendered",
                },
                {
                  value: "edit",
                  label: "Edit",
                  testId: "markdown-tab-edit",
                },
                {
                  value: "split",
                  label: "Split",
                  testId: "markdown-tab-split",
                  className: "hidden md:inline-flex",
                },
                {
                  value: "raw",
                  label: "Raw",
                  testId: "markdown-tab-raw",
                },
              ]}
            />
          ) : null}

          {category === "csv" ? (
            <SegmentedControl
              value={csvTab}
              onChange={setCsvTab}
              ariaLabel="CSV display mode"
              options={[
                {
                  value: "table",
                  label: (
                    <>
                      <Table
                        className="h-3 w-3"
                        trigger="parent"
                        aria-hidden="true"
                      />
                      <span>Table</span>
                    </>
                  ),
                },
                { value: "raw", label: "Raw" },
              ]}
            />
          ) : null}

          <button
            type="button"
            data-testid="toggle-active-reading"
            aria-pressed={panelOpen}
            onClick={() => setPanelOpen((prev) => !prev)}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2 text-[11.5px] font-medium transition-colors",
              panelOpen
                ? "bg-primary-soft text-primary-text"
                : "bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground",
            )}
          >
            <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Notes</span>
            {annotationSummary.total > 0 ? (
              <span className="font-mono text-[11px] tabular-nums opacity-75">
                {annotationSummary.total}
              </span>
            ) : null}
          </button>

          <DropdownMenu
            menuId={`file-stage-more-${doc.id}`}
            open={moreMenuOpen}
            onOpenChange={setMoreMenuOpen}
            anchored
            menuClassName="min-w-[196px]"
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="More file actions"
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                title="More actions"
                onClick={(event) => {
                  event.stopPropagation();
                  setMoreMenuOpen((prev) => !prev);
                }}
                className={cn(
                  "h-7 w-7",
                  moreMenuOpen
                    ? "bg-surface-hover text-foreground"
                    : "text-secondary hover:text-foreground",
                )}
              >
                <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            }
          >
            {hasAiMenuItems ? (
              <DropdownMenuItem
                data-testid="copy-study-pack-btn"
                disabled={copyingStudyPack}
                onClick={() => {
                  setMoreMenuOpen(false);
                  void handleQuickCopyStudyPack();
                }}
              >
                <Sparkles
                  className="h-3.5 w-3.5 shrink-0 text-primary-text"
                  aria-hidden="true"
                />
                <span>
                  {copyingStudyPack ? "Copying…" : "Copy Study Pack"}
                </span>
              </DropdownMenuItem>
            ) : null}

            {onOpenAiBridge && hasAiMenuItems ? (
              <DropdownMenuItem
                data-testid="open-ai-bridge-btn"
                onClick={() => {
                  setMoreMenuOpen(false);
                  onOpenAiBridge(doc, "copy");
                }}
              >
                <FileText
                  className="h-3.5 w-3.5 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span>Paste AI Output</span>
              </DropdownMenuItem>
            ) : null}

            {textQuery.data?.text && category === "pdf" && pdfTab === "pdf" ? (
              <DropdownMenuItem
                onClick={() => {
                  setMoreMenuOpen(false);
                  void handleCopyText();
                }}
              >
                <Copy
                  className="h-3.5 w-3.5 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span>Copy extracted text</span>
              </DropdownMenuItem>
            ) : null}

            {hasAiMenuItems ? <DropdownMenuSeparator /> : null}

            {onUpdateDescription ? (
              <DropdownMenuItem
                onClick={() => {
                  setMoreMenuOpen(false);
                  setNotesDraft(doc.description ?? "");
                  setEditingNotes(true);
                }}
              >
                <Pencil
                  className="h-3.5 w-3.5 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span>{doc.description ? "Edit note" : "Add note"}</span>
              </DropdownMenuItem>
            ) : null}

            {onUpdateTags ? (
              <DropdownMenuItem
                onClick={() => {
                  setMoreMenuOpen(false);
                  setTagsDraft(doc.tags);
                  setEditingTags(true);
                }}
              >
                <Hash
                  className="h-3.5 w-3.5 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span>{doc.tags.length > 0 ? "Edit hashtags" : "Add hashtag"}</span>
              </DropdownMenuItem>
            ) : null}

            {blobUrl ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLink
                  href={blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMoreMenuOpen(false)}
                >
                  <ExternalLink
                    className="h-3.5 w-3.5 shrink-0 text-secondary"
                    aria-hidden="true"
                  />
                  <span>Open in new tab</span>
                </DropdownMenuLink>
              </>
            ) : null}
          </DropdownMenu>
        </div>
      </div>

      {/* Optional Metadata Strip — only shown when note or tags exist or are being edited */}
      {hasMetadataRow ? (
        <div className="flex flex-col gap-2 border-b border-border bg-surface-sub/50 px-3.5 py-2">
          {editingNotes ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={notesDraft}
                onChange={(event) => setNotesDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") handleSaveNotes();
                  if (event.key === "Escape") {
                    setNotesDraft(doc.description ?? "");
                    setEditingNotes(false);
                  }
                }}
                placeholder="Add a note for yourself or AI (e.g. rubric criteria, exam year)…"
                maxLength={1000}
                autoFocus
                className="h-7 flex-1 rounded-md border border-border-focus bg-background px-2.5 text-[12px] text-foreground outline-none placeholder:text-muted-foreground"
              />
              <Button
                type="button"
                variant="primary"
                onClick={handleSaveNotes}
                className="h-7 px-2.5 text-[11.5px]"
              >
                Save
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Cancel editing notes"
                onClick={() => {
                  setNotesDraft(doc.description ?? "");
                  setEditingNotes(false);
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : doc.description ? (
            <button
              type="button"
              onClick={() => {
                if (!onUpdateDescription) return;
                setNotesDraft(doc.description ?? "");
                setEditingNotes(true);
              }}
              className="group/note flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-1 py-0.5 text-left text-[12px] text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Pencil
                className="h-3 w-3 shrink-0 opacity-50 group-hover/note:opacity-100"
                aria-hidden="true"
              />
              <span className="truncate">{doc.description}</span>
            </button>
          ) : null}

          {editingTags && onUpdateTags ? (
            <div className="flex flex-wrap items-start gap-2">
              <HashtagEditor
                tags={tagsDraft}
                onChange={setTagsDraft}
                suggestions={workspaceTags.map((t) => t.tag)}
                compact
                className="min-w-[240px] flex-1"
              />
              <div className="flex items-center gap-1 pt-0.5">
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    onUpdateTags(doc, tagsDraft);
                    setEditingTags(false);
                  }}
                  className="h-7 px-2.5 text-[11.5px]"
                >
                  Save
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Cancel editing hashtags"
                  onClick={() => {
                    setTagsDraft(doc.tags);
                    setEditingTags(false);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : doc.tags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <HashtagList tags={doc.tags} size="xs" />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Main Content Body + Active Reading Side Panel */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background lg:flex-row">
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
          {category === "pdf" && pdfTab === "pdf" ? (
            blobQuery.isPending ? (
              <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-muted-foreground">
                Loading PDF…
              </div>
            ) : blobQuery.isError || !blobQuery.data ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                <FileText className="h-8 w-8 text-muted-foreground" />
                <p className="m-0 text-[13px] text-secondary">
                  Could not render PDF inline. You can download it directly.
                </p>
                <a
                  href={doc.downloadUrl}
                  download={doc.filename}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground no-underline hover:bg-surface-hover"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download {doc.filename}</span>
                </a>
              </div>
            ) : (
              <Suspense
                fallback={
                  <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-muted-foreground">
                    Loading interactive PDF viewer…
                  </div>
                }
              >
                <InteractivePdfViewer
                  blob={blobQuery.data}
                  title={doc.title}
                  annotations={annotations}
                  activeAnnotationId={activeAnnotationId}
                  jumpRequest={pdfJumpRequest}
                  onCreateAnnotation={handleCreateAnnotation}
                  onDeleteAnnotation={handleDeleteAnnotation}
                  onSelectAnnotation={handleSelectAnnotation}
                  onCurrentPageChange={handleCurrentPageChange}
                />
              </Suspense>
            )
          ) : category === "image" ? (
            blobQuery.isPending ? (
              <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-muted-foreground">
                Loading image…
              </div>
            ) : blobUrl ? (
              <div className="library-scroll flex flex-1 items-center justify-center overflow-auto bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:18px_18px] p-6">
                <img
                  src={blobUrl}
                  alt={doc.title}
                  style={{
                    transform: `scale(${previewZoom / 100})`,
                    transformOrigin: "center center",
                  }}
                  className="max-h-full max-w-full rounded-lg border border-border shadow-md transition-transform"
                />
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-muted-foreground">
                Could not load image preview.
              </div>
            )
          ) : category === "markdown" &&
            (markdownTab === "edit" || markdownTab === "split") ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
              {/* Compact Markdown Formatting Toolbar — aligned with Notes header (h-10) */}
              <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface-sub/60 px-3.5 text-[11.5px]">
                <div className="flex items-center gap-0.5 overflow-x-auto">
                  {[
                    { label: "H2", prefix: "## ", suffix: "", placeholder: "Heading" },
                    { label: "Bold", prefix: "**", suffix: "**", placeholder: "bold" },
                    { label: "Italic", prefix: "*", suffix: "*", placeholder: "italic" },
                    { label: "Code", prefix: "`", suffix: "`", placeholder: "code" },
                    { label: "Math", prefix: "$", suffix: "$", placeholder: "E = mc^2" },
                    { label: "List", prefix: "- ", suffix: "", placeholder: "item" },
                    { label: "Task", prefix: "- [ ] ", suffix: "", placeholder: "review topic" },
                  ].map((tool) => (
                    <button
                      key={tool.label}
                      type="button"
                      onClick={() =>
                        insertMarkdownSnippet(
                          tool.prefix,
                          tool.suffix,
                          tool.placeholder,
                        )
                      }
                      className="h-7 shrink-0 cursor-pointer rounded-md border-0 bg-transparent px-2 text-[11.5px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      {tool.label}
                    </button>
                  ))}
                </div>
                <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
                  {markdownDirty ? "Unsaved · ⌘S" : "Saved"}
                </span>
              </div>

              <div
                className={cn(
                  "grid min-h-0 flex-1 overflow-hidden",
                  markdownTab === "split"
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1",
                )}
              >
                <textarea
                  ref={markdownTextareaRef}
                  data-testid="markdown-note-editor"
                  value={markdownDraft}
                  onChange={(e) => {
                    setMarkdownDraft(e.target.value);
                    setMarkdownDirty(true);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                      e.preventDefault();
                      if (markdownDirty && !saveMarkdownMutation.isPending) {
                        saveMarkdownMutation.mutate(markdownDraft);
                      }
                    }
                  }}
                  placeholder="Write your Markdown note here (supports headings, checklists, code blocks, and $KaTeX$ math)…"
                  className={cn(
                    "library-scroll h-full w-full resize-none border-0 bg-background p-5 font-mono text-[13px] leading-[1.7] text-foreground outline-none sm:p-7",
                    markdownTab === "split" && "md:border-r md:border-border",
                  )}
                />

                {markdownTab === "split" ? (
                  <div className="library-scroll hidden min-h-0 overflow-y-auto bg-surface/25 p-5 sm:p-7 md:block">
                    <Suspense fallback={null}>
                      <div className="prose-like mx-auto max-w-[760px] text-[14px] leading-[1.75] text-foreground">
                        <RichMarkdown
                          text={markdownDraft || "*Live preview appears here…*"}
                        />
                      </div>
                    </Suspense>
                  </div>
                ) : null}
              </div>
            </div>
          ) : textQuery.isPending ? (
            <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-muted-foreground">
              Loading document…
            </div>
          ) : textQuery.data?.text ? (
            <div
              ref={textViewportRef}
              onMouseUp={handleTextMouseUp}
              className="library-scroll relative min-h-0 flex-1 overflow-y-auto p-5 sm:p-8"
            >
              {selectionDraft ? (
                <div
                  data-testid="selection-highlight-bar"
                  className="sticky top-2 z-20 mx-auto mb-3 flex w-fit max-w-[320px] flex-col gap-2 rounded-xl border border-border-strong bg-surface-elevated/98 p-1.5 shadow-2xl backdrop-blur"
                >
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-1 px-1">
                      {(
                        ["amber", "green", "blue", "pink", "purple"] as const
                      ).map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-label={`Highlight ${ANNOTATION_COLOR_META[c].label}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            selectionDraft.commentMode
                              ? setSelectionDraft((prev) =>
                                  prev ? { ...prev, color: c } : null,
                                )
                              : void handleQuickHighlight(c)
                          }
                          className={cn(
                            "h-4.5 w-4.5 cursor-pointer rounded-full border border-black/15 p-0 transition-transform hover:scale-115",
                            ANNOTATION_COLOR_META[c].dot,
                            selectionDraft.commentMode &&
                              (selectionDraft.color ?? "amber") === c &&
                              "ring-2 ring-foreground/70 ring-offset-1 ring-offset-surface-elevated",
                          )}
                        />
                      ))}
                    </div>
                    <span className="h-4 w-px bg-border" />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        setSelectionDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                commentMode: !prev.commentMode,
                                color: prev.color ?? "amber",
                              }
                            : null,
                        )
                      }
                      className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-[6px] border-0 bg-transparent px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-surface-hover"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-primary-text" />
                      <span>Comment</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Dismiss selection actions"
                      onClick={() => setSelectionDraft(null)}
                      className="inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-[6px] border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {selectionDraft.commentMode ? (
                    <div className="flex flex-col gap-1.5">
                      <textarea
                        autoFocus
                        rows={2}
                        maxLength={4000}
                        value={selectionDraft.noteDraft ?? ""}
                        onChange={(e) =>
                          setSelectionDraft((prev) =>
                            prev ? { ...prev, noteDraft: e.target.value } : null,
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void handleSubmitTextComment();
                          }
                          if (e.key === "Escape") {
                            setSelectionDraft(null);
                          }
                        }}
                        placeholder="Add your note… (Enter to save)"
                        className="w-full resize-none rounded-md border border-border-focus bg-background px-2 py-1 text-[12px] text-foreground outline-none"
                      />
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setSelectionDraft(null)}
                          className="h-6 px-2 text-[11px]"
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          disabled={!selectionDraft.noteDraft?.trim()}
                          onClick={() => void handleSubmitTextComment()}
                          className="h-6 px-2.5 text-[11px]"
                        >
                          Comment
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="mx-auto max-w-[840px]">
                {category === "markdown" && markdownTab === "rendered" ? (
                  <Suspense
                    fallback={
                      <pre className="m-0 whitespace-pre-wrap font-mono text-[13px] leading-[1.65] text-foreground">
                        {textQuery.data.text}
                      </pre>
                    }
                  >
                    <div className="prose-like text-[14px] leading-[1.75] text-foreground">
                      <RichMarkdown text={textQuery.data.text} />
                    </div>
                  </Suspense>
                ) : category === "code" ? (
                  <Suspense
                    fallback={
                      <pre className="m-0 rounded-xl border border-border bg-surface p-4 whitespace-pre-wrap font-mono text-[12.5px] leading-[1.6] text-foreground">
                        {textQuery.data.text}
                      </pre>
                    }
                  >
                    <CodeBlock
                      content={textQuery.data.text}
                      language={getFileExtension(doc.filename).replace(/^\./, "")}
                      filename={doc.filename}
                    />
                  </Suspense>
                ) : category === "csv" &&
                  csvTab === "table" &&
                  csvRows.length > 0 ? (
                  <div className="overflow-x-auto rounded-2xl border border-border bg-surface-sub">
                    <table className="w-full border-collapse text-left text-[12.5px]">
                      <thead>
                        <tr className="border-b border-border bg-surface">
                          {csvRows[0].map((cell, colIdx) => (
                            <th
                              key={colIdx}
                              className="px-3.5 py-2.5 font-semibold text-foreground"
                            >
                              {cell}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {csvRows.slice(1).map((row, rowIdx) => (
                          <tr key={rowIdx} className="hover:bg-surface-hover/40">
                            {row.map((cell, colIdx) => (
                              <td
                                key={colIdx}
                                className="px-3.5 py-2 text-secondary"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : pptxSlides ? (
                  <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-sub">
                    {pptxSlides.map((slide) => (
                      <section
                        key={slide.slideNumber}
                        className="px-5 py-4 sm:px-6 sm:py-5"
                      >
                        <div className="mb-2 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                          Slide {slide.slideNumber}
                        </div>
                        <div className="m-0 font-sans text-[13.5px] leading-[1.7] whitespace-pre-wrap [overflow-wrap:anywhere] text-foreground">
                          {slide.body
                            ? buildHighlightedNodes(
                                slide.body,
                                annotations,
                                () => setPanelOpen(true),
                              )
                            : (
                              <span className="text-muted-foreground italic">
                                Empty slide
                              </span>
                            )}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : category === "markdown" || category === "csv" ? (
                  <pre className="m-0 rounded-2xl border border-border bg-surface-sub p-5 font-mono text-[12.5px] leading-[1.65] whitespace-pre-wrap [overflow-wrap:anywhere] text-foreground">
                    {highlightedPreNodes ?? textQuery.data.text}
                  </pre>
                ) : (
                  <div className="mx-auto max-w-[740px] font-sans text-[14px] leading-[1.75] whitespace-pre-wrap [overflow-wrap:anywhere] text-foreground">
                    {highlightedPreNodes ?? textQuery.data.text}
                  </div>
                )}

                {textQuery.data.truncated ? (
                  <p className="mt-3 text-center text-[12px] text-muted-foreground">
                    Showing first{" "}
                    {textQuery.data.text.length.toLocaleString()} of{" "}
                    {textQuery.data.totalChars.toLocaleString()} characters. AI
                    via MCP can paginate the full file automatically.
                  </p>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface text-secondary">
                {category === "code" ? (
                  <FileCode className="h-6 w-6" />
                ) : (
                  <FileText className="h-6 w-6" />
                )}
              </div>
              <div>
                <p className="m-0 text-[14px] font-medium text-foreground">
                  {doc.filename}
                </p>
                <p className="mt-1 mb-0 text-[12.5px] text-secondary">
                  {formatBytes(doc.sizeBytes)} ·{" "}
                  {category === "pdf"
                    ? "No embedded text layer detected. You can view the PDF or download it."
                    : "Preview unavailable. Download to view locally."}
                </p>
              </div>
              <a
                href={doc.downloadUrl}
                download={doc.filename}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-2 text-xs font-medium text-foreground no-underline transition-colors hover:bg-surface-hover"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download {doc.filename}</span>
              </a>
            </div>
          )}
        </div>

        <div
          aria-hidden={!panelOpen}
          inert={!panelOpen}
          className={cn(
            "flex shrink-0 overflow-hidden transition-[width,max-height,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            panelOpen
              ? "max-h-[460px] w-full opacity-100 lg:max-h-none lg:w-[320px] xl:w-[348px]"
              : "pointer-events-none max-h-0 w-full opacity-0 lg:max-h-none lg:w-0",
          )}
        >
          <ActiveReadingPanel
            document={doc}
            isPdf={category === "pdf"}
            currentPage={currentPdfPage}
            annotations={annotations}
            summary={annotationSummary}
            activeAnnotationId={activeAnnotationId}
            isLoading={annotationsQuery.isPending}
            isSaving={
              createAnnotationMutation.isPending ||
              updateAnnotationMutation.isPending
            }
            draftPrefill={draftPrefill}
            onClearPrefill={() => setDraftPrefill(null)}
            onCreate={handleCreateAnnotation}
            onUpdate={handleUpdateAnnotation}
            onDelete={handleDeleteAnnotation}
            onSelectAnnotation={handleSelectAnnotation}
            onJumpToPage={handleJumpToPage}
            onClose={() => setPanelOpen(false)}
            className={cn(
              "transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              panelOpen ? "translate-x-0" : "lg:translate-x-5",
            )}
          />
        </div>
      </div>
    </div>
  );
}
