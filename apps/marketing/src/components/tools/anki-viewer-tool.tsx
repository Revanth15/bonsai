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
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Lock,
  RotateCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Tag,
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

type ViewMode = "table" | "cards";
type ExportScope = "filtered" | "all";

const PAGE_SIZE = 50;

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || APP_URLS.app;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDeckVersion(format: ParsedAnkiDeck["format"]): string {
  switch (format) {
    case "anki21b":
      return "Anki 23.10+";
    case "anki21":
      return "Anki 2.1";
    case "anki2":
      return "Anki 2.0";
    case "sample":
      return "Sample deck";
  }
}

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
    q: "Is my .apkg file uploaded to a server?",
    a: "Never while viewing or exporting CSV/TSV. Your Anki package is unzipped and queried with WebAssembly SQLite directly inside your browser tab. Only if you explicitly click 'Clone to My Bonsai Space' are the converted cards temporarily staged (auto-deleted after 1 hour) so they open straight inside your workspace.",
  },
  {
    q: "Which Anki deck formats are supported?",
    a: "Standard .apkg and .colpkg exports from Anki 2.0 (collection.anki2), Anki 2.1 (collection.anki21), and modern Anki 23.10+/24.x zstd-compressed packages (collection.anki21b), including Basic, Reversed, multi-template, and nested Cloze note types.",
  },
  {
    q: "Will the exported CSV open cleanly in Excel, Google Sheets, and Notion?",
    a: "Yes. Exports use RFC-4180 quoting with a UTF-8 BOM so accents, Japanese/Korean characters, and math symbols render properly in Excel, Google Sheets, Notion, Quizlet, and Bonsai. You can also switch to TSV (tab-separated) in Export Options.",
  },
  {
    q: "How does cloning directly to Bonsai work?",
    a: "Click 'Clone to My Bonsai Space' after inspecting your deck. Bonsai converts your Anki HTML, cloze deletions, and MathJax/LaTeX into clean SM-2 flashcards and opens them directly in your Space picker — no re-uploading required.",
  },
];

export function AnkiViewerTool() {
  const [deck, setDeck] = useState<ParsedAnkiDeck | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Filters & view state
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDeck, setSelectedDeck] = useState<string>("all");
  const [selectedTag, setSelectedTag] = useState<string>("all");
  const [renderHtml, setRenderHtml] = useState(true);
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
            "This archive was opened, but no cards or notes were found inside it.",
          );
        }
        resetViewState();
        setDeck(parsed);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not read this .apkg file. Please check that it is a valid Anki export.",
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

  const activeFlashcard = filteredCards[flashcardIndex] ?? null;

  // Keyboard navigation in flashcard mode
  useEffect(() => {
    if (viewMode !== "cards" || filteredCards.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIsFlipped(false);
        setFlashcardIndex((prev) => (prev + 1) % filteredCards.length);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIsFlipped(false);
        setFlashcardIndex((prev) =>
          prev === 0 ? filteredCards.length - 1 : prev - 1,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewMode, filteredCards.length]);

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
    const baseName = deck.fileName.replace(/\.(apkg|colpkg)$/i, "") || "anki-deck";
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
          hasActiveFilters && exportScope === "filtered"
            ? "all"
            : selectedDeck,
      });
      if (converted.decks.length === 0) {
        throw new Error(
          "No text cards were available to clone (image-only cards cannot be imported yet).",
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
            "Could not prepare this deck for Bonsai. You can still upload the .apkg directly inside Bonsai.",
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

      {/* Page Header */}
      <section className="max-w-3xl space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[12px] font-medium text-secondary">
          <Lock className="h-3.5 w-3.5 text-accent" />
          <span>100% in-browser · Zero signup · Files stay on your device</span>
        </div>
        <h1 className="editorial-sans text-[32px] leading-[1.08] tracking-tight text-foreground sm:text-[42px]">
          Anki (<span className="font-mono text-[0.86em] font-semibold">.apkg</span>) Viewer{" "}
          <span className="editorial-serif font-normal text-accent">&amp;</span> CSV Converter
        </h1>
        <p className="text-[15.5px] leading-relaxed text-secondary">
          Drag and drop any Anki deck to inspect cards, preview cloze deletions,
          search by deck or tag, and export a clean CSV for Excel, Google
          Sheets, Notion, or Bonsai.
        </p>
      </section>

      {/* Error alert */}
      {error ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-hanko/30 bg-hanko/10 px-4 py-3.5 text-[13.5px] text-foreground"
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
        <section className="space-y-6">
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
              className={`flex min-h-[260px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors ${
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
                  ? "Unpacking Anki collection…"
                  : isDragging
                    ? "Drop your .apkg file to inspect"
                    : "Drop an Anki .apkg file here"}
              </h2>
              <p className="mt-1.5 max-w-md text-[13.5px] text-secondary">
                Supports <span className="font-mono text-[12.5px]">.apkg</span>{" "}
                and <span className="font-mono text-[12.5px]">.colpkg</span>{" "}
                exports from Anki 2.0, 2.1, and 2.1.50+ (including zstd decks
                and Cloze cards).
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <span className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-accent-hover">
                  <FolderOpen className="h-4 w-4" />
                  Choose .apkg file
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
                  Try sample Biology deck
                </button>
              </div>
            </div>
          </div>

          {/* 3-pillar trust strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
                <Lock className="h-4 w-4 text-accent" />
                Private by architecture
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-secondary">
                SQLite runs locally in WebAssembly. Your decks, tags, and
                embedded images never touch a server.
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
                <Layers className="h-4 w-4 text-accent" />
                Inspect every card &amp; cloze
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-secondary">
                Search across sub-decks and tags, flip cards interactively, or
                inspect raw note fields before importing.
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
                <FileSpreadsheet className="h-4 w-4 text-accent" />
                Clean CSV &amp; TSV export
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-secondary">
                Strip messy Anki HTML automatically or keep raw markup. UTF-8
                BOM ready for Excel, Sheets, and Notion.
              </p>
            </div>
          </div>
        </section>
      ) : (
        /* Results View */
        <section className="space-y-5">
          {/* Deck Summary + Primary Export Actions */}
          <div className="rounded-3xl border border-border bg-surface p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-[18px] font-semibold text-foreground">
                    {deck.fileName}
                  </h2>
                  <span className="rounded-md border border-border bg-surface-sub px-2 py-0.5 font-mono text-[11px] font-medium text-secondary">
                    {formatDeckVersion(deck.format)}
                  </span>
                  <span className="text-[12px] text-muted">
                    {formatBytes(deck.fileSize)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-secondary">
                  <span>
                    <strong className="font-semibold text-foreground">
                      {deck.cards.length.toLocaleString()}
                    </strong>{" "}
                    {deck.cards.length === 1 ? "card" : "cards"}
                  </span>
                  <span>
                    <strong className="font-semibold text-foreground">
                      {deck.noteCount.toLocaleString()}
                    </strong>{" "}
                    {deck.noteCount === 1 ? "note" : "notes"}
                  </span>
                  <span>
                    <strong className="font-semibold text-foreground">
                      {deck.decks.length}
                    </strong>{" "}
                    {deck.decks.length === 1 ? "deck" : "decks"}
                  </span>
                  <span>
                    <strong className="font-semibold text-foreground">
                      {deck.tags.length}
                    </strong>{" "}
                    {deck.tags.length === 1 ? "tag" : "tags"}
                  </span>
                  {Object.keys(deck.media).length > 0 ? (
                    <span>
                      <strong className="font-semibold text-foreground">
                        {Object.keys(deck.media).length}
                      </strong>{" "}
                      media files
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
                  onClick={() => setShowExportOptions((prev) => !prev)}
                  className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors ${
                    showExportOptions
                      ? "border-accent bg-accent-soft text-accent-text"
                      : "border-border-strong bg-background text-foreground hover:bg-surface-sub"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Export options
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyCsv()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                >
                  {copiedState === "copied" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-accent" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy {delimiter === "\t" ? "TSV" : "CSV"}
                    </>
                  )}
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

            {/* Collapsible Export Options Drawer (concentric rounded-lg inside rounded-3xl p-4/p-5) */}
            {showExportOptions ? (
              <div className="mt-4 rounded-lg border border-border bg-background p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <span className="block text-[11.5px] font-semibold uppercase tracking-wider text-muted">
                      Format
                    </span>
                    <div className="inline-flex rounded-lg border border-border-strong bg-surface p-0.5">
                      <button
                        type="button"
                        onClick={() => setDelimiter(",")}
                        className={`cursor-pointer rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors ${
                          delimiter === ","
                            ? "bg-accent text-white"
                            : "text-secondary hover:text-foreground"
                        }`}
                      >
                        CSV (Comma)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDelimiter("\t")}
                        className={`cursor-pointer rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors ${
                          delimiter === "\t"
                            ? "bg-accent text-white"
                            : "text-secondary hover:text-foreground"
                        }`}
                      >
                        TSV (Tab)
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[11.5px] font-semibold uppercase tracking-wider text-muted">
                      Scope
                    </span>
                    <div className="inline-flex rounded-lg border border-border-strong bg-surface p-0.5">
                      <button
                        type="button"
                        onClick={() => setExportScope("filtered")}
                        className={`cursor-pointer rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors ${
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
                        className={`cursor-pointer rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors ${
                          exportScope === "all"
                            ? "bg-accent text-white"
                            : "text-secondary hover:text-foreground"
                        }`}
                      >
                        All ({deck.cards.length})
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <span className="block text-[11.5px] font-semibold uppercase tracking-wider text-muted">
                      Columns &amp; Formatting
                    </span>
                    <div className="flex flex-wrap gap-x-4 gap-y-2 pt-0.5 text-[13px] text-foreground">
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={stripHtmlExport}
                          onChange={(e) => setStripHtmlExport(e.target.checked)}
                          className="accent-accent"
                        />
                        Strip HTML
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={includeDeckCol}
                          onChange={(e) => setIncludeDeckCol(e.target.checked)}
                          className="accent-accent"
                        />
                        Deck
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={includeTagsCol}
                          onChange={(e) => setIncludeTagsCol(e.target.checked)}
                          className="accent-accent"
                        />
                        Tags
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={includeNoteTypeCol}
                          onChange={(e) => setIncludeNoteTypeCol(e.target.checked)}
                          className="accent-accent"
                        />
                        Note type
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={includeAllFieldsCol}
                          onChange={(e) => setIncludeAllFieldsCol(e.target.checked)}
                          className="accent-accent"
                        />
                        Extra fields
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* Prominent "Clone to My Bonsai Space →" CTA on the Results View */}
          <div className="forest-band overflow-hidden rounded-3xl border border-white/10 p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
              <div className="max-w-xl space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium uppercase tracking-[0.14em] text-[#8fd4b0]">
                  <Sparkles className="h-3.5 w-3.5" />
                  One-Click Clone to Bonsai Space
                </div>
                <h3 className="editorial-sans text-[20px] leading-snug text-[#f3f1eb] sm:text-[23px]">
                  Clone these {cloneCardCount.toLocaleString()}{" "}
                  {cloneCardCount === 1 ? "card" : "cards"} straight into your
                  Bonsai Space.
                </h3>
                <p className="text-[13.5px] leading-relaxed text-[#f3f1eb]/75">
                  Automatically converts your Anki HTML, clozes &amp; MathJax
                  into SM-2 flashcards right beside your lecture PDFs, timed
                  exams, and Claude/ChatGPT MCP — free to start, no re-upload
                  needed.
                </p>
                {cloneError ? (
                  <p className="pt-1 text-[12.5px] text-amber-200">
                    {cloneError}{" "}
                    <a
                      href={`${APP_BASE_URL}/import/deck?tab=anki`}
                      className="font-semibold text-white underline"
                    >
                      Open Bonsai Importer →
                    </a>
                  </p>
                ) : null}
              </div>

              <div className="flex shrink-0 flex-col items-start gap-1.5 md:items-end">
                <button
                  type="button"
                  disabled={isCloningToBonsai || cloneCardCount === 0}
                  onClick={() => void handleCloneToBonsai()}
                  className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#2ea06a] px-5 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-[#38b57a] disabled:cursor-wait disabled:opacity-60"
                >
                  {isCloningToBonsai ? (
                    <>
                      <RotateCw className="h-4 w-4 animate-spin" />
                      <span>Preparing deck for Bonsai…</span>
                    </>
                  ) : (
                    <>
                      <span>Clone to My Bonsai Space</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
                <span className="text-[11.5px] text-[#f3f1eb]/60">
                  Instant transfer · No re-upload · Free plan included
                </span>
              </div>
            </div>
          </div>

          {/* Search, Filters & View Switcher */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search front, back, or tags…"
                  className="h-9 w-full rounded-lg border border-border-strong bg-surface pr-3 pl-9 text-[13.5px] text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>

              {deck.decks.length > 1 ? (
                <select
                  aria-label="Filter by deck"
                  value={selectedDeck}
                  onChange={(e) => setSelectedDeck(e.target.value)}
                  className="h-9 max-w-[220px] cursor-pointer rounded-lg border border-border-strong bg-surface px-2.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
                >
                  <option value="all">All decks ({deck.decks.length})</option>
                  {deck.decks.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : null}

              {deck.tags.length > 0 ? (
                <select
                  aria-label="Filter by tag"
                  value={selectedTag}
                  onChange={(e) => setSelectedTag(e.target.value)}
                  className="h-9 max-w-[180px] cursor-pointer rounded-lg border border-border-strong bg-surface px-2.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
                >
                  <option value="all">All tags ({deck.tags.length})</option>
                  {deck.tags.map((t) => (
                    <option key={t} value={t}>
                      #{t}
                    </option>
                  ))}
                </select>
              ) : null}

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedDeck("all");
                    setSelectedTag("all");
                  }}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-medium text-secondary hover:bg-surface-sub hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {viewMode === "table" ? (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-secondary">
                  <input
                    type="checkbox"
                    checked={renderHtml}
                    onChange={(e) => setRenderHtml(e.target.checked)}
                    className="accent-accent"
                  />
                  Render formatting
                </label>
              ) : null}

              <div className="inline-flex rounded-lg border border-border-strong bg-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors ${
                    viewMode === "table"
                      ? "bg-accent text-white"
                      : "text-secondary hover:text-foreground"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Table ({filteredCards.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("cards")}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors ${
                    viewMode === "cards"
                      ? "bg-accent text-white"
                      : "text-secondary hover:text-foreground"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Flashcards
                </button>
              </div>
            </div>
          </div>

          {/* Empty Filter State */}
          {filteredCards.length === 0 ? (
            <div className="rounded-3xl border border-border bg-surface px-6 py-14 text-center">
              <p className="text-[15px] font-medium text-foreground">
                No cards match your current filters.
              </p>
              <p className="mt-1 text-[13px] text-secondary">
                Try clearing your search query or switching decks.
              </p>
            </div>
          ) : viewMode === "table" ? (
            /* Table Inspector View */
            <div className="overflow-hidden rounded-3xl border border-border bg-surface">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-border bg-surface-sub/60 text-[11.5px] font-semibold uppercase tracking-wider text-muted">
                      <th className="w-12 px-4 py-3">#</th>
                      <th className="min-w-[240px] px-4 py-3">Front</th>
                      <th className="min-w-[260px] px-4 py-3">Back</th>
                      <th className="min-w-[170px] px-4 py-3">Deck &amp; Tags</th>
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
                          renderHtml={renderHtml}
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
                  <span>
                    Showing{" "}
                    <strong className="font-semibold text-foreground">
                      {(safePage - 1) * PAGE_SIZE + 1}–
                      {Math.min(safePage * PAGE_SIZE, filteredCards.length)}
                    </strong>{" "}
                    of {filteredCards.length.toLocaleString()} cards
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
          ) : (
            /* Interactive Flashcard Preview Mode */
            activeFlashcard ? (
              <div className="rounded-3xl border border-border bg-surface p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 text-[12.5px] text-secondary">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-surface-sub px-2 py-0.5 font-medium text-foreground">
                      {activeFlashcard.deckName}
                    </span>
                    <span className="rounded-md border border-border px-2 py-0.5 text-[11.5px]">
                      {activeFlashcard.modelName}
                    </span>
                  </div>
                  <span className="font-mono text-[12px]">
                    Card {flashcardIndex + 1} / {filteredCards.length}
                  </span>
                </div>

                {/* Flip Stage (concentric rounded-lg inside rounded-3xl p-4/p-6) */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setIsFlipped((prev) => !prev)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setIsFlipped((prev) => !prev);
                    }
                  }}
                  className="flex min-h-[280px] cursor-pointer flex-col justify-between rounded-lg border border-border-strong bg-background p-6 transition-colors hover:border-accent/60 sm:p-8"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                        isFlipped
                          ? "bg-accent-soft text-accent-text"
                          : "bg-surface-sub text-secondary"
                      }`}
                    >
                      {isFlipped ? "Back" : "Front"}
                    </span>
                    <span className="text-[11.5px] text-muted">
                      Click or press Space to flip
                    </span>
                  </div>

                  <div
                    className="anki-card-content my-6 text-[17px] leading-relaxed text-foreground sm:text-[19px]"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeAnkiHtml(
                        isFlipped
                          ? activeFlashcard.backHtml || activeFlashcard.backText
                          : activeFlashcard.frontHtml || activeFlashcard.frontText,
                        mediaUrlMap,
                      ),
                    }}
                  />

                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeFlashcard.tags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11.5px] text-secondary"
                      >
                        <Tag className="h-3 w-3 text-muted" />
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIsFlipped(false);
                      setFlashcardIndex((prev) =>
                        prev === 0 ? filteredCards.length - 1 : prev - 1,
                      );
                    }}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsFlipped((prev) => !prev)}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-semibold text-white transition-colors hover:bg-accent-hover"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    {isFlipped ? "Show Front" : "Reveal Back"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsFlipped(false);
                      setFlashcardIndex(
                        (prev) => (prev + 1) % filteredCards.length,
                      );
                    }}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : null
          )}
        </section>
      )}

      {/* Helpful FAQ / SEO Section */}
      <section className="space-y-4 pt-6">
        <h2 className="editorial-sans text-[22px] tracking-tight text-foreground">
          Frequently asked questions
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {TOOL_FAQ.map((item) => (
            <div
              key={item.q}
              className="rounded-2xl border border-border bg-surface p-5"
            >
              <h3 className="text-[15px] font-semibold text-foreground">
                {item.q}
              </h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-secondary">
                {item.a}
              </p>
            </div>
          ))}
        </div>

        {/* Subtle bottom link to vs-anki guide */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-sub/60 px-5 py-4 text-[13.5px]">
          <span className="text-secondary">
            Comparing Anki and Bonsai for your university classes?
          </span>
          <a
            href="/vs-anki"
            className="inline-flex items-center gap-1 font-semibold text-accent-text no-underline hover:underline"
          >
            Read Bonsai vs Anki
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>
    </div>
  );
}

interface CardTableRowProps {
  card: ParsedAnkiCard;
  rowNum: number;
  renderHtml: boolean;
  isExpanded: boolean;
  mediaUrlMap: Readonly<Record<string, string>>;
  onToggle: () => void;
}

function CardTableRow({
  card,
  rowNum,
  renderHtml,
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
          {renderHtml ? (
            <div
              className="anki-card-content line-clamp-4 leading-relaxed"
              dangerouslySetInnerHTML={{
                __html: sanitizeAnkiHtml(card.frontHtml, mediaUrlMap),
              }}
            />
          ) : (
            <p className="line-clamp-4 whitespace-pre-wrap leading-relaxed">
              {card.frontText || "—"}
            </p>
          )}
        </td>
        <td className="px-4 py-3 text-secondary">
          {renderHtml ? (
            <div
              className="anki-card-content line-clamp-4 leading-relaxed"
              dangerouslySetInnerHTML={{
                __html: sanitizeAnkiHtml(card.backHtml, mediaUrlMap),
              }}
            />
          ) : (
            <p className="line-clamp-4 whitespace-pre-wrap leading-relaxed">
              {card.backText || "—"}
            </p>
          )}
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
            <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Note type:{" "}
                    <strong className="text-foreground">{card.modelName}</strong>
                  </span>
                  <span>
                    Note ID: <span className="font-mono">{card.noteId}</span>
                  </span>
                  {card.reps > 0 ? (
                    <span>
                      Reviews: <strong className="text-foreground">{card.reps}</strong>
                      {card.lapses > 0 ? ` (${card.lapses} lapses)` : ""}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={onToggle}
                  className="cursor-pointer text-[12px] font-medium text-secondary hover:text-foreground"
                >
                  Close details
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
