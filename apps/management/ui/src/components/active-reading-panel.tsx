import { memo, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Check,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  DocumentMetadata,
  FileAnnotationColor,
  FileAnnotationKind,
  FileAnnotationRecord,
  FileAnnotationSummary,
} from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type {
  CreateFileAnnotationInput,
  UpdateFileAnnotationInput,
} from "@/lib/api";
import { cn } from "@/lib/utils";

export const ANNOTATION_COLOR_META: Record<
  FileAnnotationColor,
  {
    label: string;
    dot: string;
    border: string;
    mark: string;
    quoteBg: string;
  }
> = {
  amber: {
    label: "Amber",
    dot: "bg-amber-400",
    border: "border-l-amber-400",
    mark: "bg-amber-300/35 text-foreground rounded-xs px-0.5",
    quoteBg: "bg-amber-500/10 border-amber-500/25",
  },
  green: {
    label: "Green",
    dot: "bg-emerald-400",
    border: "border-l-emerald-400",
    mark: "bg-emerald-300/30 text-foreground rounded-xs px-0.5",
    quoteBg: "bg-emerald-500/10 border-emerald-500/25",
  },
  blue: {
    label: "Blue",
    dot: "bg-sky-400",
    border: "border-l-sky-400",
    mark: "bg-sky-300/30 text-foreground rounded-xs px-0.5",
    quoteBg: "bg-sky-500/10 border-sky-500/25",
  },
  pink: {
    label: "Pink",
    dot: "bg-pink-400",
    border: "border-l-pink-400",
    mark: "bg-pink-300/30 text-foreground rounded-xs px-0.5",
    quoteBg: "bg-pink-500/10 border-pink-500/25",
  },
  purple: {
    label: "Purple",
    dot: "bg-violet-400",
    border: "border-l-violet-400",
    mark: "bg-violet-300/30 text-foreground rounded-xs px-0.5",
    quoteBg: "bg-violet-500/10 border-violet-500/25",
  },
};

const COLOR_ORDER: FileAnnotationColor[] = [
  "amber",
  "green",
  "blue",
  "pink",
  "purple",
];

export interface AnnotationDraftPrefill {
  kind: FileAnnotationKind;
  quote?: string;
  charStart?: number;
  charEnd?: number;
  pageNumber?: number;
  color?: FileAnnotationColor;
}

interface ActiveReadingPanelProps {
  document: DocumentMetadata;
  isPdf: boolean;
  currentPage?: number;
  annotations: FileAnnotationRecord[];
  summary: FileAnnotationSummary;
  activeAnnotationId?: string | null;
  isLoading: boolean;
  isSaving: boolean;
  draftPrefill: AnnotationDraftPrefill | null;
  onClearPrefill: () => void;
  onCreate: (input: CreateFileAnnotationInput) => Promise<void>;
  onUpdate: (
    annotationId: string,
    input: UpdateFileAnnotationInput,
  ) => Promise<void>;
  onDelete: (annotationId: string) => Promise<void>;
  onSelectAnnotation?: (annotation: FileAnnotationRecord) => void;
  onJumpToPage?: (pageNumber: number) => void;
  onClose: () => void;
  className?: string;
}

function buildAiStudyPrompt(
  doc: DocumentMetadata,
  summary: FileAnnotationSummary,
): string {
  const parts: string[] = [];
  if (summary.flaggedPages.length > 0) {
    parts.push(`flagged pages (p. ${summary.flaggedPages.join(", ")})`);
  }
  if (summary.highlights > 0) {
    parts.push(
      `${summary.highlights} highlight${summary.highlights === 1 ? "" : "s"}`,
    );
  }
  if (summary.notes > 0) {
    parts.push(
      `${summary.notes} margin note${summary.notes === 1 ? "" : "s"}`,
    );
  }
  const focus = parts.length > 0 ? parts.join(", ") : "annotations";
  return `Read my Active Reading ${focus} in "${doc.title}" (${doc.filename}) and quiz me on those specific concepts.`;
}

export const ActiveReadingPanel = memo(function ActiveReadingPanel({
  document: doc,
  isPdf,
  currentPage,
  annotations,
  summary,
  activeAnnotationId,
  isLoading,
  isSaving,
  draftPrefill,
  onClearPrefill,
  onCreate,
  onUpdate,
  onDelete,
  onSelectAnnotation,
  onJumpToPage,
  onClose,
  className,
}: ActiveReadingPanelProps) {
  const [filterKind, setFilterKind] = useState<"all" | FileAnnotationKind>(
    "all",
  );
  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<FileAnnotationKind>(
    isPdf ? "bookmark" : "note",
  );
  const [pageInput, setPageInput] = useState("");
  const [label, setLabel] = useState("");
  const [quote, setQuote] = useState("");
  const [note, setNote] = useState("");
  const [color, setColor] = useState<FileAnnotationColor>("amber");
  const [charRange, setCharRange] = useState<{
    start?: number;
    end?: number;
  }>({});
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPageInput, setEditPageInput] = useState("");
  const [editLabel, setEditLabel] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editColor, setEditColor] = useState<FileAnnotationColor>("amber");

  useEffect(() => {
    setFilterKind("all");
    setEditingId(null);
    setComposerOpen(false);
    setKind(isPdf ? "bookmark" : "note");
    setPageInput("");
    setLabel("");
    setQuote("");
    setNote("");
    setCharRange({});
  }, [doc.id, isPdf]);

  useEffect(() => {
    if (!draftPrefill) return;
    setComposerOpen(true);
    setKind(draftPrefill.kind);
    if (draftPrefill.quote !== undefined) setQuote(draftPrefill.quote);
    if (draftPrefill.pageNumber !== undefined) {
      setPageInput(String(draftPrefill.pageNumber));
    }
    if (draftPrefill.color) setColor(draftPrefill.color);
    setCharRange({
      start: draftPrefill.charStart,
      end: draftPrefill.charEnd,
    });
  }, [draftPrefill]);

  const filteredAnnotations = useMemo(() => {
    return annotations.filter((ann) => {
      if (filterKind !== "all" && ann.kind !== filterKind) return false;
      return true;
    });
  }, [annotations, filterKind]);

  const resetComposer = () => {
    setPageInput("");
    setLabel("");
    setQuote("");
    setNote("");
    setCharRange({});
    setComposerOpen(false);
    onClearPrefill();
  };

  const handleSubmitCreate = async () => {
    const parsedPage = pageInput.trim() ? Number(pageInput.trim()) : null;
    if (
      parsedPage !== null &&
      (!Number.isInteger(parsedPage) || parsedPage < 1 || parsedPage > 10000)
    ) {
      toast.error("Page number must be a whole number starting at 1.");
      return;
    }

    const trimmedLabel = label.trim() || null;
    const trimmedQuote = quote.trim() || null;
    const trimmedNote = note.trim() || null;

    if (kind === "bookmark" && parsedPage === null && !trimmedLabel && !trimmedNote) {
      toast.error("Add a page number, label, or note for this bookmark.");
      return;
    }
    if (kind === "highlight" && !trimmedQuote) {
      toast.error("Paste or select a passage to highlight.");
      return;
    }
    if (kind === "note" && !trimmedNote) {
      toast.error("Write a margin note before saving.");
      return;
    }

    await onCreate({
      kind,
      pageNumber: parsedPage,
      label: trimmedLabel,
      quote: trimmedQuote,
      note: trimmedNote,
      color,
      charStart: charRange.start ?? null,
      charEnd: charRange.end ?? null,
    });
    resetComposer();
  };

  const startEdit = (ann: FileAnnotationRecord) => {
    setEditingId(ann.id);
    setEditPageInput(ann.pageNumber !== null ? String(ann.pageNumber) : "");
    setEditLabel(ann.label ?? "");
    setEditNote(ann.note ?? "");
    setEditColor(ann.color);
  };

  const handleSaveEdit = async (ann: FileAnnotationRecord) => {
    const parsedPage = editPageInput.trim()
      ? Number(editPageInput.trim())
      : null;
    if (
      parsedPage !== null &&
      (!Number.isInteger(parsedPage) || parsedPage < 1 || parsedPage > 10000)
    ) {
      toast.error("Page number must be a whole number starting at 1.");
      return;
    }
    await onUpdate(ann.id, {
      pageNumber: parsedPage,
      label: editLabel.trim() || null,
      note: editNote.trim() || null,
      color: editColor,
    });
    setEditingId(null);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildAiStudyPrompt(doc, summary));
      setCopiedPrompt(true);
      toast.success("Copied AI study prompt — paste into your MCP client.");
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      toast.error("Could not copy prompt.");
    }
  };

  return (
    <aside
      data-testid="active-reading-panel"
      aria-label="Notes and annotations"
      className={cn(
        "flex h-full min-h-0 w-full shrink-0 flex-col border-t border-border bg-surface-sub lg:w-[320px] lg:border-t-0 lg:border-l xl:w-[348px]",
        className,
      )}
    >
      {/* Panel Header — aligned with PDF viewer bar (h-10) */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-3.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold text-foreground">
            Notes
          </span>
          {summary.total > 0 ? (
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {summary.total}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-0.5">
          {summary.total > 0 ? (
            <button
              type="button"
              onClick={() => void handleCopyPrompt()}
              aria-label="Copy AI study prompt"
              title="Copy AI study prompt for these annotations"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              {copiedPrompt ? (
                <Check className="h-3.5 w-3.5 text-primary-text" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setComposerOpen((prev) => {
                const next = !prev;
                if (next && isPdf && currentPage && !pageInput) {
                  setPageInput(String(currentPage));
                }
                return next;
              });
            }}
            aria-label="Add bookmark or note"
            title="Add bookmark or note"
            aria-pressed={composerOpen}
            className={cn(
              "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 transition-colors",
              composerOpen
                ? "bg-surface-active text-foreground"
                : "bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground",
            )}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Notes panel"
            title="Close"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Composer */}
      {composerOpen ? (
        <div
          data-testid="annotation-composer"
          className="flex flex-col gap-2 border-b border-border bg-background/60 px-3.5 py-3"
        >
          <div className="flex items-center justify-between gap-2">
            <SegmentedControl
              value={kind === "highlight" ? "note" : kind}
              onChange={(next) => setKind(next)}
              ariaLabel="Annotation type"
              className="bg-surface-sub text-[11px]"
              options={[
                { value: "bookmark", label: "Bookmark" },
                { value: "note", label: "Note" },
              ]}
            />

            <div className="flex items-center gap-1" role="radiogroup" aria-label="Annotation color">
              {COLOR_ORDER.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={ANNOTATION_COLOR_META[c].label}
                  aria-checked={color === c}
                  role="radio"
                  className={cn(
                    "h-3.5 w-3.5 cursor-pointer rounded-full border-0 p-0 transition-transform",
                    ANNOTATION_COLOR_META[c].dot,
                    color === c
                      ? "scale-110 ring-2 ring-foreground/60 ring-offset-1 ring-offset-background"
                      : "opacity-65 hover:opacity-100",
                  )}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={10000}
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              placeholder="Page #"
              aria-label="Page or slide number"
              className="h-7 w-20 rounded-md border border-border bg-background px-2 text-[12px] text-foreground outline-none focus:border-border-focus"
            />
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={
                kind === "bookmark"
                  ? "Label (e.g. Kirchhoff's loop rule)…"
                  : "Optional topic…"
              }
              maxLength={160}
              className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-[12px] text-foreground outline-none focus:border-border-focus"
            />
          </div>

          {kind === "highlight" || quote ? (
            <textarea
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              placeholder="Highlighted passage…"
              rows={2}
              maxLength={2000}
              className="w-full resize-none rounded-md border border-border bg-background px-2 py-1.5 text-[12px] text-foreground outline-none focus:border-border-focus"
            />
          ) : null}

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSubmitCreate();
              }
            }}
            placeholder={
              kind === "note"
                ? "Write a note or question…"
                : "Optional note…"
            }
            rows={kind === "note" ? 3 : 2}
            maxLength={4000}
            className="w-full resize-none rounded-md border border-border bg-background px-2 py-1.5 text-[12px] text-foreground outline-none focus:border-border-focus"
          />

          <div className="flex items-center justify-end gap-1.5">
            <Button
              type="button"
              variant="ghost"
              onClick={resetComposer}
              className="h-7 px-2 text-[11.5px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={isSaving}
              onClick={() => void handleSubmitCreate()}
              className="h-7 px-2.5 text-[11.5px]"
            >
              {isSaving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Filter Segmented Bar */}
      {summary.total > 0 ? (
        <div className="border-b border-border px-3.5 py-2">
          <SegmentedControl
            value={filterKind}
            onChange={setFilterKind}
            ariaLabel="Filter notes"
            fullWidth
            className="text-[11px]"
            buttonClassName="px-1.5 py-1"
            options={[
              { value: "all", label: "All" },
              { value: "bookmark", label: "Pages" },
              { value: "highlight", label: "Highlights" },
              { value: "note", label: "Notes" },
            ]}
          />
        </div>
      ) : null}

      {/* Flat Divided Annotation List */}
      <div className="library-scroll min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <p className="m-0 py-8 text-center text-[12px] text-muted-foreground">
            Loading notes…
          </p>
        ) : filteredAnnotations.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <Bookmark className="h-4.5 w-4.5 text-muted-foreground/70" />
            <p className="m-0 text-[12.5px] font-medium text-foreground">
              {summary.total === 0 ? "No notes yet" : "Nothing here"}
            </p>
            <p className="m-0 text-[11.5px] leading-relaxed text-muted-foreground">
              {summary.total === 0
                ? "Select any text to highlight or comment, or bookmark a page."
                : "No annotations match this filter."}
            </p>
            {summary.total === 0 && !composerOpen ? (
              <Button
                type="button"
                variant="default"
                onClick={() => {
                  if (isPdf && currentPage) {
                    setPageInput(String(currentPage));
                  }
                  setComposerOpen(true);
                }}
                className="mt-1.5 h-7 px-2.5 text-[11.5px]"
              >
                <Plus className="h-3 w-3" />
                <span>
                  {isPdf ? `Bookmark p.${currentPage ?? 1}` : "Add a note"}
                </span>
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredAnnotations.map((ann) => {
              const colorMeta =
                ANNOTATION_COLOR_META[ann.color] ?? ANNOTATION_COLOR_META.amber;
              const isEditing = editingId === ann.id;
              const kindLabel =
                ann.kind === "bookmark"
                  ? "Bookmark"
                  : ann.kind === "highlight"
                    ? "Highlight"
                    : "Note";

              return (
                <div
                  key={ann.id}
                  data-testid={`annotation-card-${ann.kind}`}
                  onClick={() => {
                    if (!isEditing) {
                      onSelectAnnotation?.(ann);
                      if (ann.pageNumber !== null && isPdf) {
                        onJumpToPage?.(ann.pageNumber);
                      }
                    }
                  }}
                  className={cn(
                    "group cursor-pointer px-3.5 py-3.5 transition-colors hover:bg-surface-hover/50",
                    activeAnnotationId === ann.id && "bg-primary-soft/30",
                  )}
                >
                  {isEditing ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex flex-col gap-2"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={10000}
                          value={editPageInput}
                          onChange={(e) => setEditPageInput(e.target.value)}
                          placeholder="Page #"
                          className="h-7 w-16 rounded-md border border-border bg-background px-2 text-[11.5px] text-foreground outline-none focus:border-border-focus"
                        />
                        <input
                          type="text"
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          placeholder="Label…"
                          maxLength={160}
                          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-[11.5px] text-foreground outline-none focus:border-border-focus"
                        />
                      </div>
                      <textarea
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        placeholder="Note…"
                        rows={2}
                        maxLength={4000}
                        className="w-full resize-none rounded-md border border-border bg-background px-2 py-1 text-[12px] text-foreground outline-none focus:border-border-focus"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {COLOR_ORDER.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setEditColor(c)}
                              aria-label={ANNOTATION_COLOR_META[c].label}
                              className={cn(
                                "h-3 w-3 cursor-pointer rounded-full border-0 p-0",
                                ANNOTATION_COLOR_META[c].dot,
                                editColor === c
                                  ? "ring-2 ring-foreground/60 ring-offset-1 ring-offset-background"
                                  : "opacity-60 hover:opacity-100",
                              )}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setEditingId(null)}
                            className="h-6 px-2 text-[11px]"
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            disabled={isSaving}
                            onClick={() => void handleSaveEdit(ann)}
                            className="h-6 px-2 text-[11px]"
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "h-2 w-2 shrink-0 rounded-full",
                              colorMeta.dot,
                            )}
                          />
                          <span
                            className={cn(
                              "truncate text-[12px]",
                              ann.label
                                ? "font-medium text-foreground"
                                : "font-medium text-secondary",
                            )}
                          >
                            {ann.label || kindLabel}
                          </span>
                          {ann.pageNumber !== null ? (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-[11px] text-muted-foreground/60"
                              >
                                ·
                              </span>
                              <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                                p.{ann.pageNumber}
                              </span>
                            </>
                          ) : null}
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <button
                            type="button"
                            onClick={() => startEdit(ann)}
                            aria-label="Edit annotation"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDelete(ann.id)}
                            aria-label="Delete annotation"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-destructive-bg hover:text-destructive"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {ann.quote ? (
                        <blockquote
                          className={cn(
                            "mt-2 mb-0 border-l-2 pl-2.5 text-[12.5px] leading-[1.55] text-foreground/90 whitespace-pre-wrap [overflow-wrap:anywhere]",
                            colorMeta.border,
                          )}
                        >
                          “{ann.quote}”
                        </blockquote>
                      ) : null}

                      {ann.note ? (
                        <p
                          className={cn(
                            "mt-2 mb-0 text-[12.5px] leading-[1.55] whitespace-pre-wrap [overflow-wrap:anywhere]",
                            ann.quote ? "text-secondary" : "text-foreground",
                          )}
                        >
                          {ann.note}
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
});
