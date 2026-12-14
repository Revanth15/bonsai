import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  FileSpreadsheet,
  Loader2,
  Upload,
} from "lucide-react";
import { X } from "kubai-icons-react/line";
import type {
  DeckDocumentV1,
  FolderRecord,
  StagedDeckImportRecord,
} from "../../../../../packages/contracts/src/index";
import {
  convertAnkiToBonsaiDecks,
  convertDelimitedToBonsaiDecks,
  parseApkgBuffer,
  parseDelimitedFlashcards,
  type ColumnMapping,
  type DeckConversionResult,
  type ParsedAnkiDeck,
} from "../../../../../packages/flashcard-import/src/index";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getStagedDeckImport } from "@/lib/api";

export type FlashcardImportTab = "anki" | "quizlet" | "csv";

export interface ImportFlashcardsConfirmPayload {
  decks: DeckDocumentV1[];
  targetFolderId: string | null;
}

interface ImportFlashcardsDialogProps {
  open: boolean;
  initialTab?: FlashcardImportTab;
  initialFile?: File | null;
  stagedToken?: string | null;
  spaces: FolderRecord[];
  defaultFolderId?: string | null;
  defaultFolderLabel?: string | null;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (payload: ImportFlashcardsConfirmPayload) => void;
}

type TermDelimiterChoice = "auto" | "\t" | "," | "custom";
type RowDelimiterChoice = "auto" | "\n" | ";" | "\n\n" | "custom";

export function ImportFlashcardsDialog({
  open,
  initialTab = "anki",
  initialFile = null,
  stagedToken = null,
  spaces,
  defaultFolderId = null,
  defaultFolderLabel = null,
  isPending,
  onCancel,
  onConfirm,
}: ImportFlashcardsDialogProps) {
  const [activeTab, setActiveTab] = useState<FlashcardImportTab>(initialTab);
  const [useStagedMode, setUseStagedMode] = useState<boolean>(
    Boolean(stagedToken),
  );

  // Staged clone state (from marketing site Anki viewer)
  const [stagedLoading, setStagedLoading] = useState(false);
  const [stagedError, setStagedError] = useState<string | null>(null);
  const [stagedRecord, setStagedRecord] =
    useState<StagedDeckImportRecord | null>(null);
  const [stagedTitleOverride, setStagedTitleOverride] = useState("");

  // Anki (.apkg) state
  const [ankiDeck, setAnkiDeck] = useState<ParsedAnkiDeck | null>(null);
  const [ankiLoading, setAnkiLoading] = useState(false);
  const [ankiError, setAnkiError] = useState<string | null>(null);
  const [ankiDragging, setAnkiDragging] = useState(false);
  const [ankiTitle, setAnkiTitle] = useState("");
  const [ankiSelectedSubdeck, setAnkiSelectedSubdeck] = useState("all");
  const [ankiSplitBySubdeck, setAnkiSplitBySubdeck] = useState(false);
  const [ankiDeduplicate, setAnkiDeduplicate] = useState(false);
  const [ankiSkipOcclusion, setAnkiSkipOcclusion] = useState(false);

  // Quizlet paste state
  const [quizletText, setQuizletText] = useState("");
  const [quizletTitle, setQuizletTitle] = useState("Quizlet Flashcards");
  const [showQuizletOptions, setShowQuizletOptions] = useState(false);
  const [termDelimChoice, setTermDelimChoice] =
    useState<TermDelimiterChoice>("auto");
  const [customTermDelim, setCustomTermDelim] = useState(" - ");
  const [rowDelimChoice, setRowDelimChoice] =
    useState<RowDelimiterChoice>("auto");
  const [customRowDelim, setCustomRowDelim] = useState(";;;");
  const [quizletHasHeader, setQuizletHasHeader] = useState<boolean | undefined>(
    undefined,
  );
  const [quizletDeduplicate, setQuizletDeduplicate] = useState(false);
  const [quizletConvertHtml, setQuizletConvertHtml] = useState(true);

  // CSV / TSV / Anki .txt file state
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [csvRawText, setCsvRawText] = useState("");
  const [csvTitle, setCsvTitle] = useState("");
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvDragging, setCsvDragging] = useState(false);
  const [csvHasHeader, setCsvHasHeader] = useState<boolean | undefined>(
    undefined,
  );
  const [csvMappingOverride, setCsvMappingOverride] =
    useState<ColumnMapping | null>(null);
  const [csvDeduplicate, setCsvDeduplicate] = useState(false);
  const [csvConvertHtml, setCsvConvertHtml] = useState<boolean | undefined>(
    undefined,
  );

  // Destination: current Space/folder if inside one, otherwise Library root ("root")
  const [selectedFolderValue, setSelectedFolderValue] = useState<string>(
    defaultFolderId ?? "root",
  );

  const ankiInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const loadAnkiFile = useCallback(async (file: File) => {
    setAnkiLoading(true);
    setAnkiError(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseApkgBuffer(buffer, { fileName: file.name });
      if (parsed.cards.length === 0) {
        throw new Error("No cards found in this archive.");
      }
      setAnkiDeck(parsed);
      setAnkiSelectedSubdeck("all");
      setAnkiSplitBySubdeck(false);
      const inferredTitle =
        parsed.decks.length === 1 && parsed.decks[0] !== "Default"
          ? parsed.decks[0].replace(/::/g, " — ")
          : file.name.replace(/\.(apkg|colpkg)$/i, "") || "Imported Deck";
      setAnkiTitle(inferredTitle);
    } catch (err) {
      setAnkiDeck(null);
      setAnkiError(
        err instanceof Error ? err.message : "Could not read this .apkg file.",
      );
    } finally {
      setAnkiLoading(false);
    }
  }, []);

  const loadCsvFile = useCallback(async (file: File) => {
    setCsvError(null);
    try {
      const text = await file.text();
      if (!text.trim()) {
        throw new Error("File is empty.");
      }
      setCsvFileName(file.name);
      setCsvRawText(text);
      setCsvHasHeader(undefined);
      setCsvMappingOverride(null);
      setCsvConvertHtml(undefined);
      const inferredTitle =
        file.name.replace(/\.(csv|tsv|txt)$/i, "") || "Imported Deck";
      setCsvTitle(inferredTitle);
    } catch (err) {
      setCsvError(
        err instanceof Error ? err.message : "Could not read this file.",
      );
    }
  }, []);

  useEffect(() => {
    if (!open || !initialFile) return;
    setUseStagedMode(false);
    const lower = initialFile.name.toLowerCase();
    if (lower.endsWith(".apkg") || lower.endsWith(".colpkg")) {
      setActiveTab("anki");
      void loadAnkiFile(initialFile);
    } else if (
      lower.endsWith(".csv") ||
      lower.endsWith(".tsv") ||
      lower.endsWith(".txt")
    ) {
      setActiveTab("csv");
      void loadCsvFile(initialFile);
    }
  }, [open, initialFile, loadAnkiFile, loadCsvFile]);

  useEffect(() => {
    if (!open || !stagedToken) return;
    setUseStagedMode(true);
    setStagedLoading(true);
    setStagedError(null);
    const controller = new AbortController();
    void getStagedDeckImport(stagedToken, controller.signal)
      .then((record) => {
        setStagedRecord(record);
        const firstTitle =
          record.decks[0]?.title ||
          record.sourceFileName?.replace(/\.(apkg|colpkg)$/i, "") ||
          "Imported Deck";
        setStagedTitleOverride(firstTitle);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setStagedError(
          err instanceof Error
            ? err.message
            : "This link has expired. Upload your .apkg file instead.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setStagedLoading(false);
      });
    return () => controller.abort();
  }, [open, stagedToken]);

  const quizletParsed = useMemo(() => {
    if (!quizletText.trim()) return null;
    const termDelimiter =
      termDelimChoice === "auto"
        ? undefined
        : termDelimChoice === "custom"
          ? customTermDelim || "\t"
          : termDelimChoice;
    const rowDelimiter =
      rowDelimChoice === "auto"
        ? undefined
        : rowDelimChoice === "custom"
          ? customRowDelim || "\n"
          : rowDelimChoice;
    return parseDelimitedFlashcards(quizletText, {
      mode: "quizlet",
      termDelimiter,
      rowDelimiter,
      hasHeader: quizletHasHeader,
    });
  }, [
    quizletText,
    termDelimChoice,
    customTermDelim,
    rowDelimChoice,
    customRowDelim,
    quizletHasHeader,
  ]);

  const csvParsed = useMemo(() => {
    if (!csvRawText.trim()) return null;
    return parseDelimitedFlashcards(csvRawText, {
      mode: "csv",
      fileName: csvFileName ?? undefined,
      hasHeader: csvHasHeader,
    });
  }, [csvRawText, csvFileName, csvHasHeader]);

  const effectiveCsvMapping: ColumnMapping | null = useMemo(() => {
    if (!csvParsed) return null;
    return csvMappingOverride ?? csvParsed.suggestedMapping;
  }, [csvParsed, csvMappingOverride]);

  const conversion: DeckConversionResult | null = useMemo(() => {
    if (useStagedMode && stagedRecord) {
      const decks = stagedRecord.decks.map((d, idx) =>
        stagedRecord.decks.length === 1 && idx === 0 && stagedTitleOverride.trim()
          ? { ...d, title: stagedTitleOverride.trim().slice(0, 200) }
          : d,
      );
      const totalCards = decks.reduce((sum, d) => sum + d.cards.length, 0);
      return {
        decks,
        stats: {
          totalInputCards: totalCards,
          importedCards: totalCards,
          skippedEmpty: 0,
          skippedImageOcclusion: 0,
          skippedDuplicates: 0,
          cardsWithMedia: 0,
          truncatedFields: 0,
          truncatedTags: 0,
          splitIntoDecks: decks.length,
        },
        warnings: stagedRecord.warnings ?? [],
      };
    }

    if (activeTab === "anki" && ankiDeck) {
      return convertAnkiToBonsaiDecks(ankiDeck, {
        title: ankiTitle.trim() || undefined,
        selectedDeck: ankiSelectedSubdeck,
        splitBySubdeck: ankiSplitBySubdeck,
        deduplicate: ankiDeduplicate,
        skipImageOcclusion: ankiSkipOcclusion,
      });
    }

    if (activeTab === "quizlet" && quizletParsed) {
      return convertDelimitedToBonsaiDecks(quizletParsed, {
        title: quizletTitle.trim() || "Quizlet Flashcards",
        convertHtml: quizletConvertHtml,
        deduplicate: quizletDeduplicate,
      });
    }

    if (activeTab === "csv" && csvParsed && effectiveCsvMapping) {
      return convertDelimitedToBonsaiDecks(csvParsed, {
        title: csvTitle.trim() || "Imported Flashcards",
        mapping: effectiveCsvMapping,
        convertHtml: csvConvertHtml ?? csvParsed.containsHtml,
        deduplicate: csvDeduplicate,
      });
    }

    return null;
  }, [
    useStagedMode,
    stagedRecord,
    stagedTitleOverride,
    activeTab,
    ankiDeck,
    ankiTitle,
    ankiSelectedSubdeck,
    ankiSplitBySubdeck,
    ankiDeduplicate,
    ankiSkipOcclusion,
    quizletParsed,
    quizletTitle,
    quizletConvertHtml,
    quizletDeduplicate,
    csvParsed,
    csvTitle,
    effectiveCsvMapping,
    csvConvertHtml,
    csvDeduplicate,
  ]);

  const hasImageOcclusion = useMemo(
    () => Boolean(ankiDeck?.cards.some((c) => c.isImageOcclusion)),
    [ankiDeck],
  );

  const previewCards = useMemo(() => {
    if (!conversion || conversion.decks.length === 0) return [];
    return conversion.decks.flatMap((d) => d.cards).slice(0, 4);
  }, [conversion]);

  const destinationOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: "root", label: "Library root" },
      ...spaces.map((s) => ({ value: s.id, label: s.name })),
    ];
    if (
      defaultFolderId &&
      !spaces.some((s) => s.id === defaultFolderId) &&
      defaultFolderLabel
    ) {
      opts.splice(1, 0, {
        value: defaultFolderId,
        label: defaultFolderLabel,
      });
    }
    return opts;
  }, [spaces, defaultFolderId, defaultFolderLabel]);

  const effectiveDestination = useMemo(() => {
    if (destinationOptions.some((opt) => opt.value === selectedFolderValue)) {
      return selectedFolderValue;
    }
    return "root";
  }, [destinationOptions, selectedFolderValue]);

  const canSubmit =
    !isPending &&
    !ankiLoading &&
    !stagedLoading &&
    Boolean(
      conversion &&
        conversion.decks.length > 0 &&
        conversion.stats.importedCards > 0,
    );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !conversion) return;
    onConfirm({
      decks: conversion.decks,
      targetFolderId:
        effectiveDestination === "root" ? null : effectiveDestination,
    });
  };

  const handleAnkiFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void loadAnkiFile(file);
    e.target.value = "";
  };

  const handleAnkiDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setAnkiDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void loadAnkiFile(file);
  };

  const handleCsvFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void loadCsvFile(file);
    e.target.value = "";
  };

  const handleCsvDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setCsvDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void loadCsvFile(file);
  };

  const columnOptions = useMemo(() => {
    if (!csvParsed) return [];
    return csvParsed.headers.map((h, idx) => ({
      value: String(idx),
      label: h,
    }));
  }, [csvParsed]);

  const optionalColumnOptions = useMemo(
    () => [{ value: "none", label: "None" }, ...columnOptions],
    [columnOptions],
  );

  const updateCsvMapping = (field: keyof ColumnMapping, rawValue: string) => {
    if (!effectiveCsvMapping) return;
    const next: ColumnMapping = { ...effectiveCsvMapping };
    if (field === "front" || field === "back") {
      next[field] = Number.parseInt(rawValue, 10) || 0;
    } else {
      next[field] = rawValue === "none" ? null : Number.parseInt(rawValue, 10);
    }
    setCsvMappingOverride(next);
  };

  return (
    <Dialog
      id="import-flashcards-dialog"
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isPending) onCancel();
      }}
      className="max-w-[540px]! overflow-hidden p-0!"
    >
      <form
        onSubmit={handleSubmit}
        data-testid="import-flashcards-dialog"
        className="flex flex-col"
      >
        {/* Minimal Header (matches CloneToSpaceDialog) */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="m-0 text-[15px] font-semibold text-foreground">
            {useStagedMode ? "Clone deck" : "Import flashcards"}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close import dialog"
            disabled={isPending}
            onClick={onCancel}
          >
            <X className="h-4 w-4" trigger="parent" aria-hidden="true" />
          </Button>
        </div>

        {/* Body */}
        <div className="flex flex-col gap-3.5 px-5 py-4">
          {/* Source Tabs */}
          {!useStagedMode ? (
            <div
              role="tablist"
              aria-label="Import source"
              className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "anki"}
                data-testid="import-tab-anki"
                onClick={() => setActiveTab("anki")}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  activeTab === "anki"
                    ? "bg-surface-elevated text-foreground shadow-xs"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                Anki (.apkg)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "quizlet"}
                data-testid="import-tab-quizlet"
                onClick={() => setActiveTab("quizlet")}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  activeTab === "quizlet"
                    ? "bg-surface-elevated text-foreground shadow-xs"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                Quizlet
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "csv"}
                data-testid="import-tab-csv"
                onClick={() => setActiveTab("csv")}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  activeTab === "csv"
                    ? "bg-surface-elevated text-foreground shadow-xs"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                CSV / TSV
              </button>
            </div>
          ) : null}

          {/* STAGED CLONE VIEW */}
          {useStagedMode ? (
            stagedLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-secondary">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading deck…</span>
              </div>
            ) : stagedError ? (
              <div className="space-y-3 rounded-lg border border-border bg-surface p-3.5 text-[12.5px]">
                <div className="flex items-start gap-2 text-foreground">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <span>{stagedError}</span>
                </div>
                <Button
                  type="button"
                  onClick={() => {
                    setUseStagedMode(false);
                    setActiveTab("anki");
                  }}
                >
                  Upload file instead
                </Button>
              </div>
            ) : stagedRecord ? (
              <div className="space-y-3">
                {stagedRecord.decks.length === 1 ? (
                  <label className="block text-[12px] font-medium text-secondary">
                    Title
                    <Input
                      value={stagedTitleOverride}
                      onChange={(e) => setStagedTitleOverride(e.target.value)}
                      maxLength={200}
                      required
                      className="mt-1"
                    />
                  </label>
                ) : (
                  <div className="text-[12.5px] text-secondary">
                    {stagedRecord.decks.length} decks ·{" "}
                    {stagedRecord.decks
                      .reduce((sum, d) => sum + d.cards.length, 0)
                      .toLocaleString()}{" "}
                    cards
                  </div>
                )}
              </div>
            ) : null
          ) : null}

          {/* ANKI (.apkg) TAB */}
          {!useStagedMode && activeTab === "anki" ? (
            <div className="space-y-3">
              <input
                ref={ankiInputRef}
                type="file"
                accept=".apkg,.colpkg,application/zip,application/octet-stream"
                onChange={handleAnkiFileInput}
                className="hidden"
                data-testid="anki-file-input"
              />

              {!ankiDeck ? (
                <div
                  role="button"
                  tabIndex={0}
                  data-testid="anki-dropzone"
                  onClick={() => ankiInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      ankiInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setAnkiDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.currentTarget === e.target) setAnkiDragging(false);
                  }}
                  onDrop={handleAnkiDrop}
                  className={`flex min-h-[132px] cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
                    ankiDragging
                      ? "border-primary bg-primary-soft/50"
                      : "border-border-strong bg-surface hover:border-primary/60"
                  }`}
                >
                  {ankiLoading ? (
                    <div className="flex items-center gap-2 text-[13px] text-secondary">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Reading archive…</span>
                    </div>
                  ) : (
                    <>
                      <Upload className="h-4 w-4 text-secondary" />
                      <p className="mt-2 mb-0.5 text-[13px] font-medium text-foreground">
                        Drop Anki file or click to browse
                      </p>
                      <p className="m-0 text-[11.5px] text-muted-foreground">
                        .apkg or .colpkg
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-[12.5px]">
                    <span className="truncate font-medium text-foreground">
                      {ankiDeck.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => ankiInputRef.current?.click()}
                      className="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-primary-text hover:underline"
                    >
                      Change
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="block text-[12px] font-medium text-secondary">
                      Title
                      <Input
                        data-testid="anki-deck-title-input"
                        value={ankiTitle}
                        onChange={(e) => setAnkiTitle(e.target.value)}
                        maxLength={200}
                        className="mt-1"
                      />
                    </label>

                    {ankiDeck.decks.length > 1 ? (
                      <div className="block text-[12px] font-medium text-secondary">
                        <span>Subdeck</span>
                        <Select
                          value={ankiSelectedSubdeck}
                          onValueChange={setAnkiSelectedSubdeck}
                          options={[
                            {
                              value: "all",
                              label: `All (${ankiDeck.decks.length})`,
                            },
                            ...ankiDeck.decks.map((d) => ({
                              value: d,
                              label: d.replace(/::/g, " / "),
                            })),
                          ]}
                          ariaLabel="Subdeck"
                          className="mt-1"
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-secondary">
                    {ankiDeck.decks.length > 1 && ankiSelectedSubdeck === "all" ? (
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={ankiSplitBySubdeck}
                          onChange={(e) =>
                            setAnkiSplitBySubdeck(e.target.checked)
                          }
                          className="accent-[var(--primary)]"
                        />
                        <span>Split by subdeck</span>
                      </label>
                    ) : null}
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={ankiDeduplicate}
                        onChange={(e) => setAnkiDeduplicate(e.target.checked)}
                        className="accent-[var(--primary)]"
                      />
                      <span>Remove duplicates</span>
                    </label>
                    {hasImageOcclusion ? (
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={ankiSkipOcclusion}
                          onChange={(e) =>
                            setAnkiSkipOcclusion(e.target.checked)
                          }
                          className="accent-[var(--primary)]"
                        />
                        <span>Skip Image Occlusion</span>
                      </label>
                    ) : null}
                  </div>
                </div>
              )}

              {ankiError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-[12px] text-foreground"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                  <span>{ankiError}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* QUIZLET TAB */}
          {!useStagedMode && activeTab === "quizlet" ? (
            <div className="space-y-3">
              <label className="block text-[12px] font-medium text-secondary">
                Title
                <Input
                  data-testid="quizlet-deck-title-input"
                  value={quizletTitle}
                  onChange={(e) => setQuizletTitle(e.target.value)}
                  maxLength={200}
                  className="mt-1"
                />
              </label>

              <label className="block text-[12px] font-medium text-secondary">
                Paste from Quizlet
                <textarea
                  data-testid="quizlet-paste-textarea"
                  value={quizletText}
                  onChange={(e) => setQuizletText(e.target.value)}
                  rows={5}
                  placeholder={"Term\tDefinition\nMitosis\tCell division producing two identical cells"}
                  className="mt-1 w-full resize-y rounded-lg border border-border-strong bg-surface p-2.5 font-mono text-[12px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-border-focus focus:outline-none"
                />
              </label>

              <div className="flex items-center justify-between text-[12px]">
                <div className="flex items-center gap-3 text-secondary">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={
                        quizletHasHeader ?? quizletParsed?.hasHeader ?? false
                      }
                      onChange={(e) => setQuizletHasHeader(e.target.checked)}
                      className="accent-[var(--primary)]"
                    />
                    <span>Header row</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={quizletDeduplicate}
                      onChange={(e) => setQuizletDeduplicate(e.target.checked)}
                      className="accent-[var(--primary)]"
                    />
                    <span>Remove duplicates</span>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuizletOptions((v) => !v)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-secondary hover:text-foreground"
                >
                  {showQuizletOptions ? "Hide separators" : "Separators"}
                </button>
              </div>

              {showQuizletOptions ? (
                <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-border bg-surface p-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="block text-[11.5px] text-secondary">
                      Between term &amp; definition
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ["auto", "Auto"],
                          ["\t", "Tab"],
                          [",", "Comma"],
                          ["custom", "Custom"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setTermDelimChoice(val)}
                          className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11.5px] transition-colors ${
                            termDelimChoice === val
                              ? "border-primary bg-primary-soft text-primary-text"
                              : "border-border bg-surface-elevated text-secondary hover:text-foreground"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {termDelimChoice === "custom" ? (
                      <Input
                        value={customTermDelim}
                        onChange={(e) => setCustomTermDelim(e.target.value)}
                        placeholder="e.g.  - "
                        className="mt-1 h-7 text-xs"
                      />
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <span className="block text-[11.5px] text-secondary">
                      Between cards
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ["auto", "Auto"],
                          ["\n", "New line"],
                          [";", ";"],
                          ["\n\n", "Blank line"],
                          ["custom", "Custom"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setRowDelimChoice(val)}
                          className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11.5px] transition-colors ${
                            rowDelimChoice === val
                              ? "border-primary bg-primary-soft text-primary-text"
                              : "border-border bg-surface-elevated text-secondary hover:text-foreground"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {rowDelimChoice === "custom" ? (
                      <Input
                        value={customRowDelim}
                        onChange={(e) => setCustomRowDelim(e.target.value)}
                        placeholder="e.g. ;;;"
                        className="mt-1 h-7 text-xs"
                      />
                    ) : null}
                  </div>

                  {quizletParsed?.containsHtml ? (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-secondary sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={quizletConvertHtml}
                        onChange={(e) =>
                          setQuizletConvertHtml(e.target.checked)
                        }
                        className="accent-[var(--primary)]"
                      />
                      <span>Convert HTML</span>
                    </label>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* CSV / TSV TAB */}
          {!useStagedMode && activeTab === "csv" ? (
            <div className="space-y-3">
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onChange={handleCsvFileInput}
                className="hidden"
                data-testid="csv-file-input"
              />

              {!csvRawText ? (
                <div
                  role="button"
                  tabIndex={0}
                  data-testid="csv-dropzone"
                  onClick={() => csvInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      csvInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setCsvDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.currentTarget === e.target) setCsvDragging(false);
                  }}
                  onDrop={handleCsvDrop}
                  className={`flex min-h-[132px] cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
                    csvDragging
                      ? "border-primary bg-primary-soft/50"
                      : "border-border-strong bg-surface hover:border-primary/60"
                  }`}
                >
                  <FileSpreadsheet className="h-4 w-4 text-secondary" />
                  <p className="mt-2 mb-0.5 text-[13px] font-medium text-foreground">
                    Drop CSV, TSV, or .txt file
                  </p>
                  <p className="m-0 text-[11.5px] text-muted-foreground">
                    Comma, tab, or semicolon separated
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-[12.5px]">
                    <span className="truncate font-medium text-foreground">
                      {csvFileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => csvInputRef.current?.click()}
                      className="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-primary-text hover:underline"
                    >
                      Change
                    </button>
                  </div>

                  <label className="block text-[12px] font-medium text-secondary">
                    Title
                    <Input
                      data-testid="csv-deck-title-input"
                      value={csvTitle}
                      onChange={(e) => setCsvTitle(e.target.value)}
                      maxLength={200}
                      className="mt-1"
                    />
                  </label>

                  {csvParsed && effectiveCsvMapping ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <div className="text-[11.5px] text-secondary">
                        <span>Front</span>
                        <Select
                          value={String(effectiveCsvMapping.front)}
                          onValueChange={(v) => updateCsvMapping("front", v)}
                          options={columnOptions}
                          ariaLabel="Front column"
                          className="mt-1"
                        />
                      </div>
                      <div className="text-[11.5px] text-secondary">
                        <span>Back</span>
                        <Select
                          value={String(effectiveCsvMapping.back)}
                          onValueChange={(v) => updateCsvMapping("back", v)}
                          options={columnOptions}
                          ariaLabel="Back column"
                          className="mt-1"
                        />
                      </div>
                      {csvParsed.columnCount > 2 ? (
                        <div className="text-[11.5px] text-secondary">
                          <span>Tags</span>
                          <Select
                            value={
                              effectiveCsvMapping.tags === null
                                ? "none"
                                : String(effectiveCsvMapping.tags)
                            }
                            onValueChange={(v) => updateCsvMapping("tags", v)}
                            options={optionalColumnOptions}
                            ariaLabel="Tags column"
                            className="mt-1"
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-secondary">
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={csvHasHeader ?? csvParsed?.hasHeader ?? false}
                        onChange={(e) => {
                          setCsvHasHeader(e.target.checked);
                          setCsvMappingOverride(null);
                        }}
                        className="accent-[var(--primary)]"
                      />
                      <span>Header row</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={csvDeduplicate}
                        onChange={(e) => setCsvDeduplicate(e.target.checked)}
                        className="accent-[var(--primary)]"
                      />
                      <span>Remove duplicates</span>
                    </label>
                    {csvParsed?.containsHtml ? (
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={csvConvertHtml ?? csvParsed.containsHtml}
                          onChange={(e) =>
                            setCsvConvertHtml(e.target.checked)
                          }
                          className="accent-[var(--primary)]"
                        />
                        <span>Convert HTML</span>
                      </label>
                    ) : null}
                  </div>
                </div>
              )}

              {csvError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-[12px] text-foreground"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                  <span>{csvError}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Warnings (only when non-empty) */}
          {conversion && conversion.warnings.length > 0 ? (
            <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11.5px] text-foreground">
              {conversion.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          ) : null}

          {/* Compact Card Preview */}
          {conversion && previewCards.length > 0 ? (
            <div
              data-testid="import-preview-table"
              className="overflow-hidden rounded-lg border border-border bg-surface"
            >
              <div className="border-b border-border px-3 py-1.5 text-[11.5px] font-medium text-secondary">
                {conversion.stats.importedCards.toLocaleString()}{" "}
                {conversion.stats.importedCards === 1 ? "card" : "cards"}
                {conversion.decks.length > 1
                  ? ` · ${conversion.decks.length} decks`
                  : ""}
              </div>
              <div className="max-h-[144px] overflow-y-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <tbody className="divide-y divide-border">
                    {previewCards.map((card, i) => (
                      <tr key={`${card.id}-${i}`}>
                        <td className="w-[46%] max-w-[200px] truncate px-3 py-1.5 font-medium text-foreground">
                          {card.front}
                        </td>
                        <td className="max-w-[220px] truncate px-3 py-1.5 text-secondary">
                          {card.back}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* Destination Space (only shown if user has Spaces; defaults to Library root or current Space) */}
          {conversion &&
          conversion.stats.importedCards > 0 &&
          destinationOptions.length > 1 ? (
            <div className="block text-[12px] font-medium text-secondary">
              <span>Save to</span>
              <Select
                value={effectiveDestination}
                onValueChange={setSelectedFolderValue}
                options={destinationOptions}
                ariaLabel="Save to"
                className="mt-1"
              />
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" disabled={isPending} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            data-testid="import-flashcards-submit"
            disabled={!canSubmit}
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : null}
            <span>
              {isPending
                ? "Importing…"
                : conversion && conversion.stats.importedCards > 0
                  ? useStagedMode
                    ? `Clone ${conversion.stats.importedCards.toLocaleString()} cards`
                    : `Import ${conversion.stats.importedCards.toLocaleString()} ${conversion.stats.importedCards === 1 ? "card" : "cards"}`
                  : "Import"}
            </span>
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
