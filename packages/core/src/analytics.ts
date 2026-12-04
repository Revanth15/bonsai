import {
  ApiError,
  QUIZ_SCHEMA_VERSION,
  type AttemptTrajectoryPoint,
  type GrowthSummaryResponse,
  type MissedQuestionItem,
  type MistakeBankResponse,
  type QuizDocumentResponse,
  type QuizDocumentV1,
  type Tier1Question,
  type TopicMasterySummary,
} from "../../contracts/src/index";
import { flattenQuizQuestions } from "../../contracts/src/quiz";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { assertFeatureEnabled } from "./entitlements";
import { createQuiz, loadPinnedQuizVersion } from "./quizzes";
import { validateSubject, validateUuid } from "./validation";

function requireUserId(ctx: CoreContext): string {
  if (!ctx.actor.userId) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "An authenticated user is required for study analytics.",
    );
  }
  return ctx.actor.userId;
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function parseJsonSafe(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function getMissedQuestions(
  ctx: CoreContext,
  input: {
    topic?: string | null;
    subject?: string | null;
    documentId?: string | null;
    includeResolved?: boolean;
    limit?: number;
  } = {},
): Promise<MistakeBankResponse> {
  assertPermission(ctx.actor, "attempts:read");
  assertFeatureEnabled(
    ctx.entitlements.canUseMistakeBank,
    "mistake_bank",
    "Mistake Bank requires a Bloom plan. Upgrade to review and drill missed questions.",
    ctx.entitlements,
  );
  const userId = requireUserId(ctx);

  const limit = input.limit ?? 25;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError(400, "INVALID_QUERY", "limit must be between 1 and 100.");
  }

  const documentId = input.documentId
    ? validateUuid(input.documentId)
    : undefined;
  const subject = input.subject
    ? (validateSubject(input.subject) ?? undefined)
    : undefined;
  const topic = input.topic?.trim() ? input.topic.trim().slice(0, 80) : undefined;

  const rows = await store.queryMissedQuestions(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    userId,
    topic,
    subject,
    documentId,
    includeResolved: Boolean(input.includeResolved),
    limit,
  });

  // Load each referenced (document_id, document_version) quiz at most once.
  const quizCache = new Map<string, Map<string, Tier1Question>>();
  const docCache = new Map<string, store.DocumentMetadataRow | null>();

  async function resolveQuestion(
    docId: string,
    version: number,
    questionId: string,
  ): Promise<Tier1Question | null> {
    const cacheKey = `${docId}:${version}`;
    let questionMap = quizCache.get(cacheKey);
    if (!questionMap) {
      let doc = docCache.get(docId);
      if (doc === undefined) {
        doc = await store.getDocumentMetadata(
          ctx.db,
          ctx.actor.workspaceId,
          docId,
        );
        docCache.set(docId, doc);
      }
      questionMap = new Map<string, Tier1Question>();
      if (doc && doc.kind === "quiz") {
        try {
          const quiz = await loadPinnedQuizVersion(ctx, doc, version);
          for (const entry of flattenQuizQuestions(quiz)) {
            questionMap.set(entry.question.id, entry.question);
          }
        } catch {
          // Graceful degradation if a blob is missing
        }
      }
      quizCache.set(cacheKey, questionMap);
    }
    return questionMap.get(questionId) ?? null;
  }

  const mistakes: MissedQuestionItem[] = [];
  for (const row of rows) {
    const q = await resolveQuestion(
      row.document_id,
      row.document_version,
      row.question_id,
    );
    mistakes.push({
      attemptId: row.attempt_id,
      documentId: row.document_id,
      documentTitle: row.document_title,
      subject: row.subject,
      questionId: row.question_id,
      questionType: row.question_type,
      topic: row.topic,
      difficulty: row.difficulty,
      prompt: q?.prompt ?? null,
      lastResponse: parseJsonSafe(row.response_json),
      solutionSummary: q?.solution ?? null,
      pointsAwarded: row.points_awarded,
      maxPoints: row.max_points,
      feedback: row.feedback,
      answeredAt: row.answered_at,
    });
  }

  return {
    mistakes,
    totalCount: mistakes.length,
  };
}

export async function createRetryMissedQuiz(
  ctx: CoreContext,
  input: {
    topic?: string | null;
    subject?: string | null;
    documentId?: string | null;
    title?: string;
    limit?: number;
  } = {},
): Promise<QuizDocumentResponse> {
  assertPermission(ctx.actor, "attempts:read");
  assertPermission(ctx.actor, "documents:write");
  assertFeatureEnabled(
    ctx.entitlements.canUseMistakeBank,
    "mistake_bank",
    "Retry Missed Questions requires a Bloom plan. Upgrade to generate targeted retry drills.",
    ctx.entitlements,
  );
  const userId = requireUserId(ctx);

  const limit = Math.min(input.limit ?? 15, 30);
  const rows = await store.queryMissedQuestions(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    userId,
    topic: input.topic?.trim() || undefined,
    subject: input.subject?.trim() || undefined,
    documentId: input.documentId ? validateUuid(input.documentId) : undefined,
    includeResolved: false,
    limit,
  });

  if (rows.length === 0) {
    throw new ApiError(
      404,
      "NO_MISTAKES_FOUND",
      "No unresolved missed questions matched your filter.",
    );
  }

  const loadedQuizzes = new Map<string, Map<string, Tier1Question>>();
  const selectedQuestions: Tier1Question[] = [];
  let seq = 1;

  for (const row of rows) {
    const cacheKey = `${row.document_id}:${row.document_version}`;
    let qMap = loadedQuizzes.get(cacheKey);
    if (!qMap) {
      const doc = await store.getDocumentMetadata(
        ctx.db,
        ctx.actor.workspaceId,
        row.document_id,
      );
      qMap = new Map();
      if (doc && doc.kind === "quiz") {
        const quiz = await loadPinnedQuizVersion(ctx, doc, row.document_version);
        for (const entry of flattenQuizQuestions(quiz)) {
          qMap.set(entry.question.id, entry.question);
        }
      }
      loadedQuizzes.set(cacheKey, qMap);
    }
    const original = qMap.get(row.question_id);
    if (!original) continue;
    selectedQuestions.push({
      ...structuredClone(original),
      id: `retry_${seq++}`,
      topic: original.topic ?? row.topic ?? undefined,
    });
  }

  if (selectedQuestions.length === 0) {
    throw new ApiError(
      404,
      "NO_MISTAKES_FOUND",
      "Could not assemble questions from your Mistake Bank.",
    );
  }

  const label = input.topic?.trim() || input.subject?.trim() || "Mistake Bank";
  const quiz: QuizDocumentV1 = {
    schemaVersion: QUIZ_SCHEMA_VERSION,
    kind: "quiz",
    title: input.title?.trim() || `Retry Drill: ${label}`,
    description: `Targeted practice drill built from ${selectedQuestions.length} missed question${selectedQuestions.length === 1 ? "" : "s"}.`,
    subject: input.subject?.trim() || rows[0].subject || undefined,
    tags: ["mistake-bank", "retry-drill"],
    settings: {
      defaultMode: "practice",
      shuffleQuestions: false,
      showHintsInPractice: true,
      allowSelfGradeInPractice: true,
    },
    items: selectedQuestions,
  };

  const now = currentTimestamp(ctx);
  let consumedFreeDrill = false;
  if (
    ctx.entitlements.enforceQuotas &&
    ctx.entitlements.maxRetryDrills !== null
  ) {
    const consumed = await store.consumeWorkspaceFeatureUsage(
      ctx.db,
      ctx.actor.workspaceId,
      "retry_drills",
      ctx.entitlements.maxRetryDrills,
      now,
    );
    if (!consumed.allowed) {
      throw new ApiError(
        403,
        "PLAN_UPGRADE_REQUIRED",
        `You've used your ${ctx.entitlements.maxRetryDrills} free Retry Missed drill. Upgrade to Bloom or grab a $9.99 Semester Pass for unlimited targeted retry drills.`,
        {
          feature: "mistake_bank",
          tier: ctx.entitlements.tier,
          requiredTier: "bloom",
          used: consumed.usedCount,
          limit: ctx.entitlements.maxRetryDrills,
        },
      );
    }
    consumedFreeDrill = true;
  }

  try {
    return await createQuiz(ctx, {
      quiz,
      changeSummary: "Generated from Mistake Bank",
    });
  } catch (err) {
    if (consumedFreeDrill) {
      await store
        .refundWorkspaceFeatureUsage(
          ctx.db,
          ctx.actor.workspaceId,
          "retry_drills",
          now,
        )
        .catch(() => undefined);
    }
    throw err;
  }
}

export async function getGrowthSummary(
  ctx: CoreContext,
  input: {
    days?: number;
    subject?: string | null;
  } = {},
): Promise<GrowthSummaryResponse> {
  assertPermission(ctx.actor, "attempts:read");
  assertFeatureEnabled(
    ctx.entitlements.canUseGrowthAnalytics,
    "growth_analytics",
    "Topic Mastery & Growth Analytics require a Bloom plan. Upgrade to track study progress over time.",
    ctx.entitlements,
  );
  const userId = requireUserId(ctx);

  const days = input.days ?? 30;
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw new ApiError(400, "INVALID_QUERY", "days must be between 1 and 365.");
  }
  const subject = input.subject
    ? (validateSubject(input.subject) ?? undefined)
    : undefined;

  const nowMs = Date.now();
  const sinceIso = new Date(nowMs - days * 86_400_000).toISOString();
  const midpointIso = new Date(nowMs - (days / 2) * 86_400_000).toISOString();

  const { attempts, topics, pendingReviewCount } =
    await store.queryGrowthSummaryRows(ctx.db, {
      workspaceId: ctx.actor.workspaceId,
      userId,
      sinceIso,
      midpointIso,
      subject,
    });

  const pctList = attempts.map((a) =>
    a.max_score > 0 ? (a.final_score / a.max_score) * 100 : 0,
  );
  const avgScorePercent =
    pctList.length > 0
      ? roundPct(pctList.reduce((acc, v) => acc + v, 0) / pctList.length)
      : 0;

  // Compare newest half vs older half of submitted attempts for score trajectory delta.
  let recentScorePercent: number | null = null;
  let scoreDeltaPercent: number | null = null;
  if (pctList.length > 0) {
    const split = Math.max(1, Math.floor(pctList.length / 2));
    const recentSlice = pctList.slice(0, split);
    const priorSlice = pctList.slice(split);
    recentScorePercent = roundPct(
      recentSlice.reduce((a, b) => a + b, 0) / recentSlice.length,
    );
    if (priorSlice.length > 0) {
      const priorAvg =
        priorSlice.reduce((a, b) => a + b, 0) / priorSlice.length;
      scoreDeltaPercent = roundPct(recentScorePercent - priorAvg);
    }
  }

  let totalQuestionsAnswered = 0;
  let totalQuestionsCorrect = 0;
  const topicMastery: TopicMasterySummary[] = topics.map((t) => {
    const answered = Number(t.answered);
    const correct = Number(t.correct);
    const recentAnswered = Number(t.recent_answered);
    const recentCorrect = Number(t.recent_correct);
    const priorAnswered = Number(t.prior_answered);
    const priorCorrect = Number(t.prior_correct);

    totalQuestionsAnswered += answered;
    totalQuestionsCorrect += correct;

    const accuracyPercent =
      answered > 0 ? roundPct((correct / answered) * 100) : 0;
    const recentAccuracyPercent =
      recentAnswered > 0 ? roundPct((recentCorrect / recentAnswered) * 100) : null;
    const priorAccuracyPercent =
      priorAnswered > 0 ? roundPct((priorCorrect / priorAnswered) * 100) : null;
    const deltaPercent =
      recentAccuracyPercent !== null && priorAccuracyPercent !== null
        ? roundPct(recentAccuracyPercent - priorAccuracyPercent)
        : null;

    const status: TopicMasterySummary["status"] =
      accuracyPercent < 60
        ? "weak"
        : accuracyPercent < 85
          ? "developing"
          : "strong";

    return {
      topic: t.topic,
      answered,
      correct,
      accuracyPercent,
      recentAccuracyPercent,
      deltaPercent,
      status,
    };
  });

  const accuracyPercent =
    totalQuestionsAnswered > 0
      ? roundPct((totalQuestionsCorrect / totalQuestionsAnswered) * 100)
      : 0;

  const trajectory: AttemptTrajectoryPoint[] = attempts
    .slice(0, 10)
    .reverse()
    .map((a) => ({
      attemptId: a.id,
      documentId: a.document_id,
      documentTitle: a.document_title,
      scorePercent:
        a.max_score > 0 ? roundPct((a.final_score / a.max_score) * 100) : 0,
      finalScore: a.final_score,
      maxScore: a.max_score,
      submittedAt: a.submitted_at,
    }));

  const weakTopics = topicMastery
    .filter((t) => t.accuracyPercent < 75)
    .slice(0, 5)
    .map((t) => t.topic);

  return {
    windowDays: days,
    totals: {
      attemptCount: attempts.length,
      gradedAttemptCount: attempts.filter(
        (a) => a.status === "graded" || a.status === "returned",
      ).length,
      avgScorePercent,
      recentScorePercent,
      scoreDeltaPercent,
      totalQuestionsAnswered,
      accuracyPercent,
    },
    pendingReviewCount,
    trajectory,
    topicMastery,
    weakTopics,
  };
}
