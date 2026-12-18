import type { DocumentVisibility, ExamStatus } from "../../contracts/src/index";
import type { D1Queryable } from "./session";

export interface SpaceExamRow {
  id: string;
  workspace_id: string;
  folder_id: string;
  title: string;
  exam_date: string | null;
  total_marks: number | null;
  weight_percent: number | null;
  rubric_notes: string | null;
  rubric_document_id: string | null;
  visibility: DocumentVisibility;
  clone_count: number;
  shared_document_ids_json: string | null;
  status: ExamStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExamSyllabusTopicRow {
  id: string;
  exam_id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  marks_weight: number | null;
  sort_order: number;
  is_covered: number;
  created_at: string;
  updated_at: string;
}

export interface ExamTopicPerformanceRow {
  topic: string;
  subject: string | null;
  folder_id: string | null;
  answered: number;
  correct: number;
  points_awarded: number;
  max_points: number;
  last_answered_at: string;
}

export interface ExamTopicMistakeRow {
  topic: string;
  subject: string | null;
  folder_id: string | null;
  missed_count: number;
}

const examColumns =
  "id,workspace_id,folder_id,title,exam_date,total_marks,weight_percent,rubric_notes,rubric_document_id,visibility,clone_count,shared_document_ids_json,status,created_by,created_at,updated_at";

const topicColumns =
  "id,exam_id,workspace_id,title,description,marks_weight,sort_order,is_covered,created_at,updated_at";

export async function insertSpaceExam(
  db: D1Queryable,
  row: SpaceExamRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO space_exams (${examColumns})
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      row.id,
      row.workspace_id,
      row.folder_id,
      row.title,
      row.exam_date,
      row.total_marks,
      row.weight_percent,
      row.rubric_notes,
      row.rubric_document_id,
      row.visibility,
      row.clone_count,
      row.shared_document_ids_json,
      row.status,
      row.created_by,
      row.created_at,
      row.updated_at,
    )
    .run();
}

export function getSpaceExamById(
  db: D1Queryable,
  examId: string,
): Promise<SpaceExamRow | null> {
  return db
    .prepare(
      `SELECT ${examColumns}
       FROM space_exams
       WHERE id = ?`,
    )
    .bind(examId)
    .first<SpaceExamRow>();
}

export async function incrementExamCloneCount(
  db: D1Queryable,
  examId: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE space_exams
       SET clone_count = clone_count + 1
       WHERE id = ?`,
    )
    .bind(examId)
    .run();
}

export function getSpaceExam(
  db: D1Queryable,
  workspaceId: string,
  examId: string,
): Promise<SpaceExamRow | null> {
  return db
    .prepare(
      `SELECT ${examColumns}
       FROM space_exams
       WHERE id = ? AND workspace_id = ?`,
    )
    .bind(examId, workspaceId)
    .first<SpaceExamRow>();
}

export async function listSpaceExams(
  db: D1Queryable,
  params: {
    workspaceId: string;
    folderId?: string;
    status?: ExamStatus;
  },
): Promise<SpaceExamRow[]> {
  const conditions = ["workspace_id = ?"];
  const bindings: (string | number)[] = [params.workspaceId];
  if (params.folderId) {
    conditions.push("folder_id = ?");
    bindings.push(params.folderId);
  }
  if (params.status) {
    conditions.push("status = ?");
    bindings.push(params.status);
  }
  const sql = `SELECT ${examColumns}
               FROM space_exams
               WHERE ${conditions.join(" AND ")}
               ORDER BY
                 CASE status WHEN 'upcoming' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END ASC,
                 CASE WHEN exam_date IS NULL THEN 1 ELSE 0 END ASC,
                 exam_date ASC,
                 created_at DESC`;
  return (
    await db
      .prepare(sql)
      .bind(...bindings)
      .all<SpaceExamRow>()
  ).results;
}

export function updateSpaceExam(
  db: D1Queryable,
  workspaceId: string,
  examId: string,
  patch: {
    title?: string;
    exam_date?: string | null;
    total_marks?: number | null;
    weight_percent?: number | null;
    rubric_notes?: string | null;
    rubric_document_id?: string | null;
    visibility?: DocumentVisibility;
    shared_document_ids_json?: string | null;
    status?: ExamStatus;
    updated_at: string;
  },
): Promise<SpaceExamRow | null> {
  const sets: string[] = [];
  const bindings: (string | number | null)[] = [];

  if (patch.title !== undefined) {
    sets.push("title = ?");
    bindings.push(patch.title);
  }
  if (patch.exam_date !== undefined) {
    sets.push("exam_date = ?");
    bindings.push(patch.exam_date);
  }
  if (patch.total_marks !== undefined) {
    sets.push("total_marks = ?");
    bindings.push(patch.total_marks);
  }
  if (patch.weight_percent !== undefined) {
    sets.push("weight_percent = ?");
    bindings.push(patch.weight_percent);
  }
  if (patch.rubric_notes !== undefined) {
    sets.push("rubric_notes = ?");
    bindings.push(patch.rubric_notes);
  }
  if (patch.rubric_document_id !== undefined) {
    sets.push("rubric_document_id = ?");
    bindings.push(patch.rubric_document_id);
  }
  if (patch.visibility !== undefined) {
    sets.push("visibility = ?");
    bindings.push(patch.visibility);
  }
  if (patch.shared_document_ids_json !== undefined) {
    sets.push("shared_document_ids_json = ?");
    bindings.push(patch.shared_document_ids_json);
  }
  if (patch.status !== undefined) {
    sets.push("status = ?");
    bindings.push(patch.status);
  }
  sets.push("updated_at = ?");
  bindings.push(patch.updated_at);

  return db
    .prepare(
      `UPDATE space_exams
       SET ${sets.join(", ")}
       WHERE id = ? AND workspace_id = ?
       RETURNING ${examColumns}`,
    )
    .bind(...bindings, examId, workspaceId)
    .first<SpaceExamRow>();
}

export async function deleteSpaceExam(
  db: D1Queryable,
  workspaceId: string,
  examId: string,
): Promise<boolean> {
  const res = await db
    .prepare(`DELETE FROM space_exams WHERE id = ? AND workspace_id = ?`)
    .bind(examId, workspaceId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function listExamSyllabusTopics(
  db: D1Queryable,
  workspaceId: string,
  examIds: string[],
): Promise<ExamSyllabusTopicRow[]> {
  if (examIds.length === 0) return [];
  const placeholders = examIds.map(() => "?").join(",");
  return (
    await db
      .prepare(
        `SELECT ${topicColumns}
         FROM exam_syllabus_topics
         WHERE workspace_id = ? AND exam_id IN (${placeholders})
         ORDER BY sort_order ASC, created_at ASC, id ASC`,
      )
      .bind(workspaceId, ...examIds)
      .all<ExamSyllabusTopicRow>()
  ).results;
}

export async function listExamSyllabusTopicsByExamId(
  db: D1Queryable,
  examId: string,
): Promise<ExamSyllabusTopicRow[]> {
  return (
    await db
      .prepare(
        `SELECT ${topicColumns}
         FROM exam_syllabus_topics
         WHERE exam_id = ?
         ORDER BY sort_order ASC, created_at ASC, id ASC`,
      )
      .bind(examId)
      .all<ExamSyllabusTopicRow>()
  ).results;
}

export function getExamSyllabusTopic(
  db: D1Queryable,
  workspaceId: string,
  examId: string,
  topicId: string,
): Promise<ExamSyllabusTopicRow | null> {
  return db
    .prepare(
      `SELECT ${topicColumns}
       FROM exam_syllabus_topics
       WHERE id = ? AND exam_id = ? AND workspace_id = ?`,
    )
    .bind(topicId, examId, workspaceId)
    .first<ExamSyllabusTopicRow>();
}

export async function insertExamSyllabusTopic(
  db: D1Queryable,
  row: ExamSyllabusTopicRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO exam_syllabus_topics (${topicColumns})
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      row.id,
      row.exam_id,
      row.workspace_id,
      row.title,
      row.description,
      row.marks_weight,
      row.sort_order,
      row.is_covered,
      row.created_at,
      row.updated_at,
    )
    .run();
}

export function updateExamSyllabusTopic(
  db: D1Queryable,
  workspaceId: string,
  examId: string,
  topicId: string,
  patch: {
    title?: string;
    description?: string | null;
    marks_weight?: number | null;
    sort_order?: number;
    is_covered?: number;
    updated_at: string;
  },
): Promise<ExamSyllabusTopicRow | null> {
  const sets: string[] = [];
  const bindings: (string | number | null)[] = [];

  if (patch.title !== undefined) {
    sets.push("title = ?");
    bindings.push(patch.title);
  }
  if (patch.description !== undefined) {
    sets.push("description = ?");
    bindings.push(patch.description);
  }
  if (patch.marks_weight !== undefined) {
    sets.push("marks_weight = ?");
    bindings.push(patch.marks_weight);
  }
  if (patch.sort_order !== undefined) {
    sets.push("sort_order = ?");
    bindings.push(patch.sort_order);
  }
  if (patch.is_covered !== undefined) {
    sets.push("is_covered = ?");
    bindings.push(patch.is_covered);
  }
  sets.push("updated_at = ?");
  bindings.push(patch.updated_at);

  return db
    .prepare(
      `UPDATE exam_syllabus_topics
       SET ${sets.join(", ")}
       WHERE id = ? AND exam_id = ? AND workspace_id = ?
       RETURNING ${topicColumns}`,
    )
    .bind(...bindings, topicId, examId, workspaceId)
    .first<ExamSyllabusTopicRow>();
}

export async function deleteExamSyllabusTopic(
  db: D1Queryable,
  workspaceId: string,
  examId: string,
  topicId: string,
): Promise<boolean> {
  const res = await db
    .prepare(
      `DELETE FROM exam_syllabus_topics
       WHERE id = ? AND exam_id = ? AND workspace_id = ?`,
    )
    .bind(topicId, examId, workspaceId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

/**
 * Aggregates quiz attempt item performance across the workspace for a user,
 * grouped by (topic, document subject, document folder_id) so the exam readiness
 * engine can accurately match syllabus topics to the student's actual Space practice.
 */
export async function queryWorkspaceExamTopicPerformance(
  db: D1Queryable,
  params: {
    workspaceId: string;
    userId: string;
  },
): Promise<{
  performance: ExamTopicPerformanceRow[];
  unresolvedMistakes: ExamTopicMistakeRow[];
}> {
  const perfResult = await db
    .prepare(
      `SELECT
         COALESCE(NULLIF(TRIM(i.topic), ''), 'General') AS topic,
         d.subject AS subject,
         d.folder_id AS folder_id,
         COUNT(*) AS answered,
         SUM(CASE WHEN i.is_correct = 1 THEN 1 ELSE 0 END) AS correct,
         SUM(i.points_awarded) AS points_awarded,
         SUM(i.max_points) AS max_points,
         MAX(i.answered_at) AS last_answered_at
       FROM quiz_attempt_items i
       JOIN quiz_attempts a ON a.id = i.attempt_id
       JOIN documents d ON d.id = i.document_id
       WHERE i.workspace_id = ?
         AND i.user_id = ?
         AND a.status != 'in_progress'
         AND i.is_correct IS NOT NULL
       GROUP BY COALESCE(NULLIF(TRIM(i.topic), ''), 'General'), d.subject, d.folder_id`,
    )
    .bind(params.workspaceId, params.userId)
    .all<ExamTopicPerformanceRow>();

  const mistakesResult = await db
    .prepare(
      `WITH ranked AS (
         SELECT
           COALESCE(NULLIF(TRIM(i.topic), ''), 'General') AS topic,
           d.subject AS subject,
           d.folder_id AS folder_id,
           i.is_correct,
           ROW_NUMBER() OVER (
             PARTITION BY i.document_id, i.question_id
             ORDER BY i.answered_at DESC, i.attempt_id DESC
           ) AS rn
         FROM quiz_attempt_items i
         JOIN quiz_attempts a ON a.id = i.attempt_id
         JOIN documents d ON d.id = i.document_id
         WHERE i.workspace_id = ?
           AND i.user_id = ?
           AND a.status != 'in_progress'
           AND i.is_correct IS NOT NULL
       )
       SELECT topic, subject, folder_id, COUNT(*) AS missed_count
       FROM ranked
       WHERE rn = 1 AND is_correct = 0
       GROUP BY topic, subject, folder_id`,
    )
    .bind(params.workspaceId, params.userId)
    .all<ExamTopicMistakeRow>();

  return {
    performance: perfResult.results,
    unresolvedMistakes: mistakesResult.results,
  };
}
