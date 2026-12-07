import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Layers,
  Lightbulb,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildFlashcardCoachDeepLinks,
  type DeckDocumentResponse,
  type DeckPatchOperation,
  type DocumentMetadata,
  type FlashcardItem,
  type FlashcardMissReason,
  type FlashcardProgressRecord,
  type FlashcardRating,
} from "../../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CodeBlock,
  RichMarkdown,
  hasMathSyntax,
  preloadKatex,
} from "@/components/quiz/rich-content";
import {
  documentKeys,
  getDeck,
  patchDeck,
  resetDeckProgress,
  reviewFlashcard,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface DeckPlayerProps {
  document: DocumentMetadata;
}

const TEN_MINUTES_DAYS = 10 / (24 * 60);

function formatIntervalLabel(intervalDays: number): string {
  if (intervalDays <= 0) return "Now";
  const minutes = Math.round(intervalDays * 24 * 60);
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  const hours = Math.round(intervalDays * 24);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(intervalDays);
  if (days < 30) return `${days}d`;
  if (days < 365) {
    const months = Math.round((days / 30) * 10) / 10;
    return `${months % 1 === 0 ? months.toFixed(0) : months}mo`;
  }
  const years = Math.round((days / 365) * 10) / 10;
  return `${years % 1 === 0 ? years.toFixed(0) : years}y`;
}

function previewIntervalsForProgress(
  p: FlashcardProgressRecord | undefined,
): Record<FlashcardRating, string> {
  const ease = p?.easeFactor ?? 2.5;
  const interval = p?.intervalDays ?? 0;
  const reps = p?.repetitions ?? 0;

  const againDays = TEN_MINUTES_DAYS;
  const hardDays = reps === 0 ? 0.5 : Math.max(1, Math.round(interval * 1.2));
  const goodDays =
    reps === 0 ? 1 : reps === 1 ? 6 : Math.max(interval + 1, Math.round(interval * ease));
  const easyDays =
    reps === 0
      ? 4
      : reps === 1
        ? 10
        : Math.max(interval + 2, Math.round(interval * ease * 1.3));

  return {
    again: formatIntervalLabel(againDays),
    hard: formatIntervalLabel(hardDays),
    good: formatIntervalLabel(goodDays),
    easy: formatIntervalLabel(easyDays),
  };
}

function getCardStatusBadge(p: FlashcardProgressRecord | undefined): {
  label: string;
  className: string;
} {
  if (!p || p.state === "new") {
    return {
      label: "New",
      className: "border-sky-500/30 bg-sky-500/12 text-sky-600 dark:text-sky-400",
    };
  }
  if (p.state === "learning" || p.state === "relearning") {
    return {
      label: p.state === "relearning" ? "Relearning" : "Learning",
      className:
        "border-amber-500/30 bg-amber-500/12 text-amber-600 dark:text-amber-400",
    };
  }
  if (p.intervalDays >= 21) {
    return {
      label: "Mastered",
      className: "border-primary-border bg-primary-soft text-primary-text",
    };
  }
  if (p.isDue) {
    return {
      label: "Due",
      className: "border-rose-500/30 bg-rose-500/12 text-rose-600 dark:text-rose-400",
    };
  }
  return {
    label: `In ${formatIntervalLabel(p.intervalDays)}`,
    className: "border-border bg-surface-elevated text-secondary",
  };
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

export function DeckPlayer({ document: doc }: DeckPlayerProps) {
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"study" | "browse">("study");
  const [practiceAllMode, setPracticeAllMode] = useState(false);
  const [queueIds, setQueueIds] = useState<string[] | null>(null);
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
  const [sessionCounts, setSessionCounts] = useState<Record<FlashcardRating, number>>({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });

  // Browse / Editor state
  const [browseSearch, setBrowseSearch] = useState("");
  const [selectedTopic, setSelectedTopic] = useState<string>("all");
  const [addingCard, setAddingCard] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [draftFront, setDraftFront] = useState("");
  const [draftBack, setDraftBack] = useState("");
  const [draftHint, setDraftHint] = useState("");
  const [draftTopic, setDraftTopic] = useState("");

  const deckQuery = useQuery({
    queryKey: documentKeys.deck(doc.id),
    queryFn: ({ signal }) => getDeck(doc.id, signal),
  });

  const data = deckQuery.data;
  const deck = data?.deck;
  useEffect(() => {
    if (!deck) return;
    const hasMath = deck.cards.some(
      (c) =>
        hasMathSyntax(c.front) ||
        hasMathSyntax(c.back) ||
        (c.hint ? hasMathSyntax(c.hint) : false),
    );
    if (hasMath) {
      void preloadKatex();
    }
  }, [deck]);
  const progressMap = data?.progress ?? {};
  const stats = data?.stats;

  const cardsById = useMemo(() => {
    const map = new Map<string, FlashcardItem>();
    for (const card of deck?.cards ?? []) {
      map.set(card.id, card);
    }
    return map;
  }, [deck?.cards]);

  const buildQueue = useCallback(
    (source: DeckDocumentResponse, includeAll: boolean): string[] => {
      const cards = source.deck.cards;
      if (includeAll) {
        return cards.map((c) => c.id);
      }
      const due = cards
        .filter((c) => {
          const p = source.progress[c.id];
          return !p || p.isDue || p.state === "new";
        })
        .sort((a, b) => {
          const pa = source.progress[a.id];
          const pb = source.progress[b.id];
          const prio = (p?: FlashcardProgressRecord) =>
            !p || p.state === "new"
              ? 2
              : p.state === "learning" || p.state === "relearning"
                ? 0
                : 1;
          const diff = prio(pa) - prio(pb);
          if (diff !== 0) return diff;
          return (pa?.dueAt ?? "").localeCompare(pb?.dueAt ?? "");
        });
      return due.map((c) => c.id);
    },
    [],
  );

  // Initialize queue once deck loads
  useEffect(() => {
    if (data && queueIds === null) {
      setQueueIds(buildQueue(data, practiceAllMode));
      setCurrentIndex(0);
      setFlipped(false);
      setHasRevealed(false);
      setHintShown(false);
    }
  }, [data, queueIds, practiceAllMode, buildQueue]);

  const startSession = useCallback(
    (includeAll: boolean) => {
      if (!data) return;
      setPracticeAllMode(includeAll);
      setQueueIds(buildQueue(data, includeAll));
      setCurrentIndex(0);
      setFlipped(false);
      setHasRevealed(false);
      setHintShown(false);
      setSessionCounts({ again: 0, hard: 0, good: 0, easy: 0 });
      setActiveTab("study");
    },
    [data, buildQueue],
  );

  const reviewMutation = useMutation({
    mutationFn: ({
      cardId,
      rating,
      missReasons,
      userNote,
    }: {
      cardId: string;
      rating: FlashcardRating;
      missReasons?: FlashcardMissReason[];
      userNote?: string | null;
    }) => reviewFlashcard(doc.id, { cardId, rating, missReasons, userNote }),
    onSuccess: (res) => {
      queryClient.setQueryData<DeckDocumentResponse>(
        documentKeys.deck(doc.id),
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            progress: {
              ...prev.progress,
              [res.cardId]: res.progress,
            },
            stats: res.stats,
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: ["analytics", "mistakes"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save review.");
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => resetDeckProgress(doc.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(documentKeys.deck(doc.id), updated);
      setPracticeAllMode(false);
      setQueueIds(buildQueue(updated, false));
      setCurrentIndex(0);
      setFlipped(false);
      setHasRevealed(false);
      setHintShown(false);
      setSessionCounts({ again: 0, hard: 0, good: 0, easy: 0 });
      toast.success("Deck progress reset.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not reset progress.");
    },
  });

  const patchMutation = useMutation({
    mutationFn: (input: { operations: DeckPatchOperation[]; changeSummary?: string }) => {
      const version = data?.document.version ?? doc.version;
      return patchDeck(doc.id, version, input.operations, input.changeSummary);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(documentKeys.deck(doc.id), updated);
      queryClient.setQueryData(documentKeys.detail(doc.id), updated.document);
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      setQueueIds(buildQueue(updated, practiceAllMode));
      setCurrentIndex(0);
      setFlipped(false);
      setHasRevealed(false);
      setHintShown(false);
      setAddingCard(false);
      setEditingCardId(null);
      toast.success("Flashcard deck updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not update deck.");
    },
  });

  const activeQueue = queueIds ?? [];
  const currentCardId =
    currentIndex < activeQueue.length ? activeQueue[currentIndex] : null;
  const currentCard = currentCardId ? cardsById.get(currentCardId) ?? null : null;
  const currentProgress = currentCardId ? progressMap[currentCardId] : undefined;
  const intervalPreview = useMemo(
    () => previewIntervalsForProgress(currentProgress),
    [currentProgress],
  );

  const toggleFlip = useCallback(() => {
    setFlipped((prev) => {
      const next = !prev;
      if (next) setHasRevealed(true);
      return next;
    });
  }, []);

  const handleRate = useCallback(
    (rating: FlashcardRating) => {
      if (!currentCard || !hasRevealed) return;
      const ratedId = currentCard.id;
      const trimmedNote = missNote.trim() || null;
      reviewMutation.mutate({
        cardId: ratedId,
        rating,
        ...(selectedMissReasons.length > 0
          ? { missReasons: selectedMissReasons }
          : {}),
        ...(trimmedNote ? { userNote: trimmedNote } : {}),
      });
      setSessionCounts((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));

      if (rating === "again") {
        // Re-queue at end of current session so the student recalls it before finishing
        setQueueIds((prev) => (prev ? [...prev, ratedId] : [ratedId]));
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
    [currentCard, hasRevealed, reviewMutation, selectedMissReasons, missNote],
  );

  // Keyboard shortcuts for study mode
  useEffect(() => {
    if (activeTab !== "study" || !currentCard) return;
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
      if (event.key.toLowerCase() === "h" && !flipped && currentCard.hint) {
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
  }, [activeTab, currentCard, flipped, hasRevealed, toggleFlip, handleRate]);

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const c of deck?.cards ?? []) {
      if (c.topic) set.add(c.topic);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [deck?.cards]);

  const filteredBrowseCards = useMemo(() => {
    const q = browseSearch.trim().toLowerCase();
    return (deck?.cards ?? []).filter((c) => {
      if (selectedTopic !== "all" && (c.topic ?? "") !== selectedTopic) {
        return false;
      }
      if (!q) return true;
      return (
        c.front.toLowerCase().includes(q) ||
        c.back.toLowerCase().includes(q) ||
        (c.topic ?? "").toLowerCase().includes(q) ||
        (c.hint ?? "").toLowerCase().includes(q)
      );
    });
  }, [deck?.cards, browseSearch, selectedTopic]);

  const openAddCard = () => {
    setEditingCardId(null);
    setDraftFront("");
    setDraftBack("");
    setDraftHint("");
    setDraftTopic("");
    setAddingCard(true);
  };

  const openEditCard = (card: FlashcardItem) => {
    setAddingCard(false);
    setEditingCardId(card.id);
    setDraftFront(card.front);
    setDraftBack(card.back);
    setDraftHint(card.hint ?? "");
    setDraftTopic(card.topic ?? "");
  };

  const handleSaveCard = () => {
    const front = draftFront.trim();
    const back = draftBack.trim();
    if (!front || !back) {
      toast.error("Both front and back are required.");
      return;
    }
    const hint = draftHint.trim() || undefined;
    const topic = draftTopic.trim() || undefined;

    if (addingCard) {
      const existingIds = new Set((deck?.cards ?? []).map((c) => c.id));
      let nextNum = (deck?.cards.length ?? 0) + 1;
      let newId = `c${nextNum}`;
      while (existingIds.has(newId)) {
        nextNum += 1;
        newId = `c${nextNum}`;
      }
      patchMutation.mutate({
        operations: [
          {
            op: "add_card",
            card: { id: newId, front, back, ...(hint ? { hint } : {}), ...(topic ? { topic } : {}) },
          },
        ],
        changeSummary: `Added card ${newId}`,
      });
    } else if (editingCardId) {
      const existing = cardsById.get(editingCardId);
      patchMutation.mutate({
        operations: [
          {
            op: "update_card",
            cardId: editingCardId,
            card: {
              ...(existing ?? { id: editingCardId }),
              id: editingCardId,
              front,
              back,
              hint,
              topic,
            },
          },
        ],
        changeSummary: `Updated card ${editingCardId}`,
      });
    }
  };

  if (deckQuery.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background text-[13px] text-muted-foreground">
        Loading flashcard deck…
      </div>
    );
  }

  if (deckQuery.isError || !deck || !stats) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-background p-6 text-center">
        <p className="m-0 text-[14px] font-medium text-foreground">
          Could not load flashcard deck
        </p>
        <p className="m-0 text-[12.5px] text-secondary">
          {deckQuery.error instanceof Error
            ? deckQuery.error.message
            : "Please try refreshing."}
        </p>
        <Button type="button" onClick={() => void deckQuery.refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  const totalReviewedThisSession =
    sessionCounts.again + sessionCounts.hard + sessionCounts.good + sessionCounts.easy;
  const sessionProgressPct =
    activeQueue.length > 0
      ? Math.min(100, Math.round((currentIndex / activeQueue.length) * 100))
      : 100;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-none border-t border-border bg-background md:rounded-xl md:border">
      {/* Top Deck Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/60 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10.5px] font-semibold tracking-wide text-primary-text">
              <Layers className="h-3 w-3" aria-hidden="true" />
              FLASHCARDS
            </span>
            {deck.subject ? (
              <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-secondary">
                {deck.subject}
              </span>
            ) : null}
            <span className="text-[11.5px] text-muted-foreground tabular-nums">
              {stats.totalCards} {stats.totalCards === 1 ? "card" : "cards"}
            </span>
          </div>
          {deck.description ? (
            <p className="m-0 line-clamp-1 text-[12px] text-secondary">
              {deck.description}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Stats summary pills */}
          <div className="hidden items-center gap-1.5 text-[11.5px] tabular-nums lg:flex">
            <span className="rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 font-medium text-rose-600 dark:text-rose-400">
              {stats.dueNow} due
            </span>
            <span className="rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 font-medium text-sky-600 dark:text-sky-400">
              {stats.newCount} new
            </span>
            <span className="rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 font-medium text-primary-text">
              {stats.masteredCount} mastered
            </span>
            {stats.strugglingCount > 0 ? (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                {stats.strugglingCount} struggling
              </span>
            ) : null}
          </div>

          {/* Study / All Cards segmented toggle */}
          <div
            role="tablist"
            aria-label="Deck view mode"
            className="inline-flex rounded-lg border border-border bg-surface-elevated p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "study"}
              onClick={() => setActiveTab("study")}
              className={cn(
                "cursor-pointer rounded-md border-0 px-3 py-1 text-[12px] font-medium transition-colors",
                activeTab === "study"
                  ? "bg-background text-foreground shadow-2xs"
                  : "bg-transparent text-secondary hover:text-foreground",
              )}
            >
              Study
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "browse"}
              onClick={() => setActiveTab("browse")}
              className={cn(
                "cursor-pointer rounded-md border-0 px-3 py-1 text-[12px] font-medium transition-colors",
                activeTab === "browse"
                  ? "bg-background text-foreground shadow-2xs"
                  : "bg-transparent text-secondary hover:text-foreground",
              )}
            >
              All Cards ({stats.totalCards})
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {activeTab === "study" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-8">
          {currentCard ? (
            <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between gap-5">
              {/* Session Progress Bar */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-[12px] text-secondary tabular-nums">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">
                      Card {Math.min(currentIndex + 1, activeQueue.length)} of{" "}
                      {activeQueue.length}
                    </span>
                    {practiceAllMode ? (
                      <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-[10.5px] text-muted-foreground">
                        Practice all
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    {currentCard.topic ? (
                      <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[11px] text-secondary">
                        {currentCard.topic}
                      </span>
                    ) : null}
                    {currentProgress?.isStruggling ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-medium text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Struggling{currentProgress.lapses >= 2 ? ` (${currentProgress.lapses} lapses)` : ""}
                      </span>
                    ) : null}
                    {(() => {
                      const badge = getCardStatusBadge(currentProgress);
                      return (
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10.5px] font-medium",
                            badge.className,
                          )}
                        >
                          {badge.label}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${sessionProgressPct}%` }}
                  />
                </div>
              </div>

              {/* 3D Flipping Flashcard Surface */}
              <div className="flex flex-1 flex-col justify-center">
                <div
                  key={`${currentCard.id}-${currentIndex}`}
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
                    {/* Front Face */}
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
                          {currentCard.hint ? (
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
                          <RichMarkdown text={currentCard.front} />
                        </div>

                        {currentCard.code ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="select-text"
                          >
                            <CodeBlock
                              content={currentCard.code.content}
                              language={currentCard.code.language}
                              filename={currentCard.code.filename}
                            />
                          </div>
                        ) : null}

                        {hintShown && currentCard.hint ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mt-1 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-[13px] text-foreground select-text"
                          >
                            <span className="mr-1.5 font-semibold text-amber-700 dark:text-amber-400">
                              Hint:
                            </span>
                            <RichMarkdown text={currentCard.hint} inline />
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

                    {/* Back Face */}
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
                          <RichMarkdown text={currentCard.back} />
                        </div>
                      </div>

                      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 pt-4">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-border/40 bg-primary-soft/60 px-3 py-1 text-[11.5px] font-medium text-primary-text">
                          Rate how well you recalled this below
                        </span>
                        <a
                          href={
                            buildFlashcardCoachDeepLinks({
                              documentId: doc.id,
                              deckTitle: deck.title,
                              cardId: currentCard.id,
                              front: currentCard.front,
                              missReasons:
                                selectedMissReasons.length > 0
                                  ? selectedMissReasons
                                  : currentProgress?.lastMissReasons,
                              userNote:
                                missNote.trim() || currentProgress?.lastUserNote,
                            }).claudeUrl
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-secondary no-underline transition-colors hover:border-primary-border hover:text-foreground"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Explain with AI
                          <ExternalLink className="h-2.5 w-2.5 opacity-70" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Bar (Flip or Rate + Optional 1-tap Miss Reason) */}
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
                    {/* Collapsible Optional Multi-Select Miss Reasons & Note */}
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
                        {currentProgress?.lastUserNote ? (
                          <span className="line-clamp-1 text-[11.5px] text-secondary">
                            <span className="font-medium text-amber-600 dark:text-amber-400">
                              Previous note:
                            </span>{" "}
                            “{currentProgress.lastUserNote}”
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
                        ) : currentProgress?.lastUserNote ? (
                          <p className="m-0 text-[11.5px] text-secondary">
                            <span className="font-medium text-amber-600 dark:text-amber-400">
                              Previous note:
                            </span>{" "}
                            “{currentProgress.lastUserNote}”
                          </p>
                        ) : null}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {RATING_META.map((item) => (
                        <button
                          key={item.rating}
                          type="button"
                          title={`Next review in ${intervalPreview[item.rating]}`}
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
            /* Caught Up / Session Complete State */
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 text-center">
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
                    ? "Session complete!"
                    : "You're all caught up!"}
                </h2>
                <p className="m-0 text-[13.5px] leading-relaxed text-secondary">
                  {totalReviewedThisSession > 0
                    ? `You reviewed ${totalReviewedThisSession} ${totalReviewedThisSession === 1 ? "card" : "cards"} in this session. Your next intervals have been scheduled.`
                    : `All ${stats.totalCards} cards in this deck are scheduled for future review.`}
                </p>
              </div>

              {totalReviewedThisSession > 0 ? (
                <div className="grid w-full grid-cols-4 gap-2 rounded-xl border border-border bg-surface p-3 tabular-nums">
                  {(
                    [
                      { label: "Again", count: sessionCounts.again, cls: "text-rose-600 dark:text-rose-400" },
                      { label: "Hard", count: sessionCounts.hard, cls: "text-amber-600 dark:text-amber-400" },
                      { label: "Good", count: sessionCounts.good, cls: "text-primary-text" },
                      { label: "Easy", count: sessionCounts.easy, cls: "text-sky-600 dark:text-sky-400" },
                    ] as const
                  ).map((row) => (
                    <div key={row.label} className="flex flex-col items-center gap-0.5">
                      <span className={cn("text-[18px] font-semibold", row.cls)}>
                        {row.count}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{row.label}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => startSession(true)}
                >
                  Practice All Cards ({stats.totalCards})
                </Button>
                <Button
                  type="button"
                  onClick={() => setActiveTab("browse")}
                >
                  Browse Cards
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={resetMutation.isPending}
                  onClick={() => resetMutation.mutate()}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset Progress
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Browse & Edit Tab */
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={browseSearch}
                  onChange={(e) => setBrowseSearch(e.target.value)}
                  placeholder="Search cards..."
                  className="pl-8 text-[13px]"
                />
              </div>

              {topics.length > 0 ? (
                <select
                  aria-label="Filter cards by topic"
                  value={selectedTopic}
                  onChange={(e) => setSelectedTopic(e.target.value)}
                  className="h-9 rounded-lg border border-border bg-surface px-2.5 text-[12.5px] text-foreground"
                >
                  <option value="all">All topics</option>
                  {topics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : null}

              <Button type="button" variant="primary" onClick={openAddCard}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Card
              </Button>
            </div>

            {/* Inline Add / Edit Card Form */}
            {addingCard || editingCardId ? (
              <div className="rounded-xl border border-primary-border bg-surface p-4 shadow-xs">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="m-0 text-[13.5px] font-semibold text-foreground">
                    {addingCard ? "New Flashcard" : `Edit Card (${editingCardId})`}
                  </h3>
                  <button
                    type="button"
                    aria-label="Close card editor"
                    onClick={() => {
                      setAddingCard(false);
                      setEditingCardId(null);
                    }}
                    className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-secondary hover:bg-surface-hover hover:text-foreground"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="grid gap-3">
                  <label className="block text-[12px] font-medium text-secondary">
                    Front (Markdown + KaTeX supported)
                    <textarea
                      value={draftFront}
                      onChange={(e) => setDraftFront(e.target.value)}
                      rows={2}
                      placeholder="e.g. What is the time complexity of binary search?"
                      className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="block text-[12px] font-medium text-secondary">
                    Back
                    <textarea
                      value={draftBack}
                      onChange={(e) => setDraftBack(e.target.value)}
                      rows={3}
                      placeholder="e.g. $O(\log n)$ time and $O(1)$ space iteratively."
                      className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground focus:border-primary focus:outline-none"
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-[12px] font-medium text-secondary">
                      Hint (optional)
                      <Input
                        value={draftHint}
                        onChange={(e) => setDraftHint(e.target.value)}
                        placeholder="Optional memory cue"
                        className="mt-1 text-[13px]"
                      />
                    </label>
                    <label className="block text-[12px] font-medium text-secondary">
                      Topic (optional)
                      <Input
                        value={draftTopic}
                        onChange={(e) => setDraftTopic(e.target.value)}
                        placeholder="e.g. Algorithms"
                        className="mt-1 text-[13px]"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      onClick={() => {
                        setAddingCard(false);
                        setEditingCardId(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={patchMutation.isPending}
                      onClick={handleSaveCard}
                    >
                      {patchMutation.isPending ? "Saving…" : "Save Card"}
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Card List */}
            <div className="flex flex-col gap-2.5">
              {filteredBrowseCards.map((card, idx) => {
                const badge = getCardStatusBadge(progressMap[card.id]);
                return (
                  <div
                    key={card.id}
                    className="rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border/80"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          #{idx + 1}
                        </span>
                        {card.topic ? (
                          <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[10.5px] text-secondary">
                            {card.topic}
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10.5px] font-medium",
                            badge.className,
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Edit card ${card.id}`}
                          onClick={() => openEditCard(card)}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {deck.cards.length > 1 ? (
                          <button
                            type="button"
                            aria-label={`Delete card ${card.id}`}
                            disabled={patchMutation.isPending}
                            onClick={() =>
                              patchMutation.mutate({
                                operations: [{ op: "remove_card", cardId: card.id }],
                                changeSummary: `Removed card ${card.id}`,
                              })
                            }
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary hover:bg-destructive-bg hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="text-[13.5px] font-medium text-foreground">
                        <RichMarkdown text={card.front} />
                      </div>
                      <div className="border-t border-border/60 pt-2 text-[13px] text-secondary sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
                        <RichMarkdown text={card.back} />
                      </div>
                    </div>
                  </div>
                );
              })}
              {filteredBrowseCards.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-muted-foreground">
                  No cards match your filter.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
