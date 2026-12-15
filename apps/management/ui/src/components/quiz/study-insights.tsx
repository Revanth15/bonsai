import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ChartBar,
  CircleCheck,
  Layers,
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
  Play,
  Search,
  Sparkles as SparklesLine,
  Sync,
  TrendingUp,
  X,
} from "kubai-icons-react/line";
import { ChevronDown } from "lucide-react";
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
import { HashtagChip } from "@/components/hashtag";
import { Button } from "@/components/ui/button";
import { CornerNotice } from "@/components/ui/corner-notice";
import { HashtagFilterDropdown } from "@/components/ui/hashtag-filter-dropdown";
import { RichMarkdown } from "@/components/quiz/rich-content";
import {
  ApiClientError,
  createRetryMissedQuiz,
  documentKeys,
  getGrowthSummary,
  getMistakeBank,
} from "@/lib/api";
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

const ALL_SUBJECTS_PREVIEW_LIMIT = 6;

type GridSlideDirection = "forward" | "backward";

interface ExitingGridSnapshot {
  topics: TopicMasterySummary[];
  showSubjectSubtitle: boolean;
  overviewBar: { title: string; countLabel: string } | null;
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
  const [expandedMistakeKey, setExpandedMistakeKey] = useState<string | null>(
    null,
  );
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [mistakeLimit, setMistakeLimit] = useState(10);
  const [recentScoresOpen, setRecentScoresOpen] = useState(false);
  const [recentScoresLimit, setRecentScoresLimit] = useState(5);
  const [upgradeNoticeOpen, setUpgradeNoticeOpen] = useState(false);
  const [showAllTopics, setShowAllTopics] = useState(false);
  const [gridTransition, setGridTransition] = useState<{
    id: number;
    direction: GridSlideDirection | null;
    exiting: ExitingGridSnapshot | null;
  }>({ id: 0, direction: null, exiting: null });

  const hasFocusSelection = Boolean(selectedSubject || selectedTopic);
  const selectedTagsKey = selectedTags.join(",");

  useEffect(() => {
    setMistakeLimit(10);
    setExpandedMistakeKey(null);
    setRevealedIds(new Set());
  }, [selectedSubject, selectedTopic, selectedTagsKey]);

  useEffect(() => {
    setRecentScoresLimit(5);
  }, [selectedSubject, selectedTagsKey]);

  useEffect(() => {
    setShowAllTopics(false);
  }, [selectedSubject, selectedTagsKey]);

  const canViewGrowth = entitlements?.canUseGrowthAnalytics ?? true;
  const canViewMistakes = entitlements?.canUseMistakeBank ?? true;
  const maxRetryDrills = entitlements?.maxRetryDrills ?? null;
  const retryDrillsUsed = featureUsage?.retryDrillsUsed ?? 0;
  const retryDrillsRemaining =
    maxRetryDrills === null
      ? null
      : Math.max(0, maxRetryDrills - retryDrillsUsed);
  const retryDrillLocked =
    retryDrillsRemaining !== null && retryDrillsRemaining <= 0;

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
      limit: mistakeLimit,
    }),
    [selectedSubject, selectedTags, selectedTopic, mistakeLimit],
  );

  const mistakesQuery = useQuery({
    queryKey: documentKeys.mistakes(mistakeFilters),
    queryFn: ({ signal }) => getMistakeBank(mistakeFilters, signal),
    enabled: canFetch && canViewMistakes && hasFocusSelection,
    placeholderData: keepPreviousData,
  });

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
      if (
        err instanceof ApiClientError &&
        err.code === "PLAN_UPGRADE_REQUIRED"
      ) {
        setUpgradeNoticeOpen(true);
        return;
      }
      toast.error(
        err instanceof Error ? err.message : "Could not create practice drill.",
      );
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

  // Curate "All subjects" overview to top 6 priority segments unless expanded or filtered
  const isAllSubjectsOverview =
    !selectedSubject && !normalizedSearch && selectedTags.length === 0;
  const hasOverflowTopics =
    isAllSubjectsOverview && visibleTopics.length > ALL_SUBJECTS_PREVIEW_LIMIT;
  const displayedTopics = useMemo(
    () =>
      hasOverflowTopics && !showAllTopics
        ? visibleTopics.slice(0, ALL_SUBJECTS_PREVIEW_LIMIT)
        : visibleTopics,
    [hasOverflowTopics, showAllTopics, visibleTopics],
  );
  const overviewBar = useMemo(() => {
    if (!hasOverflowTopics) return null;
    const hasNeedsAttention = displayedTopics.some(
      (t) => t.status !== "strong" || t.missedCount > 0,
    );
    return {
      title: hasNeedsAttention ? "Needs attention" : "Overview",
      countLabel: showAllTopics
        ? `All ${visibleTopics.length} segments`
        : `Top ${displayedTopics.length} of ${visibleTopics.length}`,
    };
  }, [hasOverflowTopics, displayedTopics, showAllTopics, visibleTopics.length]);

  const subjectKey = selectedSubject ? selectedSubject.toLowerCase() : "__all__";
  const activeSubjectIndex = useMemo(() => {
    if (!selectedSubject) return 0;
    const idx = visibleSubjects.findIndex(
      (s) => s.subject.toLowerCase() === selectedSubject.toLowerCase(),
    );
    return idx >= 0 ? idx + 1 : 0;
  }, [selectedSubject, visibleSubjects]);

  const prevSubjectViewRef = useRef<{
    subjectKey: string;
    index: number;
    topics: TopicMasterySummary[];
    showSubjectSubtitle: boolean;
    overviewBar: { title: string; countLabel: string } | null;
  }>({
    subjectKey,
    index: activeSubjectIndex,
    topics: displayedTopics,
    showSubjectSubtitle: !selectedSubject,
    overviewBar,
  });

  useLayoutEffect(() => {
    const prev = prevSubjectViewRef.current;
    if (prev.subjectKey !== subjectKey) {
      const direction: GridSlideDirection =
        activeSubjectIndex >= prev.index ? "forward" : "backward";
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      setGridTransition((current) => ({
        id: current.id + 1,
        direction: prefersReducedMotion ? null : direction,
        exiting:
          prefersReducedMotion || prev.topics.length === 0
            ? null
            : {
                topics: prev.topics,
                showSubjectSubtitle: prev.showSubjectSubtitle,
                overviewBar: prev.overviewBar,
              },
      }));
    }

    prevSubjectViewRef.current = {
      subjectKey,
      index: activeSubjectIndex,
      topics: displayedTopics,
      showSubjectSubtitle: !selectedSubject,
      overviewBar,
    };
  }, [
    subjectKey,
    activeSubjectIndex,
    displayedTopics,
    selectedSubject,
    overviewBar,
  ]);

  useEffect(() => {
    if (!gridTransition.exiting) return;
    const activeId = gridTransition.id;
    const timer = window.setTimeout(() => {
      setGridTransition((prev) =>
        prev.id === activeId ? { ...prev, exiting: null } : prev,
      );
    }, 220);
    return () => window.clearTimeout(timer);
  }, [gridTransition.id, gridTransition.exiting]);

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
    : "Retry missed questions";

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
            Unlock Greenhouse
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
      <div className="bonsai-text-scale mx-auto flex w-full max-w-[960px] flex-col gap-7 px-4 py-6 sm:px-8 sm:py-10">
        {/* Hero Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="m-0 text-[26px] leading-[1.18] font-semibold tracking-[-0.03em] text-foreground sm:text-[30px]">
            Greenhouse
          </h1>

          <div className="flex flex-wrap items-center gap-2">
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
            <Button
              type="button"
              variant="default"
              size="icon"
              aria-label="Refresh analytics"
              className="h-[34px] w-[34px] rounded-xl border-border bg-surface hover:bg-surface-hover"
              onClick={() => {
                void growthQuery.refetch();
                if (hasFocusSelection) {
                  void mistakesQuery.refetch();
                }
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

        {/* Top Search & Hashtag Filter Bar */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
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
                className="h-9 w-full rounded-xl border border-border bg-surface pr-8 pl-8.5 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-primary-border focus:outline-none"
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

            <HashtagFilterDropdown
              options={availableTags}
              selectedTags={selectedTags}
              onToggleTag={toggleTag}
              onSelectAllTags={(tags) =>
                onChangeFilters({
                  days,
                  subject: selectedSubject,
                  tags: tags.length > 0 ? tags : undefined,
                  topic: undefined,
                })
              }
              onClearTags={() =>
                onChangeFilters({
                  days,
                  subject: selectedSubject,
                  tags: undefined,
                  topic: undefined,
                })
              }
            />
          </div>

          {selectedTags.length > 0 ? (
            <div
              data-testid="active-hashtag-filters"
              className="flex flex-wrap items-center gap-1.5"
            >
              {selectedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  aria-label={`Remove #${tag} filter`}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-primary-border bg-primary-soft/60 px-2.5 py-0.5 text-[11.5px] font-medium text-primary-text transition-colors hover:bg-primary-soft"
                >
                  <span>#{tag}</span>
                  <X className="h-3 w-3 opacity-80" aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  onChangeFilters({
                    days,
                    subject: selectedSubject,
                    tags: undefined,
                    topic: undefined,
                  })
                }
                className="cursor-pointer px-1.5 text-[11.5px] font-medium text-muted-foreground hover:text-foreground"
              >
                Clear tags
              </button>
            </div>
          ) : null}
        </div>

        {/* Upcoming Exams & Highest-ROI Mark Gains */}
        {upcomingExams.length > 0 ? (
          <section
            aria-label="Upcoming Exams"
            data-testid="study-insights-upcoming-exams"
            className="space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <Target
                className="h-4 w-4 text-primary-text"
                aria-hidden="true"
              />
              <h2 className="m-0 text-[13px] font-semibold text-foreground">
                Upcoming Exams &amp; Highest Mark Gains
              </h2>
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

        {/* TOPIC MASTERY: Horizontal Subject Scroll + Topic Segments */}
        <section
          data-testid="topic-mastery-section"
          className="space-y-3"
        >
          {/* Top Bar: Heading (matches Upcoming Exams header) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ChartBar
                className="h-4 w-4 text-primary-text"
                aria-hidden="true"
              />
              <h2 className="m-0 text-[13px] font-semibold text-foreground">
                Topic Mastery
              </h2>
            </div>

            <div className="flex items-center gap-2">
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
              ) : null}
              {visibleSubjects.length > 2 ? (
                <div className="hidden items-center gap-1 sm:flex">
                  <button
                    type="button"
                    aria-label="Scroll subjects left"
                    onClick={() => scrollSubjects("left")}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Scroll subjects right"
                    onClick={() => scrollSubjects("right")}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    <ChevronRight
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Horizontal Scroll View of Subjects */}
          {allSubjects.length > 0 ? (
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
                  "flex w-[184px] shrink-0 snap-start cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all",
                  !selectedSubject
                    ? "border-primary-border bg-primary-soft/60 ring-1 ring-primary-border/40"
                    : "border-border bg-surface hover:border-border-hover hover:bg-surface-hover/50",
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
                      "flex w-[204px] shrink-0 snap-start cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all",
                      isSelected
                        ? "border-primary-border bg-primary-soft/60 ring-1 ring-primary-border/40"
                        : "border-border bg-surface hover:border-border-hover hover:bg-surface-hover/50",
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
          ) : null}

          {/* Individual Topic Segments for the Selected Subject / Filters */}
          {!growth || allTopics.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/60 px-6 py-10 text-center">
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
            <div className="rounded-2xl border border-border bg-surface px-6 py-8 text-center text-[13px] text-secondary">
              No topic segments matched your filter. Try clearing the search or
              switching subjects.
            </div>
          ) : (
            <div className="relative -m-1 overflow-hidden p-1">
              {gridTransition.exiting ? (
                <div
                  key={`exit-${gridTransition.id}`}
                  aria-hidden="true"
                  onAnimationEnd={() =>
                    setGridTransition((prev) =>
                      prev.id === gridTransition.id
                        ? { ...prev, exiting: null }
                        : prev,
                    )
                  }
                  className={cn(
                    "pointer-events-none absolute inset-x-1 top-1 z-0 space-y-2.5",
                    gridTransition.direction === "forward"
                      ? "greenhouse-grid-exit-forward"
                      : "greenhouse-grid-exit-backward",
                  )}
                >
                  {gridTransition.exiting.overviewBar ? (
                    <div className="flex items-center justify-between gap-2 px-0.5 text-[11.5px] text-muted-foreground">
                      <span className="font-medium text-secondary">
                        {gridTransition.exiting.overviewBar.title}
                      </span>
                      <span className="tabular-nums">
                        {gridTransition.exiting.overviewBar.countLabel}
                      </span>
                    </div>
                  ) : null}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {gridTransition.exiting.topics.map((topic) => (
                      <TopicSegmentCard
                        key={`${topic.subject}::${topic.topic}`}
                        topic={topic}
                        showSubject={
                          gridTransition.exiting?.showSubjectSubtitle ?? false
                        }
                        isSelected={false}
                        interactive={false}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              <div
                key={`enter-${gridTransition.id}`}
                className={cn(
                  "relative z-10 space-y-2.5",
                  gridTransition.direction === "forward" &&
                    "greenhouse-grid-enter-forward",
                  gridTransition.direction === "backward" &&
                    "greenhouse-grid-enter-backward",
                )}
              >
                {overviewBar ? (
                  <div
                    data-testid="all-subjects-overview-bar"
                    className="flex items-center justify-between gap-2 px-0.5 text-[11.5px] text-muted-foreground"
                  >
                    <span className="font-medium text-secondary">
                      {overviewBar.title}
                    </span>
                    <span className="tabular-nums">
                      {overviewBar.countLabel}
                    </span>
                  </div>
                ) : null}

                <div
                  data-testid="topic-segments-grid"
                  className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                >
                  {displayedTopics.map((topic) => {
                    const isSelected =
                      selectedTopic?.toLowerCase() ===
                        topic.topic.toLowerCase() &&
                      (!selectedSubject ||
                        selectedSubject.toLowerCase() ===
                          topic.subject.toLowerCase());
                    return (
                      <TopicSegmentCard
                        key={`${topic.subject}::${topic.topic}`}
                        topic={topic}
                        showSubject={!selectedSubject}
                        isSelected={isSelected}
                        onSelect={() => handleSelectTopic(topic)}
                      />
                    );
                  })}
                </div>

                {hasOverflowTopics ? (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      data-testid="toggle-all-topics-btn"
                      onClick={() => setShowAllTopics((prev) => !prev)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-[12px] font-medium text-secondary transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground"
                    >
                      <span>
                        {showAllTopics
                          ? "Show fewer"
                          : `Show all ${visibleTopics.length} segments`}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 transition-transform duration-150",
                          showAllTopics && "rotate-180",
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </section>

        {/* REVIEW & IMPROVE + STRUGGLING FLASHCARDS (lazy-loaded only when a subject or topic segment is selected) */}
        {hasFocusSelection ? (
          <>
        {/* REVIEW & IMPROVE (Elaborated Error-Correction Cards) */}
        <section
          ref={reviewSectionRef}
          data-testid="mistake-bank-section"
          className="space-y-4"
        >
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CircleAlert
                className="h-4 w-4 text-destructive"
                aria-hidden="true"
              />
              <h2 className="m-0 text-[13px] font-semibold text-foreground">
                Review &amp; improve
              </h2>
            </div>

            <Button
              id="retry-missed-btn"
              type="button"
              variant="primary"
              data-locked={retryDrillLocked ? "true" : "false"}
              className="h-8 rounded-lg px-3 text-[12px]"
              disabled={
                !retryDrillLocked &&
                (visibleMistakes.length === 0 || retryDrillMutation.isPending)
              }
              onClick={() => {
                if (retryDrillLocked) {
                  setUpgradeNoticeOpen(true);
                  return;
                }
                retryDrillMutation.mutate();
              }}
            >
              <Play
                className="h-3 w-3"
                variant="fill"
                trigger="parent"
                aria-hidden="true"
              />
              <span>{retryButtonLabel}</span>
            </Button>
          </div>

          {/* Clean Accordion Mistake List with Active Recall */}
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
            <div className="space-y-2.5">
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {visibleMistakes.map((m, idx) => {
                  const rowKey = `${m.attemptId}-${m.questionId}`;
                  const nextItem = visibleMistakes[idx + 1];
                  const nextKey = nextItem
                    ? `${nextItem.attemptId}-${nextItem.questionId}`
                    : null;
                  return (
                    <MissedReviewRow
                      key={rowKey}
                      item={m}
                      expanded={expandedMistakeKey === rowKey}
                      revealed={revealedIds.has(rowKey)}
                      onToggleExpand={() =>
                        setExpandedMistakeKey((prev) =>
                          prev === rowKey ? null : rowKey,
                        )
                      }
                      onToggleReveal={() => toggleRevealCard(rowKey)}
                      onNext={
                        nextKey
                          ? () => setExpandedMistakeKey(nextKey)
                          : undefined
                      }
                      onOpenAttempt={onOpenAttempt}
                    />
                  );
                })}
              </div>
              {(mistakesQuery.data?.totalCount ?? 0) >
              (mistakesQuery.data?.mistakes.length ?? 0) ? (
                <div className="flex justify-center pt-1">
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={mistakesQuery.isFetching}
                    onClick={() => setMistakeLimit((prev) => prev + 10)}
                    className="h-8 rounded-lg border-border bg-surface px-3.5 text-[12px] hover:bg-surface-hover"
                  >
                    {mistakesQuery.isFetching
                      ? "Loading more…"
                      : `Load more (${Math.max(0, (mistakesQuery.data?.totalCount ?? 0) - (mistakesQuery.data?.mistakes.length ?? 0))} remaining)`}
                  </Button>
                </div>
              ) : null}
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
          </>
        ) : null}

        {/* Recent Quiz Scores (collapsed by default, lazy-expanded & paginated on click) */}
        <section className="space-y-2.5">
          <button
            type="button"
            aria-expanded={recentScoresOpen}
            onClick={() => setRecentScoresOpen((prev) => !prev)}
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-border-hover hover:bg-surface-hover/50"
          >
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
            <div className="flex items-center gap-2 text-[12px] text-muted-foreground tabular-nums">
              <span>
                {visibleTrajectory.length}{" "}
                {visibleTrajectory.length === 1 ? "attempt" : "attempts"}
              </span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform duration-150",
                  recentScoresOpen && "rotate-180",
                )}
                aria-hidden="true"
              />
            </div>
          </button>

          {recentScoresOpen ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-surface">
              {visibleTrajectory.length === 0 ? (
                <div className="px-6 py-8 text-center text-[13px] text-secondary">
                  No completed quizzes yet
                  {selectedSubject ? ` for ${selectedSubject}` : ""}.
                </div>
              ) : (
                <>
                  <div className="divide-y divide-border">
                    {[...visibleTrajectory]
                      .reverse()
                      .slice(0, recentScoresLimit)
                      .map((pt) => (
                        <button
                          key={pt.attemptId}
                          type="button"
                          onClick={() =>
                            onOpenAttempt(pt.documentId, pt.attemptId)
                          }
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
                  {visibleTrajectory.length > recentScoresLimit ? (
                    <div className="flex justify-center border-t border-border p-2.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setRecentScoresLimit((prev) => prev + 10)
                        }
                        className="h-8 rounded-lg px-3 text-[12px] text-secondary hover:text-foreground"
                      >
                        Show more ({visibleTrajectory.length - recentScoresLimit}{" "}
                        remaining)
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </section>
      </div>

      {upgradeNoticeOpen ? (
        <CornerNotice
          id="study-insights-retry-upgrade"
          open={upgradeNoticeOpen}
          persistDismiss={false}
          onDismiss={() => setUpgradeNoticeOpen(false)}
          data-testid="study-insights-free-banner"
          badge="Bloom"
          badgeTone="accent"
          title="Upgrade to unlock unlimited drills"
          description="You've used your free retry drill. Upgrade to Bloom or grab a $9.99 Semester Pass for unlimited retry drills and AI study summaries."
          action={
            onOpenUpgrade
              ? {
                  id: "study-insights-upgrade-btn",
                  label: "Upgrade to Bloom",
                  onClick: onOpenUpgrade,
                  variant: "primary",
                  dismissOnClick: true,
                  icon: (
                    <SparklesLine
                      className="h-3.5 w-3.5"
                      trigger="parent"
                      aria-hidden="true"
                    />
                  ),
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}

function TopicSegmentCard({
  topic,
  showSubject,
  isSelected,
  interactive = true,
  onSelect,
}: {
  topic: TopicMasterySummary;
  showSubject: boolean;
  isSelected: boolean;
  interactive?: boolean;
  onSelect?: () => void;
}) {
  const meta = TOPIC_STATUS_META[topic.status];
  const cardClass = cn(
    "group flex flex-col rounded-2xl border p-4 text-left transition-all",
    interactive && "cursor-pointer",
    isSelected
      ? "border-primary-border bg-primary-soft/60 ring-1 ring-primary-border/40"
      : "border-border bg-surface hover:border-border-hover hover:bg-surface-hover/50",
  );

  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={cn("h-2 w-2 shrink-0 rounded-full", meta.dotClass)}
              aria-hidden="true"
            />
            <span className="truncate text-[13.5px] font-semibold text-foreground">
              {topic.topic}
            </span>
          </div>
          {showSubject ? (
            <div className="mt-0.5 truncate pl-4 text-[11.5px] text-muted-foreground">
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
          className={cn("h-full rounded-full transition-all", meta.barClass)}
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
            <span className="text-primary-text">No mistakes</span>
          )}
          <ChevronRight
            className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
            aria-hidden="true"
          />
        </span>
      </div>
    </>
  );

  if (!interactive) {
    return <div className={cardClass}>{content}</div>;
  }

  return (
    <button
      type="button"
      data-testid={`topic-segment-${topic.topic}`}
      aria-pressed={isSelected}
      onClick={onSelect}
      className={cardClass}
    >
      {content}
    </button>
  );
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function MissedReviewRow({
  item: m,
  expanded,
  revealed,
  onToggleExpand,
  onToggleReveal,
  onNext,
  onOpenAttempt,
}: {
  item: MissedQuestionItem;
  expanded: boolean;
  revealed: boolean;
  onToggleExpand: () => void;
  onToggleReveal: () => void;
  onNext?: () => void;
  onOpenAttempt: (documentId: string, attemptId: string) => void;
}) {
  const spacedReady = isReadyForSpacedReview(m.answeredAt);
  const hasGuidance = Boolean(
    m.explanation || m.feedback || m.hint || m.rubric.length > 0,
  );
  const previewText = m.prompt ? stripInlineMarkdown(m.prompt) : m.documentTitle;

  return (
    <article
      data-testid={`mistake-${m.questionId}`}
      data-expanded={expanded ? "true" : "false"}
      className="transition-colors"
    >
      {/* 1-line compact accordion trigger */}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggleExpand}
        className={cn(
          "group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover/50",
          expanded && "bg-surface-hover/35",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
          {previewText}
        </span>

        <span className="flex shrink-0 items-center gap-2.5 text-[11.5px] tabular-nums">
          {m.topic ? (
            <span className="hidden max-w-[160px] truncate text-muted-foreground sm:inline">
              {m.topic}
            </span>
          ) : null}
          <span className="font-medium text-destructive">
            {m.pointsAwarded}/{m.maxPoints}
          </span>
          <ChevronRight
            className={cn(
              "h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover:text-foreground",
              expanded && "rotate-90 text-foreground",
            )}
            aria-hidden="true"
          />
        </span>
      </button>

      {/* Expanded active-recall breakdown */}
      {expanded ? (
        <div className="space-y-4 border-t border-border/60 bg-background/30 px-4 pt-3.5 pb-4">
          {/* Quiet metadata row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
            <button
              type="button"
              onClick={() => onOpenAttempt(m.documentId, m.attemptId)}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-secondary transition-colors hover:text-foreground"
            >
              <span className="truncate">{m.documentTitle}</span>
              <ArrowUpRight className="h-3 w-3 opacity-70" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 tabular-nums">
              {spacedReady ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[10.5px] font-medium text-primary-text">
                  <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                  Ready to retest
                </span>
              ) : null}
              <span>{formatDate(m.answeredAt)}</span>
            </div>
          </div>

          {/* Full question prompt */}
          {m.prompt ? (
            <div className="text-[13.5px] leading-[1.55] font-medium text-foreground">
              <RichMarkdown text={m.prompt} />
            </div>
          ) : null}

          {/* Quiet inline previous attempt (no heavy red box) */}
          <div
            data-testid={`mistake-picked-${m.questionId}`}
            className="border-l-2 border-destructive/50 pl-3 text-[12.5px]"
          >
            <div className="text-[11px] font-medium text-muted-foreground">
              Your previous answer
            </div>
            {m.userAnswerText ? (
              <div className="mt-0.5 leading-[1.5] text-secondary">
                <RichMarkdown text={m.userAnswerText} />
              </div>
            ) : (
              <div className="mt-0.5 text-destructive/90">Left blank</div>
            )}
            {revealed && m.selectedOptionExplanation ? (
              <div className="mt-1.5 text-[12px] leading-[1.5] text-muted-foreground">
                {m.selectedOptionExplanation}
              </div>
            ) : null}
          </div>

          {/* Active Recall: Reveal button or clean Answer + Why */}
          <div data-testid={`mistake-correct-${m.questionId}`}>
            {!revealed ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={onToggleReveal}
                  className="h-8 rounded-lg border-border-strong bg-surface-elevated px-3 text-[12px] text-foreground hover:bg-surface-hover"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reveal answer &amp; explanation</span>
                </Button>
                {onNext ? (
                  <button
                    type="button"
                    onClick={onNext}
                    className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <span>Skip</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="border-l-2 border-primary pl-3">
                  <div className="text-[11px] font-semibold tracking-wider text-primary-text uppercase">
                    Answer
                  </div>
                  {m.correctAnswerText ? (
                    <div className="mt-1 text-[13px] leading-[1.55] text-foreground">
                      <RichMarkdown text={m.correctAnswerText} />
                    </div>
                  ) : (
                    <div className="mt-1 text-[12.5px] text-secondary">
                      Open the attempt to review the full solution.
                    </div>
                  )}
                </div>

                {hasGuidance ? (
                  <div className="space-y-1.5 pl-3.5 text-[12.5px] leading-[1.6] text-secondary">
                    {m.explanation ? (
                      <div>
                        <span className="font-semibold text-foreground">
                          Why:{" "}
                        </span>
                        <RichMarkdown text={m.explanation} />
                      </div>
                    ) : null}
                    {!m.explanation && m.hint ? (
                      <div>
                        <span className="font-semibold text-foreground">
                          Hint:{" "}
                        </span>
                        <span>{m.hint}</span>
                      </div>
                    ) : null}
                    {m.feedback ? (
                      <div className="text-foreground">
                        <span className="font-semibold text-primary-text">
                          Note:{" "}
                        </span>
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
                ) : null}

                <div className="flex items-center justify-between gap-2 pt-1 text-[12px]">
                  <button
                    type="button"
                    onClick={onToggleReveal}
                    className="cursor-pointer text-muted-foreground transition-colors hover:text-foreground"
                  >
                    Hide answer
                  </button>
                  {onNext ? (
                    <button
                      type="button"
                      onClick={onNext}
                      className="inline-flex cursor-pointer items-center gap-1 font-medium text-primary-text hover:underline"
                    >
                      <span>Next mistake</span>
                      <ChevronRight
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </article>
  );
}
