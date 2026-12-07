import {
  ApiError,
  QUIZ_SCHEMA_VERSION,
  type AttemptTrajectoryPoint,
  type GrowthSummaryResponse,
  type GrowthTagSummary,
  type MissedQuestionItem,
  type MistakeBankResponse,
  type QuizDocumentResponse,
  type QuizDocumentV1,
  type SubjectMasterySummary,
  type Tier1Question,
  type TopicMasterySummary,
} from "../../contracts/src/index";
import { flattenQuizQuestions } from "../../contracts/src/quiz";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { assertFeatureEnabled } from "./entitlements";
import { listExams, toExamReadinessSummary } from "./exams";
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

function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const parsed = parseJsonSafe(raw);
  if (!Array.isArray(parsed)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim().replace(/^#+/, "");
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function normalizeTagFilter(
  raw: string | null | undefined,
): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^#+/, "").slice(0, 40);
  return cleaned.length > 0 ? cleaned : undefined;
}

function formatTrueFalseLabel(val: unknown): string | null {
  if (val === "true" || val === true) return "True";
  if (val === "false" || val === false) return "False";
  if (val === "not_given") return "Not Given";
  return typeof val === "string" && val.trim() ? val.trim() : null;
}

function formatUserResponseText(
  q: Tier1Question | null,
  response: unknown,
): string | null {
  if (response === null || response === undefined) return null;
  if (!q) {
    if (typeof response === "string") return response.trim() || null;
    if (typeof response === "number") return String(response);
    return null;
  }

  switch (q.type) {
    case "mcq_single": {
      if (typeof response !== "string" || !response.trim()) return null;
      const opt = q.options.find((o) => o.id === response);
      return opt ? opt.text : response;
    }
    case "mcq_multi": {
      if (!Array.isArray(response) || response.length === 0) return null;
      const texts = response
        .filter((id): id is string => typeof id === "string" && id.length > 0)
        .map((id) => q.options.find((o) => o.id === id)?.text ?? id);
      return texts.length > 0 ? texts.join(", ") : null;
    }
    case "true_false":
      return formatTrueFalseLabel(response);
    case "fill_blank": {
      if (
        !response ||
        typeof response !== "object" ||
        Array.isArray(response)
      ) {
        return null;
      }
      const map = response as Record<string, unknown>;
      const parts = q.blanks.map((b, idx) => {
        const raw = map[b.id];
        const val = typeof raw === "string" ? raw.trim() : "";
        return q.blanks.length === 1 ? val : `(${idx + 1}) ${val || "—"}`;
      });
      const anyFilled = q.blanks.some((b) => {
        const raw = map[b.id];
        return typeof raw === "string" && raw.trim().length > 0;
      });
      return anyFilled ? parts.join(" · ") : null;
    }
    case "short_answer":
    case "free_response": {
      if (typeof response !== "string") return null;
      return response.trim() || null;
    }
    case "numeric": {
      if (typeof response === "number" && Number.isFinite(response)) {
        return q.unit ? `${response} ${q.unit}` : String(response);
      }
      if (typeof response === "string" && response.trim()) {
        return q.unit ? `${response.trim()} ${q.unit}` : response.trim();
      }
      return null;
    }
    case "matching": {
      if (
        !response ||
        typeof response !== "object" ||
        Array.isArray(response)
      ) {
        return null;
      }
      const map = response as Record<string, unknown>;
      const pairs: string[] = [];
      for (const left of q.left) {
        const rightId = map[left.id];
        if (typeof rightId !== "string" || !rightId) continue;
        const rightText =
          q.right.find((r) => r.id === rightId)?.text ?? rightId;
        pairs.push(`${left.text} → ${rightText}`);
      }
      return pairs.length > 0 ? pairs.join(" · ") : null;
    }
    case "ordering": {
      if (!Array.isArray(response) || response.length === 0) return null;
      const ordered = response
        .filter((id): id is string => typeof id === "string" && id.length > 0)
        .map((id) => q.items.find((item) => item.id === id)?.text ?? id);
      return ordered.length > 0 ? ordered.join(" → ") : null;
    }
  }
}

function formatCorrectAnswerText(q: Tier1Question | null): string | null {
  if (!q) return null;
  switch (q.type) {
    case "mcq_single": {
      const opt = q.options.find((o) => o.id === q.solution.optionId);
      return opt ? opt.text : q.solution.optionId;
    }
    case "mcq_multi": {
      return q.solution.optionIds
        .map((id) => q.options.find((o) => o.id === id)?.text ?? id)
        .join(", ");
    }
    case "true_false":
      return formatTrueFalseLabel(q.solution.answer);
    case "fill_blank": {
      return q.blanks
        .map((b, idx) => {
          const expected = q.solution.answers[b.id];
          const text = Array.isArray(expected)
            ? expected.join(" / ")
            : (expected ?? "");
          return q.blanks.length === 1 ? text : `(${idx + 1}) ${text}`;
        })
        .join(" · ");
    }
    case "short_answer": {
      if (q.solution.acceptedAnswers?.length) {
        return q.solution.acceptedAnswers.join(" / ");
      }
      if (q.solution.modelAnswer) return q.solution.modelAnswer;
      if (q.solution.regex) return `Matches /${q.solution.regex}/`;
      return null;
    }
    case "numeric": {
      const tol =
        q.solution.tolerance > 0
          ? ` (±${q.solution.tolerance}${q.solution.toleranceType === "percent" ? "%" : ""})`
          : "";
      const unit = q.unit ? ` ${q.unit}` : "";
      return `${q.solution.value}${unit}${tol}`;
    }
    case "matching": {
      return q.left
        .map((left) => {
          const rightId = q.solution.pairs[left.id];
          const rightText =
            q.right.find((r) => r.id === rightId)?.text ?? rightId ?? "—";
          return `${left.text} → ${rightText}`;
        })
        .join(" · ");
    }
    case "ordering": {
      return q.solution.correctOrder
        .map((id) => q.items.find((item) => item.id === id)?.text ?? id)
        .join(" → ");
    }
    case "free_response":
      return q.solution.modelAnswer;
  }
}

function extractExplanation(q: Tier1Question | null): string | null {
  if (!q) return null;
  const solExp =
    "explanation" in q.solution && typeof q.solution.explanation === "string"
      ? q.solution.explanation.trim()
      : "";
  if (solExp) return solExp;
  const baseExp = typeof q.explanation === "string" ? q.explanation.trim() : "";
  return baseExp || null;
}

function extractSelectedOptionExplanation(
  q: Tier1Question | null,
  response: unknown,
): string | null {
  if (!q) return null;
  if (q.type === "mcq_single" && typeof response === "string") {
    const opt = q.options.find((o) => o.id === response);
    return opt?.explanation?.trim() || null;
  }
  if (q.type === "mcq_multi" && Array.isArray(response)) {
    const wrongExps = response
      .filter((id): id is string => typeof id === "string")
      .filter((id) => !q.solution.optionIds.includes(id))
      .map((id) => q.options.find((o) => o.id === id)?.explanation?.trim())
      .filter((text): text is string => Boolean(text));
    return wrongExps.length > 0 ? wrongExps.join(" ") : null;
  }
  return null;
}

function extractRubric(q: Tier1Question | null): string[] {
  if (!q) return [];
  if (q.type === "free_response" && q.solution.rubric?.length) {
    return q.solution.rubric.map(
      (r) => `${r.criterion} (${r.points} ${r.points === 1 ? "pt" : "pts"})`,
    );
  }
  if (q.type === "short_answer" && q.solution.rubric?.length) {
    return q.solution.rubric.map(
      (r) => `${r.criterion} (${r.points} ${r.points === 1 ? "pt" : "pts"})`,
    );
  }
  return [];
}

function masteryStatus(
  accuracyPercent: number,
): "weak" | "developing" | "strong" {
  return accuracyPercent < 60
    ? "weak"
    : accuracyPercent < 85
      ? "developing"
      : "strong";
}

function normalizeTagFilters(
  tag?: string | null,
  tags?: string[] | null,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const rawList = [
    ...(tags ?? []),
    ...(tag ? tag.split(",") : []),
  ];
  for (const raw of rawList) {
    const normalized = normalizeTagFilter(raw);
    if (!normalized) continue;
    const lower = normalized.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(normalized);
    }
  }
  return out;
}

export async function getMissedQuestions(
  ctx: CoreContext,
  input: {
    topic?: string | null;
    subject?: string | null;
    tag?: string | null;
    tags?: string[] | null;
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
    throw new ApiError(
      400,
      "INVALID_QUERY",
      "limit must be between 1 and 100.",
    );
  }

  const documentId = input.documentId
    ? validateUuid(input.documentId)
    : undefined;
  const subject = input.subject
    ? (validateSubject(input.subject) ?? undefined)
    : undefined;
  const topic = input.topic?.trim()
    ? input.topic.trim().slice(0, 80)
    : undefined;
  const normalizedTags = normalizeTagFilters(input.tag, input.tags);

  const rows = await store.queryMissedQuestions(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    userId,
    topic,
    subject,
    tag: normalizedTags.length === 1 ? normalizedTags[0] : undefined,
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
    const tags = parseTagsJson(row.tags_json);
    if (
      normalizedTags.length > 0 &&
      !normalizedTags.some((selected) =>
        tags.some((t) => t.toLowerCase() === selected.toLowerCase()),
      )
    ) {
      continue;
    }
    const q = await resolveQuestion(
      row.document_id,
      row.document_version,
      row.question_id,
    );
    const lastResponse = parseJsonSafe(row.response_json);
    mistakes.push({
      attemptId: row.attempt_id,
      documentId: row.document_id,
      documentTitle: row.document_title,
      subject: row.subject,
      tags,
      questionId: row.question_id,
      questionType: row.question_type,
      topic: row.topic,
      difficulty: row.difficulty,
      prompt: q?.prompt ?? null,
      lastResponse,
      solutionSummary: q?.solution ?? null,
      userAnswerText: formatUserResponseText(q, lastResponse),
      correctAnswerText: formatCorrectAnswerText(q),
      explanation: extractExplanation(q),
      selectedOptionExplanation: extractSelectedOptionExplanation(
        q,
        lastResponse,
      ),
      hint: q?.hint?.trim() || null,
      rubric: extractRubric(q),
      pointsAwarded: row.points_awarded,
      maxPoints: row.max_points,
      feedback: row.feedback,
      confidence: row.confidence ?? null,
      answeredAt: row.answered_at,
    });
  }

  const strugglingFlashcards = await (
    await import("./decks")
  ).getStrugglingFlashcards(ctx, {
    subject: subject ?? undefined,
    topic: topic ?? undefined,
    documentId: documentId ?? undefined,
    limit: 25,
  });

  return {
    mistakes,
    totalCount: mistakes.length,
    strugglingFlashcards,
  };
}

export async function createRetryMissedQuiz(
  ctx: CoreContext,
  input: {
    topic?: string | null;
    subject?: string | null;
    tag?: string | null;
    tags?: string[] | null;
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
  const normalizedTags = normalizeTagFilters(input.tag, input.tags);
  const rows = await store.queryMissedQuestions(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    userId,
    topic: input.topic?.trim() || undefined,
    subject: input.subject?.trim() || undefined,
    tag: normalizedTags.length === 1 ? normalizedTags[0] : undefined,
    documentId: input.documentId ? validateUuid(input.documentId) : undefined,
    includeResolved: false,
    limit,
  });

  const filteredRows =
    normalizedTags.length > 0
      ? rows.filter((row) => {
          const rowTags = parseTagsJson(row.tags_json);
          return normalizedTags.some((selected) =>
            rowTags.some((t) => t.toLowerCase() === selected.toLowerCase()),
          );
        })
      : rows;

  if (filteredRows.length === 0) {
    throw new ApiError(
      404,
      "NO_MISTAKES_FOUND",
      "No unresolved missed questions matched your filter.",
    );
  }

  const loadedQuizzes = new Map<string, Map<string, Tier1Question>>();
  const selectedQuestions: Tier1Question[] = [];
  let seq = 1;

  for (const row of filteredRows) {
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
        const quiz = await loadPinnedQuizVersion(
          ctx,
          doc,
          row.document_version,
        );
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

  const tagLabel =
    normalizedTags.length > 0
      ? normalizedTags.map((t) => `#${t}`).join(", ")
      : null;
  const label =
    input.topic?.trim() ||
    tagLabel ||
    input.subject?.trim() ||
    "Mistake Bank";
  const drillTags = Array.from(
    new Set(["mistake-bank", "retry-drill", ...normalizedTags]),
  );
  const quiz: QuizDocumentV1 = {
    schemaVersion: QUIZ_SCHEMA_VERSION,
    kind: "quiz",
    title: input.title?.trim() || `Retry Drill: ${label}`,
    description: `Targeted practice drill built from ${selectedQuestions.length} missed question${selectedQuestions.length === 1 ? "" : "s"}.`,
    subject: input.subject?.trim() || filteredRows[0].subject || undefined,
    tags: drillTags,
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
    tag?: string | null;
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
  const tag = normalizeTagFilter(input.tag);

  const nowMs = Date.now();
  const sinceIso = new Date(nowMs - days * 86_400_000).toISOString();
  const midpointIso = new Date(nowMs - (days / 2) * 86_400_000).toISOString();

  const { attempts, topics, unresolvedByTopic, pendingReviewCount } =
    await store.queryGrowthSummaryRows(ctx.db, {
      workspaceId: ctx.actor.workspaceId,
      userId,
      sinceIso,
      midpointIso,
      subject,
      tag,
    });

  // Exact tag verification (prevents substring false-positives from instr)
  const verifiedAttempts = tag
    ? attempts.filter((a) =>
        parseTagsJson(a.tags_json).some(
          (t) => t.toLowerCase() === tag.toLowerCase(),
        ),
      )
    : attempts;

  const verifiedTopics = tag
    ? topics.filter((t) =>
        parseTagsJson(t.tags_json).some(
          (tg) => tg.toLowerCase() === tag.toLowerCase(),
        ),
      )
    : topics;

  const pctList = verifiedAttempts.map((a) =>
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

  // Unresolved mistake lookup by (subject, topic)
  const missedByKey = new Map<string, number>();
  for (const row of unresolvedByTopic) {
    const key = `${row.subject.toLowerCase()}::${row.topic.toLowerCase()}`;
    missedByKey.set(
      key,
      (missedByKey.get(key) ?? 0) + Number(row.missed_count),
    );
  }

  // Merge topic rows by (subject, topic) across quizzes with different tag arrays
  interface TopicBucket {
    subject: string;
    topic: string;
    tags: Map<string, string>;
    answered: number;
    correct: number;
    recentAnswered: number;
    recentCorrect: number;
    priorAnswered: number;
    priorCorrect: number;
    lastAnsweredAt: string;
  }

  const topicBuckets = new Map<string, TopicBucket>();
  const globalTagCounts = new Map<string, { label: string; count: number }>();

  for (const row of verifiedTopics) {
    const subj = row.subject || "General";
    const top = row.topic || "General";
    const key = `${subj.toLowerCase()}::${top.toLowerCase()}`;
    const rowTags = parseTagsJson(row.tags_json);

    let bucket = topicBuckets.get(key);
    if (!bucket) {
      bucket = {
        subject: subj,
        topic: top,
        tags: new Map(),
        answered: 0,
        correct: 0,
        recentAnswered: 0,
        recentCorrect: 0,
        priorAnswered: 0,
        priorCorrect: 0,
        lastAnsweredAt: row.last_answered_at,
      };
      topicBuckets.set(key, bucket);
    }

    bucket.answered += Number(row.answered);
    bucket.correct += Number(row.correct);
    bucket.recentAnswered += Number(row.recent_answered);
    bucket.recentCorrect += Number(row.recent_correct);
    bucket.priorAnswered += Number(row.prior_answered);
    bucket.priorCorrect += Number(row.prior_correct);
    if (row.last_answered_at > bucket.lastAnsweredAt) {
      bucket.lastAnsweredAt = row.last_answered_at;
    }

    for (const tg of rowTags) {
      const lower = tg.toLowerCase();
      if (!bucket.tags.has(lower)) {
        bucket.tags.set(lower, tg);
      }
    }
  }

  // Count tag frequency from submitted attempts (unique document tags per attempt)
  for (const a of verifiedAttempts) {
    for (const tg of parseTagsJson(a.tags_json)) {
      const lower = tg.toLowerCase();
      const existing = globalTagCounts.get(lower);
      if (existing) {
        existing.count += 1;
      } else {
        globalTagCounts.set(lower, { label: tg, count: 1 });
      }
    }
  }

  let totalQuestionsAnswered = 0;
  let totalQuestionsCorrect = 0;

  const topicMastery: TopicMasterySummary[] = Array.from(topicBuckets.values())
    .map((bucket) => {
      totalQuestionsAnswered += bucket.answered;
      totalQuestionsCorrect += bucket.correct;

      const accuracyPercent =
        bucket.answered > 0
          ? roundPct((bucket.correct / bucket.answered) * 100)
          : 0;
      const recentAccuracyPercent =
        bucket.recentAnswered > 0
          ? roundPct((bucket.recentCorrect / bucket.recentAnswered) * 100)
          : null;
      const priorAccuracyPercent =
        bucket.priorAnswered > 0
          ? roundPct((bucket.priorCorrect / bucket.priorAnswered) * 100)
          : null;
      const deltaPercent =
        recentAccuracyPercent !== null && priorAccuracyPercent !== null
          ? roundPct(recentAccuracyPercent - priorAccuracyPercent)
          : null;

      const key = `${bucket.subject.toLowerCase()}::${bucket.topic.toLowerCase()}`;
      const missedCount = missedByKey.get(key) ?? 0;

      return {
        topic: bucket.topic,
        subject: bucket.subject,
        tags: Array.from(bucket.tags.values()),
        answered: bucket.answered,
        correct: bucket.correct,
        missedCount,
        accuracyPercent,
        recentAccuracyPercent,
        deltaPercent,
        lastAnsweredAt: bucket.lastAnsweredAt || null,
        status: masteryStatus(accuracyPercent),
      };
    })
    .sort((a, b) => {
      if (a.accuracyPercent !== b.accuracyPercent) {
        return a.accuracyPercent - b.accuracyPercent;
      }
      return b.answered - a.answered;
    });

  // Aggregate subject summaries for the horizontal subject strip
  interface SubjectBucket {
    subject: string;
    answered: number;
    correct: number;
    topicCount: number;
    missedCount: number;
    tags: Map<string, string>;
    lastStudiedAt: string;
  }

  const subjectBuckets = new Map<string, SubjectBucket>();
  for (const t of topicMastery) {
    const key = t.subject.toLowerCase();
    let bucket = subjectBuckets.get(key);
    if (!bucket) {
      bucket = {
        subject: t.subject,
        answered: 0,
        correct: 0,
        topicCount: 0,
        missedCount: 0,
        tags: new Map(),
        lastStudiedAt: t.lastAnsweredAt ?? "",
      };
      subjectBuckets.set(key, bucket);
    }
    bucket.answered += t.answered;
    bucket.correct += t.correct;
    bucket.topicCount += 1;
    bucket.missedCount += t.missedCount;
    if (t.lastAnsweredAt && t.lastAnsweredAt > bucket.lastStudiedAt) {
      bucket.lastStudiedAt = t.lastAnsweredAt;
    }
    for (const tg of t.tags) {
      const lower = tg.toLowerCase();
      if (!bucket.tags.has(lower)) bucket.tags.set(lower, tg);
    }
  }

  const subjects: SubjectMasterySummary[] = Array.from(subjectBuckets.values())
    .map((b) => {
      const acc = b.answered > 0 ? roundPct((b.correct / b.answered) * 100) : 0;
      return {
        subject: b.subject,
        answered: b.answered,
        correct: b.correct,
        accuracyPercent: acc,
        topicCount: b.topicCount,
        missedCount: b.missedCount,
        tags: Array.from(b.tags.values()),
        lastStudiedAt: b.lastStudiedAt,
        status: masteryStatus(acc),
      };
    })
    .sort((a, b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt));

  const availableTags: GrowthTagSummary[] = Array.from(globalTagCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .map((entry) => ({ tag: entry.label, count: entry.count }));

  const accuracyPercent =
    totalQuestionsAnswered > 0
      ? roundPct((totalQuestionsCorrect / totalQuestionsAnswered) * 100)
      : 0;

  const trajectory: AttemptTrajectoryPoint[] = verifiedAttempts
    .slice(0, 60)
    .reverse()
    .map((a) => ({
      attemptId: a.id,
      documentId: a.document_id,
      documentTitle: a.document_title,
      subject: a.subject,
      tags: parseTagsJson(a.tags_json),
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

  const upcomingExamsList = await listExams(ctx, { status: "upcoming" });
  const upcomingExams = upcomingExamsList.exams
    .filter((exam) =>
      subject
        ? exam.spaceName.toLowerCase() === subject.toLowerCase()
        : true,
    )
    .map(toExamReadinessSummary);

  return {
    windowDays: days,
    totals: {
      attemptCount: verifiedAttempts.length,
      gradedAttemptCount: verifiedAttempts.filter(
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
    subjects,
    availableTags,
    topicMastery,
    weakTopics,
    upcomingExams,
  };
}
