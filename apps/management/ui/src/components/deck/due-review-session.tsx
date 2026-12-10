import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  Layers,
  Lightbulb,
  Plus,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildFlashcardCoachDeepLinks,
  type DueFlashcardItem,
  type FlashcardMissReason,
  type FlashcardRating,
} from "../../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CodeBlock, RichMarkdown } from "@/components/quiz/rich-content";
import {
  documentKeys,
  getDueFlashcards,
  listExams,
  reviewFlashcard,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface DueReviewSessionProps {
  initialSubject?: string;
  onBack: () => void;
  onOpenDeck: (documentId: string) => void;
  onOpenStudyInsights: () => void;
}

const MISS_REASON_OPTIONS: ReadonlyArray<{
  value: FlashcardMissReason;
  label: string;
}> = [
  { value: "forgot", label: "Forgot" },
  { value: "mixed_up", label: "Mixed up concepts" },
  { value: "wrong_steps", label: "Wrong formula / steps" },
  { value: "misunderstood", label: "Misunderstood" },
];

const RATING_META: ReadonlyArray<{
  rating: FlashcardRating;
  keyHint: string;
  label: string;
  className: string;
}> = [
  {
    rating: "again",
    keyHint: "1",
    label: "Again",
    className:
      "border-rose-500/30 bg-rose-500/8 text-rose-600 hover:bg-rose-500/16 dark:text-rose-400",
  },
  {
    rating: "hard",
    keyHint: "2",
    label: "Hard",
    className:
      "border-amber-500/30 bg-amber-500/8 text-amber-700 hover:bg-amber-500/16 dark:text-amber-400",
  },
  {
    rating: "good",
    keyHint: "3",
    label: "Good",
    className:
      "border-primary-border bg-primary-soft text-primary-text hover:bg-primary/20",
  },
  {
    rating: "easy",
    keyHint: "4",
    label: "Easy",
    className:
      "border-sky-500/30 bg-sky-500/8 text-sky-700 hover:bg-sky-500/16 dark:text-sky-400",
  },
];

export function DueReviewSession({
  initialSubject,
  onBack,
  onOpenDeck,
  onOpenStudyInsights,
}: DueReviewSessionProps) {
  const queryClient = useQueryClient();

  const [subjectFilter, setSubjectFilter] = useState<string | undefined>(
    initialSubject,
  );
  const [cramMode, setCramMode] = useState(false);
  const [selectedExamSpaceId, setSelectedExamSpaceId] = useState<
    string | undefined
  >(undefined);
  const [queue, setQueue] = useState<DueFlashcardItem[] | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [hasRevealed, setHasRevealed] = useState(false);
  const [hintShown, setHintShown] = useState(false);
  const [selectedMissReasons, setSelectedMissReasons] = useState<
    FlashcardMissReason[]
  >([]);
  const [missNote, setMissNote] = useState("");
  const [missPanelOpen, setMissPanelOpen] = useState(false);
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [sessionCounts, setSessionCounts] = useState<
    Record<FlashcardRating, number>
  >({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });

  const upcomingExamsQuery = useQuery({
    queryKey: ["exams", "upcoming"],
    queryFn: ({ signal }) => listExams({ status: "upcoming" }, signal),
  });
  const upcomingExams = upcomingExamsQuery.data?.exams ?? [];

  const dueQuery = useQuery({
    queryKey: [
      ...documentKeys.dueDecks(),
      subjectFilter ?? "all",
      cramMode ? "cram" : "srs",
      cramMode ? (selectedExamSpaceId ?? "all-exams") : "no-exam",
      100,
    ],
    queryFn: ({ signal }) =>
      getDueFlashcards(
        {
          subject: subjectFilter,
          folderId: cramMode ? selectedExamSpaceId : undefined,
          cram: cramMode,
          includeNew: true,
          limit: 100,
        },
        signal,
      ),
  });

  const data = dueQuery.data;

  // Snapshot the queue once loaded for this subject filter
  useEffect(() => {
    if (data && queue === null) {
      setQueue(data.cards);
      setCurrentIndex(0);
      setFlipped(false);
      setHasRevealed(false);
      setHintShown(false);
    }
  }, [data, queue]);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const d of data?.decks ?? []) {
      if (d.subject) set.add(d.subject);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data?.decks]);

  const resetSessionView = () => {
    setQueue(null);
    setCurrentIndex(0);
    setFlipped(false);
    setHasRevealed(false);
    setHintShown(false);
    setSelectedMissReasons([]);
    setMissNote("");
    setMissPanelOpen(false);
    setShowNoteInput(false);
    setSessionCounts({ again: 0, hard: 0, good: 0, easy: 0 });
  };

  const handleChangeSubject = (next: string | undefined) => {
    setSubjectFilter(next);
    resetSessionView();
  };

  const handleToggleCramMode = () => {
    setCramMode((prev) => {
      const next = !prev;
      if (next && !selectedExamSpaceId && upcomingExams.length === 1) {
        setSelectedExamSpaceId(upcomingExams[0].folderId);
      }
      if (!next) {
        setSelectedExamSpaceId(undefined);
      }
      return next;
    });
    resetSessionView();
  };

  const handleChangeExamSpace = (next: string | undefined) => {
    setSelectedExamSpaceId(next);
    resetSessionView();
  };

  const reviewMutation = useMutation({
    mutationFn: ({
      documentId,
      cardId,
      rating,
      missReasons,
      userNote,
    }: {
      documentId: string;
      cardId: string;
      rating: FlashcardRating;
      missReasons?: FlashcardMissReason[];
      userNote?: string | null;
    }) => reviewFlashcard(documentId, { cardId, rating, missReasons, userNote }),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.dueDecks() });
      void queryClient.invalidateQueries({
        queryKey: documentKeys.deck(vars.documentId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["analytics", "mistakes"],
      });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save review.");
    },
  });

  const activeQueue = queue ?? [];
  const currentItem =
    currentIndex < activeQueue.length ? activeQueue[currentIndex] : null;

  const toggleFlip = useCallback(() => {
    setFlipped((prev) => {
      const next = !prev;
      if (next) setHasRevealed(true);
      return next;
    });
  }, []);

  const handleRate = useCallback(
    (rating: FlashcardRating) => {
      if (!currentItem || !hasRevealed) return;
      const trimmedNote = missNote.trim() || null;
      reviewMutation.mutate({
        documentId: currentItem.documentId,
        cardId: currentItem.card.id,
        rating,
        ...(selectedMissReasons.length > 0
          ? { missReasons: selectedMissReasons }
          : {}),
        ...(trimmedNote ? { userNote: trimmedNote } : {}),
      });
      setSessionCounts((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));

      if (rating === "again") {
        setQueue((prev) => (prev ? [...prev, currentItem] : [currentItem]));
      }
      setCurrentIndex((i) => i + 1);
      setFlipped(false);
      setHasRevealed(false);
      setHintShown(false);
      setSelectedMissReasons([]);
      setMissNote("");
      setMissPanelOpen(false);
      setShowNoteInput(false);
    },
    [currentItem, hasRevealed, reviewMutation, selectedMissReasons, missNote],
  );

  // Keyboard shortcuts
  useEffect(() => {
    if (!currentItem) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.code === "Space" || event.key === "Enter") {
        event.preventDefault();
        toggleFlip();
        return;
      }
      if (event.key.toLowerCase() === "h" && !flipped && currentItem.card.hint) {
        event.preventDefault();
        setHintShown((v) => !v);
        return;
      }
      if (hasRevealed) {
        if (event.key === "1") {
          event.preventDefault();
          handleRate("again");
        } else if (event.key === "2") {
          event.preventDefault();
          handleRate("hard");
        } else if (event.key === "3") {
          event.preventDefault();
          handleRate("good");
        } else if (event.key === "4") {
          event.preventDefault();
          handleRate("easy");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentItem, flipped, hasRevealed, toggleFlip, handleRate]);

  if (dueQuery.isPending && queue === null) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background text-[13px] text-muted-foreground">
        Loading due flashcards…
      </div>
    );
  }

  if (dueQuery.isError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-background p-6 text-center">
        <p className="m-0 text-[14px] font-medium text-foreground">
          Could not load due flashcards
        </p>
        <p className="m-0 text-[12.5px] text-secondary">
          {dueQuery.error instanceof Error
            ? dueQuery.error.message
            : "Please try refreshing."}
        </p>
        <Button type="button" onClick={() => void dueQuery.refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  const totalReviewedThisSession =
    sessionCounts.again +
    sessionCounts.hard +
    sessionCounts.good +
    sessionCounts.easy;
  const sessionProgressPct =
    activeQueue.length > 0
      ? Math.min(100, Math.round((currentIndex / activeQueue.length) * 100))
      : 100;
  const decksWithDue = (data?.decks ?? []).filter((d) => d.dueNow > 0);

  return (
    <div
      data-testid="due-review-session"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-none border-t border-border bg-background md:rounded-xl md:border"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/60 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Back"
            onClick={onBack}
            className="h-8 w-8 shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold tracking-wide",
                  cramMode
                    ? "border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                    : "border-primary-border bg-primary-soft text-primary-text",
                )}
              >
                {cramMode ? (
                  <Zap className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Layers className="h-3 w-3" aria-hidden="true" />
                )}
                {cramMode ? "CRAM MODE" : "DAILY REVIEW"}
              </span>
              <h1 className="m-0 text-[14.5px] font-semibold text-foreground">
                {cramMode ? "Exam-Week Cram Session" : "Due Across All Decks"}
              </h1>
            </div>
            <p className="m-0 text-[12px] text-secondary tabular-nums">
              {cramMode
                ? `${activeQueue.length} ${activeQueue.length === 1 ? "card" : "cards"} · SRS intervals overridden · Again & Hard first`
                : decksWithDue.length > 0
                  ? `${data?.totalDue ?? activeQueue.length} due across ${decksWithDue.length} ${decksWithDue.length === 1 ? "deck" : "decks"}`
                  : `${data?.decks.length ?? 0} ${(data?.decks.length ?? 0) === 1 ? "deck" : "decks"} tracked`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={cramMode}
            data-testid="cram-mode-toggle"
            onClick={handleToggleCramMode}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors",
              cramMode
                ? "border-amber-500/50 bg-amber-500/14 text-amber-800 dark:text-amber-300"
                : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground",
            )}
            title="Temporarily override SRS intervals to drill all cards, prioritizing Again & Hard first"
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cram Mode</span>
          </button>

          {cramMode && upcomingExams.length > 0 ? (
            <select
              aria-label="Filter cram cards by upcoming exam"
              value={selectedExamSpaceId ?? "all"}
              onChange={(e) =>
                handleChangeExamSpace(
                  e.target.value === "all" ? undefined : e.target.value,
                )
              }
              className="h-8 max-w-[200px] truncate rounded-lg border border-amber-500/40 bg-surface px-2.5 text-[12px] text-foreground"
            >
              <option value="all">All upcoming exams</option>
              {upcomingExams.map((exam) => (
                <option key={exam.id} value={exam.folderId}>
                  {exam.title}
                </option>
              ))}
            </select>
          ) : null}

          {availableSubjects.length > 1 ? (
            <select
              aria-label="Filter due cards by subject"
              value={subjectFilter ?? "all"}
              onChange={(e) =>
                handleChangeSubject(
                  e.target.value === "all" ? undefined : e.target.value,
                )
              }
              className="h-8 rounded-lg border border-border bg-surface px-2.5 text-[12px] text-foreground"
            >
              <option value="all">All subjects</option>
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {/* Study Stage */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-8">
        {currentItem ? (
          <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between gap-5">
            {/* Progress + Deck Source */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-secondary tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground">
                    Card {Math.min(currentIndex + 1, activeQueue.length)} of{" "}
                    {activeQueue.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenDeck(currentItem.documentId)}
                    className="cursor-pointer rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 text-[11px] font-medium text-secondary transition-colors hover:border-primary-border hover:text-foreground"
                  >
                    {currentItem.deckTitle}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {currentItem.card.topic ? (
                    <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[11px] text-secondary">
                      {currentItem.card.topic}
                    </span>
                  ) : null}
                  {currentItem.progress.isStruggling ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-medium text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Struggling
                      {currentItem.progress.lapses >= 2
                        ? ` (${currentItem.progress.lapses} lapses)`
                        : ""}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${sessionProgressPct}%` }}
                />
              </div>
            </div>

            {/* 3D Flipping Card */}
            <div className="flex flex-1 flex-col justify-center">
              <div
                key={`${currentItem.documentId}-${currentItem.card.id}-${currentIndex}`}
                className="flashcard-scene w-full"
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-pressed={flipped}
                  aria-label={
                    flipped
                      ? "Flashcard back showing answer. Click to flip back to question."
                      : "Flashcard front showing question. Click to flip to answer."
                  }
                  data-flipped={flipped}
                  onClick={toggleFlip}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleFlip();
                    }
                  }}
                  className="flashcard-inner w-full cursor-pointer rounded-2xl outline-none select-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  {/* Front */}
                  <div
                    aria-hidden={flipped}
                    className={cn(
                      "flashcard-face flex min-h-[300px] flex-col justify-between rounded-2xl border border-border bg-surface p-6 shadow-xs transition-colors hover:border-primary-border/60 hover:shadow-sm sm:min-h-[340px] sm:p-8",
                      flipped && "pointer-events-none",
                    )}
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] font-semibold tracking-[1.4px] text-muted-foreground uppercase">
                          Question
                        </span>
                        {currentItem.card.hint ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHintShown((v) => !v);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 text-[11px] font-medium text-secondary transition-colors hover:text-foreground"
                          >
                            <Lightbulb className="h-3 w-3" aria-hidden="true" />
                            {hintShown ? "Hide hint" : "Hint (H)"}
                          </button>
                        ) : null}
                      </div>

                      <div className="py-4 text-[18px] leading-relaxed font-medium text-foreground select-text sm:text-[20px]">
                        <RichMarkdown text={currentItem.card.front} />
                      </div>

                      {currentItem.card.code ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="select-text"
                        >
                          <CodeBlock
                            content={currentItem.card.code.content}
                            language={currentItem.card.code.language}
                            filename={currentItem.card.code.filename}
                          />
                        </div>
                      ) : null}

                      {hintShown && currentItem.card.hint ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-1 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-[13px] text-foreground select-text"
                        >
                          <span className="mr-1.5 font-semibold text-amber-700 dark:text-amber-400">
                            Hint:
                          </span>
                          <RichMarkdown text={currentItem.card.hint} inline />
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-6 flex items-center justify-center pt-4">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3.5 py-1.5 text-[12px] font-medium text-secondary">
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Click card or press{" "}
                        <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10.5px] text-foreground">
                          Space
                        </kbd>{" "}
                        to flip
                      </span>
                    </div>
                  </div>

                  {/* Back */}
                  <div
                    aria-hidden={!flipped}
                    className={cn(
                      "flashcard-face flashcard-back flex min-h-[300px] flex-col justify-between rounded-2xl border border-primary-border/80 bg-surface p-6 shadow-sm sm:min-h-[340px] sm:p-8",
                      !flipped && "pointer-events-none",
                    )}
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] font-semibold tracking-[1.4px] text-primary-text uppercase">
                          Answer
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          Click or press Space to see question
                        </span>
                      </div>

                      <div className="py-4 text-[16.5px] leading-relaxed text-foreground select-text sm:text-[18px]">
                        <RichMarkdown text={currentItem.card.back} />
                      </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-2 pt-4">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-border/40 bg-primary-soft/60 px-3 py-1 text-[11.5px] font-medium text-primary-text">
                        Rate how well you recalled this below
                      </span>
                      <a
                        href={
                          buildFlashcardCoachDeepLinks({
                            documentId: currentItem.documentId,
                            deckTitle: currentItem.deckTitle,
                            cardId: currentItem.card.id,
                            front: currentItem.card.front,
                            missReasons:
                              selectedMissReasons.length > 0
                                ? selectedMissReasons
                                : currentItem.progress.lastMissReasons,
                            userNote:
                              missNote.trim() ||
                              currentItem.progress.lastUserNote,
                          }).claudeUrl
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-secondary no-underline transition-colors hover:border-primary-border hover:text-foreground"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Explain with AI
                        <ExternalLink
                          className="h-2.5 w-2.5 opacity-70"
                          aria-hidden="true"
                        />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-col gap-2.5 pb-2">
              {!hasRevealed ? (
                <Button
                  type="button"
                  variant="primary"
                  onClick={toggleFlip}
                  className="h-11 w-full rounded-xl text-[14px] font-medium"
                >
                  Show Answer
                </Button>
              ) : (
                <>
                  {!missPanelOpen ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                      <button
                        type="button"
                        onClick={() => setMissPanelOpen(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-medium text-secondary transition-colors hover:border-border-hover hover:text-foreground"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {selectedMissReasons.length > 0 || missNote.trim()
                            ? `Tagged (${selectedMissReasons.length}${missNote.trim() ? " + note" : ""}) · Edit`
                            : "Missed it? Tag why or add note"}
                        </span>
                      </button>
                      {currentItem.progress.lastUserNote ? (
                        <span className="line-clamp-1 text-[11.5px] text-secondary">
                          <span className="font-medium text-amber-600 dark:text-amber-400">
                            Previous note:
                          </span>{" "}
                          “{currentItem.progress.lastUserNote}”
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-surface/70 px-3.5 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11.5px] font-medium text-muted-foreground">
                          Missed it? Tag why{" "}
                          <span className="text-muted-foreground/70">
                            (select all that apply)
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {!showNoteInput ? (
                            <button
                              type="button"
                              onClick={() => setShowNoteInput(true)}
                              className="cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-0.5 text-[11px] font-medium text-secondary transition-colors hover:text-foreground"
                            >
                              + Add note
                            </button>
                          ) : null}
                          <button
                            type="button"
                            aria-label="Close miss tag panel"
                            onClick={() => setMissPanelOpen(false)}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {MISS_REASON_OPTIONS.map((opt) => {
                          const active = selectedMissReasons.includes(opt.value);
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setSelectedMissReasons((prev) => {
                                  const next = prev.includes(opt.value)
                                    ? prev.filter((r) => r !== opt.value)
                                    : [...prev, opt.value];
                                  if (
                                    !prev.includes(opt.value) &&
                                    opt.value !== "forgot"
                                  ) {
                                    setShowNoteInput(true);
                                  }
                                  return next;
                                });
                              }}
                              className={cn(
                                "cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                                active
                                  ? "border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  : "border-border bg-background text-secondary hover:border-border-hover hover:text-foreground",
                              )}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {showNoteInput ? (
                        <Input
                          value={missNote}
                          onChange={(e) => setMissNote(e.target.value)}
                          maxLength={500}
                          placeholder="What did you think? Saved so you can get better help when using AI"
                          className="h-8.5 bg-background text-[12px]"
                        />
                      ) : currentItem.progress.lastUserNote ? (
                        <p className="m-0 text-[11.5px] text-secondary">
                          <span className="font-medium text-amber-600 dark:text-amber-400">
                            Previous note:
                          </span>{" "}
                          “{currentItem.progress.lastUserNote}”
                        </p>
                      ) : null}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {RATING_META.map((item) => (
                      <button
                        key={item.rating}
                        type="button"
                        title={`Next review in ${currentItem.nextIntervals[item.rating]}`}
                        disabled={reviewMutation.isPending}
                        onClick={() => handleRate(item.rating)}
                        className={cn(
                          "flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-[13.5px] font-semibold transition-all disabled:opacity-60",
                          item.className,
                        )}
                      >
                        <span>{item.label}</span>
                        <kbd className="rounded border border-current/25 bg-background/60 px-1 py-0.2 font-mono text-[10px] opacity-80">
                          {item.keyHint}
                        </kbd>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          /* All Caught Up / Session Complete */
          <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-primary-text">
              {totalReviewedThisSession > 0 ? (
                <Sparkles className="h-7 w-7" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="m-0 text-[20px] font-semibold tracking-[-0.3px] text-foreground">
                {totalReviewedThisSession > 0
                  ? "Daily review complete!"
                  : "You're all caught up!"}
              </h2>
              <p className="m-0 text-[13.5px] leading-relaxed text-secondary">
                {totalReviewedThisSession > 0
                  ? `You reviewed ${totalReviewedThisSession} ${totalReviewedThisSession === 1 ? "card" : "cards"} across your decks. Everything is scheduled for your next session.`
                  : "No flashcards are due right now across your workspace."}
              </p>
            </div>

            {totalReviewedThisSession > 0 ? (
              <div className="grid w-full grid-cols-4 gap-2 rounded-xl border border-border bg-surface p-3 tabular-nums">
                {(
                  [
                    {
                      label: "Again",
                      count: sessionCounts.again,
                      cls: "text-rose-600 dark:text-rose-400",
                    },
                    {
                      label: "Hard",
                      count: sessionCounts.hard,
                      cls: "text-amber-600 dark:text-amber-400",
                    },
                    {
                      label: "Good",
                      count: sessionCounts.good,
                      cls: "text-primary-text",
                    },
                    {
                      label: "Easy",
                      count: sessionCounts.easy,
                      cls: "text-sky-600 dark:text-sky-400",
                    },
                  ] as const
                ).map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={cn("text-[18px] font-semibold", row.cls)}>
                      {row.count}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {row.label}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {(data?.decks.length ?? 0) > 0 ? (
              <div className="w-full space-y-1.5 text-left">
                <p className="m-0 px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Your Decks
                </p>
                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                  {(data?.decks ?? []).slice(0, 6).map((d) => (
                    <button
                      key={d.documentId}
                      type="button"
                      onClick={() => onOpenDeck(d.documentId)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 bg-transparent px-3.5 py-2.5 text-left transition-colors hover:bg-surface-hover/70"
                    >
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {d.title}
                      </span>
                      <span className="shrink-0 text-[11.5px] text-secondary tabular-nums">
                        {d.masteredCount}/{d.totalCards} mastered
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button type="button" variant="primary" onClick={onBack}>
                Back to Spaces
              </Button>
              <Button type="button" onClick={onOpenStudyInsights}>
                Study &amp; Growth
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
