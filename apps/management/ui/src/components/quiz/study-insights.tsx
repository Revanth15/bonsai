import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Lock,
  Play,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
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
      toast.success("Targeted retry drill created!");
      onOpenQuiz(created.document);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not create retry drill quiz.",
      );
      if (err instanceof ApiClientError && err.code === "PLAN_UPGRADE_REQUIRED") {
        onOpenUpgrade?.();
      }
    },
  });

  const growth = growthQuery.data;
  const mistakes = mistakesQuery.data?.mistakes ?? [];

  if (!canViewGrowth && !canViewMistakes) {
    return (
      <div
        id="study-insights"
        data-testid="study-insights-upgrade-gate"
        className="library-scroll flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto rounded-xl border border-border bg-background p-6 text-center sm:p-10"
      >
        <div className="mx-auto flex max-w-[460px] flex-col items-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-primary-text">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="mb-2 inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary-text">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Bloom Feature
          </span>
          <h1 className="m-0 text-[20px] font-semibold tracking-[-0.3px] text-foreground">
            Unlock Study Growth &amp; Mistake Bank
          </h1>
          <p className="mt-2 mb-5 text-[13px] leading-[1.6] text-secondary">
            Track topic mastery over time, drill unresolved mistakes with
            one-click Retry Quizzes, and unlock MCP growth summaries for Claude
            and ChatGPT.
          </p>
          {onOpenUpgrade ? (
            <Button
              id="study-insights-upgrade-btn"
              type="button"
              variant="primary"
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
      <div className="mx-auto flex w-full max-w-[900px] flex-col gap-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="m-0 text-[19px] font-semibold tracking-[-0.3px] text-foreground">
              Study Growth &amp; Mistake Bank
            </h1>
            <p className="mt-1 mb-0 text-[12.5px] text-secondary">
              Track topic mastery across quiz attempts and drill unresolved
              mistakes.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {([7, 30, 90] as const).map((windowVal) => (
              <button
                key={windowVal}
                type="button"
                onClick={() =>
                  onChangeFilters({ days: windowVal, topic: selectedTopic })
                }
                className={cn(
                  "cursor-pointer rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                  days === windowVal
                    ? "border-primary-border bg-primary-soft text-primary-text"
                    : "border-border bg-surface text-secondary hover:bg-surface-hover",
                )}
              >
                {windowVal}d
              </button>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Refresh analytics"
              onClick={() => {
                void growthQuery.refetch();
                void mistakesQuery.refetch();
              }}
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  (growthQuery.isFetching || mistakesQuery.isFetching) &&
                    "animate-spin",
                )}
                aria-hidden="true"
              />
            </Button>
          </div>
        </div>

        {/* Free Plan Action-Based Taste Banner */}
        {showFreeSampleBanner ? (
          <div
            data-testid="study-insights-free-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-border/60 bg-primary-soft/50 px-4 py-3 text-[12px]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                <Sparkles
                  className="h-3.5 w-3.5 shrink-0 text-primary-text"
                  aria-hidden="true"
                />
                <span>
                  {retryDrillLocked
                    ? "Free Retry Missed drill used"
                    : "Your study insights are accumulating live"}
                </span>
                {retryDrillsRemaining !== null ? (
                  <span className="rounded-full border border-primary-border bg-background/80 px-2 py-0.5 text-[10.5px] font-medium text-primary-text tabular-nums">
                    {retryDrillsRemaining > 0
                      ? `${retryDrillsRemaining} free drill left`
                      : "0 free drills left"}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 mb-0 text-[11.5px] leading-[1.5] text-secondary">
                {retryDrillLocked
                  ? "Upgrade to Bloom or grab a $9.99 Semester Pass for unlimited Retry Missed drills and MCP growth tools in Claude & ChatGPT."
                  : "Free workspaces track your real weak topics and mistakes and include 1 free Retry Missed drill. Upgrade to Bloom for unlimited drills & MCP growth tools."}
              </p>
            </div>
            {onOpenUpgrade ? (
              <Button
                id="study-insights-upgrade-btn"
                type="button"
                variant={retryDrillLocked ? "primary" : "default"}
                size="sm"
                onClick={onOpenUpgrade}
                className="shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upgrade to Bloom</span>
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">
              Attempts ({days}d)
            </div>
            <div
              data-testid="growth-attempt-count"
              className="mt-1 text-[22px] font-bold text-foreground tabular-nums"
            >
              {growth?.totals.attemptCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">
              Average Score
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                data-testid="growth-avg-score"
                className="text-[22px] font-bold text-foreground tabular-nums"
              >
                {growth ? `${growth.totals.avgScorePercent}%` : "—"}
              </span>
              {growth?.totals.scoreDeltaPercent !== null &&
              growth?.totals.scoreDeltaPercent !== undefined ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 text-[11px] font-semibold",
                    growth.totals.scoreDeltaPercent >= 0
                      ? "text-primary-text"
                      : "text-destructive",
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
          </div>
          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">
              Question Accuracy
            </div>
            <div className="mt-1 text-[22px] font-bold text-foreground tabular-nums">
              {growth ? `${growth.totals.accuracyPercent}%` : "—"}
            </div>
            <div className="text-[10.5px] text-muted-foreground">
              {growth?.totals.totalQuestionsAnswered ?? 0} graded items
            </div>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">
              Unresolved Mistakes
            </div>
            <div
              data-testid="mistake-bank-count"
              className="mt-1 text-[22px] font-bold text-foreground tabular-nums"
            >
              {mistakesQuery.data?.totalCount ?? 0}
            </div>
            <div className="text-[10.5px] text-muted-foreground">
              {growth?.pendingReviewCount ?? 0} pending open-ended
            </div>
          </div>
        </div>

        {/* Topic Mastery & Trajectory */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-border bg-surface p-4">
            <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-foreground">
              <BarChart3 className="h-4 w-4 text-primary-text" aria-hidden="true" />
              <span>Topic Mastery</span>
            </div>
            {!growth || growth.topicMastery.length === 0 ? (
              <p className="m-0 py-6 text-center text-[12.5px] text-muted-foreground">
                Complete a quiz to see topic mastery breakdowns.
              </p>
            ) : (
              <div className="space-y-2.5">
                {growth.topicMastery.map((topic) => (
                  <button
                    key={topic.topic}
                    type="button"
                    onClick={() =>
                      onChangeFilters({
                        days,
                        topic:
                          selectedTopic === topic.topic
                            ? undefined
                            : topic.topic,
                      })
                    }
                    className={cn(
                      "block w-full cursor-pointer rounded-lg border p-2.5 text-left transition-colors",
                      selectedTopic === topic.topic
                        ? "border-primary-border bg-primary-soft"
                        : "border-border bg-background hover:bg-surface-hover",
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-medium text-foreground">
                        {topic.topic}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11.5px] text-secondary tabular-nums">
                          {topic.correct}/{topic.answered} ({topic.accuracyPercent}%)
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10px] font-medium capitalize",
                            topic.status === "weak"
                              ? "bg-destructive-bg text-destructive"
                              : topic.status === "developing"
                                ? "bg-surface-elevated text-secondary"
                                : "bg-primary-soft text-primary-text",
                          )}
                        >
                          {topic.status}
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          topic.status === "weak"
                            ? "bg-destructive"
                            : "bg-primary",
                        )}
                        style={{ width: `${Math.min(100, topic.accuracyPercent)}%` }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border bg-surface p-4">
            <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-foreground">
              <TrendingUp className="h-4 w-4 text-primary-text" aria-hidden="true" />
              <span>Recent Score Trajectory</span>
            </div>
            {!growth || growth.trajectory.length === 0 ? (
              <p className="m-0 py-6 text-center text-[12.5px] text-muted-foreground">
                No submitted attempts in the last {days} days yet.
              </p>
            ) : (
              <div className="space-y-2">
                {growth.trajectory.map((pt) => (
                  <button
                    key={pt.attemptId}
                    type="button"
                    onClick={() => onOpenAttempt(pt.documentId, pt.attemptId)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2 text-left text-[12px] transition-colors hover:bg-surface-hover"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-foreground">
                        {pt.documentTitle}
                      </div>
                      <div className="text-[10.5px] text-muted-foreground">
                        {formatDate(pt.submittedAt)} · {pt.finalScore}/
                        {pt.maxScore} pts
                      </div>
                    </div>
                    <div className="flex w-28 shrink-0 items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-hover">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.min(100, pt.scorePercent)}%` }}
                        />
                      </div>
                      <span className="w-10 text-right font-mono text-[11.5px] font-semibold text-foreground tabular-nums">
                        {pt.scorePercent}%
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Mistake Bank */}
        <section
          data-testid="mistake-bank-section"
          className="rounded-xl border border-border bg-surface p-4 sm:p-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
                <AlertTriangle
                  className="h-4 w-4 text-destructive"
                  aria-hidden="true"
                />
                <span>
                  Mistake Bank
                  {selectedTopic ? ` · ${selectedTopic}` : ""}
                </span>
              </div>
              <p className="mt-0.5 mb-0 text-[11.5px] text-secondary">
                Questions you missed on your most recent attempt. Answer them
                correctly to graduate them out.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedTopic ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onChangeFilters({ days, topic: undefined })}
                >
                  Clear filter
                </Button>
              ) : null}
              <Button
                id="retry-missed-btn"
                type="button"
                variant={retryDrillLocked ? "default" : "primary"}
                data-locked={retryDrillLocked ? "true" : "false"}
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
                        "You've used your free Retry Missed drill. Upgrade to Bloom or grab a $9.99 Semester Pass.",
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
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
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
          </div>

          {mistakesQuery.isLoading ? (
            <p className="py-6 text-center text-[12.5px] text-muted-foreground">
              Loading Mistake Bank…
            </p>
          ) : mistakes.length === 0 ? (
            <div className="rounded-lg border border-border bg-background py-8 text-center">
              <BookOpen
                className="mx-auto mb-2 h-6 w-6 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="m-0 text-[13px] text-secondary">
                No unresolved mistakes{selectedTopic ? ` in ${selectedTopic}` : ""}!
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {mistakes.map((m) => (
                <article
                  key={`${m.attemptId}-${m.questionId}`}
                  data-testid={`mistake-${m.questionId}`}
                  className="rounded-lg border border-border bg-background p-3.5"
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">
                        {m.documentTitle}
                      </span>
                      {m.topic ? (
                        <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-secondary">
                          {m.topic}
                        </span>
                      ) : null}
                      {m.difficulty ? (
                        <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-muted-foreground capitalize">
                          {m.difficulty}
                        </span>
                      ) : null}
                    </div>
                    <span className="font-mono text-destructive">
                      {m.pointsAwarded}/{m.maxPoints} pts ·{" "}
                      {formatDate(m.answeredAt)}
                    </span>
                  </div>
                  {m.prompt ? (
                    <div className="text-[13px] text-foreground">
                      <RichMarkdown text={m.prompt} />
                    </div>
                  ) : null}
                  {m.feedback ? (
                    <div className="mt-2 rounded-md border border-primary-border bg-primary-soft px-2.5 py-1.5 text-[12px] text-foreground">
                      {m.feedback}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
