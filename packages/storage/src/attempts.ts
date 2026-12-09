import type {
  AttemptStatus,
  GradedBy,
  QuestionConfidence,
  QuizDifficulty,
  QuizMode,
  Tier1QuestionType,
} from "../../contracts/src/index";
import type { D1Queryable } from "./session";

export interface QuizAttemptRow {
  id: string;
  workspace_id: string;
  document_id: string;
  document_version: number;
  user_id: string;
  assignment_id: string | null;
  mode: QuizMode;
  status: AttemptStatus;
  started_at: string;
  submitted_at: string | null;
  duration_sec: number | null;
  auto_score: number;
  manual_score: number;
  final_score: number;
  max_score: number;
  answers_json: string;
  confidence_json: string;
  attachments_json: string;
  overall_feedback: string | null;
  version: number;
  updated_at: string;
  document_title?: string;
}

export interface QuizAttemptItemRow {
  attempt_id: string;
  workspace_id: string;
  question_id: string;
  user_id: string;
  document_id: string;
  question_type: Tier1QuestionType;
  topic: string | null;
  difficulty: QuizDifficulty | null;
  response_json: string;
  is_correct: number | null;
  points_awarded: number;
  max_points: number;
  graded_by: GradedBy;
  feedback: string | null;
  confidence: QuestionConfidence | null;
  attachments_json: string;
  answered_at: string;
}

const attemptColumns =
  "id,workspace_id,document_id,document_version,user_id,assignment_id,mode,status,started_at,submitted_at,duration_sec,auto_score,manual_score,final_score,max_score,answers_json,confidence_json,attachments_json,overall_feedback,version,updated_at";

const attemptColumnsAliased = attemptColumns
  .split(",")
  .map((c) => `a.${c}`)
  .join(",");

const itemColumns =
  "attempt_id,workspace_id,question_id,user_id,document_id,question_type,topic,difficulty,response_json,is_correct,points_awarded,max_points,graded_by,feedback,confidence,attachments_json,answered_at";

export async function insertQuizAttempt(
  db: D1Queryable,
  row: QuizAttemptRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO quiz_attempts (
        ${attemptColumns}
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      row.id,
      row.workspace_id,
      row.document_id,
      row.document_version,
      row.user_id,
      row.assignment_id,
      row.mode,
      row.status,
      row.started_at,
      row.submitted_at,
      row.duration_sec,
      row.auto_score,
      row.manual_score,
      row.final_score,
      row.max_score,
      row.answers_json,
      row.confidence_json,
      row.attachments_json,
      row.overall_feedback,
      row.version,
      row.updated_at,
    )
    .run();
}

export function getQuizAttempt(
  db: D1Queryable,
  workspaceId: string,
  attemptId: string,
): Promise<QuizAttemptRow | null> {
  return db
    .prepare(
      `SELECT ${attemptColumnsAliased}, d.title AS document_title
       FROM quiz_attempts a
       JOIN documents d ON d.id = a.document_id
       WHERE a.id = ? AND a.workspace_id = ?`,
    )
    .bind(attemptId, workspaceId)
    .first<QuizAttemptRow>();
}

export async function listQuizAttempts(
  db: D1Queryable,
  params: {
    workspaceId: string;
    userId: string;
    documentId?: string;
    status?: AttemptStatus;
    limit: number;
  },
): Promise<QuizAttemptRow[]> {
  const conditions = ["a.workspace_id = ?", "a.user_id = ?"];
  const bindings: (string | number)[] = [params.workspaceId, params.userId];
  if (params.documentId) {
    conditions.push("a.document_id = ?");
    bindings.push(params.documentId);
  }
  if (params.status) {
    conditions.push("a.status = ?");
    bindings.push(params.status);
  }
  const sql = `SELECT ${attemptColumnsAliased}, d.title AS document_title
               FROM quiz_attempts a
               JOIN documents d ON d.id = a.document_id
               WHERE ${conditions.join(" AND ")}
               ORDER BY a.started_at DESC, a.id DESC
               LIMIT ?`;
  return (
    await db
      .prepare(sql)
      .bind(...bindings, params.limit)
      .all<QuizAttemptRow>()
  ).results;
}

export function updateQuizAttemptProgress(
  db: D1Queryable,
  params: {
    workspaceId: string;
    attemptId: string;
    userId: string;
    expectedVersion: number;
    answersJson: string;
    confidenceJson?: string;
    durationSec: number | null;
    now: string;
  },
): Promise<QuizAttemptRow | null> {
  return db
    .prepare(
      `UPDATE quiz_attempts
       SET answers_json = ?,
           confidence_json = COALESCE(?, confidence_json),
           duration_sec = COALESCE(?, duration_sec),
           version = version + 1,
           updated_at = ?
       WHERE id = ? AND workspace_id = ? AND user_id = ?
         AND status = 'in_progress' AND version = ?
       RETURNING ${attemptColumns}`,
    )
    .bind(
      params.answersJson,
      params.confidenceJson ?? null,
      params.durationSec,
      params.now,
      params.attemptId,
      params.workspaceId,
      params.userId,
      params.expectedVersion,
    )
    .first<QuizAttemptRow>();
}

export function collectAttemptAttachmentsStorage(attachmentsJson: string): {
  r2Keys: string[];
  totalBytes: number;
} {
  if (!attachmentsJson || attachmentsJson === "{}") {
    return { r2Keys: [], totalBytes: 0 };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(attachmentsJson);
  } catch {
    return { r2Keys: [], totalBytes: 0 };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { r2Keys: [], totalBytes: 0 };
  }
  const r2Keys: string[] = [];
  let totalBytes = 0;
  for (const list of Object.values(parsed as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const entry = item as { r2Key?: unknown; sizeBytes?: unknown };
      if (typeof entry.r2Key === "string" && entry.r2Key) {
        r2Keys.push(entry.r2Key);
      }
      if (
        typeof entry.sizeBytes === "number" &&
        Number.isFinite(entry.sizeBytes) &&
        entry.sizeBytes > 0
      ) {
        totalBytes += entry.sizeBytes;
      }
    }
  }
  return { r2Keys, totalBytes };
}

export function updateQuizAttemptAttachments(
  db: D1Queryable,
  params: {
    workspaceId: string;
    attemptId: string;
    userId: string;
    attachmentsJson: string;
    now: string;
  },
): Promise<QuizAttemptRow | null> {
  return db
    .prepare(
      `UPDATE quiz_attempts
       SET attachments_json = ?,
           updated_at = ?
       WHERE id = ? AND workspace_id = ? AND user_id = ?
         AND status = 'in_progress'
       RETURNING ${attemptColumns}`,
    )
    .bind(
      params.attachmentsJson,
      params.now,
      params.attemptId,
      params.workspaceId,
      params.userId,
    )
    .first<QuizAttemptRow>();
}

export async function submitQuizAttemptWithItems(
  db: D1Queryable,
  params: {
    workspaceId: string;
    attemptId: string;
    userId: string;
    expectedVersion: number;
    status: AttemptStatus;
    submittedAt: string;
    durationSec: number | null;
    autoScore: number;
    manualScore: number;
    finalScore: number;
    maxScore: number;
    answersJson: string;
    confidenceJson: string;
    items: QuizAttemptItemRow[];
  },
): Promise<QuizAttemptRow | null> {
  const nextVersion = params.expectedVersion + 1;
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE quiz_attempts
         SET status = ?,
             submitted_at = ?,
             duration_sec = COALESCE(?, duration_sec),
             auto_score = ?,
             manual_score = ?,
             final_score = ?,
             max_score = ?,
             answers_json = ?,
             confidence_json = ?,
             version = version + 1,
             updated_at = ?
         WHERE id = ? AND workspace_id = ? AND user_id = ?
           AND status = 'in_progress' AND version = ?
         RETURNING ${attemptColumns}`,
      )
      .bind(
        params.status,
        params.submittedAt,
        params.durationSec,
        params.autoScore,
        params.manualScore,
        params.finalScore,
        params.maxScore,
        params.answersJson,
        params.confidenceJson,
        params.submittedAt,
        params.attemptId,
        params.workspaceId,
        params.userId,
        params.expectedVersion,
      ),
  ];

  // Insert items conditionally only if the parent attempt advanced to nextVersion.
  for (const item of params.items) {
    statements.push(
      db
        .prepare(
          `INSERT INTO quiz_attempt_items (
            ${itemColumns}
          )
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
          WHERE EXISTS (
            SELECT 1 FROM quiz_attempts
            WHERE id = ? AND workspace_id = ? AND version = ?
          )`,
        )
        .bind(
          item.attempt_id,
          item.workspace_id,
          item.question_id,
          item.user_id,
          item.document_id,
          item.question_type,
          item.topic,
          item.difficulty,
          item.response_json,
          item.is_correct,
          item.points_awarded,
          item.max_points,
          item.graded_by,
          item.feedback,
          item.confidence,
          item.attachments_json,
          item.answered_at,
          params.attemptId,
          params.workspaceId,
          nextVersion,
        ),
    );
  }

  const results = await db.batch(statements);
  return (results[0]?.results?.[0] as QuizAttemptRow | undefined) ?? null;
}

export async function listQuizAttemptItems(
  db: D1Queryable,
  attemptId: string,
): Promise<QuizAttemptItemRow[]> {
  return (
    await db
      .prepare(
        `SELECT ${itemColumns} FROM quiz_attempt_items WHERE attempt_id = ?`,
      )
      .bind(attemptId)
      .all<QuizAttemptItemRow>()
  ).results;
}

export async function applyAttemptGradingUpdate(
  db: D1Queryable,
  params: {
    workspaceId: string;
    attemptId: string;
    expectedVersion: number;
    status: AttemptStatus;
    autoScore: number;
    manualScore: number;
    finalScore: number;
    hasOverallFeedback: boolean;
    overallFeedback: string | null;
    now: string;
    itemUpdates: Array<{
      questionId: string;
      isCorrect: number | null;
      pointsAwarded: number;
      gradedBy: GradedBy;
      hasFeedback: boolean;
      feedback: string | null;
    }>;
  },
): Promise<QuizAttemptRow | null> {
  const nextVersion = params.expectedVersion + 1;
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE quiz_attempts
         SET status = ?,
             auto_score = ?,
             manual_score = ?,
             final_score = ?,
             overall_feedback = CASE WHEN ? THEN ? ELSE overall_feedback END,
             version = version + 1,
             updated_at = ?
         WHERE id = ? AND workspace_id = ? AND version = ?
         RETURNING ${attemptColumns}`,
      )
      .bind(
        params.status,
        params.autoScore,
        params.manualScore,
        params.finalScore,
        params.hasOverallFeedback ? 1 : 0,
        params.overallFeedback,
        params.now,
        params.attemptId,
        params.workspaceId,
        params.expectedVersion,
      ),
  ];

  for (const upd of params.itemUpdates) {
    statements.push(
      db
        .prepare(
          `UPDATE quiz_attempt_items
           SET is_correct = ?,
               points_awarded = ?,
               graded_by = ?,
               feedback = CASE WHEN ? THEN ? ELSE feedback END
           WHERE attempt_id = ? AND question_id = ?
             AND EXISTS (
               SELECT 1 FROM quiz_attempts
               WHERE id = ? AND workspace_id = ? AND version = ?
             )`,
        )
        .bind(
          upd.isCorrect,
          upd.pointsAwarded,
          upd.gradedBy,
          upd.hasFeedback ? 1 : 0,
          upd.feedback,
          params.attemptId,
          upd.questionId,
          params.attemptId,
          params.workspaceId,
          nextVersion,
        ),
    );
  }

  const results = await db.batch(statements);
  return (results[0]?.results?.[0] as QuizAttemptRow | undefined) ?? null;
}

export interface MistakeQueryRow {
  attempt_id: string;
  document_id: string;
  document_version: number;
  document_title: string;
  subject: string | null;
  tags_json: string;
  question_id: string;
  question_type: Tier1QuestionType;
  topic: string | null;
  difficulty: QuizDifficulty | null;
  response_json: string;
  points_awarded: number;
  max_points: number;
  feedback: string | null;
  confidence: QuestionConfidence | null;
  answered_at: string;
}

export async function queryMissedQuestions(
  db: D1Queryable,
  params: {
    workspaceId: string;
    userId: string;
    topic?: string;
    subject?: string;
    tag?: string;
    documentId?: string;
    includeResolved?: boolean;
    limit: number;
  },
): Promise<MistakeQueryRow[]> {
  const filters: string[] = [];
  const bindings: (string | number)[] = [params.workspaceId, params.userId];

  if (!params.includeResolved) {
    filters.push("ranked.rn = 1 AND ranked.is_correct = 0");
  } else {
    filters.push("ranked.is_correct = 0");
  }
  if (params.topic) {
    filters.push(
      "lower(COALESCE(NULLIF(trim(ranked.topic), ''), 'General')) = lower(?)",
    );
    bindings.push(params.topic);
  }
  if (params.subject) {
    filters.push(
      "lower(COALESCE(NULLIF(trim(d.subject), ''), 'General')) = lower(?)",
    );
    bindings.push(params.subject);
  }
  if (params.tag) {
    filters.push("instr(lower(COALESCE(d.tags_json, '[]')), lower(?)) > 0");
    bindings.push(`"${params.tag}"`);
  }
  if (params.documentId) {
    filters.push("ranked.document_id = ?");
    bindings.push(params.documentId);
  }

  const sql = `
    WITH ranked AS (
      SELECT
        i.attempt_id,
        i.document_id,
        a.document_version,
        i.question_id,
        i.question_type,
        i.topic,
        i.difficulty,
        i.response_json,
        i.is_correct,
        i.points_awarded,
        i.max_points,
        i.feedback,
        i.confidence,
        i.answered_at,
        ROW_NUMBER() OVER (
          PARTITION BY i.document_id, i.question_id
          ORDER BY i.answered_at DESC, i.attempt_id DESC
        ) AS rn
      FROM quiz_attempt_items i
      JOIN quiz_attempts a ON a.id = i.attempt_id
      WHERE i.workspace_id = ? AND i.user_id = ? AND i.is_correct IS NOT NULL
    )
    SELECT
      ranked.attempt_id,
      ranked.document_id,
      ranked.document_version,
      d.title AS document_title,
      d.subject,
      COALESCE(d.tags_json, '[]') AS tags_json,
      ranked.question_id,
      ranked.question_type,
      ranked.topic,
      ranked.difficulty,
      ranked.response_json,
      ranked.points_awarded,
      ranked.max_points,
      ranked.feedback,
      ranked.confidence,
      ranked.answered_at
    FROM ranked
    JOIN documents d ON d.id = ranked.document_id
    WHERE ${filters.join(" AND ")}
    ORDER BY ranked.answered_at DESC, ranked.attempt_id DESC
    LIMIT ?
  `;

  return (
    await db
      .prepare(sql)
      .bind(...bindings, params.limit)
      .all<MistakeQueryRow>()
  ).results;
}

export interface GrowthAttemptRow {
  id: string;
  document_id: string;
  document_title: string;
  subject: string | null;
  tags_json: string;
  status: AttemptStatus;
  final_score: number;
  max_score: number;
  submitted_at: string;
}

export interface GrowthTopicAggRow {
  subject: string;
  topic: string;
  tags_json: string;
  answered: number;
  correct: number;
  recent_answered: number;
  recent_correct: number;
  prior_answered: number;
  prior_correct: number;
  last_answered_at: string;
}

export interface GrowthUnresolvedTopicRow {
  subject: string;
  topic: string;
  missed_count: number;
}

export async function queryGrowthSummaryRows(
  db: D1Queryable,
  params: {
    workspaceId: string;
    userId: string;
    sinceIso: string;
    midpointIso: string;
    subject?: string;
    tag?: string;
  },
): Promise<{
  attempts: GrowthAttemptRow[];
  topics: GrowthTopicAggRow[];
  unresolvedByTopic: GrowthUnresolvedTopicRow[];
  pendingReviewCount: number;
}> {
  const extraClauses: string[] = [];
  const extraBindings: (string | number)[] = [];
  if (params.subject) {
    extraClauses.push(
      "AND lower(COALESCE(NULLIF(trim(d.subject), ''), 'General')) = lower(?)",
    );
    extraBindings.push(params.subject);
  }
  if (params.tag) {
    extraClauses.push(
      "AND instr(lower(COALESCE(d.tags_json, '[]')), lower(?)) > 0",
    );
    extraBindings.push(`"${params.tag}"`);
  }
  const filterSql = extraClauses.join(" ");

  const attemptBindings: (string | number)[] = [
    params.workspaceId,
    params.userId,
    params.sinceIso,
    ...extraBindings,
  ];

  const topicBindings: (string | number)[] = [
    params.midpointIso,
    params.midpointIso,
    params.midpointIso,
    params.midpointIso,
    params.workspaceId,
    params.userId,
    params.sinceIso,
    ...extraBindings,
  ];

  const unresolvedBindings: (string | number)[] = [
    params.workspaceId,
    params.userId,
    ...extraBindings,
  ];

  const pendingBindings: (string | number)[] = [
    params.workspaceId,
    params.userId,
  ];

  const [attemptsRes, topicsRes, unresolvedRes, pendingRes] = await db.batch([
    db
      .prepare(
        `SELECT a.id, a.document_id, d.title AS document_title, d.subject,
                COALESCE(d.tags_json, '[]') AS tags_json, a.status,
                a.final_score, a.max_score, a.submitted_at
         FROM quiz_attempts a
         JOIN documents d ON d.id = a.document_id
         WHERE a.workspace_id = ? AND a.user_id = ?
           AND a.submitted_at IS NOT NULL AND a.submitted_at >= ?
           ${filterSql}
         ORDER BY a.submitted_at DESC, a.id DESC
         LIMIT 60`,
      )
      .bind(...attemptBindings),
    db
      .prepare(
        `SELECT
           COALESCE(NULLIF(trim(d.subject), ''), 'General') AS subject,
           COALESCE(NULLIF(trim(i.topic), ''), 'General') AS topic,
           COALESCE(d.tags_json, '[]') AS tags_json,
           COUNT(*) AS answered,
           SUM(CASE WHEN i.is_correct = 1 THEN 1 ELSE 0 END) AS correct,
           SUM(CASE WHEN i.answered_at >= ? THEN 1 ELSE 0 END) AS recent_answered,
           SUM(CASE WHEN i.answered_at >= ? AND i.is_correct = 1 THEN 1 ELSE 0 END) AS recent_correct,
           SUM(CASE WHEN i.answered_at < ? THEN 1 ELSE 0 END) AS prior_answered,
           SUM(CASE WHEN i.answered_at < ? AND i.is_correct = 1 THEN 1 ELSE 0 END) AS prior_correct,
           MAX(i.answered_at) AS last_answered_at
         FROM quiz_attempt_items i
         JOIN documents d ON d.id = i.document_id
         WHERE i.workspace_id = ? AND i.user_id = ?
           AND i.is_correct IS NOT NULL AND i.answered_at >= ?
           ${filterSql}
         GROUP BY
           COALESCE(NULLIF(trim(d.subject), ''), 'General'),
           COALESCE(NULLIF(trim(i.topic), ''), 'General'),
           COALESCE(d.tags_json, '[]')
         ORDER BY last_answered_at DESC
         LIMIT 200`,
      )
      .bind(...topicBindings),
    db
      .prepare(
        `WITH ranked AS (
           SELECT
             i.document_id,
             i.topic,
             i.is_correct,
             ROW_NUMBER() OVER (
               PARTITION BY i.document_id, i.question_id
               ORDER BY i.answered_at DESC, i.attempt_id DESC
             ) AS rn
           FROM quiz_attempt_items i
           WHERE i.workspace_id = ? AND i.user_id = ? AND i.is_correct IS NOT NULL
         )
         SELECT
           COALESCE(NULLIF(trim(d.subject), ''), 'General') AS subject,
           COALESCE(NULLIF(trim(ranked.topic), ''), 'General') AS topic,
           COUNT(*) AS missed_count
         FROM ranked
         JOIN documents d ON d.id = ranked.document_id
         WHERE ranked.rn = 1 AND ranked.is_correct = 0
           ${filterSql}
         GROUP BY
           COALESCE(NULLIF(trim(d.subject), ''), 'General'),
           COALESCE(NULLIF(trim(ranked.topic), ''), 'General')`,
      )
      .bind(...unresolvedBindings),
    db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM quiz_attempts
         WHERE workspace_id = ? AND user_id = ? AND status IN ('submitted', 'ai_draft')`,
      )
      .bind(...pendingBindings),
  ]);

  const attempts = (attemptsRes?.results ??
    []) as unknown as GrowthAttemptRow[];
  const topics = (topicsRes?.results ?? []) as unknown as GrowthTopicAggRow[];
  const unresolvedByTopic = (unresolvedRes?.results ??
    []) as unknown as GrowthUnresolvedTopicRow[];
  const pendingRow = (pendingRes?.results?.[0] ?? null) as {
    count?: number;
  } | null;

  return {
    attempts,
    topics,
    unresolvedByTopic,
    pendingReviewCount: Number(pendingRow?.count ?? 0),
  };
}
