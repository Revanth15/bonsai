import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Folder,
  Layers,
  LoaderCircle,
  Plug,
  Upload,
} from "lucide-react";
import {
  ChevronDown,
  RotateCcw,
  Sparkles,
  Sync,
} from "kubai-icons-react/line";
import { toast } from "sonner";
import {
  buildStarterQuizHandoffDeepLinks,
  type AiProviderId,
  type DocumentMetadata,
  type QuizAttemptDetail,
} from "../../../../../../packages/contracts/src/index";
import { AiProviderAction } from "@/components/ai-provider-action";
import { RichMarkdown } from "@/components/quiz/rich-content";
import { Button } from "@/components/ui/button";
import { getAiProvider, usePreferredAiProvider } from "@/lib/ai-providers";
import {
  documentKeys,
  listConnectedOAuthTokens,
  listDocuments,
} from "@/lib/api";
import { cn } from "@/lib/utils";

export interface StarterTopicReviewRow {
  topic: string;
  pointsAwarded: number;
  maxPoints: number;
  percent: number;
  reviewCount: number;
  firstQuestionId: string | null;
  firstReviewQuestionId: string | null;
}

interface StarterQuizHandoffCardProps {
  document: DocumentMetadata;
  attempt: QuizAttemptDetail;
  spaceId?: string | null;
  spaceName?: string | null;
  pendingManualCount: number;
  durationLabel?: string | null;
  isRefreshingAttempt: boolean;
  onRefreshAttempt: () => void;
  onRetake: () => void;
  onCopyPrompt: (prompt: string) => void | Promise<void>;
  copiedPrompt: boolean;
  topicReviewRows: StarterTopicReviewRow[];
  onJumpToQuestion: (questionId: string) => void;
  onOpenDocument?: (documentId: string) => void;
  onOpenSpace?: (spaceId: string) => void;
  onUploadFile?: () => void;
  onOpenMcpSettings?: () => void;
}

const STARTER_DECK_FILENAME = "bonsai-quick-start.deck.json";

function extractPersonalTopic(attempt: QuizAttemptDetail): string | null {
  const raw = attempt.answers?.["qs_q4"];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  return trimmed.length > 0 ? trimmed : null;
}

function inferProviderFromClientName(
  clientName?: string | null,
): AiProviderId | null {
  if (!clientName) return null;
  const lower = clientName.toLowerCase();
  if (lower.includes("claude") || lower.includes("anthropic")) return "claude";
  if (lower.includes("chatgpt") || lower.includes("openai") || lower.includes("codex")) {
    return "chatgpt";
  }
  if (lower.includes("gemini") || lower.includes("google")) return "gemini";
  return null;
}

export function StarterQuizHandoffCard({
  document,
  attempt,
  spaceId,
  spaceName,
  pendingManualCount,
  durationLabel,
  isRefreshingAttempt,
  onRefreshAttempt,
  onRetake,
  onCopyPrompt,
  copiedPrompt,
  topicReviewRows,
  onJumpToQuestion,
  onOpenDocument,
  onOpenSpace,
  onUploadFile,
  onOpenMcpSettings,
}: StarterQuizHandoffCardProps) {
  const [waitingForAi, setWaitingForAi] = useState(false);
  const [showTopicReview, setShowTopicReview] = useState(false);
  const [copiedFallback, setCopiedFallback] = useState(false);
  const [preferredProviderId] = usePreferredAiProvider();

  const personalTopic = useMemo(() => extractPersonalTopic(attempt), [attempt]);
  const effectiveSpaceName = spaceName?.trim() || "your Space";

  // Check live whether any AI agent is connected via MCP OAuth
  const oauthTokensQuery = useQuery({
    queryKey: documentKeys.oauthTokens(),
    queryFn: ({ signal }) => listConnectedOAuthTokens(signal),
    staleTime: 15_000,
  });

  const connectedTokens = oauthTokensQuery.data?.tokens ?? [];
  const primaryConnectedToken = connectedTokens[0] ?? null;
  const isMcpConnected = connectedTokens.length > 0;
  const connectedAgentName = primaryConnectedToken?.clientName || "your AI";
  const connectedProviderId = inferProviderFromClientName(
    primaryConnectedToken?.clientName,
  );
  const activeProviderConfig = getAiProvider(
    connectedProviderId ?? preferredProviderId,
  );

  // Watch documents in the Space so we can:
  // 1) Detect a brand-new quiz created by the AI via MCP right after this attempt
  // 2) Link directly to the 1-Minute Starter Flashcard Deck if present
  const spaceDocsQuery = useQuery({
    queryKey: [
      ...documentKeys.all,
      "starter-handoff-docs",
      spaceId ?? "workspace",
    ] as const,
    queryFn: ({ signal }) =>
      listDocuments("", null, signal, spaceId ?? null, {
        includeSubfolders: true,
        limit: 25,
      }),
    refetchInterval: waitingForAi ? 5000 : false,
    staleTime: waitingForAi ? 0 : 30_000,
  });

  // Immediately re-check OAuth + Space documents when returning to the tab
  useEffect(() => {
    const handleReturn = () => {
      if (window.document.visibilityState === "hidden") return;
      void oauthTokensQuery.refetch();
      void spaceDocsQuery.refetch();
    };
    window.addEventListener("focus", handleReturn);
    window.document.addEventListener("visibilitychange", handleReturn);
    return () => {
      window.removeEventListener("focus", handleReturn);
      window.document.removeEventListener("visibilitychange", handleReturn);
    };
  }, [oauthTokensQuery.refetch, spaceDocsQuery.refetch]);

  const spaceDocs = spaceDocsQuery.data?.documents ?? [];

  const starterDeck = useMemo(
    () =>
      spaceDocs.find(
        (item) =>
          item.kind === "deck" &&
          (item.filename === STARTER_DECK_FILENAME ||
            item.tags?.includes("starter")),
      ) ?? null,
    [spaceDocs],
  );

  const aiCreatedQuiz = useMemo(() => {
    const submittedMs = attempt.submittedAt
      ? Date.parse(attempt.submittedAt)
      : 0;
    const candidates = spaceDocs.filter((item) => {
      if (item.kind !== "quiz") return false;
      if (item.id === document.id) return false;
      if (item.tags?.includes("starter")) return false;
      if (!submittedMs) return true;
      const createdMs = Date.parse(item.createdAt);
      return Number.isFinite(createdMs) && createdMs >= submittedMs - 15_000;
    });
    candidates.sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    return candidates[0] ?? null;
  }, [spaceDocs, attempt.submittedAt, document.id]);

  // Stop polling once the AI creates a quiz
  useEffect(() => {
    if (aiCreatedQuiz && waitingForAi) {
      setWaitingForAi(false);
    }
  }, [aiCreatedQuiz, waitingForAi]);

  const handoffDeepLinks = useMemo(
    () =>
      buildStarterQuizHandoffDeepLinks({
        attemptId: attempt.id,
        spaceName: spaceName ?? null,
        spaceId: spaceId ?? null,
        personalTopic,
      }),
    [attempt.id, spaceName, spaceId, personalTopic],
  );

  const handleCopyHandoffPrompt = async () => {
    try {
      await navigator.clipboard.writeText(handoffDeepLinks.prompt);
      setCopiedFallback(true);
      toast.success("Study prompt copied. Paste it into ChatGPT or Claude.");
      window.setTimeout(() => setCopiedFallback(false), 1800);
    } catch {
      await onCopyPrompt(handoffDeepLinks.prompt);
    }
  };

  return (
    <div
      data-testid="starter-quiz-handoff-card"
      className="overflow-hidden rounded-3xl border border-border bg-surface"
    >
      {/* Row 1: Score summary header */}
      <div className="px-5 pt-5 pb-4 sm:px-6">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-primary-text uppercase">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Warm-Up Complete</span>
            </span>

            {(attempt.luckyGuessCount ?? 0) > 0 ? (
              <span
                data-testid="attempt-lucky-guesses-badge"
                className="rounded-full border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-medium text-amber-500"
                title="Questions you got right after marking them as Guessed — worth reviewing!"
              >
                {attempt.luckyGuessCount} lucky{" "}
                {attempt.luckyGuessCount === 1 ? "guess" : "guesses"}
              </span>
            ) : null}
          </div>

          <div className="-my-1 -mr-1 flex shrink-0 items-center gap-1 print:hidden">
            <Button
              id="refresh-attempt-feedback"
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Refresh feedback"
              title="Refresh feedback"
              disabled={isRefreshingAttempt || spaceDocsQuery.isFetching}
              onClick={() => {
                onRefreshAttempt();
                void spaceDocsQuery.refetch();
                void oauthTokensQuery.refetch();
              }}
              className="h-7 w-7 text-secondary hover:text-foreground"
            >
              <Sync
                className={cn(
                  "h-3.5 w-3.5",
                  (isRefreshingAttempt || spaceDocsQuery.isFetching) &&
                    "animate-spin",
                )}
                trigger="parent"
                aria-hidden="true"
              />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRetake}
              className="h-7 gap-1.5 px-2 text-[12px] text-secondary hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retake</span>
            </Button>
          </div>
        </div>

        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <div
            data-testid="quiz-final-score"
            className="text-[24px] font-bold tracking-[-0.5px] text-foreground tabular-nums"
          >
            {attempt.finalScore} / {attempt.maxScore}{" "}
            <span className="text-[16px] font-semibold text-primary-text">
              ({attempt.scorePercent}%)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground tabular-nums">
            {pendingManualCount > 0 ? (
              <span className="inline-flex items-center rounded-md border border-border bg-surface-elevated/70 px-2 py-0.5 text-[11px] font-medium text-secondary">
                {pendingManualCount} pending AI review
              </span>
            ) : attempt.manualScore > 0 ? (
              <span className="inline-flex items-center rounded-md border border-primary-border/60 bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-text">
                AI reviewed
              </span>
            ) : null}
            {durationLabel ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{durationLabel}</span>
              </span>
            ) : null}
          </div>
        </div>

        {personalTopic ? (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-background/70 px-3 py-2 text-[12px] text-secondary">
            <span className="shrink-0 font-medium text-muted-foreground">
              Your focus:
            </span>
            <span className="min-w-0 truncate font-medium text-foreground">
              &ldquo;{personalTopic}&rdquo;
            </span>
          </div>
        ) : null}

        {attempt.overallFeedback ? (
          <div
            data-testid="attempt-overall-feedback"
            className="mt-3.5 space-y-2 border-t border-border/80 pt-3.5"
          >
            <div className="text-[11px] font-semibold tracking-wider text-primary-text uppercase">
              AI Coaching Note
            </div>
            <div className="text-[13px] leading-[1.6] text-secondary">
              <RichMarkdown text={attempt.overallFeedback} />
            </div>
          </div>
        ) : null}
      </div>

      {/* Live new-quiz row when AI creates a quiz in the Space */}
      {aiCreatedQuiz ? (
        <div
          data-testid="starter-handoff-new-quiz-banner"
          className="flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 print:hidden"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary-border/60 bg-primary-soft text-primary-text">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-primary-text">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-primary"
                  aria-hidden="true"
                />
                <span>New quiz ready in {effectiveSpaceName}</span>
              </div>
              <div className="truncate text-[14px] font-semibold text-foreground">
                {aiCreatedQuiz.title}
              </div>
              <p className="m-0 text-[12px] leading-[1.5] text-secondary">
                Jump straight in and test yourself on your topic.
              </p>
            </div>
          </div>
          {onOpenDocument ? (
            <Button
              type="button"
              variant="primary"
              data-testid="starter-handoff-open-new-quiz-btn"
              onClick={() => onOpenDocument(aiCreatedQuiz.id)}
              className="h-8 shrink-0 gap-1.5 rounded-lg px-3.5 text-[12.5px]"
            >
              <span>Start Quiz</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Row 2: Primary AI Handoff / MCP Payoff */}
      <div className="border-t border-border px-5 py-4 sm:px-6 print:hidden">
        {isMcpConnected ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated">
                <img
                  src={activeProviderConfig.logo}
                  alt=""
                  aria-hidden="true"
                  className={cn(
                    "h-4 w-4 object-contain",
                    activeProviderConfig.surfaceLogoClass,
                  )}
                />
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-[13.5px] font-semibold text-foreground">
                  {aiCreatedQuiz
                    ? `Generate another quiz with ${connectedAgentName}`
                    : `Watch ${connectedAgentName} build a real quiz for you`}
                </div>
                <p className="m-0 text-[12px] leading-[1.5] text-secondary">
                  {aiCreatedQuiz ? (
                    <>
                      Send a fresh prompt to{" "}
                      <span className="font-medium text-foreground">
                        {connectedAgentName}
                      </span>{" "}
                      to add another 5-question practice set to{" "}
                      <span className="font-medium text-foreground">
                        {effectiveSpaceName}
                      </span>
                      .
                    </>
                  ) : personalTopic ? (
                    <>
                      Opens a prefilled prompt for{" "}
                      <span className="font-medium text-foreground">
                        {connectedAgentName}
                      </span>{" "}
                      to grade your warm-up and create a 5-question quiz in{" "}
                      <span className="font-medium text-foreground">
                        {effectiveSpaceName}
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      Opens a prefilled prompt for{" "}
                      <span className="font-medium text-foreground">
                        {connectedAgentName}
                      </span>{" "}
                      to inspect{" "}
                      <span className="font-medium text-foreground">
                        {effectiveSpaceName}
                      </span>{" "}
                      and build your first 5-question practice quiz.
                    </>
                  )}
                </p>

                {waitingForAi ? (
                  <div
                    role="status"
                    aria-live="polite"
                    data-testid="starter-handoff-waiting"
                    className="flex items-center gap-2 pt-1 text-[12px] font-medium text-primary-text"
                  >
                    <LoaderCircle
                      className="h-3.5 w-3.5 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                    <span>
                      Listening for {connectedAgentName}. Return to this tab
                      once it finishes and your new quiz will appear here.
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="shrink-0">
              <AiProviderAction
                deepLinks={handoffDeepLinks}
                actionLabel={
                  aiCreatedQuiz
                    ? "Build another in"
                    : "Build my first quiz in"
                }
                preferredProviderOverride={connectedProviderId}
                subtle={Boolean(aiCreatedQuiz)}
                onCopyPrompt={onCopyPrompt}
                copiedPrompt={copiedPrompt}
                onProviderLaunched={() => setWaitingForAi(true)}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary-border/60 bg-primary-soft text-primary-text">
                <Plug className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-[13.5px] font-semibold text-foreground">
                  {personalTopic
                    ? "Let ChatGPT or Claude build a quiz on your topic"
                    : `Let ChatGPT or Claude build quizzes in ${effectiveSpaceName}`}
                </div>
                <p className="m-0 text-[12px] leading-[1.5] text-secondary">
                  Connect Bonsai via MCP in 60 seconds so your AI can read your
                  notes, grade open-ended answers, and drop interactive quizzes
                  into your Space.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {onOpenMcpSettings ? (
                <Button
                  type="button"
                  variant="primary"
                  data-testid="starter-handoff-connect-mcp-btn"
                  onClick={onOpenMcpSettings}
                  className="h-8 gap-1.5 rounded-lg px-3 text-[12.5px]"
                >
                  <Plug className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Connect your AI</span>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="default"
                data-testid="starter-handoff-copy-prompt-btn"
                onClick={() => void handleCopyHandoffPrompt()}
                className="h-8 gap-1.5 rounded-lg px-3 text-[12.5px]"
              >
                {copiedFallback || copiedPrompt ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-primary-text"
                      aria-hidden="true"
                    />
                    <span>Prompt copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy prompt</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Row 3: Self-serve next actions (flat divided row) */}
      {starterDeck || (spaceId && onOpenSpace) || onUploadFile ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border bg-surface-sub/45 px-5 py-3 sm:px-6 print:hidden">
          <span className="text-[11.5px] font-medium text-muted-foreground">
            {isMcpConnected
              ? "Or jump straight into your workspace:"
              : "Or keep exploring on your own:"}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {starterDeck && onOpenDocument ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="starter-handoff-open-deck-btn"
                onClick={() => onOpenDocument(starterDeck.id)}
                className="h-7 gap-1.5 rounded-lg px-2.5 text-[12px] text-secondary hover:text-foreground"
              >
                <Layers
                  className="h-3.5 w-3.5 text-violet-500"
                  aria-hidden="true"
                />
                <span>Try 1-Min Flashcards</span>
              </Button>
            ) : null}
            {spaceId && onOpenSpace ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="starter-handoff-open-space-btn"
                onClick={() => onOpenSpace(spaceId)}
                className="h-7 gap-1.5 rounded-lg px-2.5 text-[12px] text-secondary hover:text-foreground"
              >
                <Folder
                  className="h-3.5 w-3.5 text-primary-text"
                  aria-hidden="true"
                />
                <span>Open {effectiveSpaceName}</span>
              </Button>
            ) : null}
            {onUploadFile ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="starter-handoff-upload-btn"
                onClick={onUploadFile}
                className="h-7 gap-1.5 rounded-lg px-2.5 text-[12px] text-secondary hover:text-foreground"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload a PDF</span>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Row 4: Collapsible Topic Review */}
      {topicReviewRows.length > 0 ? (
        <div
          data-testid="attempt-topic-review"
          className="border-t border-border px-5 py-3 sm:px-6"
        >
          <button
            type="button"
            aria-expanded={showTopicReview}
            onClick={() => setShowTopicReview((open) => !open)}
            className="flex w-full cursor-pointer items-center justify-between gap-2 border-0 bg-transparent p-0 text-left text-[12px] text-secondary transition-colors hover:text-foreground"
          >
            <span>
              <strong className="font-semibold text-foreground">
                Topic Review
              </strong>{" "}
              · {topicReviewRows.length}{" "}
              {topicReviewRows.length === 1 ? "topic" : "topics"}
            </span>
            <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
              <span>{showTopicReview ? "Hide" : "Show"}</span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-150",
                  showTopicReview && "rotate-180",
                )}
                aria-hidden="true"
              />
            </span>
          </button>

          {showTopicReview ? (
            <div className="mt-2.5 divide-y divide-border/70">
              {topicReviewRows.map((row) => {
                const targetId =
                  row.firstReviewQuestionId ?? row.firstQuestionId;
                return (
                  <button
                    key={row.topic}
                    type="button"
                    onClick={() => {
                      if (targetId) onJumpToQuestion(targetId);
                    }}
                    className="grid w-full cursor-pointer grid-cols-1 items-center gap-1.5 border-0 bg-transparent px-1 py-2 text-left transition-colors hover:bg-surface-hover/50 sm:grid-cols-[minmax(0,1.05fr)_minmax(0,1.65fr)_auto] sm:gap-4"
                  >
                    <span className="truncate text-[12.5px] font-medium text-secondary">
                      {row.topic}
                    </span>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${row.percent}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-[12px] text-secondary tabular-nums sm:min-w-[56px] sm:text-right">
                      {row.pointsAwarded}/{row.maxPoints}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
