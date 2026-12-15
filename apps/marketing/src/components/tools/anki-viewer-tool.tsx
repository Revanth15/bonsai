"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  Layers,
  RotateCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Upload,
  X,
} from "lucide-react";
import {
  convertAnkiToBonsaiDecks,
  exportCardsToCsv,
  parseApkgBuffer,
  sanitizeAnkiHtml,
  type ParsedAnkiCard,
  type ParsedAnkiDeck,
} from "@/lib/anki-parser";
import { createSampleAnkiDeck } from "@/lib/anki-sample";
import { APP_URLS } from "@/lib/constants";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AnkiFlashcardStack } from "./anki-flashcard-stack";

type ViewMode = "cards" | "table";
type ExportScope = "filtered" | "all";

const PAGE_SIZE = 50;

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || APP_URLS.app;

function inferMimeType(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "gif":
      return "image/gif";
    case "webp":
      return "image/webp";
    case "svg":
      return "image/svg+xml";
    case "mp3":
      return "audio/mpeg";
    case "ogg":
      return "audio/ogg";
    case "wav":
      return "audio/wav";
    default:
      return "application/octet-stream";
  }
}

function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const TOOL_FAQ: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: "Are my decks uploaded anywhere?",
    a: "No. Your file opens locally in your browser and never leaves your device unless you click Clone to Bonsai.",
  },
  {
    q: "Which Anki files are supported?",
    a: "Any standard .apkg or .colpkg deck, including basic, reversed, and cloze cards.",
  },
  {
    q: "Will the CSV work in Excel, Google Sheets, and Notion?",
    a: "Yes. Exports open cleanly in Excel, Google Sheets, Notion, and Quizlet — or switch to TSV in export options.",
  },
  {
    q: "How do I study this deck in Bonsai?",
    a: "Click Clone to Bonsai to turn your cards into spaced-repetition flashcards in your workspace with no re-uploading.",
  },
];

export function AnkiViewerTool() {
  const [deck, setDeck] = useState<ParsedAnkiDeck | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Filters & view state
  const [viewMode, setViewMode] = useState<ViewMode>("cards");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDeck, setSelectedDeck] = useState<string>("all");
  const [selectedTag, setSelectedTag] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [expandedCardId, setExpandedCardId] = useState<number | null>(null);

  // Flashcard preview state
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  // Export options
  const [showExportOptions, setShowExportOptions] = useState(false);
  const [delimiter, setDelimiter] = useState<"," | "\t">(",");
  const [stripHtmlExport, setStripHtmlExport] = useState(true);
  const [includeDeckCol, setIncludeDeckCol] = useState(true);
  const [includeTagsCol, setIncludeTagsCol] = useState(true);
  const [includeNoteTypeCol, setIncludeNoteTypeCol] = useState(false);
  const [includeAllFieldsCol, setIncludeAllFieldsCol] = useState(false);
  const [exportScope, setExportScope] = useState<ExportScope>("filtered");
  const [copiedState, setCopiedState] = useState<"idle" | "copied">("idle");
  const [isCloningToBonsai, setIsCloningToBonsai] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);

  // FAQ accordion state (collapsed by default)
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Create and clean up Blob URLs for embedded media
  const mediaUrlMap = useMemo<Record<string, string>>(() => {
    if (!deck) return {};
    const urls: Record<string, string> = {};
    for (const [filename, bytes] of Object.entries(deck.media)) {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], { type: inferMimeType(filename) });
      urls[filename] = URL.createObjectURL(blob);
    }
    return urls;
  }, [deck]);

  useEffect(() => {
    return () => {
      for (const url of Object.values(mediaUrlMap)) {
        URL.revokeObjectURL(url);
      }
    };
  }, [mediaUrlMap]);

  const resetViewState = useCallback(() => {
    setSearchQuery("");
    setSelectedDeck("all");
    setSelectedTag("all");
    setPage(1);
    setExpandedCardId(null);
    setFlashcardIndex(0);
    setIsFlipped(false);
    setError(null);
    setCloneError(null);
    setShowExportOptions(false);
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      setIsLoading(true);
      setError(null);
      try {
        const buffer = await file.arrayBuffer();
        const parsed = await parseApkgBuffer(buffer, { fileName: file.name });
        if (parsed.cards.length === 0) {
          throw new Error(
            "No cards were found inside this file.",
          );
        }
        resetViewState();
        setDeck(parsed);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not read this .apkg file. Check that it's a valid Anki deck.",
        );
      } finally {
        setIsLoading(false);
      }
    },
    [resetViewState],
  );

  const handleLoadSample = useCallback(() => {
    resetViewState();
    setDeck(createSampleAnkiDeck());
  }, [resetViewState]);

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
    event.target.value = "";
  };

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget === event.target) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  // Filtered cards
  const filteredCards = useMemo<ParsedAnkiCard[]>(() => {
    if (!deck) return [];
    const q = searchQuery.trim().toLowerCase();
    return deck.cards.filter((card) => {
      if (selectedDeck !== "all" && card.deckName !== selectedDeck) {
        return false;
      }
      if (selectedTag !== "all" && !card.tags.includes(selectedTag)) {
        return false;
      }
      if (q) {
        const haystack =
          `${card.frontText}\n${card.backText}\n${card.deckName}\n${card.tags.join(" ")}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [deck, searchQuery, selectedDeck, selectedTag]);

  const deckOptions = useMemo(() => {
    if (!deck) return [];
    return [
      { value: "all", label: `All decks (${deck.decks.length})` },
      ...deck.decks.map((d) => ({ value: d, label: d })),
    ];
  }, [deck]);

  const tagOptions = useMemo(() => {
    if (!deck) return [];
    return [
      { value: "all", label: `All tags (${deck.tags.length})` },
      ...deck.tags.map((t) => ({ value: t, label: `#${t}` })),
    ];
  }, [deck]);

  // Reset pagination & flashcard index when filters change
  useEffect(() => {
    setPage(1);
    setFlashcardIndex(0);
    setIsFlipped(false);
  }, [searchQuery, selectedDeck, selectedTag]);

  const totalPages = Math.max(1, Math.ceil(filteredCards.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageCards = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredCards.slice(start, start + PAGE_SIZE);
  }, [filteredCards, safePage]);

  const buildCsvString = useCallback(
    (utf8Bom: boolean) => {
      if (!deck) return "";
      const source = exportScope === "filtered" ? filteredCards : deck.cards;
      return exportCardsToCsv(source, {
        delimiter,
        includeHeader: true,
        stripHtml: stripHtmlExport,
        includeDeck: includeDeckCol,
        includeTags: includeTagsCol,
        includeNoteType: includeNoteTypeCol,
        includeAllFields: includeAllFieldsCol,
        utf8Bom,
      });
    },
    [
      deck,
      exportScope,
      filteredCards,
      delimiter,
      stripHtmlExport,
      includeDeckCol,
      includeTagsCol,
      includeNoteTypeCol,
      includeAllFieldsCol,
    ],
  );

  const handleDownloadCsv = () => {
    if (!deck) return;
    const content = buildCsvString(true);
    const baseName =
      deck.fileName.replace(/\.(apkg|colpkg)$/i, "") || "anki-deck";
    const ext = delimiter === "\t" ? "tsv" : "csv";
    const mime =
      delimiter === "\t"
        ? "text/tab-separated-values;charset=utf-8"
        : "text/csv;charset=utf-8";
    downloadTextFile(content, `${baseName}.${ext}`, mime);
  };

  const handleCopyCsv = async () => {
    if (!deck) return;
    const content = buildCsvString(false);
    try {
      await navigator.clipboard.writeText(content);
      setCopiedState("copied");
      window.setTimeout(() => setCopiedState("idle"), 2000);
    } catch {
      // Clipboard may be blocked in insecure contexts
    }
  };

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedDeck !== "all" ||
    selectedTag !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedDeck("all");
    setSelectedTag("all");
  };

  const cloneCardCount =
    hasActiveFilters && exportScope === "filtered"
      ? filteredCards.length
      : (deck?.cards.length ?? 0);

  const handleCloneToBonsai = async () => {
    if (!deck || isCloningToBonsai) return;
    setIsCloningToBonsai(true);
    setCloneError(null);
    try {
      const targetCards =
        hasActiveFilters && exportScope === "filtered"
          ? filteredCards
          : deck.cards;
      const scopedDeck: ParsedAnkiDeck = {
        ...deck,
        cards: targetCards,
      };
      const converted = convertAnkiToBonsaiDecks(scopedDeck, {
        selectedDeck:
          hasActiveFilters && exportScope === "filtered" ? "all" : selectedDeck,
      });
      if (converted.decks.length === 0) {
        throw new Error(
          "No text cards available to clone (image-only cards aren't supported yet).",
        );
      }
      const decksToStage = converted.decks.slice(0, 10);
      const warnings = [...converted.warnings];
      if (converted.decks.length > 10) {
        warnings.push(
          `Staged the first 10 decks (${decksToStage.reduce((s, d) => s + d.cards.length, 0).toLocaleString()} cards). Drop the .apkg directly in Bonsai to import the rest.`,
        );
      }

      const response = await fetch(`${APP_BASE_URL}/v1/public/deck-imports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "anki-viewer",
          sourceFileName: deck.fileName,
          decks: decksToStage,
          ...(warnings.length > 0 ? { warnings } : {}),
        }),
      });
      if (!response.ok) {
        const errBody = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          errBody?.error?.message ||
            "Could not send this deck to Bonsai. Try uploading the .apkg directly in Bonsai.",
        );
      }
      const staged = (await response.json()) as { token: string };
      window.location.assign(
        `${APP_BASE_URL}/import/deck?token=${encodeURIComponent(staged.token)}`,
      );
    } catch (err) {
      setCloneError(
        err instanceof Error
          ? err.message
          : "Could not send this deck to Bonsai. Try uploading the .apkg directly in app.mybonsai.space.",
      );
      setIsCloningToBonsai(false);
    }
  };

  return (
    <div
      className="space-y-8"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".apkg,.colpkg,application/zip,application/octet-stream"
        onChange={handleFileInputChange}
        className="hidden"
        aria-label="Choose an Anki .apkg file"
      />

      {/* Concise Page Header */}
      <section className="max-w-2xl space-y-2">
        <h1 className="editorial-sans text-[30px] leading-[1.08] tracking-tight text-foreground sm:text-[38px]">
          Anki (<span className="font-mono text-[0.86em] font-semibold">.apkg</span>) Viewer
        </h1>
        <p className="text-[15px] leading-relaxed text-secondary">
          Open any Anki deck in your browser, flip through cards, or export to CSV.
        </p>
      </section>

      {/* Error alert */}
      {error ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-hanko/30 bg-hanko/10 px-4 py-3 text-[13.5px] text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-hanko" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="cursor-pointer rounded-md p-1 text-secondary hover:bg-surface-sub hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Upload Dropzone (Empty State) */}
      {!deck ? (
        <section>
          <div className="rounded-3xl border border-border bg-surface p-4 shadow-xs sm:p-5">
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex min-h-[248px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors ${
                isDragging
                  ? "border-accent bg-accent-soft/70"
                  : "border-border-strong bg-background/60 hover:border-accent/60 hover:bg-background"
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface text-accent shadow-xs">
                {isLoading ? (
                  <RotateCw className="h-5 w-5 animate-spin" />
                ) : (
                  <Upload className="h-5 w-5" />
                )}
              </div>

              <h2 className="mt-4 text-[18px] font-semibold text-foreground">
                {isLoading
                  ? "Opening deck…"
                  : isDragging
                    ? "Drop your deck here"
                    : "Drop your .apkg file here"}
              </h2>
              <p className="mt-1.5 text-[13.5px] text-secondary">
                Supports <span className="font-mono text-[12.5px]">.apkg</span>{" "}
                and <span className="font-mono text-[12.5px]">.colpkg</span> ·
                Private, stays on your device
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <span className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-accent-hover">
                  <FolderOpen className="h-4 w-4" />
                  Choose file
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleLoadSample();
                  }}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-[13.5px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                >
                  <Sparkles className="h-4 w-4 text-accent" />
                  Try sample deck
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* Results View */
        <section className="space-y-5">
          {/* Compact Deck Header Bar */}
          <div className="rounded-3xl border border-border bg-surface p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div className="min-w-0 space-y-1">
                <h2 className="truncate text-[17px] font-semibold text-foreground">
                  {deck.fileName}
                </h2>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-secondary tabular-nums">
                  <span>
                    <strong className="font-semibold text-foreground">
                      {deck.cards.length.toLocaleString()}
                    </strong>{" "}
                    {deck.cards.length === 1 ? "card" : "cards"}
                  </span>
                  {deck.decks.length > 1 ? (
                    <span>
                      <strong className="font-semibold text-foreground">
                        {deck.decks.length}
                      </strong>{" "}
                      decks
                    </span>
                  ) : null}
                  {deck.tags.length > 0 ? (
                    <span>
                      <strong className="font-semibold text-foreground">
                        {deck.tags.length}
                      </strong>{" "}
                      {deck.tags.length === 1 ? "tag" : "tags"}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Open another
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export {delimiter === "\t" ? "TSV" : "CSV"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyCsv()}
                  aria-label={`Copy ${delimiter === "\t" ? "TSV" : "CSV"}`}
                  title={`Copy ${delimiter === "\t" ? "TSV" : "CSV"}`}
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-background text-foreground transition-colors hover:bg-surface-sub"
                >
                  {copiedState === "copied" ? (
                    <Check className="h-4 w-4 text-accent" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowExportOptions((prev) => !prev)}
                  aria-label="Export options"
                  aria-expanded={showExportOptions}
                  title="Export options"
                  className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                    showExportOptions
                      ? "border-accent-border bg-accent-soft text-accent-text"
                      : "border-border-strong bg-background text-foreground hover:bg-surface-sub"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={isCloningToBonsai || cloneCardCount === 0}
                  onClick={() => void handleCloneToBonsai()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-wait disabled:opacity-60"
                >
                  {isCloningToBonsai ? (
                    <RotateCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isCloningToBonsai ? "Cloning…" : "Clone to Bonsai"}
                  </span>
                </button>
              </div>
            </div>

            {cloneError ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hanko/30 bg-hanko/10 px-3.5 py-2 text-[12.5px] text-foreground">
                <span>
                  {cloneError}{" "}
                  <a
                    href={`${APP_BASE_URL}/import/deck?tab=anki`}
                    className="font-semibold text-accent-text underline"
                  >
                    Open Bonsai Importer →
                  </a>
                </span>
                <button
                  type="button"
                  onClick={() => setCloneError(null)}
                  aria-label="Dismiss clone error"
                  className="cursor-pointer rounded p-0.5 text-secondary hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : null}

            {/* Collapsible Export Options Bar (compact single-row, concentric rounded-lg inside rounded-3xl p-4/p-5) */}
            {showExportOptions ? (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-lg border border-border bg-background px-3 py-2">
                <div className="inline-flex items-center rounded-lg border border-border-strong bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => setDelimiter(",")}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
                      delimiter === ","
                        ? "bg-accent text-white"
                        : "text-secondary hover:text-foreground"
                    }`}
                  >
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setDelimiter("\t")}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
                      delimiter === "\t"
                        ? "bg-accent text-white"
                        : "text-secondary hover:text-foreground"
                    }`}
                  >
                    TSV
                  </button>
                </div>

                <div className="inline-flex items-center rounded-lg border border-border-strong bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => setExportScope("filtered")}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-medium tabular-nums transition-colors ${
                      exportScope === "filtered"
                        ? "bg-accent text-white"
                        : "text-secondary hover:text-foreground"
                    }`}
                  >
                    Filtered ({filteredCards.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScope("all")}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-medium tabular-nums transition-colors ${
                      exportScope === "all"
                        ? "bg-accent text-white"
                        : "text-secondary hover:text-foreground"
                    }`}
                  >
                    All ({deck.cards.length})
                  </button>
                </div>

                <span
                  aria-hidden="true"
                  className="hidden h-4 w-px bg-border sm:inline-block"
                />

                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[12.5px] text-foreground">
                  {(
                    [
                      {
                        id: "export-plain-text",
                        label: "Plain text",
                        checked: stripHtmlExport,
                        onChange: setStripHtmlExport,
                      },
                      {
                        id: "export-deck",
                        label: "Deck",
                        checked: includeDeckCol,
                        onChange: setIncludeDeckCol,
                      },
                      {
                        id: "export-tags",
                        label: "Tags",
                        checked: includeTagsCol,
                        onChange: setIncludeTagsCol,
                      },
                      {
                        id: "export-note-type",
                        label: "Note type",
                        checked: includeNoteTypeCol,
                        onChange: setIncludeNoteTypeCol,
                      },
                      {
                        id: "export-extra-fields",
                        label: "Extra fields",
                        checked: includeAllFieldsCol,
                        onChange: setIncludeAllFieldsCol,
                      },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      htmlFor={opt.id}
                      className="inline-flex cursor-pointer items-center gap-1.5 select-none"
                    >
                      <Checkbox
                        id={opt.id}
                        checked={opt.checked}
                        onCheckedChange={opt.onChange}
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Search, Custom Dropdown Filters & View Switcher */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search cards…"
                  className="h-9 w-full rounded-lg border border-border-strong bg-surface pr-3 pl-9 text-[13px] text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>

              {deck.decks.length > 1 ? (
                <Select value={selectedDeck} onValueChange={setSelectedDeck}>
                  <SelectTrigger
                    aria-label="Filter by deck"
                    className={`w-[185px] sm:w-[210px] ${
                      selectedDeck !== "all"
                        ? "border-accent-border bg-accent-soft/50 text-accent-text hover:bg-accent-soft/75"
                        : ""
                    }`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-w-[280px]">
                    {deckOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}

              {deck.tags.length > 0 ? (
                <Select value={selectedTag} onValueChange={setSelectedTag}>
                  <SelectTrigger
                    aria-label="Filter by tag"
                    className={`w-[155px] sm:w-[175px] ${
                      selectedTag !== "all"
                        ? "border-accent-border bg-accent-soft/50 text-accent-text hover:bg-accent-soft/75"
                        : ""
                    }`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-w-[260px]">
                    {tagOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              ) : null}
            </div>

            <div className="inline-flex self-start rounded-xl border border-border-strong bg-surface p-1 lg:self-auto">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
                  viewMode === "cards"
                    ? "bg-accent text-white"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Flashcards
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
                  viewMode === "table"
                    ? "bg-accent text-white"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Table ({filteredCards.length.toLocaleString()})
              </button>
            </div>
          </div>

          {/* Empty Filter State */}
          {filteredCards.length === 0 ? (
            <div className="rounded-3xl border border-border bg-surface px-6 py-14 text-center">
              <p className="text-[15px] font-medium text-foreground">
                No cards match your filters.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-3 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sub"
              >
                Clear filters
              </button>
            </div>
          ) : viewMode === "cards" ? (
            /* app.mybonsai-style Interactive Flashcard Stack */
            <AnkiFlashcardStack
              cards={filteredCards}
              index={Math.min(flashcardIndex, filteredCards.length - 1)}
              flipped={isFlipped}
              mediaUrlMap={mediaUrlMap}
              onToggleFlip={() => setIsFlipped((prev) => !prev)}
              onNavigate={(nextIdx) => {
                setIsFlipped(false);
                setFlashcardIndex(nextIdx);
              }}
            />
          ) : (
            /* Table View */
            <div className="overflow-hidden rounded-3xl border border-border bg-surface">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-border bg-surface-sub/60 text-[11.5px] font-semibold uppercase tracking-wider text-muted">
                      <th className="w-12 px-4 py-3">#</th>
                      <th className="min-w-[240px] px-4 py-3">Front</th>
                      <th className="min-w-[260px] px-4 py-3">Back</th>
                      <th className="min-w-[170px] px-4 py-3">Deck</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {pageCards.map((card, idx) => {
                      const rowNum = (safePage - 1) * PAGE_SIZE + idx + 1;
                      const isExpanded = expandedCardId === card.id;
                      return (
                        <CardTableRow
                          key={card.id}
                          card={card}
                          rowNum={rowNum}
                          isExpanded={isExpanded}
                          mediaUrlMap={mediaUrlMap}
                          onToggle={() =>
                            setExpandedCardId((prev) =>
                              prev === card.id ? null : card.id,
                            )
                          }
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-sub/40 px-4 py-3 text-[12.5px] text-secondary">
                  <span className="tabular-nums">
                    {(safePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safePage * PAGE_SIZE, filteredCards.length)} of{" "}
                    {filteredCards.length.toLocaleString()}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 font-medium text-foreground transition-colors hover:bg-surface-sub disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <span className="px-2 font-mono text-[12px]">
                      {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 font-medium text-foreground transition-colors hover:bg-surface-sub disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      )}

      {/* Collapsible FAQ Accordion */}
      <section className="space-y-3 pt-4">
        <h2 className="editorial-sans text-[20px] tracking-tight text-foreground">
          FAQ
        </h2>
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
          {TOOL_FAQ.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            const panelId = `anki-faq-panel-${idx}`;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() =>
                    setOpenFaqIndex((prev) => (prev === idx ? null : idx))
                  }
                  className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left text-[14.5px] font-medium text-foreground transition-colors hover:bg-surface-sub/50"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${
                      isOpen ? "rotate-180 text-accent-text" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>
                <div
                  id={panelId}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    isOpen
                      ? "grid-rows-[1fr] opacity-100"
                      : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="px-5 pt-0 pb-4 text-[13.5px] leading-relaxed text-secondary">
                      {item.a}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

interface CardTableRowProps {
  card: ParsedAnkiCard;
  rowNum: number;
  isExpanded: boolean;
  mediaUrlMap: Readonly<Record<string, string>>;
  onToggle: () => void;
}

function CardTableRow({
  card,
  rowNum,
  isExpanded,
  mediaUrlMap,
  onToggle,
}: CardTableRowProps) {
  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer align-top transition-colors ${
          isExpanded ? "bg-accent-soft/35" : "hover:bg-surface-sub/45"
        }`}
      >
        <td className="px-4 py-3 font-mono text-[12px] text-muted">{rowNum}</td>
        <td className="px-4 py-3 text-foreground">
          <div
            className="anki-card-content line-clamp-4 leading-relaxed"
            dangerouslySetInnerHTML={{
              __html: sanitizeAnkiHtml(
                card.frontHtml || card.frontText,
                mediaUrlMap,
              ),
            }}
          />
        </td>
        <td className="px-4 py-3 text-secondary">
          <div
            className="anki-card-content line-clamp-4 leading-relaxed"
            dangerouslySetInnerHTML={{
              __html: sanitizeAnkiHtml(
                card.backHtml || card.backText,
                mediaUrlMap,
              ),
            }}
          />
        </td>
        <td className="px-4 py-3">
          <div className="space-y-1.5">
            <div className="truncate text-[12px] font-medium text-foreground">
              {card.deckName}
            </div>
            {card.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {card.tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-border bg-background px-1.5 py-0.5 text-[11px] text-secondary"
                  >
                    #{tag}
                  </span>
                ))}
                {card.tags.length > 3 ? (
                  <span className="text-[11px] text-muted">
                    +{card.tags.length - 3}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </td>
      </tr>

      {isExpanded ? (
        <tr className="bg-background/70">
          <td colSpan={4} className="px-4 py-4">
            <div className="space-y-3 rounded-3xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2 text-[12px] text-muted">
                <span>
                  <strong className="font-medium text-foreground">
                    {card.modelName}
                  </strong>
                  {card.reps > 0 ? ` · ${card.reps} reviews` : ""}
                </span>
                <button
                  type="button"
                  onClick={onToggle}
                  className="cursor-pointer text-[12px] font-medium text-secondary hover:text-foreground"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {card.fields.map((field, fIdx) => (
                  <div
                    key={`${field.name}-${fIdx}`}
                    className="rounded-lg border border-border bg-background p-3"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {field.name}
                    </div>
                    <div
                      className="anki-card-content mt-1.5 text-[13.5px] leading-relaxed text-foreground"
                      dangerouslySetInnerHTML={{
                        __html: sanitizeAnkiHtml(field.html, mediaUrlMap) || "—",
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}
