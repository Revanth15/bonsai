import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { toast } from "sonner";
import type {
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import { SpaceIcon } from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import { documentKeys, fetchDocumentBlob, getDocumentText } from "@/lib/api";
import {
  buildFolderTreeIndex,
  getFileBadge,
  getFileCategory,
  getFileExtension,
} from "@/lib/folder-tree";
import { cn, formatBytes } from "@/lib/utils";

const RichMarkdown = lazy(() =>
  import("@/components/quiz/rich-content").then((m) => ({
    default: m.RichMarkdown,
  })),
);

const CodeBlock = lazy(() =>
  import("@/components/quiz/rich-content").then((m) => ({
    default: m.CodeBlock,
  })),
);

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

interface FilePreviewStageProps {
  document: DocumentMetadata;
  allFolders: FolderRecord[];
  previewZoom: number;
  reloadNonce: number;
  onNavigateFolder: (spaceId: string, folderId?: string) => void;
  onUpdateDescription?: (doc: DocumentMetadata, description: string | null) => void;
}

export function FilePreviewStage({
  document: doc,
  allFolders,
  previewZoom,
  reloadNonce,
  onNavigateFolder,
  onUpdateDescription,
}: FilePreviewStageProps) {
  const category = useMemo(() => getFileCategory(doc), [doc]);
  const badge = useMemo(() => getFileBadge(doc), [doc]);
  const tree = useMemo(() => buildFolderTreeIndex(allFolders), [allFolders]);
  const breadcrumbs = useMemo(
    () => tree.getPath(doc.folderId),
    [tree, doc.folderId],
  );
  const rootSpace = breadcrumbs[0] ?? null;

  const [pdfTab, setPdfTab] = useState<"pdf" | "text">("pdf");
  const [markdownTab, setMarkdownTab] = useState<"rendered" | "raw">(
    "rendered",
  );
  const [csvTab, setCsvTab] = useState<"table" | "raw">("table");
  const [copiedText, setCopiedText] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(doc.description ?? "");

  useEffect(() => {
    setNotesDraft(doc.description ?? "");
    setEditingNotes(false);
    setPdfTab("pdf");
    setMarkdownTab("rendered");
    setCsvTab("table");
  }, [doc.id, doc.description]);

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

  return (
    <div
      data-testid="file-preview-stage"
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background"
    >
      {/* Top Info & AI Context Bar */}
      <div className="flex flex-col gap-2 border-b border-border bg-surface/65 px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold",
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
                        className="h-3 w-3 opacity-50"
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
                      className="inline-flex cursor-pointer items-center gap-1 rounded border-0 bg-transparent px-1.5 py-0.5 text-[12px] text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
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

          <div className="flex flex-wrap items-center gap-1.5">
            {category === "pdf" ? (
              <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => setPdfTab("pdf")}
                  className={cn(
                    "cursor-pointer rounded border-0 px-2 py-0.5 font-medium transition-colors",
                    pdfTab === "pdf"
                      ? "bg-surface-active text-foreground"
                      : "bg-transparent text-secondary hover:text-foreground",
                  )}
                >
                  PDF View
                </button>
                <button
                  type="button"
                  onClick={() => setPdfTab("text")}
                  className={cn(
                    "cursor-pointer rounded border-0 px-2 py-0.5 font-medium transition-colors",
                    pdfTab === "text"
                      ? "bg-surface-active text-foreground"
                      : "bg-transparent text-secondary hover:text-foreground",
                  )}
                >
                  Extracted Text
                </button>
              </div>
            ) : null}

            {category === "markdown" ? (
              <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => setMarkdownTab("rendered")}
                  className={cn(
                    "cursor-pointer rounded border-0 px-2 py-0.5 font-medium transition-colors",
                    markdownTab === "rendered"
                      ? "bg-surface-active text-foreground"
                      : "bg-transparent text-secondary hover:text-foreground",
                  )}
                >
                  Rendered
                </button>
                <button
                  type="button"
                  onClick={() => setMarkdownTab("raw")}
                  className={cn(
                    "cursor-pointer rounded border-0 px-2 py-0.5 font-medium transition-colors",
                    markdownTab === "raw"
                      ? "bg-surface-active text-foreground"
                      : "bg-transparent text-secondary hover:text-foreground",
                  )}
                >
                  Raw
                </button>
              </div>
            ) : null}

            {category === "csv" ? (
              <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => setCsvTab("table")}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded border-0 px-2 py-0.5 font-medium transition-colors",
                    csvTab === "table"
                      ? "bg-surface-active text-foreground"
                      : "bg-transparent text-secondary hover:text-foreground",
                  )}
                >
                  <Table className="h-3 w-3" trigger="parent" aria-hidden="true" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCsvTab("raw")}
                  className={cn(
                    "cursor-pointer rounded border-0 px-2 py-0.5 font-medium transition-colors",
                    csvTab === "raw"
                      ? "bg-surface-active text-foreground"
                      : "bg-transparent text-secondary hover:text-foreground",
                  )}
                >
                  Raw
                </button>
              </div>
            ) : null}

            {textQuery.data?.text ? (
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

            {blobUrl ? (
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open original file in new tab"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface px-2 text-[11.5px] font-medium text-secondary no-underline transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                <span className="hidden md:inline">Open</span>
              </a>
            ) : null}
          </div>
        </div>

        {/* Editable Study Notes / AI Instructions */}
        <div className="flex items-center gap-2 text-[12px]">
          {editingNotes ? (
            <div className="flex flex-1 items-center gap-1.5">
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
                placeholder="Add notes for yourself or AI (e.g. '2024 IB HL Paper 2 rubric — use for grading free-response')…"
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
          ) : (
            <button
              type="button"
              onClick={() => setEditingNotes(true)}
              className="group/note flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-1 py-0.5 text-left text-[12px] text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Pencil
                className="h-3 w-3 shrink-0 opacity-60 group-hover/note:opacity-100"
                aria-hidden="true"
              />
              <span className="truncate">
                {doc.description ||
                  "Add notes (e.g. rubric criteria, exam year)…"}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Body */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
        {category === "pdf" && pdfTab === "pdf" ? (
          blobQuery.isPending ? (
            <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-muted-foreground">
              Loading PDF…
            </div>
          ) : blobQuery.isError || !blobUrl ? (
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
            <iframe
              src={blobUrl}
              title={doc.title}
              className="h-full w-full flex-1 border-0 bg-white"
            />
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
        ) : textQuery.isPending ? (
          <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-muted-foreground">
            Loading document…
          </div>
        ) : textQuery.data?.text ? (
          <div className="library-scroll min-h-0 flex-1 overflow-y-auto p-5 sm:p-8">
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
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full border-collapse text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-border bg-surface">
                        {csvRows[0].map((cell, colIdx) => (
                          <th
                            key={colIdx}
                            className="px-3 py-2 font-semibold text-foreground"
                          >
                            {cell}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {csvRows.slice(1).map((row, rowIdx) => (
                        <tr key={rowIdx} className="hover:bg-surface/50">
                          {row.map((cell, colIdx) => (
                            <td
                              key={colIdx}
                              className="px-3 py-1.5 text-secondary"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <pre
                  className={cn(
                    "m-0 rounded-xl border border-border bg-surface p-4 whitespace-pre-wrap [overflow-wrap:anywhere] text-foreground",
                    category === "markdown" || category === "csv"
                      ? "font-mono text-[12.5px] leading-[1.6]"
                      : "font-sans text-[13.5px] leading-[1.7]",
                  )}
                >
                  {textQuery.data.text}
                </pre>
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
    </div>
  );
}
