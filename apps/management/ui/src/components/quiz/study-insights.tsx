import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Lock,
  Play,
  RefreshCw,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  DocumentMetadata,
  WorkspaceEntitlementsSummary,
  WorkspaceFeatureUsageSummary,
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
import type { StudyDaysWindow } from "@/lib/router";
import { cn, formatDate } from "@/lib/utils";

interface StudyInsightsProps {
  days: StudyDaysWindow;
  selectedTopic?: string;
  entitlements?: WorkspaceEntitlementsSummary;
  featureUsage?: WorkspaceFeatureUsageSummary;
  onChangeFilters: (next: { days: StudyDaysWindow; topic?: string }) => void;
  onOpenQuiz: (doc: DocumentMetadata) => void;
  onOpenAttempt: (documentId: string, attemptId: string) => void;
  onOpenUpgrade?: () => void;
}

const TOPIC_STATUS_LABELS: Record<string, string> = {
  weak: "Needs review",
  developing: "Improving",
  strong: "Strong",
};

export function StudyInsights({
  days,
  selectedTopic,
  entitlements,
  featureUsage,
  onChangeFilters,
  onOpenQuiz,
  onOpenAttempt,
  onOpenUpgrade,
}: StudyInsightsProps) {
  const queryClient = useQueryClient();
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
    enabled: canViewGrowth,
  });

  const mistakesQuery = useQuery({
    queryKey: documentKeys.mistakes(selectedTopic),
    queryFn: ({ signal }) => getMistakeBank(selectedTopic, signal),
    enabled: canViewMistakes,
  });

  const retryDrillMutation = useMutation({
    mutationFn: () =>
      createRetryMissedQuiz({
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
  const mistakes = mistakesQuery.data?.mistakes ?? [];
  const totalMistakes = mistakesQuery.data?.totalCount ?? 0;

  if (!canViewGrowth && !canViewMistakes) {
    return (
      <div
        id="study-insights"
        data-testid="study-insights-upgrade-gate"
        className="library-scroll flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto rounded-xl border border-border bg-background p-6 text-center sm:p-10"
      >
        <div className="mx-auto flex max-w-[440px] flex-col items-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-primary-text">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="mb-2 inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary-text">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Bloom
          </span>
          <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em] text-foreground">
            Unlock Study &amp; Growth
          </h1>
          <p className="mt-2 mb-5 text-[13.5px] leading-[1.6] text-secondary">
            Track your progress by topic, practice missed questions in one
            click, and get AI study summaries in Claude and ChatGPT.
          </p>
          {onOpenUpgrade ? (
            <Button
              id="study-insights-upgrade-btn"
              type="button"
              variant="primary"
              className="h-10 rounded-xl px-5 text-[13px]"
              onClick={onOpenUpgrade}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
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
      <div className="mx-auto flex w-full max-w-[920px] flex-col gap-7 px-4 py-6 sm:px-8 sm:py-10">
        {/* Hero Header */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-medium text-primary-text">
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
              Insights
            </span>
            <h1 className="m-0 text-[26px] leading-[1.18] font-semibold tracking-[-0.03em] text-foreground sm:text-[30px]">
              Study &amp; Growth
            </h1>
            <p className="m-0 max-w-[54ch] text-[14px] leading-[1.55] text-secondary">
              See where you&apos;re improving and review the questions you
              missed.
            </p>
          </div>

          <div className="flex items-center gap-2">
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
                    onChangeFilters({ days: windowVal, topic: selectedTopic })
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
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5 text-secondary",
                  (growthQuery.isFetching || mistakesQuery.isFetching) &&
                    "animate-spin",
                )}
                aria-hidden="true"
              />
            </Button>
          </div>
        </header>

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
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upgrade to Bloom</span>
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* Key Metrics */}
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
              {growth?.totals.attemptCount ?? 0}
            </div>
            <div className="mt-2 text-[11.5px] text-muted-foreground">
              Last {days} days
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
                {growth ? `${growth.totals.avgScorePercent}%` : "—"}
              </span>
              {growth?.totals.scoreDeltaPercent !== null &&
              growth?.totals.scoreDeltaPercent !== undefined ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums",
                    growth.totals.scoreDeltaPercent >= 0
                      ? "bg-primary-soft text-primary-text"
                      : "bg-destructive-bg text-destructive",
                  )}
                >
                  {growth.totals.scoreDeltaPercent >= 0 ? (
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-3 w-3" aria-hidden="true" />
                  )}
                  {growth.totals.scoreDeltaPercent >= 0 ? "+" : ""}
                  {growth.totals.scoreDeltaPercent}%
                </span>
              ) : null}
            </div>
            <div className="mt-2 text-[11.5px] text-muted-foreground">
              Across submitted quizzes
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="text-[12px] font-medium text-muted-foreground">
              Accuracy
            </div>
            <div className="mt-1.5 text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums">
              {growth ? `${growth.totals.accuracyPercent}%` : "—"}
            </div>
            <div className="mt-2 text-[11.5px] text-muted-foreground tabular-nums">
              {growth?.totals.totalQuestionsAnswered ?? 0} answered
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="text-[12px] font-medium text-muted-foreground">
              Missed questions
            </div>
            <div
              data-testid="mistake-bank-count"
              className="mt-1.5 text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
            >
              {totalMistakes}
            </div>
            <div className="mt-2 text-[11.5px] text-muted-foreground">
              {growth?.pendingReviewCount
                ? `${growth.pendingReviewCount} awaiting review`
                : totalMistakes > 0
                  ? "Ready to practice"
                  : "All caught up"}
            </div>
          </div>
        </section>

        {/* Topic Mastery & Recent Scores */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Topic Mastery */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                <BarChart3
                  className="h-4 w-4 text-primary-text"
                  aria-hidden="true"
                />
                <span>Topic mastery</span>
              </div>
              {growth && growth.topicMastery.length > 0 ? (
                <span className="text-[11.5px] text-muted-foreground">
                  Select to filter
                </span>
              ) : null}
            </div>

            <div className="flex-1 overflow-hidden rounded-2xl border border-border bg-surface">
              {!growth || growth.topicMastery.length === 0 ? (
                <div className="flex h-full min-h-[168px] flex-col items-center justify-center px-6 py-8 text-center">
                  <Target
                    className="mb-2 h-5 w-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <p className="m-0 text-[13px] text-secondary">
                    Finish a quiz to see your mastery by topic.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {growth.topicMastery.map((topic) => {
                    const isSelected = selectedTopic === topic.topic;
                    return (
                      <button
                        key={topic.topic}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() =>
                          onChangeFilters({
                            days,
                            topic: isSelected ? undefined : topic.topic,
                          })
                        }
                        className={cn(
                          "block w-full cursor-pointer px-4 py-3.5 text-left transition-colors",
                          isSelected
                            ? "bg-primary-soft/60"
                            : "hover:bg-surface-hover/60",
                        )}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-[13px] font-medium text-foreground">
                              {topic.topic}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                                topic.status === "weak"
                                  ? "bg-destructive-bg text-destructive"
                                  : topic.status === "developing"
                                    ? "bg-surface-elevated text-secondary"
                                    : "bg-primary-soft text-primary-text",
                              )}
                            >
                              {TOPIC_STATUS_LABELS[topic.status] ??
                                topic.status}
                            </span>
                          </div>
                          <span className="shrink-0 text-[12px] text-secondary tabular-nums">
                            <span className="font-medium text-foreground">
                              {topic.accuracyPercent}%
                            </span>{" "}
                            <span className="text-muted-foreground">
                              ({topic.correct}/{topic.answered})
                            </span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              topic.status === "weak"
                                ? "bg-destructive"
                                : "bg-primary",
                            )}
                            style={{
                              width: `${Math.min(100, topic.accuracyPercent)}%`,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Recent Scores */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                <TrendingUp
                  className="h-4 w-4 text-primary-text"
                  aria-hidden="true"
                />
                <span>Recent scores</span>
              </div>
              {growth && growth.trajectory.length > 0 ? (
                <span className="text-[11.5px] text-muted-foreground tabular-nums">
                  {growth.trajectory.length}{" "}
                  {growth.trajectory.length === 1 ? "quiz" : "quizzes"}
                </span>
              ) : null}
            </div>

            <div className="flex-1 overflow-hidden rounded-2xl border border-border bg-surface">
              {!growth || growth.trajectory.length === 0 ? (
                <div className="flex h-full min-h-[168px] flex-col items-center justify-center px-6 py-8 text-center">
                  <TrendingUp
                    className="mb-2 h-5 w-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <p className="m-0 text-[13px] text-secondary">
                    No completed quizzes in the last {days} days.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {growth.trajectory.map((pt) => (
                    <button
                      key={pt.attemptId}
                      type="button"
                      onClick={() => onOpenAttempt(pt.documentId, pt.attemptId)}
                      className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover/60"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-foreground">
                          {pt.documentTitle}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-muted-foreground tabular-nums">
                          {formatDate(pt.submittedAt)} · {pt.finalScore}/
                          {pt.maxScore} pts
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <div className="hidden w-16 overflow-hidden rounded-full bg-surface-hover sm:block">
                          <div
                            className="h-1.5 rounded-full bg-primary"
                            style={{
                              width: `${Math.min(100, pt.scorePercent)}%`,
                            }}
                          />
                        </div>
                        <span className="w-10 text-right text-[12.5px] font-semibold text-foreground tabular-nums">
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

        {/* Missed Questions */}
        <section data-testid="mistake-bank-section" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3 px-0.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <AlertCircle
                  className="h-4 w-4 text-destructive"
                  aria-hidden="true"
                />
                <h2 className="m-0 text-[15px] font-semibold text-foreground">
                  Missed questions
                </h2>
                {selectedTopic ? (
                  <button
                    type="button"
                    onClick={() => onChangeFilters({ days, topic: undefined })}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11.5px] font-medium text-primary-text transition-colors hover:bg-primary-soft/80"
                  >
                    <span>{selectedTopic}</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <p className="mt-1 mb-0 text-[12.5px] text-secondary">
                Questions you missed recently. Answer them correctly in a retry
                drill to clear them.
              </p>
            </div>

            <Button
              id="retry-missed-btn"
              type="button"
              variant={retryDrillLocked ? "default" : "primary"}
              data-locked={retryDrillLocked ? "true" : "false"}
              className="h-9 rounded-xl px-4 text-[12.5px]"
              disabled={
                !retryDrillLocked &&
                (mistakes.length === 0 || retryDrillMutation.isPending)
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
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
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
                    className="h-3.5 w-3.5 fill-current"
                    aria-hidden="true"
                  />
                  <span>
                    {retryDrillMutation.isPending
                      ? "Building drill…"
                      : "Retry Missed Questions"}
                  </span>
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

          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            {mistakesQuery.isLoading ? (
              <p className="m-0 py-10 text-center text-[13px] text-muted-foreground">
                Loading missed questions…
              </p>
            ) : mistakes.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <span className="mb-2.5 inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-primary-text">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="m-0 text-[13.5px] font-medium text-foreground">
                  No missed questions
                  {selectedTopic ? ` in ${selectedTopic}` : ""}
                </p>
                <p className="mt-1 mb-0 text-[12.5px] text-secondary">
                  {selectedTopic
                    ? "Everything in this topic is cleared."
                    : "You're all caught up — nice work."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {mistakes.map((m) => (
                  <article
                    key={`${m.attemptId}-${m.questionId}`}
                    data-testid={`mistake-${m.questionId}`}
                    className="p-4 sm:p-5"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">
                          {m.documentTitle}
                        </span>
                        {m.topic ? (
                          <span className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-secondary">
                            {m.topic}
                          </span>
                        ) : null}
                        {m.difficulty ? (
                          <span className="text-[11px] text-muted-foreground capitalize">
                            {m.difficulty}
                          </span>
                        ) : null}
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground tabular-nums">
                        <span className="font-medium text-destructive">
                          {m.pointsAwarded}/{m.maxPoints} pts
                        </span>
                        <span>·</span>
                        <span>{formatDate(m.answeredAt)}</span>
                      </span>
                    </div>
                    {m.prompt ? (
                      <div className="text-[13.5px] leading-[1.6] text-foreground">
                        <RichMarkdown text={m.prompt} />
                      </div>
                    ) : null}
                    {m.feedback ? (
                      <div className="mt-3 rounded-xl border border-primary-border/60 bg-primary-soft/60 px-3 py-2 text-[12.5px] leading-[1.5] text-foreground">
                        {m.feedback}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
