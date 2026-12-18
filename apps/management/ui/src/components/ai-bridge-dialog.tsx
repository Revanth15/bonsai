import {
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import type {
  DeckDocumentV1,
  DocumentMetadata,
  FolderRecord,
  QuizDocumentV1,
} from "../../../../../packages/contracts/src/index";
import {
  buildZeroMcpStudyPackPrompt,
  parseAiStudyOutput,
  type AiBridgeTargetKind,
  type StudyPackSourceInput,
} from "../../../../../packages/contracts/src/ai-bridge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuLink,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  MultiSelectDropdown,
  type MultiSelectOption,
} from "@/components/ui/multi-select-dropdown";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  documentKeys,
  getDocumentText,
  listDocuments,
  listFileAnnotations,
} from "@/lib/api";
import { cn } from "@/lib/utils";

export type AiBridgeStep = "copy" | "paste";

export type AiBridgeImportPayload =
  | {
      kind: "quiz";
      quiz: QuizDocumentV1;
      targetFolderId: string | null;
    }
  | {
      kind: "deck";
      deck: DeckDocumentV1;
      targetFolderId: string | null;
    };

interface AiBridgeDialogProps {
  open: boolean;
  initialStep?: AiBridgeStep;
  initialSourceDoc?: DocumentMetadata | null;
  spaces: FolderRecord[];
  defaultFolderId?: string | null;
  defaultFolderLabel?: string | null;
  isPending: boolean;
  onCancel: () => void;
  onConfirmImport: (payload: AiBridgeImportPayload) => void;
}

const FREE_AI_LINKS = [
  { label: "ChatGPT", href: "https://chatgpt.com/" },
  { label: "Gemini", href: "https://gemini.google.com/app" },
  { label: "Claude", href: "https://claude.ai/new" },
  { label: "NotebookLM", href: "https://notebooklm.google.com/" },
] as const;

export function AiBridgeDialog({
  open,
  initialStep = "copy",
  initialSourceDoc = null,
  spaces,
  defaultFolderId = null,
  defaultFolderLabel = null,
  isPending,
  onCancel,
  onConfirmImport,
}: AiBridgeDialogProps) {
  const [step, setStep] = useState<AiBridgeStep>(initialStep);
  const [targetKind, setTargetKind] = useState<AiBridgeTargetKind>("quiz");
  const [itemCount, setItemCount] = useState<string>("10");
  const [focusNotes, setFocusNotes] = useState("");
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [extraSourceText, setExtraSourceText] = useState("");
  const [showExtras, setShowExtras] = useState(false);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [copyingPack, setCopyingPack] = useState(false);
  const [lastCopiedInfo, setLastCopiedInfo] = useState<{
    sourceCount: number;
    includedChars: number;
    truncated: boolean;
  } | null>(null);

  // Step 2: Paste back state
  const [pastedText, setPastedText] = useState("");
  const [preferredParseKind, setPreferredParseKind] = useState<
    "auto" | "quiz" | "deck"
  >("auto");
  const [titleOverride, setTitleOverride] = useState("");
  const [selectedFolderValue, setSelectedFolderValue] = useState<string>(
    defaultFolderId ?? "root",
  );

  useEffect(() => {
    if (!open) return;
    setStep(initialStep);
    setTargetKind("quiz");
    setItemCount("10");
    setFocusNotes("");
    setExtraSourceText("");
    setShowExtras(false);
    setAiMenuOpen(false);
    setLastCopiedInfo(null);
    setPastedText("");
    setPreferredParseKind("auto");
    setTitleOverride("");
    setSelectedFolderValue(defaultFolderId ?? "root");
    setSelectedDocIds(
      initialSourceDoc ? new Set([initialSourceDoc.id]) : new Set(),
    );
  }, [open, initialStep, initialSourceDoc, defaultFolderId]);

  const filesQuery = useQuery({
    queryKey: [
      ...documentKeys.list("", defaultFolderId ?? null, Boolean(defaultFolderId)),
      "ai-bridge-files",
    ],
    queryFn: ({ signal }) =>
      listDocuments("", "file", signal, defaultFolderId ?? null, {
        includeSubfolders: Boolean(defaultFolderId),
        limit: 50,
      }),
    enabled: open,
  });

  const candidateFiles = useMemo(() => {
    const list = filesQuery.data?.documents ?? [];
    const merged = new Map<string, DocumentMetadata>();
    if (initialSourceDoc) merged.set(initialSourceDoc.id, initialSourceDoc);
    for (const d of list) {
      merged.set(d.id, d);
    }
    return Array.from(merged.values());
  }, [filesQuery.data?.documents, initialSourceDoc]);

  const fileOptions = useMemo<MultiSelectOption[]>(
    () =>
      candidateFiles.map((fileDoc) => ({
        value: fileDoc.id,
        label: fileDoc.title || fileDoc.filename,
        badge: fileDoc.filename.split(".").pop()?.toUpperCase(),
        icon: (
          <FileText
            className="h-3.5 w-3.5 text-muted-foreground"
            aria-hidden="true"
          />
        ),
      })),
    [candidateFiles],
  );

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

  const effectiveDestination = destinationOptions.some(
    (opt) => opt.value === selectedFolderValue,
  )
    ? selectedFolderValue
    : "root";

  const deferredPastedText = useDeferredValue(pastedText);

  const parsedResult = useMemo(() => {
    if (!deferredPastedText.trim()) return null;
    return parseAiStudyOutput(deferredPastedText, {
      preferredKind: preferredParseKind,
      fallbackTitle: initialSourceDoc?.title
        ? `${initialSourceDoc.title} — Study Set`
        : undefined,
      fallbackSubject: initialSourceDoc?.subject ?? undefined,
    });
  }, [deferredPastedText, preferredParseKind, initialSourceDoc]);

  const resolvedTitle =
    titleOverride.trim() ||
    (parsedResult?.ok
      ? parsedResult.kind === "quiz"
        ? parsedResult.quiz.title
        : parsedResult.deck.title
      : "");

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) next.delete(docId);
      else next.add(docId);
      return next;
    });
  };

  const handleCopyStudyPack = async () => {
    const chosenDocs = candidateFiles.filter((d) => selectedDocIds.has(d.id));
    if (chosenDocs.length === 0 && !extraSourceText.trim()) {
      toast.error("Select at least one file or add notes first.");
      return;
    }

    setCopyingPack(true);
    try {
      const fetchedSources: StudyPackSourceInput[] = await Promise.all(
        chosenDocs.map(async (doc) => {
          const [textRes, annRes] = await Promise.allSettled([
            getDocumentText(doc.id),
            listFileAnnotations(doc.id),
          ]);
          return {
            title: doc.title || doc.filename,
            text: textRes.status === "fulfilled" ? textRes.value.text : "",
            highlights:
              annRes.status === "fulfilled" ? annRes.value.annotations : [],
          };
        }),
      );

      if (extraSourceText.trim()) {
        fetchedSources.push({
          title: "Pasted Notes",
          text: extraSourceText.trim(),
        });
      }

      const built = buildZeroMcpStudyPackPrompt({
        target: targetKind,
        title: chosenDocs[0]?.title || initialSourceDoc?.title || undefined,
        subject:
          chosenDocs[0]?.subject || initialSourceDoc?.subject || undefined,
        itemCount: Number(itemCount) || (targetKind === "quiz" ? 10 : 15),
        focusNotes: focusNotes.trim() || undefined,
        sources: fetchedSources,
      });

      await navigator.clipboard.writeText(built.prompt);
      setLastCopiedInfo({
        sourceCount: built.sourceCount,
        includedChars: built.includedChars,
        truncated: built.truncated,
      });
      toast.success(
        `Study Pack copied (${built.sourceCount} ${built.sourceCount === 1 ? "source" : "sources"}). Paste into any AI, then paste the reply back!`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not build Study Pack.",
      );
    } finally {
      setCopyingPack(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        toast.error("Your clipboard is empty.");
        return;
      }
      setPastedText(clip);
    } catch {
      toast.error("Clipboard access blocked — paste directly with ⌘V / Ctrl+V.");
    }
  };

  const handleConfirmImport = (event: FormEvent) => {
    event.preventDefault();
    if (!parsedResult || !parsedResult.ok || isPending) return;
    const folderId =
      effectiveDestination === "root" ? null : effectiveDestination;

    if (parsedResult.kind === "quiz") {
      onConfirmImport({
        kind: "quiz",
        quiz: {
          ...parsedResult.quiz,
          title: resolvedTitle || parsedResult.quiz.title,
        },
        targetFolderId: folderId,
      });
    } else {
      onConfirmImport({
        kind: "deck",
        deck: {
          ...parsedResult.deck,
          title: resolvedTitle || parsedResult.deck.title,
        },
        targetFolderId: folderId,
      });
    }
  };

  const targetOptions = useMemo(
    () => [
      {
        value: "quiz" as const,
        label: "Practice Quiz",
        icon: <Sparkles className="h-3.5 w-3.5 text-primary-text" />,
      },
      {
        value: "deck" as const,
        label: "Flashcard Deck",
        icon: <Layers className="h-3.5 w-3.5 text-amber-500" />,
      },
    ],
    [],
  );

  const countOptions = useMemo(
    () =>
      targetKind === "quiz"
        ? [
            { value: "5", label: "5 questions" },
            { value: "10", label: "10 questions" },
            { value: "15", label: "15 questions" },
            { value: "20", label: "20 questions" },
          ]
        : [
            { value: "10", label: "10 cards" },
            { value: "15", label: "15 cards" },
            { value: "25", label: "25 cards" },
            { value: "40", label: "40 cards" },
          ],
    [targetKind],
  );

  return (
    <Dialog
      id="ai-bridge-dialog"
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isPending) onCancel();
      }}
      className="max-w-[500px]! overflow-hidden p-0!"
    >
      <div
        data-testid="ai-bridge-dialog"
        className="flex max-h-[86dvh] flex-col"
      >
        <DialogHeader
          title="AI Study Pack"
          description="Works with ChatGPT, Gemini, Claude, or NotebookLM."
          icon={
            <Sparkles
              className="h-4 w-4 text-primary-text"
              aria-hidden="true"
            />
          }
          onClose={onCancel}
          closeLabel="Close AI Study Pack"
          closeDisabled={isPending}
        />

        {/* Step Tabs */}
        <div className="border-b border-border bg-surface/50 px-5 py-2">
          <div
            role="tablist"
            aria-label="AI Bridge steps"
            className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={step === "copy"}
              data-testid="ai-bridge-tab-copy"
              onClick={() => setStep("copy")}
              className={cn(
                "flex cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 px-3 py-1.5 text-[12px] font-medium transition-colors",
                step === "copy"
                  ? "bg-surface-elevated text-foreground shadow-xs"
                  : "bg-transparent text-secondary hover:text-foreground",
              )}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>1. Copy prompt</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={step === "paste"}
              data-testid="ai-bridge-tab-paste"
              onClick={() => setStep("paste")}
              className={cn(
                "flex cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 px-3 py-1.5 text-[12px] font-medium transition-colors",
                step === "paste"
                  ? "bg-surface-elevated text-foreground shadow-xs"
                  : "bg-transparent text-secondary hover:text-foreground",
              )}
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              <span>2. Paste reply</span>
            </button>
          </div>
        </div>

        {step === "copy" ? (
          <>
            <DialogBody>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="text-[12px] font-medium text-secondary">
                  <span>Generate</span>
                  <Select
                    testId="ai-bridge-target-select"
                    ariaLabel="What to generate"
                    value={targetKind}
                    onValueChange={(next) => {
                      setTargetKind(next);
                      setItemCount(next === "quiz" ? "10" : "15");
                    }}
                    options={targetOptions}
                    className="mt-1.5"
                  />
                </div>

                <div className="text-[12px] font-medium text-secondary">
                  <span>Length</span>
                  <Select
                    ariaLabel="Item count"
                    value={itemCount}
                    onValueChange={setItemCount}
                    options={countOptions}
                    className="mt-1.5"
                  />
                </div>
              </div>

              <div className="text-[12px] font-medium text-secondary">
                <span>Source files</span>
                <MultiSelectDropdown
                  testId="ai-bridge-sources-dropdown"
                  ariaLabel="Source files"
                  options={fileOptions}
                  selectedValues={selectedDocIds}
                  onToggle={toggleDocSelection}
                  onSelectAll={() =>
                    setSelectedDocIds(new Set(candidateFiles.map((d) => d.id)))
                  }
                  onClear={() => setSelectedDocIds(new Set())}
                  loading={filesQuery.isPending}
                  loadingMessage="Loading PDFs & notes…"
                  placeholder="Select PDFs & notes…"
                  emptyMessage="No files in this folder yet — add extra notes below."
                  searchPlaceholder="Search files…"
                  selectedLabel={(count, first) =>
                    count === 1 && first ? first : `${count} files selected`
                  }
                  className="mt-1.5"
                />
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowExtras((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-medium text-secondary transition-colors hover:text-foreground"
                >
                  <ChevronRight
                    className={cn(
                      "h-3.5 w-3.5 transition-transform",
                      showExtras && "rotate-90",
                    )}
                    aria-hidden="true"
                  />
                  <span>Add notes or instructions</span>
                </button>

                {showExtras ? (
                  <div className="mt-2.5 space-y-3">
                    <label className="block text-[12px] font-medium text-secondary">
                      Extra notes or excerpt
                      <Textarea
                        value={extraSourceText}
                        onChange={(e) => setExtraSourceText(e.target.value)}
                        rows={3}
                        placeholder="Paste lecture notes, syllabus bullets, or an excerpt…"
                        className="mt-1.5 resize-y text-[12.5px]"
                      />
                    </label>
                    <label className="block text-[12px] font-medium text-secondary">
                      Focus instructions
                      <Input
                        value={focusNotes}
                        onChange={(e) => setFocusNotes(e.target.value)}
                        placeholder="e.g. Emphasize tricky exam distractors"
                        className="mt-1.5"
                      />
                    </label>
                  </div>
                ) : null}
              </div>

              {lastCopiedInfo ? (
                <div className="flex items-center gap-2 rounded-lg border border-primary-border/60 bg-primary-soft/50 px-3 py-2 text-[12px] text-primary-text">
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Copied {lastCopiedInfo.sourceCount}{" "}
                    {lastCopiedInfo.sourceCount === 1 ? "source" : "sources"} (
                    {lastCopiedInfo.includedChars.toLocaleString()} chars
                    {lastCopiedInfo.truncated ? ", trimmed" : ""}). Paste into an
                    AI, then switch to Step 2.
                  </span>
                </div>
              ) : null}
            </DialogBody>

            <DialogFooter>
              <div className="mr-auto">
                <DropdownMenu
                  menuId="ai-bridge-open-ai-menu"
                  open={aiMenuOpen}
                  onOpenChange={setAiMenuOpen}
                  anchored
                  align="start"
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAiMenuOpen((v) => !v)}
                    >
                      <span>Open AI</span>
                      <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                    </Button>
                  }
                >
                  {FREE_AI_LINKS.map((ai) => (
                    <DropdownMenuLink
                      key={ai.label}
                      href={ai.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setAiMenuOpen(false)}
                      className="justify-between"
                    >
                      <span>{ai.label}</span>
                      <ExternalLink className="h-3 w-3 text-muted-foreground" />
                    </DropdownMenuLink>
                  ))}
                </DropdownMenu>
              </div>

              <Button
                type="button"
                onClick={() => setStep("paste")}
                disabled={copyingPack}
              >
                <span>Next</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="primary"
                data-testid="ai-bridge-copy-btn"
                disabled={copyingPack}
                onClick={() => void handleCopyStudyPack()}
              >
                {copyingPack ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : lastCopiedInfo ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {copyingPack
                    ? "Copying…"
                    : lastCopiedInfo
                      ? "Copied"
                      : "Copy Study Pack"}
                </span>
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            onSubmit={handleConfirmImport}
            className="flex min-h-0 flex-1 flex-col"
          >
            <DialogBody>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-secondary">
                  AI response
                </span>
                <div className="flex items-center gap-1.5">
                  <Select
                    size="sm"
                    align="end"
                    ariaLabel="Import format"
                    value={preferredParseKind}
                    onValueChange={setPreferredParseKind}
                    options={[
                      { value: "auto", label: "Auto-detect" },
                      { value: "quiz", label: "Practice Quiz" },
                      { value: "deck", label: "Flashcards" },
                    ]}
                    className="w-[128px]"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handlePasteFromClipboard()}
                    className="h-7 px-2 text-[11.5px]"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                    <span>Paste</span>
                  </Button>
                </div>
              </div>

              <Textarea
                data-testid="ai-bridge-paste-textarea"
                data-autofocus
                value={pastedText}
                onChange={(e) => {
                  const next = e.target.value;
                  setPastedText(next);
                  if (!next.trim()) setTitleOverride("");
                }}
                rows={6}
                autoFocus
                placeholder="Paste the AI’s reply here — JSON, Markdown quiz, or Q&A flashcards are parsed automatically."
                className="resize-y font-mono text-[12px] leading-relaxed"
              />

              {parsedResult ? (
                parsedResult.ok ? (
                  <div
                    data-testid="ai-bridge-parse-preview"
                    className="space-y-3 rounded-lg border border-primary-border/70 bg-surface p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary-text">
                        {parsedResult.kind === "quiz" ? (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>
                              Practice Quiz · {parsedResult.questionCount}{" "}
                              {parsedResult.questionCount === 1
                                ? "question"
                                : "questions"}
                            </span>
                          </>
                        ) : (
                          <>
                            <Layers className="h-3.5 w-3.5" />
                            <span>
                              Flashcard Deck · {parsedResult.cardCount}{" "}
                              {parsedResult.cardCount === 1 ? "card" : "cards"}
                            </span>
                          </>
                        )}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {parsedResult.formatDetected === "bonsai-json"
                          ? "Bonsai JSON"
                          : parsedResult.formatDetected === "generic-json"
                            ? "Auto-formatted JSON"
                            : parsedResult.formatDetected === "markdown-quiz"
                              ? "Markdown quiz"
                              : parsedResult.formatDetected === "markdown-cards"
                                ? "Markdown cards"
                                : "Delimited cards"}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="block text-[11.5px] font-medium text-secondary">
                        Title
                        <Input
                          data-testid="ai-bridge-import-title"
                          value={resolvedTitle}
                          onChange={(e) => setTitleOverride(e.target.value)}
                          maxLength={200}
                          className="mt-1 bg-background"
                        />
                      </label>
                      <div className="block text-[11.5px] font-medium text-secondary">
                        <span>Save to</span>
                        <Select
                          value={effectiveDestination}
                          onValueChange={setSelectedFolderValue}
                          options={destinationOptions}
                          ariaLabel="Destination folder"
                          className="mt-1"
                        />
                      </div>
                    </div>

                    <div className="divide-y divide-border rounded-md border border-border bg-background text-[12px]">
                      {parsedResult.kind === "quiz"
                        ? parsedResult.quiz.items.slice(0, 3).map((q, i) => (
                            <div
                              key={q.id}
                              className="flex items-baseline gap-2 px-2.5 py-1.5"
                            >
                              <span className="font-mono text-[10.5px] text-muted-foreground">
                                {i + 1}.
                              </span>
                              <span className="min-w-0 flex-1 truncate text-foreground">
                                {"prompt" in q
                                  ? q.prompt
                                  : (q.title ?? "Stimulus group")}
                              </span>
                            </div>
                          ))
                        : parsedResult.deck.cards.slice(0, 3).map((c, i) => (
                            <div
                              key={c.id}
                              className="flex items-baseline gap-2 px-2.5 py-1.5"
                            >
                              <span className="font-mono text-[10.5px] text-muted-foreground">
                                {i + 1}.
                              </span>
                              <span className="min-w-0 flex-1 truncate text-foreground">
                                {c.front}
                              </span>
                            </div>
                          ))}
                    </div>
                  </div>
                ) : (
                  <div
                    data-testid="ai-bridge-parse-error"
                    className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-bg p-3 text-[12px] text-destructive"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{parsedResult.error}</span>
                  </div>
                )
              ) : null}
            </DialogBody>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setStep("copy")}
                disabled={isPending}
                className="mr-auto"
              >
                ← Back
              </Button>
              <Button type="button" onClick={onCancel} disabled={isPending}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                data-testid="ai-bridge-import-submit"
                disabled={!parsedResult?.ok || isPending}
              >
                {isPending
                  ? "Importing…"
                  : parsedResult?.ok
                    ? parsedResult.kind === "quiz"
                      ? `Create Quiz (${parsedResult.questionCount})`
                      : `Create Deck (${parsedResult.cardCount})`
                    : "Import"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </div>
    </Dialog>
  );
}
