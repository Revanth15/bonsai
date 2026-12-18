import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkCheck,
  CheckCircle2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildFlashcardCoachDeepLinks,
  type DeckDocumentResponse,
  type DeckDocumentV1,
  type DeckPatchOperation,
  type DocumentMetadata,
  type FlashcardItem,
  type FlashcardMissReason,
  type FlashcardProgressRecord,
  type FlashcardRating,
} from "../../../../../../packages/contracts/src/index";
import { HashtagList } from "@/components/hashtag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  RichMarkdown,
  hasMathSyntax,
  preloadKatex,
} from "@/components/quiz/rich-content";
import {
  FlashcardRatingBar,
  FlashcardStack,
  type ExitingCardSnapshot,
  type StackRatingOption,
} from "@/components/deck/flashcard-stack";
import {
  documentKeys,
  getDeck,
  patchDeck,
  resetDeckProgress,
  reviewFlashcard,
} from "@/lib/api";
import { cn } from "@/lib/utils";

export interface PublicDeckSessionSummary {
  reviewedCount: number;
  missedCardIds: string[];
  sessionCounts: Record<FlashcardRating, number>;
}

interface DeckPlayerProps {
  document: DocumentMetadata;
  publicDeck?: DeckDocumentV1;
  authenticated?: boolean;
  onSaveAndTrack?: (summary: PublicDeckSessionSummary) => void;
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

export function DeckPlayer({
  document: doc,
  publicDeck,
  authenticated = false,
  onSaveAndTrack,
}: DeckPlayerProps) {
  const isPublic = Boolean(publicDeck);
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"study" | "browse">(() => {
    if (isPublic) return "study";
    try {
      if (
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("mode") === "edit"
      ) {
        return "browse";
      }
    } catch {
      // ignore
    }
    return "study";
  });
  const [practiceAllMode, setPracticeAllMode] = useState(isPublic);
  const [publicMissedIds, setPublicMissedIds] = useState<string[]>([]);
  const [publicProgress, setPublicProgress] = useState<
    Record<string, FlashcardProgressRecord>
  >({});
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
  const [hoveredRating, setHoveredRating] = useState<StackRatingOption | null>(
    null,
  );
  const [dragPreviewRating, setDragPreviewRating] =
    useState<StackRatingOption | null>(null);
  const [exitingCard, setExitingCard] = useState<ExitingCardSnapshot | null>(
    null,
  );
  const exitTimerRef = useRef<number | null>(null);
  const studyStackRef = useRef<HTMLDivElement | null>(null);
  const browseToolbarRef = useRef<HTMLDivElement | null>(null);
  const browseCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const fanOutOriginRectRef = useRef<DOMRect | null>(null);
  const gatherFromRectsRef = useRef<DOMRect[] | null>(null);
  const [sessionCounts, setSessionCounts] = useState<Record<FlashcardRating, number>>({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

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
    enabled: !isPublic,
  });

  const publicData = useMemo<DeckDocumentResponse | undefined>(() => {
    if (!publicDeck) return undefined;
    const totalCards = publicDeck.cards.length;
    let masteredCount = 0;
    let learningCount = 0;
    let newCount = 0;
    for (const card of publicDeck.cards) {
      const p = publicProgress[card.id];
      if (!p || p.state === "new") newCount += 1;
      else if (p.state === "learning" || p.state === "relearning") learningCount += 1;
      else if (p.intervalDays >= 4) masteredCount += 1;
    }
    return {
      document: doc,
      deck: publicDeck,
      progress: publicProgress,
      stats: {
        totalCards,
        dueNow: Math.max(0, totalCards - masteredCount),
        newCount,
        learningCount,
        reviewCount: Math.max(0, totalCards - newCount - learningCount),
        masteredCount,
        strugglingCount: publicMissedIds.length,
      },
    };
  }, [publicDeck, doc, publicProgress, publicMissedIds.length]);

  const data = isPublic ? publicData : deckQuery.data;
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
    (includeAll: boolean, shuffle = false) => {
      if (!data) return;
      setPracticeAllMode(includeAll);
      const nextQueue = buildQueue(data, includeAll);
      if (shuffle && nextQueue.length > 1) {
        for (let i = nextQueue.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [nextQueue[i], nextQueue[j]] = [nextQueue[j], nextQueue[i]];
        }
      }
      setQueueIds(nextQueue);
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
    mutationFn: (input: {
      operations: DeckPatchOperation[];
      changeSummary?: string;
      successMessage?: string;
      deletedCard?: {
        card: FlashcardItem;
        index: number;
      };
    }) => {
      const latest = queryClient.getQueryData<DeckDocumentResponse>(
        documentKeys.deck(doc.id),
      );
      const version =
        latest?.document.version ?? data?.document.version ?? doc.version;
      return patchDeck(doc.id, version, input.operations, input.changeSummary);
    },
    onSuccess: (updated, variables) => {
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

      if (variables.deletedCard) {
        const { card: removedCard, index: removedIndex } =
          variables.deletedCard;
        toast.success("Flashcard deleted.", {
          duration: 8000,
          action: {
            label: "Undo",
            onClick: () => {
              patchMutation.mutate({
                operations: [
                  {
                    op: "add_card",
                    card: removedCard,
                    index: removedIndex,
                  },
                ],
                changeSummary: `Restored card ${removedCard.id}`,
                successMessage: "Flashcard restored.",
              });
            },
          },
        });
      } else {
        toast.success(variables.successMessage ?? "Flashcard deck updated.");
      }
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
    (
      rating: StackRatingOption,
      dragMeta?: { x: number; y?: number; rotate: number },
    ) => {
      if (!currentCard || !hasRevealed) return;
      const ratedId = currentCard.id;
      const trimmedNote = missNote.trim() || null;

      setExitingCard({
        uid: `${ratedId}-${currentIndex}-${Date.now()}`,
        front: currentCard.front,
        back: currentCard.back,
        wasFlipped: flipped,
        direction: rating,
        startX: dragMeta?.x ?? 0,
        startY: dragMeta?.y ?? 0,
        startRotate: dragMeta?.rotate ?? 0,
      });
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      exitTimerRef.current = window.setTimeout(() => {
        setExitingCard(null);
      }, 360);

      if (isPublic) {
        const nowIso = new Date().toISOString();
        setPublicProgress((prev) => {
          const existing = prev[ratedId];
          const prevLapses = existing?.lapses ?? 0;
          const nextState: FlashcardProgressRecord = {
            cardId: ratedId,
            easeFactor:
              rating === "again"
                ? Math.max(1.3, (existing?.easeFactor ?? 2.5) - 0.2)
                : rating === "easy"
                  ? Math.min(3.5, (existing?.easeFactor ?? 2.5) + 0.15)
                  : (existing?.easeFactor ?? 2.5),
            intervalDays:
              rating === "again" ? TEN_MINUTES_DAYS : rating === "easy" ? 4 : 1,
            repetitions: rating === "again" ? 0 : (existing?.repetitions ?? 0) + 1,
            lapses: rating === "again" ? prevLapses + 1 : prevLapses,
            state: rating === "again" ? "relearning" : "review",
            lastRating: rating,
            lastMissReason: selectedMissReasons[0] ?? null,
            lastMissReasons: selectedMissReasons,
            lastUserNote: trimmedNote,
            isStruggling: rating === "again",
            lastReviewedAt: nowIso,
            dueAt: nowIso,
            isDue: rating === "again",
          };
          return { ...prev, [ratedId]: nextState };
        });
        if (rating === "again") {
          setPublicMissedIds((prev) =>
            prev.includes(ratedId) ? prev : [...prev, ratedId],
          );
        }
      } else {
        reviewMutation.mutate({
          cardId: ratedId,
          rating,
          ...(selectedMissReasons.length > 0
            ? { missReasons: selectedMissReasons }
            : {}),
          ...(trimmedNote ? { userNote: trimmedNote } : {}),
        });
      }
      setSessionCounts((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));

      if (rating === "again") {
        // Re-queue at end of current session so the student recalls it before finishing
        setQueueIds((prev) => (prev ? [...prev, ratedId] : [ratedId]));
      }
      setCurrentIndex((i) => i + 1);
      setFlipped(false);
      setHasRevealed(false);
      setHintShown(false);
      setHoveredRating(null);
      setDragPreviewRating(null);
      setSelectedMissReasons([]);
      setMissNote("");
      setMissPanelOpen(false);
      setShowNoteInput(false);
    },
    [
      isPublic,
      currentCard,
      currentIndex,
      flipped,
      hasRevealed,
      reviewMutation,
      selectedMissReasons,
      missNote,
    ],
  );

  // Keyboard shortcuts for study mode
  useEffect(() => {
    if (activeTab !== "study" || !currentCard) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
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
          handleRate("good");
        } else if (event.key === "3") {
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

  const handleEnterEditMode = useCallback(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!prefersReducedMotion && studyStackRef.current) {
      const activeCardEl =
        studyStackRef.current.querySelector<HTMLElement>(
          '[data-testid="flashcard-drag-shell"]',
        ) ?? studyStackRef.current;
      fanOutOriginRectRef.current = activeCardEl.getBoundingClientRect();
    } else {
      fanOutOriginRectRef.current = null;
    }
    gatherFromRectsRef.current = null;
    setActiveTab("browse");
  }, []);

  const handleExitEditMode = useCallback(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!prefersReducedMotion) {
      const rects: DOMRect[] = [];
      for (const card of filteredBrowseCards.slice(0, 6)) {
        const el = browseCardRefs.current.get(card.id);
        if (el) rects.push(el.getBoundingClientRect());
      }
      gatherFromRectsRef.current = rects.length > 0 ? rects : null;
    } else {
      gatherFromRectsRef.current = null;
    }
    fanOutOriginRectRef.current = null;
    setActiveTab("study");
    setAddingCard(false);
    setEditingCardId(null);
  }, [filteredBrowseCards]);

  // FLIP fan-out animation: Study stack -> Edit card list
  useLayoutEffect(() => {
    if (activeTab !== "browse" || !fanOutOriginRectRef.current) return;
    const originRect = fanOutOriginRectRef.current;
    fanOutOriginRectRef.current = null;

    const animations: Animation[] = [];
    const styledEls: HTMLElement[] = [];

    if (browseToolbarRef.current) {
      animations.push(
        browseToolbarRef.current.animate(
          [
            { opacity: 0, transform: "translate3d(0, -6px, 0)" },
            { opacity: 1, transform: "translate3d(0, 0, 0)" },
          ],
          {
            duration: 180,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "both",
          },
        ),
      );
    }

    const MAX_FAN_CARDS = 8;
    const cardsToAnimate = filteredBrowseCards.slice(0, MAX_FAN_CARDS);

    cardsToAnimate.forEach((card, idx) => {
      const el = browseCardRefs.current.get(card.id);
      if (!el) return;

      const targetRect = el.getBoundingClientRect();
      const stackYOffset = idx === 0 ? 0 : idx <= 5 ? -10 * idx : -54;
      const stackScale =
        idx === 0 ? 0.96 : Math.max(0.76, 1 - idx * 0.045);
      const startOpacity =
        idx === 0 ? 1 : idx <= 5 ? Math.max(0.3, 0.95 - (idx - 1) * 0.16) : 0;

      const dx =
        originRect.left +
        originRect.width / 2 -
        (targetRect.left + targetRect.width / 2);
      const dy =
        originRect.top + stackYOffset + Math.min(20, idx * 3) - targetRect.top;

      el.style.position = "relative";
      el.style.zIndex = String(MAX_FAN_CARDS - idx);
      el.style.willChange = "transform, opacity";
      styledEls.push(el);

      const clearInlineStyles = () => {
        el.style.position = "";
        el.style.zIndex = "";
        el.style.willChange = "";
      };

      const anim = el.animate(
        [
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(${stackScale})`,
            borderRadius: "24px",
            opacity: startOpacity,
          },
          {
            transform: "translate3d(0, 0, 0) scale(1)",
            borderRadius: "12px",
            opacity: 1,
          },
        ],
        {
          duration: 240 + Math.min(idx, 5) * 16,
          delay: idx * 18,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "both",
        },
      );
      anim.onfinish = clearInlineStyles;
      anim.oncancel = clearInlineStyles;
      animations.push(anim);
    });

    return () => {
      for (const anim of animations) anim.cancel();
      for (const el of styledEls) {
        el.style.position = "";
        el.style.zIndex = "";
        el.style.willChange = "";
      }
    };
  }, [activeTab, filteredBrowseCards]);

  // Reverse FLIP gather animation: Edit card list -> Study stack
  useLayoutEffect(() => {
    if (
      activeTab !== "study" ||
      !gatherFromRectsRef.current ||
      !studyStackRef.current
    ) {
      return;
    }
    const fromRects = gatherFromRectsRef.current;
    gatherFromRectsRef.current = null;

    const animations: Animation[] = [];
    const enterWrapper = studyStackRef.current.querySelector<HTMLElement>(
      ".flashcard-stack-enter",
    );
    if (enterWrapper) {
      enterWrapper.style.animation = "none";
    }

    const activeCardEl = studyStackRef.current.querySelector<HTMLElement>(
      '[data-testid="flashcard-drag-shell"]',
    );

    if (activeCardEl && fromRects[0]) {
      const targetRect = activeCardEl.getBoundingClientRect();
      const dx =
        fromRects[0].left +
        fromRects[0].width / 2 -
        (targetRect.left + targetRect.width / 2);
      const dy = fromRects[0].top - targetRect.top;
      animations.push(
        activeCardEl.animate(
          [
            {
              transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.97)`,
              opacity: 0.92,
            },
            {
              transform: "translate3d(0, 0, 0) scale(1)",
              opacity: 1,
            },
          ],
          {
            duration: 230,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          },
        ),
      );
    }

    for (let i = 0; i < 5; i += 1) {
      const layerEl = studyStackRef.current.querySelector<HTMLElement>(
        `[data-testid="flashcard-stack-layer-${i}"]`,
      );
      const fromRect = fromRects[i + 1];
      if (!layerEl || !fromRect) continue;

      const targetRect = layerEl.getBoundingClientRect();
      const layerBaseOffsetY = -10 * (i + 1);
      const dx =
        fromRect.left +
        fromRect.width / 2 -
        (targetRect.left + targetRect.width / 2);
      const dy = fromRect.top - targetRect.top + layerBaseOffsetY;
      const computed = window.getComputedStyle(layerEl);
      const finalTransform =
        computed.transform === "none" ? "translate3d(0, 0, 0)" : computed.transform;
      const finalOpacity = Number.parseFloat(computed.opacity) || 1;

      animations.push(
        layerEl.animate(
          [
            {
              transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.94)`,
              opacity: Math.min(0.85, finalOpacity),
            },
            {
              transform: finalTransform,
              opacity: finalOpacity,
            },
          ],
          {
            duration: 220 + i * 16,
            delay: i * 12,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          },
        ),
      );
    }

    return () => {
      for (const anim of animations) anim.cancel();
      if (enterWrapper) {
        enterWrapper.style.animation = "";
      }
    };
  }, [activeTab]);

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
    if (editingCardId === card.id) {
      setEditingCardId(null);
      return;
    }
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

  if (!isPublic && deckQuery.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-none border-t border-border bg-background text-[13px] text-muted-foreground md:rounded-2xl md:border">
        Loading flashcard deck…
      </div>
    );
  }

  if ((!isPublic && deckQuery.isError) || !deck || !stats) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-none border-t border-border bg-background p-6 text-center md:rounded-2xl md:border">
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
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-none border-t border-border bg-background md:rounded-2xl md:border">
      {/* Top Deck Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/60 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            {deck.subject ? (
              <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-secondary">
                {deck.subject}
              </span>
            ) : null}
            <span className="text-[11.5px] text-muted-foreground tabular-nums">
              {stats.totalCards} {stats.totalCards === 1 ? "card" : "cards"}
            </span>
            {doc.tags.length > 0 ? (
              <HashtagList tags={doc.tags} size="xs" />
            ) : null}
          </div>
          {deck.description ? (
            <p className="m-0 line-clamp-1 text-[12px] text-secondary">
              {deck.description}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Stats summary */}
          <div
            className="mr-1 hidden items-center gap-2 text-[12px] tabular-nums lg:flex"
            title={`${stats.dueNow} due · ${stats.newCount} new · ${stats.masteredCount}/${stats.totalCards} mastered${stats.strugglingCount > 0 ? ` · ${stats.strugglingCount} struggling` : ""}`}
          >
            {stats.dueNow > 0 ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500 ring-[3px] ring-rose-500/15 dark:bg-rose-400 dark:ring-rose-400/15"
                />
                {stats.dueNow} due
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-medium text-primary-text">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary ring-[3px] ring-primary/15"
                />
                All caught up
              </span>
            )}
            <span aria-hidden="true" className="text-border-strong">
              ·
            </span>
            <span className="text-muted-foreground">
              {stats.masteredCount}/{stats.totalCards} mastered
            </span>
            {stats.strugglingCount > 0 ? (
              <>
                <span aria-hidden="true" className="text-border-strong">
                  ·
                </span>
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  {stats.strugglingCount} struggling
                </span>
              </>
            ) : null}
          </div>

          {/* Cram Shuffle (public mode) + Edit / Browse Cards toggle */}
          {isPublic && activeTab === "study" ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              data-testid="shared-deck-shuffle-btn"
              onClick={() => startSession(true, true)}
              title="Shuffle & cram all cards"
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Shuffle</span>
            </Button>
          ) : null}

          {activeTab === "study" ? (
            <Button
              type="button"
              size="sm"
              onClick={handleEnterEditMode}
            >
              {isPublic ? (
                <>
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  All cards
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={handleExitEditMode}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Study
            </Button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      {activeTab === "study" ? (
        <div className="library-scroll flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-3.5 py-4 sm:px-8 sm:py-6">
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

              {/* Animated Stacked Flashcard Surface */}
              <div
                ref={studyStackRef}
                className="flex flex-1 flex-col justify-center"
              >
                <FlashcardStack
                  cardKey={`${currentCard.id}-${currentIndex}`}
                  card={currentCard}
                  upcomingCardKeys={activeQueue
                    .slice(currentIndex + 1, currentIndex + 6)
                    .map((id, offset) => `${id}-${currentIndex + 1 + offset}`)}
                  flipped={flipped}
                  hasRevealed={hasRevealed}
                  hintShown={hintShown}
                  showSwipeHint={currentIndex === 0}
                  intervals={intervalPreview}
                  activeHighlight={dragPreviewRating ?? hoveredRating}
                  exitingCard={exitingCard}
                  coachUrl={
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
                  onToggleFlip={toggleFlip}
                  onToggleHint={() => setHintShown((v) => !v)}
                  onSwipeRate={(rating, dragMeta) => handleRate(rating, dragMeta)}
                  onDragPreviewChange={setDragPreviewRating}
                />
              </div>

              {/* Action Bar (Fixed baseline height so flipping never shifts the card stack) */}
              <div className="flex min-h-[124px] flex-col justify-end gap-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:min-h-[118px] sm:pb-2">
                {!hasRevealed ? (
                  <>
                    <div aria-hidden="true" className="min-h-[28px]" />
                    <div className="flex flex-col gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        onClick={toggleFlip}
                        className="min-h-[54px] w-full rounded-xl text-[14px] font-medium sm:h-12 sm:min-h-0"
                      >
                        Reveal answer
                      </Button>
                      <p className="m-0 text-center text-[11px] text-muted-foreground">
                        <span className="sm:hidden">Tap card to reveal answer</span>
                        <span className="hidden sm:inline">
                          Click card or press Space to reveal answer
                        </span>
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Collapsible Optional Multi-Select Miss Reasons & Note */}
                    {!missPanelOpen ? (
                      <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-2 px-0.5">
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

                    <FlashcardRatingBar
                      intervals={intervalPreview}
                      activeHighlight={dragPreviewRating ?? hoveredRating}
                      disabled={!isPublic && reviewMutation.isPending}
                      onSelect={(rating) => handleRate(rating)}
                      onHoverChange={setHoveredRating}
                    />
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
                <div className="grid w-full grid-cols-3 gap-2 rounded-xl border border-border bg-surface p-3 tabular-nums">
                  {(
                    [
                      { label: "Again", count: sessionCounts.again, cls: "text-rose-600 dark:text-rose-400" },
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
                {isPublic && onSaveAndTrack ? (
                  <Button
                    type="button"
                    variant="primary"
                    data-testid="shared-deck-complete-save-btn"
                    onClick={() =>
                      onSaveAndTrack({
                        reviewedCount: totalReviewedThisSession,
                        missedCardIds: publicMissedIds,
                        sessionCounts,
                      })
                    }
                  >
                    <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save &amp; track mistakes in Bonsai</span>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant={isPublic ? "default" : "primary"}
                  onClick={() => startSession(true, isPublic)}
                >
                  {isPublic
                    ? `Cram Again (${stats.totalCards})`
                    : `Practice All Cards (${stats.totalCards})`}
                </Button>
                {!isPublic ? (
                  <>
                    <Button
                      type="button"
                      onClick={handleEnterEditMode}
                    >
                      Edit Cards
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
                  </>
                ) : null}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Edit Cards View */
        <div className="library-scroll flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-4 py-5 sm:px-6">
          <div className="bonsai-text-scale mx-auto flex w-full max-w-3xl flex-col gap-4">
            <div
              ref={browseToolbarRef}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={browseSearch}
                  onChange={(e) => setBrowseSearch(e.target.value)}
                  placeholder="Search flashcards..."
                  className="h-[38px] pl-8.5 text-[13px]"
                />
              </div>

              {topics.length > 0 ? (
                <Select
                  ariaLabel="Filter flashcards by topic"
                  value={selectedTopic}
                  onValueChange={setSelectedTopic}
                  className="w-44 shrink-0"
                  options={[
                    { value: "all", label: "All topics" },
                    ...topics.map((t) => ({ value: t, label: t })),
                  ]}
                />
              ) : null}

              {!isPublic ? (
                <Button
                  type="button"
                  variant="primary"
                  onClick={openAddCard}
                  className="h-[38px] shrink-0 px-3.5"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Card
                </Button>
              ) : null}
            </div>

            {/* Inline Add New Flashcard Form */}
            {addingCard ? (
              <div className="flashcard-inline-drawer rounded-xl border border-primary-border bg-surface p-4 shadow-xs">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="m-0 text-[13.5px] font-semibold text-foreground">
                    New Flashcard
                  </h3>
                  <button
                    type="button"
                    aria-label="Close new flashcard editor"
                    onClick={() => setAddingCard(false)}
                    className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-secondary hover:bg-surface-hover hover:text-foreground"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="grid gap-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-[12px] font-medium text-secondary">
                      Question (Front)
                      <Textarea
                        value={draftFront}
                        onChange={(e) => setDraftFront(e.target.value)}
                        rows={3}
                        placeholder="e.g. What is the time complexity of binary search?"
                        className="mt-1.5 resize-y"
                      />
                    </label>
                    <label className="block text-[12px] font-medium text-secondary">
                      Answer (Back)
                      <Textarea
                        value={draftBack}
                        onChange={(e) => setDraftBack(e.target.value)}
                        rows={3}
                        placeholder="e.g. $O(\log n)$ time and $O(1)$ space iteratively."
                        className="mt-1.5 resize-y"
                      />
                    </label>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-[12px] font-medium text-secondary">
                      Hint (optional)
                      <Input
                        value={draftHint}
                        onChange={(e) => setDraftHint(e.target.value)}
                        placeholder="Optional memory cue"
                        className="mt-1.5 h-[36px] text-[13px]"
                      />
                    </label>
                    <label className="block text-[12px] font-medium text-secondary">
                      Topic (optional)
                      <Input
                        value={draftTopic}
                        onChange={(e) => setDraftTopic(e.target.value)}
                        placeholder="e.g. Algorithms"
                        className="mt-1.5 h-[36px] text-[13px]"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      onClick={() => setAddingCard(false)}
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
                const isEditing = editingCardId === card.id;
                return (
                  <div
                    key={card.id}
                    ref={(node) => {
                      if (node) {
                        browseCardRefs.current.set(card.id, node);
                      } else {
                        browseCardRefs.current.delete(card.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (!isEditing) return;
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setEditingCardId(null);
                      } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        handleSaveCard();
                      }
                    }}
                    className={cn(
                      "rounded-xl border bg-surface p-4 transition-all duration-200",
                      isEditing
                        ? "border-primary-border shadow-sm"
                        : "border-border hover:border-border-hover",
                    )}
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2">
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
                      {!isPublic ? (
                        <div className="flex items-center gap-1">
                          {isEditing ? (
                            <button
                              type="button"
                              aria-label={`Cancel editing flashcard ${idx + 1}`}
                              onClick={() => setEditingCardId(null)}
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Edit flashcard ${idx + 1}`}
                              onClick={() => openEditCard(card)}
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {deck.cards.length > 1 ? (
                            <button
                              type="button"
                              aria-label={`Delete flashcard ${idx + 1}`}
                              disabled={patchMutation.isPending}
                              onClick={() => {
                                const originalIndex = deck.cards.findIndex(
                                  (c) => c.id === card.id,
                                );
                                patchMutation.mutate({
                                  operations: [
                                    { op: "remove_card", cardId: card.id },
                                  ],
                                  changeSummary: `Removed card ${card.id}`,
                                  deletedCard: {
                                    card,
                                    index:
                                      originalIndex >= 0
                                        ? originalIndex
                                        : deck.cards.length - 1,
                                  },
                                });
                              }}
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary hover:bg-destructive-bg hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    {isEditing ? (
                      <div className="flex flex-col gap-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block text-[11.5px] font-medium text-secondary">
                            Question
                            <Textarea
                              value={draftFront}
                              onChange={(e) => setDraftFront(e.target.value)}
                              rows={3}
                              placeholder="Front of flashcard (Markdown + KaTeX)"
                              className="mt-1 resize-y"
                            />
                          </label>
                          <label className="block text-[11.5px] font-medium text-secondary">
                            Answer
                            <Textarea
                              value={draftBack}
                              onChange={(e) => setDraftBack(e.target.value)}
                              rows={3}
                              placeholder="Back of flashcard (Markdown + KaTeX)"
                              className="mt-1 resize-y"
                            />
                          </label>
                        </div>

                        <div className="flashcard-inline-drawer flex flex-col gap-3 border-t border-border/60 pt-3">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="block text-[11.5px] font-medium text-secondary">
                              Hint (optional)
                              <Input
                                value={draftHint}
                                onChange={(e) => setDraftHint(e.target.value)}
                                placeholder="Optional memory cue"
                                className="mt-1 h-[36px] text-[13px]"
                              />
                            </label>
                            <label className="block text-[11.5px] font-medium text-secondary">
                              Topic (optional)
                              <Input
                                value={draftTopic}
                                onChange={(e) => setDraftTopic(e.target.value)}
                                placeholder="e.g. Algorithms"
                                className="mt-1 h-[36px] text-[13px]"
                              />
                            </label>
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => setEditingCardId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              disabled={patchMutation.isPending}
                              onClick={handleSaveCard}
                            >
                              {patchMutation.isPending ? "Saving…" : "Save"}
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="text-[13.5px] font-medium text-foreground">
                          <RichMarkdown text={card.front} />
                        </div>
                        <div className="border-t border-border/60 pt-2 text-[13px] text-secondary sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
                          <RichMarkdown text={card.back} />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredBrowseCards.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-muted-foreground">
                  No flashcards match your filter.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      )}
      {/* Sticky Conversion Bar on Public Shared Decks */}
      {isPublic && onSaveAndTrack ? (
        <div
          data-testid="shared-deck-sticky-cta"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-border bg-surface/95 px-4 py-2.5 backdrop-blur-md sm:px-6"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold text-foreground">
              {publicMissedIds.length > 0
                ? `${publicMissedIds.length} ${publicMissedIds.length === 1 ? "card" : "cards"} marked Again — don't lose your weak spots`
                : `Studying ${stats.totalCards} ${stats.totalCards === 1 ? "flashcard" : "flashcards"} in cram mode`}
            </div>
            <p className="m-0 hidden text-[11.5px] text-secondary sm:block">
              {authenticated
                ? "Clone this deck to your Space to unlock SM-2 spaced repetition and mistake tracking."
                : "Save this deck to your free Bonsai account for SM-2 spaced repetition & mistake tracking."}
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            data-testid="shared-deck-save-cta-btn"
            onClick={() =>
              onSaveAndTrack({
                reviewedCount: totalReviewedThisSession,
                missedCardIds: publicMissedIds,
                sessionCounts,
              })
            }
            className="shrink-0"
          >
            <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save &amp; track mistakes in Bonsai</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
