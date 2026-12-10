import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChartBar,
  CircleCheck,
  Layers,
  Lightbulb,
  Lock,
  Sparkles,
  Target,
} from "kubai-icons-react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock,
  Eye,
  EyeOff,
  Hash,
  Lightbulb as LightbulbLine,
  Lock as LockLine,
  Play,
  Search,
  Sparkles as SparklesLine,
  Sync,
  TrendingDown,
  TrendingUp,
  X,
} from "kubai-icons-react/line";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import {
  buildFlashcardCoachDeepLinks,
  type DocumentMetadata,
  type FlashcardMissReason,
  type MissedQuestionItem,
  type StrugglingFlashcardItem,
  type TopicMasterySummary,
  type WorkspaceEntitlementsSummary,
  type WorkspaceFeatureUsageSummary,
} from "../../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { RichMarkdown } from "@/components/quiz/rich-content";
import {
  ApiClientError,
  createRetryMissedQuiz,
  documentKeys,
  getGrowthSummary,
  getMistakeBank,
} from "@/lib/api";
import { buildStudyPackBundle } from "@/lib/study-pack";
import type { StudyDaysWindow } from "@/lib/router";
import { cn, formatDate } from "@/lib/utils";

interface StudyInsightsProps {
  days: StudyDaysWindow;
  selectedSubject?: string;
  selectedTags?: string[];
  selectedTopic?: string;
  entitlements?: WorkspaceEntitlementsSummary;
  featureUsage?: WorkspaceFeatureUsageSummary;
  dueFlashcardsCount?: number;
  onOpenReviewDue?: (subject?: string) => void;
  onPrefetchReviewDue?: (subject?: string) => void;
  onChangeFilters: (next: {
    days: StudyDaysWindow;
    subject?: string;
    tags?: string[];
    topic?: string;
  }) => void;
  onOpenQuiz: (doc: DocumentMetadata) => void;
  onOpenAttempt: (documentId: string, attemptId: string) => void;
  onOpenUpgrade?: () => void;
  canFetch?: boolean;
}

const MISS_REASON_LABELS: Record<FlashcardMissReason, string> = {
  forgot: "Forgot",
  mixed_up: "Mixed up concepts",
  wrong_steps: "Wrong formula / steps",
  misunderstood: "Misunderstood concept",
};

const TOPIC_STATUS_META: Record<
  TopicMasterySummary["status"],
  { label: string; pillClass: string; barClass: string; dotClass: string }
> = {
  weak: {
    label: "Needs focus",
    pillClass: "bg-destructive-bg text-destructive",
    barClass: "bg-destructive",
    dotClass: "bg-destructive",
  },
  developing: {
    label: "Building",
    pillClass: "bg-surface-elevated text-secondary",
    barClass: "bg-primary/75",
    dotClass: "bg-amber-400",
  },
  strong: {
    label: "Mastered",
    pillClass: "bg-primary-soft text-primary-text",
    barClass: "bg-primary",
    dotClass: "bg-primary",
  },
};

function isReadyForSpacedReview(answeredAt: string): boolean {
  const ts = Date.parse(answeredAt);
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts >= 24 * 60 * 60 * 1000;
}

function getImprovementGuidance(
  topic: TopicMasterySummary,
  missedCount: number,
): string {
  if (missedCount === 0 && topic.accuracyPercent >= 85) {
    return "You've mastered this segment. Revisit it occasionally with spaced practice to keep recall sharp.";
  }
  if (topic.deltaPercent !== null && topic.deltaPercent > 0) {
    return `You're trending up (+${topic.deltaPercent}%). Compare your missed answers below, then run a focused retry drill to close the remaining gap.`;
  }
  if (topic.accuracyPercent < 60) {
    return "Start by reviewing why each answer below was off, try Self-test mode to recall the fix, then run a short focused retry drill.";
  }
  return "You're close to mastery. Review the contrasting answers below and test yourself on the missed items to lock them in.";
}

export function StudyInsights({
  days,
  selectedSubject,
  selectedTags = [],
  selectedTopic,
  entitlements,
  featureUsage,
  dueFlashcardsCount = 0,
  onOpenReviewDue,
  onPrefetchReviewDue,
  onChangeFilters,
  onOpenQuiz,
  onOpenAttempt,
  onOpenUpgrade,
  canFetch = true,
}: StudyInsightsProps) {
  const queryClient = useQueryClient();
  const subjectStripRef = useRef<HTMLDivElement>(null);
  const reviewSectionRef = useRef<HTMLElement>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selfTestMode, setSelfTestMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());

  const canViewGrowth = entitlements?.canUseGrowthAnalytics ?? true;
  const canViewMistakes = entitlements?.canUseMistakeBank ?? true;
  const canUseMcpGrowth = entitlements?.canUseMcpGrowthTools ?? true;
  const maxRetryDrills = entitlements?.maxRetryDrills ?? null;
  const retryDrillsUsed = featureUsage?.retryDrillsUsed ?? 0;
  const retryDrillsRemaining =
    maxRetryDrills === null
      ? null
      : Math.max(0, maxRetryDrills - retryDrillsUsed);
  const retryDrillLocked =
    retryDrillsRemaining !== null && retryDrillsRemaining <= 0;
  const showFreeSampleBanner = maxRetryDrills !== null || !canUseMcpGrowth;

  const growthQuery = useQuery({
    queryKey: documentKeys.growth(days),
    queryFn: ({ signal }) => getGrowthSummary(days, signal),
    enabled: canFetch && canViewGrowth,
  });

  const mistakeFilters = useMemo(
    () => ({
      subject: selectedSubject,
      tags: selectedTags.length > 0 ? selectedTags : undefined,
      topic: selectedTopic,
    }),
    [selectedSubject, selectedTags, selectedTopic],
  );

  const mistakesQuery = useQuery({
    queryKey: documentKeys.mistakes(mistakeFilters),
    queryFn: ({ signal }) => getMistakeBank(mistakeFilters, signal),
    enabled: canFetch && canViewMistakes,
  });

  const [copyingStudyPack, setCopyingStudyPack] = useState(false);
  const [copiedStudyPack, setCopiedStudyPack] = useState(false);

  const handleCopyStudyPack = useCallback(async () => {
    if (copyingStudyPack) return;
    setCopyingStudyPack(true);
    try {
      const { markdown, missedCount, highlightCount } =
        await buildStudyPackBundle({
          subject: selectedSubject,
          missedQuestions: mistakesQuery.data?.mistakes ?? [],
          strugglingFlashcards: mistakesQuery.data?.strugglingFlashcards ?? [],
        });

      if (missedCount === 0 && highlightCount === 0) {
        toast.info(
          "No missed questions or PDF highlights yet — take a quiz or highlight a PDF first.",
        );
        return;
      }

      await navigator.clipboard.writeText(markdown);
      setCopiedStudyPack(true);
      toast.success(
        `Copied Study Pack (${missedCount} missed ${missedCount === 1 ? "question" : "questions"}, ${highlightCount} PDF ${highlightCount === 1 ? "highlight" : "highlights"}) — paste into any AI chat.`,
      );
      window.setTimeout(() => setCopiedStudyPack(false), 2200);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not copy Study Pack to clipboard.",
      );
    } finally {
      setCopyingStudyPack(false);
    }
  }, [
    copyingStudyPack,
    selectedSubject,
    mistakesQuery.data?.mistakes,
    mistakesQuery.data?.strugglingFlashcards,
  ]);

  const retryDrillMutation = useMutation({
    mutationFn: () =>
      createRetryMissedQuiz({
        subject: selectedSubject,
        tags: selectedTags.length > 0 ? selectedTags : undefined,
        topic: selectedTopic,
        limit: 15,
      }),
    onSuccess: async (created) => {
      queryClient.setQueryData(
        documentKeys.detail(created.document.id),
        created.document,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.session() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.billing() }),
      ]);
      toast.success("Practice drill created!");
      onOpenQuiz(created.document);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not create practice drill.",
      );
      if (
        err instanceof ApiClientError &&
        err.code === "PLAN_UPGRADE_REQUIRED"
      ) {
        onOpenUpgrade?.();
      }
    },
  });

  const growth = growthQuery.data;
  const allSubjects = growth?.subjects ?? [];
  const allTopics = growth?.topicMastery ?? [];
  const availableTags = growth?.availableTags ?? [];
  const upcomingExams = useMemo(() => {
    const list = growth?.upcomingExams ?? [];
    if (!selectedSubject) return list;
    return list.filter(
      (exam) =>
        exam.spaceName.toLowerCase() === selectedSubject.toLowerCase(),
    );
  }, [growth?.upcomingExams, selectedSubject]);
  const rawMistakes = mistakesQuery.data?.mistakes ?? [];

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const normalizedSearchTag = normalizedSearch.replace(/^#+/, "");

  const selectedTagSet = useMemo(
    () => new Set(selectedTags.map((t) => t.toLowerCase())),
    [selectedTags],
  );

  const matchesSelectedTags = useCallback(
    (itemTags: string[]) =>
      selectedTagSet.size === 0 ||
      itemTags.some((tg) => selectedTagSet.has(tg.toLowerCase())),
    [selectedTagSet],
  );

  const toggleTag = (tag: string) => {
    const lower = tag.toLowerCase();
    const exists = selectedTags.some((t) => t.toLowerCase() === lower);
    const nextTags = exists
      ? selectedTags.filter((t) => t.toLowerCase() !== lower)
      : [...selectedTags, tag];
    onChangeFilters({
      days,
      subject: selectedSubject,
      tags: nextTags.length > 0 ? nextTags : undefined,
      topic: undefined,
    });
  };

  // Filter subjects shown in horizontal scroll strip by active #tags & search query
  const visibleSubjects = useMemo(() => {
    return allSubjects.filter((s) => {
      if (!matchesSelectedTags(s.tags)) {
        return false;
      }
      if (!normalizedSearch) return true;
      if (s.subject.toLowerCase().includes(normalizedSearch)) return true;
      if (s.tags.some((tg) => tg.toLowerCase().includes(normalizedSearchTag))) {
        return true;
      }
      return allTopics.some(
        (t) =>
          t.subject.toLowerCase() === s.subject.toLowerCase() &&
          t.topic.toLowerCase().includes(normalizedSearch),
      );
    });
  }, [
    allSubjects,
    allTopics,
    matchesSelectedTags,
    normalizedSearch,
    normalizedSearchTag,
  ]);

  // Filter topic segments by selected subject, active #tags, and search query
  const visibleTopics = useMemo(() => {
    return allTopics.filter((t) => {
      if (
        selectedSubject &&
        t.subject.toLowerCase() !== selectedSubject.toLowerCase()
      ) {
        return false;
      }
      if (!matchesSelectedTags(t.tags)) {
        return false;
      }
      if (!normalizedSearch) return true;
      return (
        t.topic.toLowerCase().includes(normalizedSearch) ||
        t.subject.toLowerCase().includes(normalizedSearch) ||
        t.tags.some((tg) => tg.toLowerCase().includes(normalizedSearchTag))
      );
    });
  }, [
    allTopics,
    selectedSubject,
    matchesSelectedTags,
    normalizedSearch,
    normalizedSearchTag,
  ]);

  // Also filter mistakes by instant text search if user typed a search query
  const visibleMistakes = useMemo(() => {
    if (!normalizedSearch) return rawMistakes;
    return rawMistakes.filter((m) => {
      return (
        (m.topic?.toLowerCase().includes(normalizedSearch) ?? false) ||
        (m.subject?.toLowerCase().includes(normalizedSearch) ?? false) ||
        m.documentTitle.toLowerCase().includes(normalizedSearch) ||
        (m.prompt?.toLowerCase().includes(normalizedSearch) ?? false) ||
        m.tags.some((tg) => tg.toLowerCase().includes(normalizedSearchTag))
      );
    });
  }, [rawMistakes, normalizedSearch, normalizedSearchTag]);

  // Filter recent scores by active subject / tags for coherence
  const visibleTrajectory = useMemo(() => {
    const list = growth?.trajectory ?? [];
    return list.filter((pt) => {
      if (
        selectedSubject &&
        (pt.subject ?? "General").toLowerCase() !==
          selectedSubject.toLowerCase()
      ) {
        return false;
      }
      if (!matchesSelectedTags(pt.tags)) {
        return false;
      }
      return true;
    });
  }, [growth?.trajectory, selectedSubject, matchesSelectedTags]);

  const activeTopicSummary = useMemo(() => {
    if (!selectedTopic) return null;
    return (
      allTopics.find(
        (t) =>
          t.topic.toLowerCase() === selectedTopic.toLowerCase() &&
          (!selectedSubject ||
            t.subject.toLowerCase() === selectedSubject.toLowerCase()),
      ) ?? null
    );
  }, [allTopics, selectedTopic, selectedSubject]);

  const spacedDueCount = useMemo(
    () =>
      visibleMistakes.filter((m) => isReadyForSpacedReview(m.answeredAt))
        .length,
    [visibleMistakes],
  );

  const hasScopeFilter = Boolean(
    selectedSubject || selectedTags.length > 0 || selectedTopic,
  );
  const hasAnyFilter = Boolean(hasScopeFilter || normalizedSearch);

  const tagsSummaryLabel =
    selectedTags.length === 0
      ? null
      : selectedTags.length <= 2
        ? selectedTags.map((t) => `#${t}`).join(", ")
        : `${selectedTags.length} tags`;

  const scopeLabel = selectedTopic
    ? selectedTopic
    : selectedSubject && tagsSummaryLabel
      ? `${selectedSubject} · ${tagsSummaryLabel}`
      : selectedSubject
        ? selectedSubject
        : tagsSummaryLabel;

  const totalMistakes = mistakesQuery.data?.totalCount ?? 0;

  // Compute KPI metrics scoped to the selected subject / #tag / topic (or global when unfiltered)
  const kpiMetrics = useMemo(() => {
    if (!hasScopeFilter) {
      return {
        attemptCount: growth?.totals.attemptCount ?? 0,
        avgScorePercent: growth ? growth.totals.avgScorePercent : null,
        scoreDeltaPercent: growth?.totals.scoreDeltaPercent ?? null,
        accuracyPercent: growth ? growth.totals.accuracyPercent : null,
        answeredCount: growth?.totals.totalQuestionsAnswered ?? 0,
        toReviewCount: totalMistakes,
      };
    }

    // Attempts & average score from matching trajectory (newest-first for delta split)
    const matchingAttempts = [...visibleTrajectory].reverse();
    const attemptCount = matchingAttempts.length;
    let avgScorePercent: number | null = null;
    let scoreDeltaPercent: number | null = null;
    if (attemptCount > 0) {
      const pcts = matchingAttempts.map((a) => a.scorePercent);
      avgScorePercent =
        Math.round((pcts.reduce((acc, v) => acc + v, 0) / pcts.length) * 10) /
        10;
      if (pcts.length >= 2) {
        const split = Math.max(1, Math.floor(pcts.length / 2));
        const recent = pcts.slice(0, split);
        const prior = pcts.slice(split);
        const recentAvg = recent.reduce((acc, v) => acc + v, 0) / recent.length;
        const priorAvg = prior.reduce((acc, v) => acc + v, 0) / prior.length;
        scoreDeltaPercent = Math.round((recentAvg - priorAvg) * 10) / 10;
      }
    }

    // Accuracy & answered count from active topic or filtered subject/tag topics
    const topicSource = activeTopicSummary
      ? [activeTopicSummary]
      : visibleTopics;
    const answeredCount = topicSource.reduce((sum, t) => sum + t.answered, 0);
    const correctCount = topicSource.reduce((sum, t) => sum + t.correct, 0);
    const accuracyPercent =
      answeredCount > 0
        ? Math.round((correctCount / answeredCount) * 1000) / 10
        : null;

    return {
      attemptCount,
      avgScorePercent,
      scoreDeltaPercent,
      accuracyPercent,
      answeredCount,
      toReviewCount: visibleMistakes.length,
    };
  }, [
    hasScopeFilter,
    growth,
    totalMistakes,
    visibleTrajectory,
    activeTopicSummary,
    visibleTopics,
    visibleMistakes.length,
  ]);

  const scrollSubjects = (direction: "left" | "right") => {
    const el = subjectStripRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === "left" ? -260 : 260,
      behavior: "smooth",
    });
  };

  const toggleRevealCard = (cardKey: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardKey)) {
        next.delete(cardKey);
      } else {
        next.add(cardKey);
      }
      return next;
    });
  };

  const handleSelectTopic = (topic: TopicMasterySummary) => {
    const isSame =
      selectedTopic?.toLowerCase() === topic.topic.toLowerCase() &&
      (!selectedSubject ||
        selectedSubject.toLowerCase() === topic.subject.toLowerCase());

    onChangeFilters({
      days,
      subject: selectedSubject ?? topic.subject,
      tags: selectedTags.length > 0 ? selectedTags : undefined,
      topic: isSame ? undefined : topic.topic,
    });
  };

  const retryButtonLabel = retryDrillMutation.isPending
    ? "Building drill…"
    : selectedTopic
      ? `Retry ${selectedTopic}`
      : tagsSummaryLabel
        ? `Retry ${tagsSummaryLabel}`
        : selectedSubject
          ? `Retry ${selectedSubject}`
          : "Retry Missed Questions";

  if (!canViewGrowth && !canViewMistakes) {
    return (
      <div
        id="study-insights"
        data-testid="study-insights-upgrade-gate"
        className="library-scroll flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto rounded-xl border border-border bg-background p-6 text-center sm:p-10"
      >
        <div className="mx-auto flex max-w-[440px] flex-col items-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-primary-text">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <span className="mb-2 inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary-text">
            <SparklesLine className="h-3 w-3" aria-hidden="true" />
            Bloom
          </span>
          <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em] text-foreground">
            Unlock Study &amp; Growth
          </h1>
          <p className="mt-2 mb-5 text-[13.5px] leading-[1.6] text-secondary">
            Track your progress across subjects and topics, compare your answers
            against explanations, and turn mistakes into focused practice.
          </p>
          {onOpenUpgrade ? (
            <Button
              id="study-insights-upgrade-btn"
              type="button"
              variant="primary"
              className="h-10 rounded-xl px-5 text-[13px]"
              onClick={onOpenUpgrade}
            >
              <SparklesLine className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
              <span>Upgrade to Bloom</span>
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      id="study-insights"
      className="library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto rounded-xl border border-border bg-background"
    >
      <div className="mx-auto flex w-full max-w-[960px] flex-col gap-7 px-4 py-6 sm:px-8 sm:py-10">
        {/* Hero Header */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <h1 className="m-0 text-[26px] leading-[1.18] font-semibold tracking-[-0.03em] text-foreground sm:text-[30px]">
              Study &amp; Growth
            </h1>
            <p className="m-0 max-w-[58ch] text-[14px] leading-[1.55] text-secondary">
              Explore mastery by subject and topic, see what you picked versus
              the right answer, and focus your next review session.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="default"
              data-testid="copy-study-pack-btn"
              disabled={copyingStudyPack}
              onClick={() => void handleCopyStudyPack()}
              className="h-[34px] rounded-xl border-border bg-surface px-3 text-[12.5px] hover:bg-surface-hover"
              title="Copy a Markdown bundle of your PDF highlights and missed questions to paste into any AI chat"
            >
              {copiedStudyPack ? (
                <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
              )}
              <span>
                {copyingStudyPack
                  ? "Packing..."
                  : copiedStudyPack
                    ? "Copied Pack"
                    : "Copy Study Pack"}
              </span>
            </Button>
            {dueFlashcardsCount > 0 && onOpenReviewDue ? (
              <Button
                type="button"
                variant="primary"
                data-testid="study-review-due-btn"
                onClick={() => onOpenReviewDue(selectedSubject)}
                onMouseEnter={() => onPrefetchReviewDue?.(selectedSubject)}
                onFocus={() => onPrefetchReviewDue?.(selectedSubject)}
                className="h-[34px] rounded-xl px-3.5 text-[12.5px]"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Review Due ({dueFlashcardsCount})</span>
              </Button>
            ) : null}
            <div
              role="group"
              aria-label="Time window"
              className="inline-flex items-center rounded-xl border border-border bg-surface p-0.5"
            >
              {([7, 30, 90] as const).map((windowVal) => (
                <button
                  key={windowVal}
                  type="button"
                  aria-pressed={days === windowVal}
                  onClick={() =>
                    onChangeFilters({
                      days: windowVal,
                      subject: selectedSubject,
                      tags: selectedTags.length > 0 ? selectedTags : undefined,
                      topic: selectedTopic,
                    })
                  }
                  className={cn(
                    "cursor-pointer rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors tabular-nums",
                    days === windowVal
                      ? "bg-surface-elevated text-foreground shadow-xs"
                      : "text-secondary hover:text-foreground",
                  )}
                >
                  {windowVal}d
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="default"
              size="icon"
              aria-label="Refresh analytics"
              className="h-[34px] w-[34px] rounded-xl border-border bg-surface hover:bg-surface-hover"
              onClick={() => {
                void growthQuery.refetch();
                void mistakesQuery.refetch();
              }}
            >
              <Sync
                className={cn(
                  "h-3.5 w-3.5 text-secondary",
                  (growthQuery.isFetching || mistakesQuery.isFetching) &&
                    "animate-spin",
                )}
                trigger="parent"
                aria-hidden="true"
              />
            </Button>
          </div>
        </header>

        {/* Upcoming Exams & Highest-ROI Mark Gains */}
        {upcomingExams.length > 0 ? (
          <section
            aria-label="Upcoming Exams"
            data-testid="study-insights-upcoming-exams"
            className="space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target
                  className="h-4 w-4 text-primary-text"
                  aria-hidden="true"
                />
                <h2 className="m-0 text-[13px] font-semibold text-foreground">
                  Upcoming Exams &amp; Highest Mark Gains
                </h2>
              </div>
              <span className="text-[11.5px] text-secondary">
                Prioritized by marks you can recover fastest
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {upcomingExams.map((exam) => {
                const urgent =
                  exam.daysUntilExam !== null &&
                  exam.daysUntilExam >= 0 &&
                  exam.daysUntilExam <= 7;
                const countdownLabel =
                  exam.daysUntilExam === null
                    ? null
                    : exam.daysUntilExam < 0
                      ? `${Math.abs(exam.daysUntilExam)}d ago`
                      : exam.daysUntilExam === 0
                        ? "Today"
                        : exam.daysUntilExam === 1
                          ? "Tomorrow"
                          : `In ${exam.daysUntilExam}d`;

                return (
                  <div
                    key={exam.id}
                    className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[14px] font-semibold text-foreground">
                            {exam.title}
                          </span>
                          <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-[10.5px] font-medium text-secondary">
                            {exam.spaceName}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-secondary tabular-nums">
                          <span>
                            {exam.readinessPercent !== null
                              ? `${exam.readinessPercent}% ready`
                              : "Not practiced yet"}
                          </span>
                          {exam.estimatedMarks !== null &&
                          exam.totalMarks !== null ? (
                            <span>
                              Est. {exam.estimatedMarks}/{exam.totalMarks} marks
                            </span>
                          ) : null}
                          {exam.potentialMarksGain !== null &&
                          exam.potentialMarksGain > 0 ? (
                            <span className="font-medium text-primary-text">
                              +{exam.potentialMarksGain} marks to gain
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {countdownLabel ? (
                        <span
                          className={cn(
                            "shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold tabular-nums",
                            urgent
                              ? "border-destructive/30 bg-destructive-bg text-destructive"
                              : "border-border bg-surface-elevated text-secondary",
                          )}
                        >
                          {countdownLabel}
                        </span>
                      ) : null}
                    </div>

                    {exam.readinessPercent !== null ? (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            exam.readinessPercent >= 80
                              ? "bg-primary"
                              : exam.readinessPercent >= 50
                                ? "bg-amber-400"
                                : "bg-destructive",
                          )}
                          style={{
                            width: `${Math.min(100, Math.max(2, exam.readinessPercent))}%`,
                          }}
                        />
                      </div>
                    ) : null}

                    {exam.topPriorityTopics.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {exam.topPriorityTopics.map((p) => (
                          <button
                            key={p.topicId}
                            type="button"
                            onClick={() =>
                              onChangeFilters({
                                days,
                                subject: exam.spaceName,
                                tags:
                                  selectedTags.length > 0
                                    ? selectedTags
                                    : undefined,
                                topic: p.title,
                              })
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-primary-border/60 bg-primary-soft/60 px-2 py-1 text-[11px] font-medium text-primary-text transition-colors hover:bg-primary-soft"
                          >
                            <span>{p.title}</span>
                            {p.potentialMarksGain !== null ? (
                              <span className="opacity-85 tabular-nums">
                                +{p.potentialMarksGain}m
                              </span>
                            ) : (
                              <span className="opacity-80">
                                {p.status === "unpracticed"
                                  ? "unpracticed"
                                  : `${p.masteryPercent}%`}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Subtle Plan Banner on Free */}
        {showFreeSampleBanner ? (
          <div
            data-testid="study-insights-free-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary-border bg-primary-soft text-primary-text">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-foreground">
                  <span>
                    {retryDrillLocked
                      ? "Free retry drill used"
                      : "Your study insights are ready"}
                  </span>
                  {retryDrillsRemaining !== null ? (
                    <span className="rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10.5px] font-medium text-primary-text tabular-nums">
                      {retryDrillsRemaining > 0
                        ? `${retryDrillsRemaining} free drill left`
                        : "0 free drills left"}
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 mb-0 text-[12.5px] leading-[1.5] text-secondary">
                  {retryDrillLocked
                    ? "Upgrade to Bloom or grab a $9.99 Semester Pass for unlimited retry drills and AI study summaries."
                    : "Includes 1 free retry drill on missed questions. Upgrade to Bloom for unlimited drills and AI study summaries."}
                </p>
              </div>
            </div>
            {onOpenUpgrade ? (
              <Button
                id="study-insights-upgrade-btn"
                type="button"
                variant={retryDrillLocked ? "primary" : "default"}
                size="sm"
                onClick={onOpenUpgrade}
                className="shrink-0 rounded-lg"
              >
                <SparklesLine className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                <span>Upgrade to Bloom</span>
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* Intrapersonal KPI Strip (reflects selected subject / #tag / topic) */}
        <section
          aria-label="Summary metrics"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="text-[12px] font-medium text-muted-foreground">
              Attempts
            </div>
            <div
              data-testid="growth-attempt-count"
              className="mt-1.5 text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
            >
              {kpiMetrics.attemptCount}
            </div>
            <div className="mt-2 truncate text-[11.5px] text-muted-foreground">
              {scopeLabel ? `${scopeLabel} · ${days}d` : `Last ${days} days`}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="text-[12px] font-medium text-muted-foreground">
              Average score
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                data-testid="growth-avg-score"
                className="text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
              >
                {kpiMetrics.avgScorePercent !== null
                  ? `${kpiMetrics.avgScorePercent}%`
                  : "—"}
              </span>
              {kpiMetrics.scoreDeltaPercent !== null ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums",
                    kpiMetrics.scoreDeltaPercent >= 0
                      ? "bg-primary-soft text-primary-text"
                      : "bg-destructive-bg text-destructive",
                  )}
                >
                  {kpiMetrics.scoreDeltaPercent >= 0 ? (
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-3 w-3" aria-hidden="true" />
                  )}
                  {kpiMetrics.scoreDeltaPercent >= 0 ? "+" : ""}
                  {kpiMetrics.scoreDeltaPercent}%
                </span>
              ) : null}
            </div>
            <div className="mt-2 truncate text-[11.5px] text-muted-foreground">
              {scopeLabel ? `${scopeLabel} trend` : "Personal trend"}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="text-[12px] font-medium text-muted-foreground">
              Accuracy
            </div>
            <div className="mt-1.5 text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums">
              {kpiMetrics.accuracyPercent !== null
                ? `${kpiMetrics.accuracyPercent}%`
                : "—"}
            </div>
            <div className="mt-2 text-[11.5px] text-muted-foreground tabular-nums">
              {kpiMetrics.answeredCount}{" "}
              {kpiMetrics.answeredCount === 1 ? "question" : "questions"}{" "}
              answered
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="text-[12px] font-medium text-muted-foreground">
              To review
            </div>
            <div
              data-testid="mistake-bank-count"
              className="mt-1.5 text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
            >
              {kpiMetrics.toReviewCount}
            </div>
            <div className="mt-2 text-[11.5px] text-muted-foreground">
              {spacedDueCount > 0
                ? `${spacedDueCount} ready for spaced review`
                : !hasScopeFilter && growth?.pendingReviewCount
                  ? `${growth.pendingReviewCount} awaiting review`
                  : kpiMetrics.toReviewCount > 0
                    ? "Missed questions"
                    : "All caught up"}
            </div>
          </div>
        </section>

        {/* TOPIC MASTERY: Search + #Hashtags + Horizontal Subject Scroll + Topic Segments */}
        <section
          data-testid="topic-mastery-section"
          className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-6"
        >
          {/* Top Bar: Heading + Search Input */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ChartBar
                  className="h-4.5 w-4.5 text-primary-text"
                  aria-hidden="true"
                />
                <h2 className="m-0 text-[16px] font-semibold tracking-[-0.01em] text-foreground">
                  Topic Mastery
                </h2>
                {allTopics.length > 0 ? (
                  <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-secondary tabular-nums">
                    {allSubjects.length}{" "}
                    {allSubjects.length === 1 ? "subject" : "subjects"} ·{" "}
                    {allTopics.length}{" "}
                    {allTopics.length === 1 ? "segment" : "segments"}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 mb-0 text-[12.5px] text-secondary">
                Pick a subject or hashtag below to explore its segments and see
                how to improve.
              </p>
            </div>

            <div className="relative w-full sm:w-[260px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search subjects, topics, #tags…"
                aria-label="Search subjects, topics, or hashtags"
                className="h-9 w-full rounded-xl border border-border bg-background pr-8 pl-8.5 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-primary-border focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          {/* Horizontal Scroll View of Subjects (right below Topic Mastery header!) */}
          {allSubjects.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-muted-foreground">
                  Recent subjects
                </span>
                {visibleSubjects.length > 2 ? (
                  <div className="hidden items-center gap-1 sm:flex">
                    <button
                      type="button"
                      aria-label="Scroll subjects left"
                      onClick={() => scrollSubjects("left")}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Scroll subjects right"
                      onClick={() => scrollSubjects("right")}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      <ChevronRight
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                ) : null}
              </div>

              <div
                ref={subjectStripRef}
                data-testid="subject-horizontal-strip"
                className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {/* All Subjects Pill Card */}
                <button
                  type="button"
                  data-testid="subject-card-all"
                  aria-pressed={!selectedSubject}
                  onClick={() =>
                    onChangeFilters({
                      days,
                      subject: undefined,
                      tags: selectedTags.length > 0 ? selectedTags : undefined,
                      topic: undefined,
                    })
                  }
                  className={cn(
                    "flex w-[184px] shrink-0 snap-start cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-all",
                    !selectedSubject
                      ? "border-primary-border bg-primary-soft/60 ring-1 ring-primary-border/40"
                      : "border-border bg-background hover:border-border-hover hover:bg-surface-hover/50",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                      <Layers
                        className="h-3.5 w-3.5 text-primary-text"
                        aria-hidden="true"
                      />
                      All subjects
                    </span>
                    <span className="text-[12px] font-semibold text-foreground tabular-nums">
                      {growth?.totals.accuracyPercent ?? 0}%
                    </span>
                  </div>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{
                        width: `${Math.min(100, growth?.totals.accuracyPercent ?? 0)}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2 text-[11px] text-muted-foreground tabular-nums">
                    {allSubjects.length}{" "}
                    {allSubjects.length === 1 ? "subject" : "subjects"} ·{" "}
                    {allTopics.length}{" "}
                    {allTopics.length === 1 ? "segment" : "segments"}
                  </div>
                </button>

                {visibleSubjects.map((subj) => {
                  const isSelected =
                    selectedSubject?.toLowerCase() ===
                    subj.subject.toLowerCase();
                  const meta = TOPIC_STATUS_META[subj.status];
                  return (
                    <button
                      key={subj.subject}
                      type="button"
                      data-testid={`subject-card-${subj.subject}`}
                      aria-pressed={isSelected}
                      onClick={() =>
                        onChangeFilters({
                          days,
                          subject: isSelected ? undefined : subj.subject,
                          tags:
                            selectedTags.length > 0 ? selectedTags : undefined,
                          topic: undefined,
                        })
                      }
                      className={cn(
                        "flex w-[204px] shrink-0 snap-start cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-all",
                        isSelected
                          ? "border-primary-border bg-primary-soft/60 ring-1 ring-primary-border/40"
                          : "border-border bg-background hover:border-border-hover hover:bg-surface-hover/50",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={cn(
                              "h-2 w-2 shrink-0 rounded-full",
                              meta.dotClass,
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[13px] font-semibold text-foreground">
                            {subj.subject}
                          </span>
                        </span>
                        <span className="shrink-0 text-[12px] font-semibold text-foreground tabular-nums">
                          {subj.accuracyPercent}%
                        </span>
                      </div>

                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                        <div
                          className={cn("h-full rounded-full", meta.barClass)}
                          style={{
                            width: `${Math.min(100, subj.accuracyPercent)}%`,
                          }}
                        />
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                        <span>
                          {subj.topicCount}{" "}
                          {subj.topicCount === 1 ? "segment" : "segments"}
                        </span>
                        {subj.missedCount > 0 ? (
                          <span className="font-medium text-destructive">
                            {subj.missedCount} to review
                          </span>
                        ) : (
                          <span className="text-primary-text">Clear</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Horizontal #Hashtag Filter Bar */}
          {availableTags.length > 0 ? (
            <div
              data-testid="hashtag-filter-strip"
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <span className="inline-flex shrink-0 items-center gap-1 pr-1 text-[11.5px] font-medium text-muted-foreground">
                <Hash className="h-3 w-3" aria-hidden="true" />
                Tags
              </span>
              {availableTags.map(({ tag }) => {
                const isSelected = selectedTagSet.has(tag.toLowerCase());
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleTag(tag)}
                    className={cn(
                      "shrink-0 cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                      isSelected
                        ? "border-primary-border bg-primary-soft text-primary-text"
                        : "border-border bg-background text-secondary hover:border-border-hover hover:text-foreground",
                    )}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Individual Topic Segments for the Selected Subject / Filters */}
          <div className="border-t border-border pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[12.5px] font-semibold text-foreground">
                <span>
                  {selectedSubject
                    ? `${selectedSubject} segments`
                    : "Topic segments"}
                </span>
                <span className="font-normal text-muted-foreground tabular-nums">
                  ({visibleTopics.length})
                </span>
              </div>
              {hasAnyFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    onChangeFilters({
                      days,
                      subject: undefined,
                      tags: undefined,
                      topic: undefined,
                    });
                  }}
                  className="cursor-pointer text-[12px] font-medium text-primary-text hover:underline"
                >
                  Reset filters
                </button>
              ) : (
                <span className="text-[11.5px] text-muted-foreground">
                  Click any segment to inspect mistakes &amp; improve
                </span>
              )}
            </div>

            {!growth || allTopics.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/60 px-6 py-10 text-center">
                <Target
                  className="mb-2 h-5 w-5 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="m-0 text-[13.5px] font-medium text-foreground">
                  No quiz topics studied yet
                </p>
                <p className="mt-1 mb-0 text-[12.5px] text-secondary">
                  Complete any quiz to map your subjects, hashtags, and topic
                  mastery here.
                </p>
              </div>
            ) : visibleTopics.length === 0 ? (
              <div className="rounded-xl border border-border bg-background px-6 py-8 text-center text-[13px] text-secondary">
                No topic segments matched your filter. Try clearing the search
                or switching subjects.
              </div>
            ) : (
              <div
                data-testid="topic-segments-grid"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                {visibleTopics.map((topic) => {
                  const isSelected =
                    selectedTopic?.toLowerCase() ===
                      topic.topic.toLowerCase() &&
                    (!selectedSubject ||
                      selectedSubject.toLowerCase() ===
                        topic.subject.toLowerCase());
                  const meta = TOPIC_STATUS_META[topic.status];
                  return (
                    <button
                      key={`${topic.subject}::${topic.topic}`}
                      type="button"
                      data-testid={`topic-segment-${topic.topic}`}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectTopic(topic)}
                      className={cn(
                        "group flex cursor-pointer flex-col rounded-xl border p-3.5 text-left transition-all",
                        isSelected
                          ? "border-primary-border bg-primary-soft/60 ring-1 ring-primary-border/40"
                          : "border-border bg-background hover:border-border-hover hover:bg-surface-hover/50",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-semibold text-foreground">
                              {topic.topic}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                                meta.pillClass,
                              )}
                            >
                              {meta.label}
                            </span>
                          </div>
                          {!selectedSubject ? (
                            <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                              {topic.subject}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                          {topic.deltaPercent !== null ? (
                            <span
                              className={cn(
                                "text-[11px] font-medium",
                                topic.deltaPercent >= 0
                                  ? "text-primary-text"
                                  : "text-destructive",
                              )}
                            >
                              {topic.deltaPercent >= 0 ? "+" : ""}
                              {topic.deltaPercent}%
                            </span>
                          ) : null}
                          <span className="text-[13px] font-semibold text-foreground">
                            {topic.accuracyPercent}%
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            meta.barClass,
                          )}
                          style={{
                            width: `${Math.min(100, topic.accuracyPercent)}%`,
                          }}
                        />
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11.5px] text-muted-foreground tabular-nums">
                        <span>
                          {topic.correct}/{topic.answered} correct
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {topic.missedCount > 0 ? (
                            <span className="font-medium text-destructive">
                              {topic.missedCount} to improve
                            </span>
                          ) : (
                            <span className="text-primary-text">
                              No mistakes
                            </span>
                          )}
                          <ChevronRight
                            className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* REVIEW & IMPROVE (Elaborated Error-Correction Cards) */}
        <section
          ref={reviewSectionRef}
          data-testid="mistake-bank-section"
          className="space-y-4"
        >
          {/* Focused Segment Improvement Callout when a topic segment is selected */}
          {activeTopicSummary ? (
            <div
              data-testid="segment-improvement-banner"
              className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-primary-border/60 bg-primary-soft/50 p-4 sm:p-5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary-border bg-background/80 text-primary-text">
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-foreground">
                    <span>How to improve: {activeTopicSummary.topic}</span>
                    <span className="rounded-full border border-border bg-background/80 px-2 py-0.5 text-[11px] font-medium text-secondary tabular-nums">
                      {activeTopicSummary.accuracyPercent}% mastery (
                      {activeTopicSummary.correct}/{activeTopicSummary.answered}
                      )
                    </span>
                  </div>
                  <p className="mt-1 mb-0 text-[13px] leading-[1.55] text-secondary">
                    {getImprovementGuidance(
                      activeTopicSummary,
                      visibleMistakes.length,
                    )}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {/* Toolbar */}
          <div className="flex flex-wrap items-end justify-between gap-3 px-0.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CircleAlert
                  className="h-4 w-4 text-destructive"
                  aria-hidden="true"
                />
                <h2 className="m-0 text-[16px] font-semibold text-foreground">
                  Review &amp; improve
                </h2>
                {selectedSubject ? (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeFilters({
                        days,
                        subject: undefined,
                        tags:
                          selectedTags.length > 0 ? selectedTags : undefined,
                        topic: undefined,
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11.5px] font-medium text-foreground hover:bg-surface-hover"
                  >
                    <span>{selectedSubject}</span>
                    <X className="h-3 w-3 text-muted-foreground" />
                  </button>
                ) : null}
                {selectedTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11.5px] font-medium text-foreground hover:bg-surface-hover"
                  >
                    <span>#{tag}</span>
                    <X className="h-3 w-3 text-muted-foreground" />
                  </button>
                ))}
                {selectedTopic ? (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeFilters({
                        days,
                        subject: selectedSubject,
                        tags:
                          selectedTags.length > 0 ? selectedTags : undefined,
                        topic: undefined,
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11.5px] font-medium text-primary-text hover:bg-primary-soft/80"
                  >
                    <span>{selectedTopic}</span>
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
              <p className="mt-1 mb-0 text-[12.5px] text-secondary">
                Compare what you picked with the right answer and explanation.
                Turn on Self-test to recall answers before revealing them.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {visibleMistakes.length > 0 ? (
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  aria-pressed={selfTestMode}
                  className={cn(
                    "h-9 rounded-xl px-3 text-[12px]",
                    selfTestMode
                      ? "border-primary-border bg-primary-soft text-primary-text hover:bg-primary-soft"
                      : "border-border bg-surface",
                  )}
                  onClick={() => {
                    setSelfTestMode((prev) => !prev);
                    setRevealedIds(new Set());
                  }}
                >
                  {selfTestMode ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {selfTestMode ? "Self-test on" : "Self-test mode"}
                  </span>
                </Button>
              ) : null}

              <Button
                id="retry-missed-btn"
                type="button"
                variant={retryDrillLocked ? "default" : "primary"}
                data-locked={retryDrillLocked ? "true" : "false"}
                className="h-9 rounded-xl px-4 text-[12.5px]"
                disabled={
                  !retryDrillLocked &&
                  (visibleMistakes.length === 0 || retryDrillMutation.isPending)
                }
                onClick={() => {
                  if (retryDrillLocked) {
                    if (onOpenUpgrade) {
                      onOpenUpgrade();
                    } else {
                      toast.error(
                        "You've used your free retry drill. Upgrade to Bloom or grab a $9.99 Semester Pass.",
                      );
                    }
                    return;
                  }
                  retryDrillMutation.mutate();
                }}
              >
                {retryDrillLocked ? (
                  <>
                    <LockLine className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                    <span>Unlock Unlimited Drills</span>
                    <span
                      data-testid="retry-drill-bloom-badge"
                      className="ml-0.5 inline-flex items-center rounded-full border border-primary-border bg-primary-soft px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-text"
                    >
                      Bloom
                    </span>
                  </>
                ) : (
                  <>
                    <Play
                      className="h-3.5 w-3.5"
                      variant="fill"
                      trigger="parent"
                      aria-hidden="true"
                    />
                    <span>{retryButtonLabel}</span>
                    {retryDrillsRemaining !== null ? (
                      <span
                        data-testid="retry-drill-free-badge"
                        className="ml-0.5 inline-flex items-center rounded-full bg-white/18 px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums"
                      >
                        {retryDrillsRemaining} free
                      </span>
                    ) : null}
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Elaborated Mistake Cards */}
          {mistakesQuery.isLoading ? (
            <div className="rounded-2xl border border-border bg-surface py-10 text-center text-[13px] text-muted-foreground">
              Loading missed questions…
            </div>
          ) : visibleMistakes.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-surface px-6 py-10 text-center">
              <span className="mb-2.5 inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-primary-text">
                <CircleCheck className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="m-0 text-[14px] font-medium text-foreground">
                No missed questions
                {selectedTopic
                  ? ` in ${selectedTopic}`
                  : selectedSubject
                    ? ` in ${selectedSubject}`
                    : tagsSummaryLabel
                      ? ` for ${tagsSummaryLabel}`
                      : ""}
              </p>
              <p className="mt-1 mb-0 text-[12.5px] text-secondary">
                You&apos;re all caught up here — nice work.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleMistakes.map((m) => (
                <MissedReviewCard
                  key={`${m.attemptId}-${m.questionId}`}
                  item={m}
                  selfTestMode={selfTestMode}
                  revealed={
                    !selfTestMode ||
                    revealedIds.has(`${m.attemptId}-${m.questionId}`)
                  }
                  onToggleReveal={() =>
                    toggleRevealCard(`${m.attemptId}-${m.questionId}`)
                  }
                  onOpenAttempt={onOpenAttempt}
                  onSelectTag={(tg) => toggleTag(tg)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Struggling Flashcards & Misconceptions */}
        {(() => {
          const rawStruggling: StrugglingFlashcardItem[] =
            mistakesQuery.data?.strugglingFlashcards ?? [];
          const q = searchQuery.trim().toLowerCase();
          const visibleStruggling = q
            ? rawStruggling.filter(
                (fc) =>
                  fc.front.toLowerCase().includes(q) ||
                  fc.back.toLowerCase().includes(q) ||
                  fc.deckTitle.toLowerCase().includes(q) ||
                  (fc.topic ?? "").toLowerCase().includes(q) ||
                  (fc.lastUserNote ?? "").toLowerCase().includes(q),
              )
            : rawStruggling;

          if (visibleStruggling.length === 0) return null;

          return (
            <section
              data-testid="struggling-flashcards-section"
              className="space-y-2.5"
            >
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
                  <Layers
                    className="h-4 w-4 text-amber-500"
                    aria-hidden="true"
                  />
                  <span>
                    Struggling flashcards &amp; misconceptions
                    {selectedSubject ? ` · ${selectedSubject}` : ""}
                  </span>
                </div>
                <span className="text-[11.5px] text-muted-foreground tabular-nums">
                  {visibleStruggling.length}{" "}
                  {visibleStruggling.length === 1 ? "card" : "cards"}
                </span>
              </div>

              <div className="space-y-3">
                {visibleStruggling.map((fc) => {
                  const links = buildFlashcardCoachDeepLinks({
                    documentId: fc.documentId,
                    deckTitle: fc.deckTitle,
                    cardId: fc.cardId,
                    front: fc.front,
                    missReasons:
                      fc.lastMissReasons && fc.lastMissReasons.length > 0
                        ? fc.lastMissReasons
                        : fc.lastMissReason
                          ? [fc.lastMissReason]
                          : [],
                    userNote: fc.lastUserNote,
                  });
                  return (
                    <div
                      key={`${fc.documentId}-${fc.cardId}`}
                      className="rounded-2xl border border-border bg-surface p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={`/documents/${encodeURIComponent(fc.documentId)}`}
                            className="font-medium text-foreground no-underline hover:text-primary-text hover:underline"
                          >
                            {fc.deckTitle}
                          </a>
                          {fc.topic ? (
                            <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-[10.5px] text-secondary">
                              {fc.topic}
                            </span>
                          ) : null}
                          {(fc.lastMissReasons && fc.lastMissReasons.length > 0
                            ? fc.lastMissReasons
                            : fc.lastMissReason
                              ? [fc.lastMissReason]
                              : []
                          ).map((reason) => (
                            <span
                              key={reason}
                              className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-300"
                            >
                              {MISS_REASON_LABELS[reason]}
                            </span>
                          ))}
                          {fc.lapses >= 2 ? (
                            <span className="rounded-full border border-destructive-border bg-destructive-bg px-2 py-0.5 text-[10.5px] font-medium text-destructive">
                              {fc.lapses} lapses
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <a
                            href={links.claudeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-medium text-primary-text no-underline transition-colors hover:bg-primary/20"
                          >
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            <span>Explain with Claude</span>
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </a>
                          <a
                            href={links.chatgptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-secondary no-underline transition-colors hover:text-foreground"
                          >
                            <span>ChatGPT</span>
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="rounded-xl border border-border bg-background/60 px-3 py-2.5">
                          <div className="mb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Card Front
                          </div>
                          <div className="text-[13px] leading-[1.45] font-medium text-foreground">
                            <RichMarkdown text={fc.front} />
                          </div>
                        </div>
                        <div className="rounded-xl border border-primary-border/60 bg-primary-soft/40 px-3 py-2.5">
                          <div className="mb-1 text-[10px] font-semibold tracking-wider text-primary-text uppercase">
                            Answer
                          </div>
                          <div className="text-[13px] leading-[1.45] text-foreground">
                            <RichMarkdown text={fc.back} />
                          </div>
                        </div>
                      </div>

                      {fc.lastUserNote ? (
                        <div className="mt-2 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-[12.5px] text-foreground">
                          <span className="mr-1.5 font-semibold text-amber-700 dark:text-amber-300">
                            What you thought:
                          </span>
                          <span>“{fc.lastUserNote}”</span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* Recent Quiz Scores (compact timeline at bottom) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
              <TrendingUp
                className="h-4 w-4 text-primary-text"
                aria-hidden="true"
              />
              <span>
                Recent quiz scores
                {selectedSubject ? ` · ${selectedSubject}` : ""}
              </span>
            </div>
            {visibleTrajectory.length > 0 ? (
              <span className="text-[11.5px] text-muted-foreground tabular-nums">
                {visibleTrajectory.length}{" "}
                {visibleTrajectory.length === 1 ? "attempt" : "attempts"}
              </span>
            ) : null}
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            {visibleTrajectory.length === 0 ? (
              <div className="px-6 py-8 text-center text-[13px] text-secondary">
                No completed quizzes in the last {days} days
                {selectedSubject ? ` for ${selectedSubject}` : ""}.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {visibleTrajectory.slice(-12).map((pt) => (
                  <button
                    key={pt.attemptId}
                    type="button"
                    onClick={() => onOpenAttempt(pt.documentId, pt.attemptId)}
                    className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-foreground">
                          {pt.documentTitle}
                        </span>
                        {pt.subject && !selectedSubject ? (
                          <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-[10.5px] text-secondary">
                            {pt.subject}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-muted-foreground tabular-nums">
                        {formatDate(pt.submittedAt)} · {pt.finalScore}/
                        {pt.maxScore} pts
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <div className="hidden w-20 overflow-hidden rounded-full bg-surface-hover sm:block">
                        <div
                          className="h-1.5 rounded-full bg-primary"
                          style={{
                            width: `${Math.min(100, pt.scorePercent)}%`,
                          }}
                        />
                      </div>
                      <span className="w-11 text-right text-[12.5px] font-semibold text-foreground tabular-nums">
                        {pt.scorePercent}%
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function MissedReviewCard({
  item: m,
  selfTestMode,
  revealed,
  onToggleReveal,
  onOpenAttempt,
}: {
  item: MissedQuestionItem;
  selfTestMode: boolean;
  revealed: boolean;
  onToggleReveal: () => void;
  onOpenAttempt: (documentId: string, attemptId: string) => void;
  onSelectTag?: (tag: string) => void;
}) {
  const spacedReady = isReadyForSpacedReview(m.answeredAt);
  const hasGuidance = Boolean(
    m.explanation || m.feedback || m.hint || m.rubric.length > 0,
  );

  return (
    <article
      data-testid={`mistake-${m.questionId}`}
      className="rounded-xl border border-border bg-surface px-4 py-3.5"
    >
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenAttempt(m.documentId, m.attemptId)}
            className="inline-flex cursor-pointer items-center gap-1 font-medium text-secondary transition-colors hover:text-foreground"
          >
            <span className="truncate">{m.documentTitle}</span>
            <ArrowUpRight className="h-3 w-3 opacity-70" aria-hidden="true" />
          </button>
          {m.topic ? (
            <>
              <span className="text-muted-foreground/50">·</span>
              <span className="font-medium text-foreground/85">{m.topic}</span>
            </>
          ) : null}
          {m.difficulty ? (
            <>
              <span className="text-muted-foreground/50">·</span>
              <span className="text-muted-foreground capitalize">
                {m.difficulty}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2 text-[11px] tabular-nums">
          {spacedReady ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[10.5px] font-medium text-primary-text">
              <Clock className="h-2.5 w-2.5" aria-hidden="true" />
              Spaced review
            </span>
          ) : null}
          <span className="font-medium text-destructive">
            {m.pointsAwarded}/{m.maxPoints} pts
          </span>
          <span className="text-muted-foreground">
            {formatDate(m.answeredAt)}
          </span>
        </div>
      </div>

      {/* Question Prompt */}
      {m.prompt ? (
        <div className="mt-1.5 text-[13.5px] leading-[1.45] font-medium text-foreground">
          <RichMarkdown text={m.prompt} />
        </div>
      ) : null}

      {/* Contrastive Comparison: What you picked vs. Correct answer */}
      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {/* What You Picked */}
        <div
          data-testid={`mistake-picked-${m.questionId}`}
          className="rounded-xl border border-destructive-border/70 bg-destructive-bg/60 px-3 py-2.5"
        >
          <div className="mb-1 text-[10.5px] font-semibold tracking-wider text-destructive uppercase">
            What you picked
          </div>
          {m.userAnswerText ? (
            <div className="text-[13px] leading-[1.45] text-foreground">
              <RichMarkdown text={m.userAnswerText} />
            </div>
          ) : (
            <div className="text-[13px] text-secondary italic">Left blank</div>
          )}
          {revealed && m.selectedOptionExplanation ? (
            <div className="mt-1.5 border-t border-destructive-border/40 pt-1.5 text-[12px] leading-[1.45] text-secondary">
              {m.selectedOptionExplanation}
            </div>
          ) : null}
        </div>

        {/* Correct Answer (with optional Self-Test blur) */}
        <div
          data-testid={`mistake-correct-${m.questionId}`}
          className="rounded-xl border border-primary-border/70 bg-primary-soft/50 px-3 py-2.5"
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold tracking-wider text-primary-text uppercase">
              Correct answer
            </span>
            {selfTestMode ? (
              <button
                type="button"
                onClick={onToggleReveal}
                className="cursor-pointer text-[11px] font-medium text-primary-text hover:underline"
              >
                {revealed ? "Hide" : "Reveal"}
              </button>
            ) : null}
          </div>
          {revealed ? (
            m.correctAnswerText ? (
              <div className="text-[13px] leading-[1.45] text-foreground">
                <RichMarkdown text={m.correctAnswerText} />
              </div>
            ) : (
              <div className="text-[13px] text-secondary">
                Open the attempt to review the full solution.
              </div>
            )
          ) : (
            <button
              type="button"
              onClick={onToggleReveal}
              className="mt-0.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary-border/60 bg-background/70 px-3 py-1.5 text-[12px] font-medium text-primary-text transition-colors hover:bg-background"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Recall the answer, then click to reveal</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Explanation Footer (no nested box) */}
      {revealed && hasGuidance ? (
        <div className="mt-2.5 flex items-start gap-2 text-[12.5px] leading-[1.5] text-secondary">
          <LightbulbLine
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-text/85"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            {m.explanation ? <RichMarkdown text={m.explanation} /> : null}
            {!m.explanation && m.hint ? <span>{m.hint}</span> : null}
            {m.feedback ? (
              <div className="text-foreground">
                <span className="font-medium text-primary-text">Note: </span>
                {m.feedback}
              </div>
            ) : null}
            {m.rubric.length > 0 ? (
              <ul className="m-0 list-disc space-y-0.5 pl-4 text-[12px]">
                {m.rubric.map((point, idx) => (
                  <li key={idx}>{point}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}
