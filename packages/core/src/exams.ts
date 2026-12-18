import {
  ApiError,
  buildExamStudyDeepLinks,
  viewUrl,
  type CloneExamPackResponse,
  type DeckDocumentV1,
  type DocumentMetadata,
  type DocumentVisibility,
  type ExamDetail,
  type ExamListResponse,
  type ExamPriorityTopic,
  type ExamReadinessSummary,
  type ExamRubricDocumentSummary,
  type ExamStatus,
  type ExamSyllabusTopicDetail,
  type ExamTopicStatus,
  type FolderRecord,
  type PublicSharedDocumentResponse,
  type PublicSharedExamPackResponse,
  type QuizAttemptDetail,
  type QuizAttemptItemRecord,
  type QuizDocumentResponse,
  type QuizDocumentV1,
  type QuizMode,
  type SharedExamPackMaterial,
} from "../../contracts/src/index";
import { stripQuizSolutions } from "../../contracts/src/quiz";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import {
  cloneSharedDocument,
  toDocumentMetadata,
  toPublicSharedDocumentMetadata,
} from "./documents";
import {
  assertDocumentCountWithinQuota,
  assertStorageWithinQuota,
} from "./entitlements";
import { createFolder } from "./workspaces";
import { isPlainTextMime } from "./files";
import { gradeQuizAttempt } from "./quiz-grader";
import { validateUuid, validateVisibility } from "./validation";

const VALID_EXAM_STATUSES = new Set<ExamStatus>([
  "upcoming",
  "completed",
  "archived",
]);

const MAX_TOPICS_PER_EXAM = 80;
const MAX_RUBRIC_NOTES_CHARS = 16_000;
const MAX_SHARED_EXAM_DOCUMENTS = 40;

function parseSharedDocumentIdsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item === "string" && item.trim() && !seen.has(item.trim())) {
        seen.add(item.trim());
        out.push(item.trim());
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function resolveOptionalSharedDocumentIds(
  ctx: CoreContext,
  raw: unknown,
): Promise<string[]> {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "sharedDocumentIds must be an array of document IDs.",
    );
  }
  if (raw.length > MAX_SHARED_EXAM_DOCUMENTS) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `An exam pack can bundle at most ${MAX_SHARED_EXAM_DOCUMENTS} documents.`,
    );
  }
  const uniqueIds = Array.from(new Set(raw.map((item) => validateUuid(item))));
  if (uniqueIds.length === 0) return [];
  const foundRows = await store.getDocumentsMetadataByIds(
    ctx.db,
    ctx.actor.workspaceId,
    uniqueIds,
  );
  const foundSet = new Set(foundRows.map((row) => row.id));
  const validIds: string[] = [];
  for (const id of uniqueIds) {
    if (!foundSet.has(id)) {
      throw new ApiError(
        404,
        "DOCUMENT_NOT_FOUND",
        `Bundled document ${id} not found in this workspace.`,
      );
    }
    validIds.push(id);
  }
  return validIds;
}

function buildExamShareUrl(examId: string, appBaseUrl?: string): string {
  const path = `/e/${examId}`;
  return appBaseUrl ? `${appBaseUrl.replace(/\/+$/, "")}${path}` : path;
}

const STOP_WORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "from",
  "into",
  "about",
  "chapter",
  "unit",
  "topic",
  "section",
  "part",
  "lecture",
  "week",
  "module",
  "lesson",
  "intro",
  "introduction",
  "basics",
  "review",
]);

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function validateExamTitle(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "Exam title must be a string.");
  }
  const trimmed = raw.trim();
  if (
    trimmed.length < 1 ||
    trimmed.length > 200 ||
    !trimmed.isWellFormed() ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Exam title must be 1–200 valid characters.",
    );
  }
  return trimmed;
}

function validateTopicTitle(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "Topic title must be a string.");
  }
  const trimmed = raw.trim();
  if (
    trimmed.length < 1 ||
    trimmed.length > 160 ||
    !trimmed.isWellFormed() ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Topic title must be 1–160 valid characters.",
    );
  }
  return trimmed;
}

function validateOptionalDescription(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "Description must be a string.");
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > 2000 || !trimmed.isWellFormed()) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "Topic description must be at most 2000 characters.",
    );
  }
  return trimmed;
}

function validateOptionalRubricNotes(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "rubricNotes must be a string.");
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > MAX_RUBRIC_NOTES_CHARS || !trimmed.isWellFormed()) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `rubricNotes must be at most ${MAX_RUBRIC_NOTES_CHARS} characters.`,
    );
  }
  return trimmed;
}

function validateOptionalExamDate(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "examDate must be an ISO date string (YYYY-MM-DD).",
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Accept YYYY-MM-DD or full ISO timestamp; store canonical YYYY-MM-DD if date-only or valid ISO
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const parsed = Date.parse(`${trimmed}T00:00:00Z`);
    if (!Number.isFinite(parsed)) {
      throw new ApiError(400, "INVALID_FIELD", "Invalid examDate.");
    }
    return trimmed;
  }
  const ts = Date.parse(trimmed);
  if (!Number.isFinite(ts)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "examDate must be a valid ISO date (YYYY-MM-DD).",
    );
  }
  return new Date(ts).toISOString().slice(0, 10);
}

function validateOptionalPositiveNumber(
  raw: unknown,
  field: string,
  max: number,
  allowZero = false,
): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw new ApiError(400, "INVALID_FIELD", `${field} must be a number.`);
  }
  if ((allowZero ? raw < 0 : raw <= 0) || raw > max) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      `${field} must be between ${allowZero ? 0 : "> 0"} and ${max}.`,
    );
  }
  return round1(raw);
}

function validateExamStatus(raw: unknown): ExamStatus {
  if (typeof raw !== "string" || !VALID_EXAM_STATUSES.has(raw as ExamStatus)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "status must be 'upcoming', 'completed', or 'archived'.",
    );
  }
  return raw as ExamStatus;
}

function computeDaysUntilExam(
  examDate: string | null,
  nowIso: string,
): number | null {
  if (!examDate) return null;
  const targetDay = Date.parse(`${examDate.slice(0, 10)}T00:00:00Z`);
  const todayDay = Date.parse(`${nowIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(targetDay) || !Number.isFinite(todayDay)) return null;
  return Math.round((targetDay - todayDay) / 86_400_000);
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSignificantTokens(value: string): string[] {
  return normalizeText(value)
    .split(" ")
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok) && !/^\d+$/.test(tok));
}

function topicsMatch(syllabusTitle: string, attemptedTopic: string): boolean {
  const a = normalizeText(syllabusTitle);
  const b = normalizeText(attemptedTopic);
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 4 && longer.includes(shorter)) {
    return true;
  }
  const tokensA = extractSignificantTokens(a);
  const tokensB = extractSignificantTokens(b);
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  const setB = new Set(tokensB);
  let overlap = 0;
  let strongOverlap = false;
  for (const tok of tokensA) {
    if (setB.has(tok)) {
      overlap += 1;
      if (tok.length >= 4) strongOverlap = true;
    }
  }
  const minLen = Math.min(tokensA.length, tokensB.length);
  return strongOverlap && overlap / minLen >= 0.5;
}

function topicStatusFromMastery(masteryPercent: number | null): ExamTopicStatus {
  if (masteryPercent === null) return "unpracticed";
  if (masteryPercent < 60) return "weak";
  if (masteryPercent < 85) return "developing";
  return "strong";
}

interface FolderIndex {
  byId: Map<string, store.FolderRow>;
  descendantsByRoot: Map<string, Set<string>>;
}

function buildFolderIndex(folders: store.FolderRow[]): FolderIndex {
  const byId = new Map<string, store.FolderRow>();
  const childrenMap = new Map<string, string[]>();
  for (const f of folders) {
    byId.set(f.id, f);
    if (f.parent_id) {
      const list = childrenMap.get(f.parent_id) ?? [];
      list.push(f.id);
      childrenMap.set(f.parent_id, list);
    }
  }

  const descendantsByRoot = new Map<string, Set<string>>();
  for (const f of folders) {
    const visited = new Set<string>();
    const stack = [f.id];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      const kids = childrenMap.get(curr) ?? [];
      for (const kid of kids) stack.push(kid);
    }
    descendantsByRoot.set(f.id, visited);
  }

  return { byId, descendantsByRoot };
}

function resolveRootSpaceId(
  folderIndex: FolderIndex,
  folderId: string,
): store.FolderRow {
  let curr = folderIndex.byId.get(folderId);
  if (!curr) {
    throw new ApiError(404, "FOLDER_NOT_FOUND", "Space or folder not found.");
  }
  let guard = 0;
  while (curr.parent_id && guard < 16) {
    const parent = folderIndex.byId.get(curr.parent_id);
    if (!parent) break;
    curr = parent;
    guard += 1;
  }
  return curr;
}

async function resolveOptionalRubricDocumentId(
  ctx: CoreContext,
  raw: unknown,
): Promise<string | null> {
  if (raw === undefined || raw === null || raw === "") return null;
  const docId = validateUuid(raw);
  const doc = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    docId,
  );
  if (!doc) {
    throw new ApiError(
      404,
      "DOCUMENT_NOT_FOUND",
      "Attached rubric document not found in this workspace.",
    );
  }
  return doc.id;
}

async function loadRubricDocumentsMap(
  ctx: CoreContext,
  examRows: store.SpaceExamRow[],
): Promise<Map<string, ExamRubricDocumentSummary>> {
  const uniqueIds = Array.from(
    new Set(
      examRows
        .map((e) => e.rubric_document_id)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const map = new Map<string, ExamRubricDocumentSummary>();
  if (uniqueIds.length === 0) return map;

  const docs = await Promise.all(
    uniqueIds.map((id) =>
      store.getDocumentMetadata(ctx.db, ctx.actor.workspaceId, id),
    ),
  );
  for (const doc of docs) {
    if (!doc) continue;
    map.set(doc.id, {
      id: doc.id,
      title: doc.title,
      filename: doc.filename,
      kind: doc.kind,
      mimeType: doc.mime_type,
      appUrl: `/documents/${doc.id}`,
    });
  }
  return map;
}

function computeExamDetail(
  exam: store.SpaceExamRow,
  topics: store.ExamSyllabusTopicRow[],
  folderIndex: FolderIndex,
  perfRows: store.ExamTopicPerformanceRow[],
  mistakeRows: store.ExamTopicMistakeRow[],
  rubricDocMap: Map<string, ExamRubricDocumentSummary>,
  nowIso: string,
  appBaseUrl?: string,
): ExamDetail {
  const folder = folderIndex.byId.get(exam.folder_id);
  const spaceName = folder?.name ?? "Space";
  const descendantIds =
    folderIndex.descendantsByRoot.get(exam.folder_id) ?? new Set([exam.folder_id]);
  const spaceNameLower = spaceName.toLowerCase();

  // Scope performance & mistakes to documents inside this Space subtree OR matching the Space's name as subject.
  const scopedPerf = perfRows.filter(
    (r) =>
      (r.folder_id !== null && descendantIds.has(r.folder_id)) ||
      (r.subject !== null && r.subject.trim().toLowerCase() === spaceNameLower),
  );
  const scopedMistakes = mistakeRows.filter(
    (r) =>
      (r.folder_id !== null && descendantIds.has(r.folder_id)) ||
      (r.subject !== null && r.subject.trim().toLowerCase() === spaceNameLower),
  );

  // Determine effective marks per topic:
  // 1. If a topic has explicit marks_weight, use it.
  // 2. Otherwise, if exam.total_marks is set, distribute any unallocated marks equally among unweighted topics.
  const explicitSum = topics.reduce(
    (acc, t) => acc + (t.marks_weight !== null ? Number(t.marks_weight) : 0),
    0,
  );
  const unweightedCount = topics.filter((t) => t.marks_weight === null).length;
  const remainingMarks =
    exam.total_marks !== null && unweightedCount > 0
      ? Math.max(0, exam.total_marks - explicitSum)
      : null;
  const fallbackShare =
    remainingMarks !== null && remainingMarks > 0 && unweightedCount > 0
      ? round1(remainingMarks / unweightedCount)
      : null;

  const topicDetails: ExamSyllabusTopicDetail[] = topics.map((t) => {
    let answered = 0;
    let correct = 0;
    let pointsAwarded = 0;
    let maxPoints = 0;
    let lastAnsweredAt: string | null = null;

    for (const row of scopedPerf) {
      if (topicsMatch(t.title, row.topic)) {
        answered += Number(row.answered);
        correct += Number(row.correct);
        pointsAwarded += Number(row.points_awarded);
        maxPoints += Number(row.max_points);
        if (
          row.last_answered_at &&
          (!lastAnsweredAt || row.last_answered_at > lastAnsweredAt)
        ) {
          lastAnsweredAt = row.last_answered_at;
        }
      }
    }

    let unresolvedMistakes = 0;
    for (const row of scopedMistakes) {
      if (topicsMatch(t.title, row.topic)) {
        unresolvedMistakes += Number(row.missed_count);
      }
    }

    const masteryPercent =
      maxPoints > 0
        ? round1((pointsAwarded / maxPoints) * 100)
        : answered > 0
          ? round1((correct / answered) * 100)
          : null;

    const status = topicStatusFromMastery(masteryPercent);
    const effectiveMarks =
      t.marks_weight !== null ? Number(t.marks_weight) : fallbackShare;
    const potentialMarksGain =
      effectiveMarks !== null
        ? round1(effectiveMarks * (1 - (masteryPercent ?? 0) / 100))
        : null;

    const priorityScore =
      potentialMarksGain !== null
        ? round1(
            potentialMarksGain +
              (status === "unpracticed" ? 0.5 : 0) +
              unresolvedMistakes * 0.2,
          )
        : round1(
            100 -
              (masteryPercent ?? 0) +
              (status === "unpracticed" ? 10 : 0) +
              unresolvedMistakes * 5,
          );

    return {
      id: t.id,
      examId: t.exam_id,
      title: t.title,
      description: t.description,
      marksWeight: t.marks_weight,
      effectiveMarks,
      sortOrder: t.sort_order,
      isCovered: Boolean(t.is_covered),
      attemptedQuestions: answered,
      correctQuestions: correct,
      unresolvedMistakes,
      masteryPercent,
      status,
      potentialMarksGain,
      priorityScore,
      lastAnsweredAt,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    };
  });

  const totalTopicsCount = topicDetails.length;
  const coveredTopicsCount = topicDetails.filter((t) => t.isCovered).length;
  const practicedTopicsCount = topicDetails.filter(
    (t) => t.masteryPercent !== null,
  ).length;
  const unpracticedTopicsCount = totalTopicsCount - practicedTopicsCount;

  // Weighted readiness across all syllabus topics (unpracticed counts as 0% so students see true exam readiness).
  let readinessPercent: number | null = null;
  if (totalTopicsCount > 0) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const t of topicDetails) {
      const w = t.effectiveMarks !== null && t.effectiveMarks > 0 ? t.effectiveMarks : 1;
      weightedSum += (t.masteryPercent ?? 0) * w;
      totalWeight += w;
    }
    readinessPercent = totalWeight > 0 ? round1(weightedSum / totalWeight) : 0;
  } else if (scopedPerf.length > 0) {
    const sumPoints = scopedPerf.reduce((acc, r) => acc + Number(r.points_awarded), 0);
    const sumMax = scopedPerf.reduce((acc, r) => acc + Number(r.max_points), 0);
    if (sumMax > 0) {
      readinessPercent = round1((sumPoints / sumMax) * 100);
    }
  }

  const configuredTotalMarks =
    exam.total_marks ?? (explicitSum > 0 ? round1(explicitSum) : null);
  const estimatedMarks =
    configuredTotalMarks !== null && readinessPercent !== null
      ? round1((configuredTotalMarks * readinessPercent) / 100)
      : null;
  const potentialMarksGain =
    configuredTotalMarks !== null && estimatedMarks !== null
      ? round1(Math.max(0, configuredTotalMarks - estimatedMarks))
      : null;

  const topPriorityTopics: ExamPriorityTopic[] = [...topicDetails]
    .filter((t) => (t.masteryPercent ?? 0) < 100)
    .sort((a, b) => b.priorityScore - a.priorityScore || a.sortOrder - b.sortOrder)
    .slice(0, 3)
    .map((t) => ({
      topicId: t.id,
      title: t.title,
      status: t.status,
      masteryPercent: t.masteryPercent,
      marksWeight: t.marksWeight,
      effectiveMarks: t.effectiveMarks,
      potentialMarksGain: t.potentialMarksGain,
      unresolvedMistakes: t.unresolvedMistakes,
    }));

  const daysUntilExam = computeDaysUntilExam(exam.exam_date, nowIso);

  const rubricDocument = exam.rubric_document_id
    ? (rubricDocMap.get(exam.rubric_document_id) ?? null)
    : null;

  const sharedDocumentIds = parseSharedDocumentIdsJson(
    exam.shared_document_ids_json,
  );

  return {
    id: exam.id,
    folderId: exam.folder_id,
    spaceName,
    title: exam.title,
    examDate: exam.exam_date,
    daysUntilExam,
    totalMarks: configuredTotalMarks,
    weightPercent: exam.weight_percent,
    rubricNotes: exam.rubric_notes,
    rubricDocumentId: rubricDocument ? rubricDocument.id : null,
    rubricDocument,
    visibility: exam.visibility ?? "private",
    cloneCount: exam.clone_count ?? 0,
    sharedDocumentIds,
    shareUrl: buildExamShareUrl(exam.id, appBaseUrl),
    status: exam.status,
    totalTopicsCount,
    coveredTopicsCount,
    practicedTopicsCount,
    unpracticedTopicsCount,
    readinessPercent,
    estimatedMarks,
    potentialMarksGain,
    topPriorityTopics,
    topics: topicDetails,
    deepLinks: buildExamStudyDeepLinks({
      examId: exam.id,
      examTitle: exam.title,
      spaceName,
      daysUntilExam,
      rubricDocumentId: rubricDocument ? rubricDocument.id : null,
      topPriorities: topPriorityTopics,
    }),
    createdAt: exam.created_at,
    updatedAt: exam.updated_at,
  };
}

export function toExamReadinessSummary(exam: ExamDetail): ExamReadinessSummary {
  return {
    id: exam.id,
    folderId: exam.folderId,
    spaceName: exam.spaceName,
    title: exam.title,
    examDate: exam.examDate,
    daysUntilExam: exam.daysUntilExam,
    totalMarks: exam.totalMarks,
    weightPercent: exam.weightPercent,
    status: exam.status,
    totalTopicsCount: exam.totalTopicsCount,
    coveredTopicsCount: exam.coveredTopicsCount,
    practicedTopicsCount: exam.practicedTopicsCount,
    unpracticedTopicsCount: exam.unpracticedTopicsCount,
    readinessPercent: exam.readinessPercent,
    estimatedMarks: exam.estimatedMarks,
    potentialMarksGain: exam.potentialMarksGain,
    topPriorityTopics: exam.topPriorityTopics,
  };
}

export async function listExams(
  ctx: CoreContext,
  input: {
    spaceId?: string;
    folderId?: string;
    status?: ExamStatus;
  } = {},
): Promise<ExamListResponse> {
  assertPermission(ctx.actor, "documents:read");
  const nowIso = currentTimestamp(ctx);

  const folders = await store.listFolders(ctx.db, ctx.actor.workspaceId);
  const folderIndex = buildFolderIndex(folders);

  let targetFolderId: string | undefined;
  const rawFolder = input.spaceId ?? input.folderId;
  if (rawFolder) {
    const validated = validateUuid(rawFolder);
    const rootSpace = resolveRootSpaceId(folderIndex, validated);
    targetFolderId = rootSpace.id;
  }

  const status = input.status ? validateExamStatus(input.status) : undefined;
  const examRows = await store.listSpaceExams(ctx.db, {
    workspaceId: ctx.actor.workspaceId,
    folderId: targetFolderId,
    status,
  });

  if (examRows.length === 0) {
    return { exams: [] };
  }

  const [topicRows, perfData, rubricDocMap] = await Promise.all([
    store.listExamSyllabusTopics(
      ctx.db,
      ctx.actor.workspaceId,
      examRows.map((e) => e.id),
    ),
    ctx.actor.userId
      ? store.queryWorkspaceExamTopicPerformance(ctx.db, {
          workspaceId: ctx.actor.workspaceId,
          userId: ctx.actor.userId,
        })
      : Promise.resolve({ performance: [], unresolvedMistakes: [] }),
    loadRubricDocumentsMap(ctx, examRows),
  ]);

  const topicsByExam = new Map<string, store.ExamSyllabusTopicRow[]>();
  for (const t of topicRows) {
    const list = topicsByExam.get(t.exam_id) ?? [];
    list.push(t);
    topicsByExam.set(t.exam_id, list);
  }

  const exams = examRows.map((exam) =>
    computeExamDetail(
      exam,
      topicsByExam.get(exam.id) ?? [],
      folderIndex,
      perfData.performance,
      perfData.unresolvedMistakes,
      rubricDocMap,
      nowIso,
      ctx.appBaseUrl,
    ),
  );

  return { exams };
}

export async function getExam(
  ctx: CoreContext,
  examId: string,
): Promise<ExamDetail> {
  assertPermission(ctx.actor, "documents:read");
  const id = validateUuid(examId);
  const nowIso = currentTimestamp(ctx);

  const exam = await store.getSpaceExam(ctx.db, ctx.actor.workspaceId, id);
  if (!exam) {
    throw new ApiError(404, "EXAM_NOT_FOUND", "Exam not found.");
  }

  const [folders, topicRows, perfData, rubricDocMap] = await Promise.all([
    store.listFolders(ctx.db, ctx.actor.workspaceId),
    store.listExamSyllabusTopics(ctx.db, ctx.actor.workspaceId, [id]),
    ctx.actor.userId
      ? store.queryWorkspaceExamTopicPerformance(ctx.db, {
          workspaceId: ctx.actor.workspaceId,
          userId: ctx.actor.userId,
        })
      : Promise.resolve({ performance: [], unresolvedMistakes: [] }),
    loadRubricDocumentsMap(ctx, [exam]),
  ]);

  const folderIndex = buildFolderIndex(folders);
  return computeExamDetail(
    exam,
    topicRows,
    folderIndex,
    perfData.performance,
    perfData.unresolvedMistakes,
    rubricDocMap,
    nowIso,
    ctx.appBaseUrl,
  );
}

export interface CreateExamTopicInput {
  title: unknown;
  description?: unknown;
  marksWeight?: unknown;
  isCovered?: unknown;
  sortOrder?: unknown;
}

export async function createExam(
  ctx: CoreContext,
  input: {
    spaceId?: unknown;
    folderId?: unknown;
    title: unknown;
    examDate?: unknown;
    totalMarks?: unknown;
    weightPercent?: unknown;
    rubricNotes?: unknown;
    rubricDocumentId?: unknown;
    visibility?: unknown;
    sharedDocumentIds?: unknown;
    status?: unknown;
    topics?: unknown;
  },
): Promise<ExamDetail> {
  assertPermission(ctx.actor, "documents:write");

  const rawFolder = input.spaceId ?? input.folderId;
  if (typeof rawFolder !== "string" || !rawFolder.trim()) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "spaceId (or folderId) is required.",
    );
  }
  const validatedFolderId = validateUuid(rawFolder);
  const folders = await store.listFolders(ctx.db, ctx.actor.workspaceId);
  const folderIndex = buildFolderIndex(folders);
  const rootSpace = resolveRootSpaceId(folderIndex, validatedFolderId);

  const title = validateExamTitle(input.title);
  const examDate = validateOptionalExamDate(input.examDate);
  const totalMarks = validateOptionalPositiveNumber(
    input.totalMarks,
    "totalMarks",
    10_000,
    false,
  );
  const weightPercent = validateOptionalPositiveNumber(
    input.weightPercent,
    "weightPercent",
    100,
    true,
  );
  const rubricNotes = validateOptionalRubricNotes(input.rubricNotes);
  const rubricDocumentId = await resolveOptionalRubricDocumentId(
    ctx,
    input.rubricDocumentId,
  );
  const visibility: DocumentVisibility =
    input.visibility !== undefined
      ? validateVisibility(input.visibility)
      : "private";
  const sharedDocumentIds =
    input.sharedDocumentIds !== undefined
      ? await resolveOptionalSharedDocumentIds(ctx, input.sharedDocumentIds)
      : [];
  const status =
    input.status !== undefined ? validateExamStatus(input.status) : "upcoming";

  const validatedTopics: Array<{
    title: string;
    description: string | null;
    marksWeight: number | null;
    isCovered: boolean;
    sortOrder: number;
  }> = [];

  if (input.topics !== undefined && input.topics !== null) {
    if (!Array.isArray(input.topics)) {
      throw new ApiError(400, "INVALID_FIELD", "topics must be an array.");
    }
    if (input.topics.length > MAX_TOPICS_PER_EXAM) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        `An exam can have at most ${MAX_TOPICS_PER_EXAM} syllabus topics.`,
      );
    }
    input.topics.forEach((raw, idx) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new ApiError(
          400,
          "INVALID_FIELD",
          `topics[${idx}] must be an object.`,
        );
      }
      const item = raw as CreateExamTopicInput;
      validatedTopics.push({
        title: validateTopicTitle(item.title),
        description: validateOptionalDescription(item.description),
        marksWeight: validateOptionalPositiveNumber(
          item.marksWeight,
          "marksWeight",
          10_000,
          true,
        ),
        isCovered: Boolean(item.isCovered),
        sortOrder:
          typeof item.sortOrder === "number" && Number.isInteger(item.sortOrder)
            ? item.sortOrder
            : idx,
      });
    });
  }

  const now = currentTimestamp(ctx);
  const examId = crypto.randomUUID();
  await store.insertSpaceExam(ctx.db, {
    id: examId,
    workspace_id: ctx.actor.workspaceId,
    folder_id: rootSpace.id,
    title,
    exam_date: examDate,
    total_marks: totalMarks,
    weight_percent: weightPercent,
    rubric_notes: rubricNotes,
    rubric_document_id: rubricDocumentId,
    visibility,
    clone_count: 0,
    shared_document_ids_json:
      sharedDocumentIds.length > 0 ? JSON.stringify(sharedDocumentIds) : null,
    status,
    created_by: ctx.actor.userId,
    created_at: now,
    updated_at: now,
  });

  for (const t of validatedTopics) {
    await store.insertExamSyllabusTopic(ctx.db, {
      id: crypto.randomUUID(),
      exam_id: examId,
      workspace_id: ctx.actor.workspaceId,
      title: t.title,
      description: t.description,
      marks_weight: t.marksWeight,
      sort_order: t.sortOrder,
      is_covered: t.isCovered ? 1 : 0,
      created_at: now,
      updated_at: now,
    });
  }

  return getExam(ctx, examId);
}

export async function updateExam(
  ctx: CoreContext,
  examId: string,
  input: {
    title?: unknown;
    examDate?: unknown;
    totalMarks?: unknown;
    weightPercent?: unknown;
    rubricNotes?: unknown;
    rubricDocumentId?: unknown;
    visibility?: unknown;
    sharedDocumentIds?: unknown;
    status?: unknown;
    addTopics?: unknown;
    updateTopics?: unknown;
    removeTopicIds?: unknown;
  },
): Promise<ExamDetail> {
  assertPermission(ctx.actor, "documents:write");
  const id = validateUuid(examId);
  const existing = await store.getSpaceExam(ctx.db, ctx.actor.workspaceId, id);
  if (!existing) {
    throw new ApiError(404, "EXAM_NOT_FOUND", "Exam not found.");
  }

  const now = currentTimestamp(ctx);
  const patch: Parameters<typeof store.updateSpaceExam>[3] = {
    updated_at: now,
  };

  if (input.title !== undefined) {
    patch.title = validateExamTitle(input.title);
  }
  if (input.examDate !== undefined) {
    patch.exam_date = validateOptionalExamDate(input.examDate);
  }
  if (input.totalMarks !== undefined) {
    patch.total_marks = validateOptionalPositiveNumber(
      input.totalMarks,
      "totalMarks",
      10_000,
      false,
    );
  }
  if (input.weightPercent !== undefined) {
    patch.weight_percent = validateOptionalPositiveNumber(
      input.weightPercent,
      "weightPercent",
      100,
      true,
    );
  }
  if (input.rubricNotes !== undefined) {
    patch.rubric_notes = validateOptionalRubricNotes(input.rubricNotes);
  }
  if (input.rubricDocumentId !== undefined) {
    patch.rubric_document_id = await resolveOptionalRubricDocumentId(
      ctx,
      input.rubricDocumentId,
    );
  }
  if (input.visibility !== undefined) {
    patch.visibility = validateVisibility(input.visibility);
  }
  if (input.sharedDocumentIds !== undefined) {
    const resolvedSharedIds = await resolveOptionalSharedDocumentIds(
      ctx,
      input.sharedDocumentIds,
    );
    patch.shared_document_ids_json =
      resolvedSharedIds.length > 0 ? JSON.stringify(resolvedSharedIds) : null;
  }
  if (input.status !== undefined) {
    patch.status = validateExamStatus(input.status);
  }

  await store.updateSpaceExam(ctx.db, ctx.actor.workspaceId, id, patch);

  if (Array.isArray(input.removeTopicIds)) {
    for (const rawTopicId of input.removeTopicIds) {
      const topicId = validateUuid(rawTopicId);
      await store.deleteExamSyllabusTopic(
        ctx.db,
        ctx.actor.workspaceId,
        id,
        topicId,
      );
    }
  }

  if (Array.isArray(input.updateTopics)) {
    for (const raw of input.updateTopics) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new ApiError(400, "INVALID_FIELD", "updateTopics entries must be objects.");
      }
      const item = raw as Record<string, unknown>;
      const topicId = validateUuid(item.id ?? item.topicId);
      const topicPatch: Parameters<typeof store.updateExamSyllabusTopic>[4] = {
        updated_at: now,
      };
      if (item.title !== undefined) {
        topicPatch.title = validateTopicTitle(item.title);
      }
      if (item.description !== undefined) {
        topicPatch.description = validateOptionalDescription(item.description);
      }
      if (item.marksWeight !== undefined) {
        topicPatch.marks_weight = validateOptionalPositiveNumber(
          item.marksWeight,
          "marksWeight",
          10_000,
          true,
        );
      }
      if (item.isCovered !== undefined) {
        topicPatch.is_covered = Boolean(item.isCovered) ? 1 : 0;
      }
      if (typeof item.sortOrder === "number" && Number.isInteger(item.sortOrder)) {
        topicPatch.sort_order = item.sortOrder;
      }
      await store.updateExamSyllabusTopic(
        ctx.db,
        ctx.actor.workspaceId,
        id,
        topicId,
        topicPatch,
      );
    }
  }

  if (Array.isArray(input.addTopics) && input.addTopics.length > 0) {
    const currentTopics = await store.listExamSyllabusTopics(
      ctx.db,
      ctx.actor.workspaceId,
      [id],
    );
    if (currentTopics.length + input.addTopics.length > MAX_TOPICS_PER_EXAM) {
      throw new ApiError(
        400,
        "INVALID_FIELD",
        `An exam can have at most ${MAX_TOPICS_PER_EXAM} syllabus topics.`,
      );
    }
    let nextOrder =
      currentTopics.length > 0
        ? Math.max(...currentTopics.map((t) => t.sort_order)) + 1
        : 0;
    for (const raw of input.addTopics) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new ApiError(400, "INVALID_FIELD", "addTopics entries must be objects.");
      }
      const item = raw as CreateExamTopicInput;
      await store.insertExamSyllabusTopic(ctx.db, {
        id: crypto.randomUUID(),
        exam_id: id,
        workspace_id: ctx.actor.workspaceId,
        title: validateTopicTitle(item.title),
        description: validateOptionalDescription(item.description),
        marks_weight: validateOptionalPositiveNumber(
          item.marksWeight,
          "marksWeight",
          10_000,
          true,
        ),
        sort_order:
          typeof item.sortOrder === "number" && Number.isInteger(item.sortOrder)
            ? item.sortOrder
            : nextOrder++,
        is_covered: Boolean(item.isCovered) ? 1 : 0,
        created_at: now,
        updated_at: now,
      });
    }
  }

  return getExam(ctx, id);
}

export async function deleteExam(
  ctx: CoreContext,
  examId: string,
): Promise<{ deleted: true; id: string }> {
  assertPermission(ctx.actor, "documents:delete");
  const id = validateUuid(examId);
  const deleted = await store.deleteSpaceExam(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!deleted) {
    throw new ApiError(404, "EXAM_NOT_FOUND", "Exam not found.");
  }
  return { deleted: true, id };
}

export async function addExamTopic(
  ctx: CoreContext,
  examId: string,
  input: CreateExamTopicInput,
): Promise<ExamDetail> {
  return updateExam(ctx, examId, { addTopics: [input] });
}

export async function updateExamTopic(
  ctx: CoreContext,
  examId: string,
  topicId: string,
  input: {
    title?: unknown;
    description?: unknown;
    marksWeight?: unknown;
    isCovered?: unknown;
    sortOrder?: unknown;
  },
): Promise<ExamDetail> {
  assertPermission(ctx.actor, "documents:write");
  const validatedExamId = validateUuid(examId);
  const validatedTopicId = validateUuid(topicId);

  const existing = await store.getExamSyllabusTopic(
    ctx.db,
    ctx.actor.workspaceId,
    validatedExamId,
    validatedTopicId,
  );
  if (!existing) {
    throw new ApiError(404, "TOPIC_NOT_FOUND", "Syllabus topic not found.");
  }

  return updateExam(ctx, validatedExamId, {
    updateTopics: [{ id: validatedTopicId, ...input }],
  });
}

export async function deleteExamTopic(
  ctx: CoreContext,
  examId: string,
  topicId: string,
): Promise<ExamDetail> {
  assertPermission(ctx.actor, "documents:write");
  const validatedExamId = validateUuid(examId);
  const validatedTopicId = validateUuid(topicId);

  const existing = await store.getExamSyllabusTopic(
    ctx.db,
    ctx.actor.workspaceId,
    validatedExamId,
    validatedTopicId,
  );
  if (!existing) {
    throw new ApiError(404, "TOPIC_NOT_FOUND", "Syllabus topic not found.");
  }

  return updateExam(ctx, validatedExamId, {
    removeTopicIds: [validatedTopicId],
  });
}

// --- Public Shared Exam Packs (/e/:id) & 1-Click Clone ---

export interface PublicExamPackOgMetadata {
  id: string;
  title: string;
  spaceName: string;
  topicCount: number;
  materialCount: number;
  examDate: string | null;
}

export async function getPublicExamPackOgMetadata(
  db: CoreContext["db"],
  examIdInput: string,
): Promise<PublicExamPackOgMetadata | null> {
  const trimmed = examIdInput.trim();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      trimmed,
    )
  ) {
    return null;
  }
  const exam = await store.getSpaceExamById(db, trimmed);
  if (!exam || exam.visibility !== "unlisted") return null;
  const [folder, topics] = await Promise.all([
    store.getFolder(db, exam.workspace_id, exam.folder_id),
    store.listExamSyllabusTopicsByExamId(db, exam.id),
  ]);
  const spaceName = folder?.name ?? "Study Space";
  const bundledIds = parseSharedDocumentIdsJson(exam.shared_document_ids_json);
  return {
    id: exam.id,
    title: exam.title,
    spaceName,
    topicCount: topics.length,
    materialCount: bundledIds.length,
    examDate: exam.exam_date,
  };
}

function isDocAccessibleInPublicExamPack(
  row: store.DocumentMetadataRow,
  nowMs: number,
): boolean {
  if (row.passcode_hash) return false;
  if (row.expires_at && Date.parse(row.expires_at) <= nowMs) return false;
  return true;
}

async function resolvePublicExamPackBundledDocs(
  db: CoreContext["db"],
  exam: store.SpaceExamRow,
  options: { includeProtected?: boolean; nowMs?: number } = {},
): Promise<store.DocumentMetadataRow[]> {
  const docIds = parseSharedDocumentIdsJson(exam.shared_document_ids_json);
  if (docIds.length === 0) return [];
  const rows = await store.getDocumentsMetadataByIds(
    db,
    exam.workspace_id,
    docIds,
  );
  if (options.includeProtected) return rows;
  const nowMs = options.nowMs ?? Date.now();
  return rows.filter((row) => isDocAccessibleInPublicExamPack(row, nowMs));
}

export async function getPublicSharedExamPack(
  ctx: CoreContext,
  examIdInput: string,
): Promise<PublicSharedExamPackResponse> {
  const examId = validateUuid(examIdInput);
  const exam = await store.getSpaceExamById(ctx.db, examId);
  if (!exam || exam.visibility !== "unlisted") {
    throw new ApiError(404, "EXAM_NOT_FOUND", "Shared exam pack not found.");
  }

  const nowIso = currentTimestamp(ctx);
  const nowMs = Date.parse(nowIso);
  const [folder, topics, bundledDocs] = await Promise.all([
    store.getFolder(ctx.db, exam.workspace_id, exam.folder_id),
    store.listExamSyllabusTopicsByExamId(ctx.db, exam.id),
    resolvePublicExamPackBundledDocs(ctx.db, exam, { nowMs }),
  ]);
  const spaceName = folder?.name ?? "Study Space";

  const materials: SharedExamPackMaterial[] = bundledDocs.map((doc) => ({
    id: doc.id,
    title: doc.title,
    filename: doc.filename,
    kind: doc.kind,
    subject: doc.subject,
    questionCount: doc.question_count,
    sizeBytes: doc.size_bytes,
    mimeType: doc.mime_type,
    visibility: doc.visibility,
    publicPath:
      doc.visibility === "unlisted"
        ? doc.kind === "quiz"
          ? `/q/${doc.id}`
          : `/s/${doc.id}`
        : null,
  }));

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      spaceName,
      examDate: exam.exam_date,
      daysUntilExam: computeDaysUntilExam(exam.exam_date, nowIso),
      totalMarks: exam.total_marks,
      weightPercent: exam.weight_percent,
      rubricNotes: exam.rubric_notes,
      status: exam.status,
      cloneCount: exam.clone_count ?? 0,
      topics: topics.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        marksWeight: t.marks_weight,
        sortOrder: t.sort_order,
      })),
    },
    materials,
  };
}

export async function getPublicExamPackDocument(
  ctx: CoreContext,
  examIdInput: string,
  documentIdInput: string,
): Promise<
  | ({ kind: "quiz" } & QuizDocumentResponse)
  | ({ kind: "deck" | "file" | "html" } & PublicSharedDocumentResponse)
> {
  const examId = validateUuid(examIdInput);
  const docId = validateUuid(documentIdInput);
  const exam = await store.getSpaceExamById(ctx.db, examId);
  if (!exam || exam.visibility !== "unlisted") {
    throw new ApiError(404, "EXAM_NOT_FOUND", "Shared exam pack not found.");
  }
  const bundledIds = new Set(
    parseSharedDocumentIdsJson(exam.shared_document_ids_json),
  );
  if (!bundledIds.has(docId)) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      "Document is not part of this shared exam pack.",
    );
  }
  const row = await store.getDocumentMetadata(ctx.db, exam.workspace_id, docId);
  const nowMs = Date.parse(currentTimestamp(ctx));
  if (!row || !isDocAccessibleInPublicExamPack(row, nowMs)) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }

  const publicMeta = toPublicSharedDocumentMetadata(
    row,
    ctx.contentBaseUrl,
    ctx.appBaseUrl,
  );

  if (row.kind === "deck") {
    if (!row.r2_key) {
      throw new ApiError(500, "CONTENT_BLOB_MISSING", "Deck content missing.");
    }
    const text = await store.getBlobText(ctx.bucket, row.r2_key);
    if (!text) {
      throw new ApiError(500, "CONTENT_BLOB_MISSING", "Deck content missing.");
    }
    return {
      kind: "deck",
      document: publicMeta,
      deck: JSON.parse(text) as DeckDocumentV1,
    };
  }

  if (row.kind === "quiz") {
    if (!row.r2_key) {
      throw new ApiError(500, "CONTENT_BLOB_MISSING", "Quiz content missing.");
    }
    const text = await store.getBlobText(ctx.bucket, row.r2_key);
    if (!text) {
      throw new ApiError(500, "CONTENT_BLOB_MISSING", "Quiz content missing.");
    }
    const fullQuiz = JSON.parse(text) as QuizDocumentV1;
    const stripped = stripQuizSolutions(fullQuiz, { stripHints: false });
    const safeDoc = toDocumentMetadata(row, ctx.contentBaseUrl, ctx.appBaseUrl);
    return {
      kind: "quiz",
      document: {
        ...safeDoc,
        workspaceId: "",
        folderId: null,
      },
      quiz: stripped,
      solutionsStripped: true,
    };
  }

  if (row.kind === "html") {
    return {
      kind: "html",
      document: publicMeta,
      contentUrl:
        row.visibility === "unlisted"
          ? viewUrl(ctx.contentBaseUrl, row.id)
          : undefined,
    };
  }

  let textPreview: string | null = null;
  if (row.extracted_text_r2_key) {
    const extracted = await store.getBlobText(
      ctx.bucket,
      row.extracted_text_r2_key,
    );
    if (extracted !== null) {
      textPreview = extracted.slice(0, 12_000);
    }
  } else if (row.r2_key && isPlainTextMime(row.mime_type)) {
    const rawText = await store.getBlobText(ctx.bucket, row.r2_key);
    if (rawText !== null) {
      textPreview = rawText.slice(0, 12_000);
    }
  }
  return {
    kind: "file",
    document: publicMeta,
    textPreview,
    fileContentUrl:
      row.visibility === "unlisted"
        ? `/v1/public/documents/${row.id}/content`
        : undefined,
  };
}

export async function gradePublicExamPackQuiz(
  ctx: CoreContext,
  examIdInput: string,
  documentIdInput: string,
  input: {
    answers: unknown;
    mode?: unknown;
    durationSec?: unknown;
  },
): Promise<QuizAttemptDetail> {
  const examId = validateUuid(examIdInput);
  const docId = validateUuid(documentIdInput);
  const exam = await store.getSpaceExamById(ctx.db, examId);
  if (!exam || exam.visibility !== "unlisted") {
    throw new ApiError(404, "EXAM_NOT_FOUND", "Shared exam pack not found.");
  }
  const bundledIds = new Set(
    parseSharedDocumentIdsJson(exam.shared_document_ids_json),
  );
  if (!bundledIds.has(docId)) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      "Quiz is not part of this shared exam pack.",
    );
  }
  const row = await store.getDocumentMetadata(ctx.db, exam.workspace_id, docId);
  const nowMs = Date.parse(currentTimestamp(ctx));
  if (
    !row ||
    row.kind !== "quiz" ||
    !row.r2_key ||
    !isDocAccessibleInPublicExamPack(row, nowMs)
  ) {
    throw new ApiError(404, "NOT_FOUND", "Quiz not found.");
  }
  if (
    !input.answers ||
    typeof input.answers !== "object" ||
    Array.isArray(input.answers)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "answers must be a JSON object keyed by question ID.",
    );
  }
  const rawJson = await store.getBlobText(ctx.bucket, row.r2_key);
  if (!rawJson) {
    throw new ApiError(500, "CONTENT_BLOB_MISSING", "Quiz content missing.");
  }
  const fullQuiz = JSON.parse(rawJson) as QuizDocumentV1;
  const answers = input.answers as Record<string, unknown>;
  const mode: QuizMode = input.mode === "exam" ? "exam" : "practice";
  const durationSec =
    typeof input.durationSec === "number" &&
    Number.isFinite(input.durationSec) &&
    input.durationSec >= 0
      ? Math.round(input.durationSec)
      : null;

  const graded = gradeQuizAttempt(fullQuiz, answers);
  const now = currentTimestamp(ctx);
  const attemptId = `pub_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const items: QuizAttemptItemRecord[] = graded.items.map((item) => ({
    attemptId,
    questionId: item.questionId,
    questionType: item.questionType,
    topic: item.topic,
    difficulty: item.difficulty,
    response: item.response,
    isCorrect: item.isCorrect,
    pointsAwarded: item.pointsAwarded,
    maxPoints: item.maxPoints,
    gradedBy: item.gradedBy,
    feedback: null,
    answeredAt: now,
  }));
  const pendingManualCount = items.filter((i) => i.gradedBy === "pending").length;
  const scorePercent =
    graded.maxScore > 0
      ? Math.round((graded.finalScore / graded.maxScore) * 1000) / 10
      : 0;

  return {
    id: attemptId,
    workspaceId: "",
    documentId: row.id,
    documentTitle: row.title,
    documentVersion: row.version,
    userId: "guest",
    assignmentId: null,
    mode,
    status: graded.hasPendingManual ? "submitted" : "graded",
    startedAt: now,
    submittedAt: now,
    durationSec,
    autoScore: graded.autoScore,
    manualScore: graded.manualScore,
    finalScore: graded.finalScore,
    maxScore: graded.maxScore,
    scorePercent,
    overallFeedback: null,
    version: 1,
    updatedAt: now,
    answers,
    items,
    quiz: fullQuiz,
    solutionsStripped: false,
    pendingManualCount,
    deepLinks: null,
  };
}

export async function cloneSharedExamPack(
  ctx: CoreContext,
  input: {
    sourceExamId: string;
    targetSpaceId?: unknown;
    newSpaceName?: unknown;
  },
): Promise<CloneExamPackResponse> {
  assertPermission(ctx.actor, "documents:write");
  const sourceExamId = validateUuid(input.sourceExamId);
  const sourceExam = await store.getSpaceExamById(ctx.db, sourceExamId);
  if (!sourceExam) {
    throw new ApiError(404, "EXAM_NOT_FOUND", "Shared exam pack not found.");
  }
  const isSameWorkspace = sourceExam.workspace_id === ctx.actor.workspaceId;
  if (!isSameWorkspace && sourceExam.visibility !== "unlisted") {
    throw new ApiError(404, "EXAM_NOT_FOUND", "Shared exam pack not found.");
  }

  const nowMs = Date.parse(currentTimestamp(ctx));
  const [sourceSpace, sourceTopics, sourceDocs] = await Promise.all([
    store.getFolder(ctx.db, sourceExam.workspace_id, sourceExam.folder_id),
    store.listExamSyllabusTopicsByExamId(ctx.db, sourceExam.id),
    resolvePublicExamPackBundledDocs(ctx.db, sourceExam, {
      includeProtected: isSameWorkspace,
      nowMs,
    }),
  ]);

  if (ctx.entitlements.enforceQuotas && sourceDocs.length > 0) {
    const [workspace, docCount] = await Promise.all([
      store.getWorkspace(ctx.db, ctx.actor.workspaceId),
      store.countWorkspaceDocuments(ctx.db, ctx.actor.workspaceId),
    ]);
    assertDocumentCountWithinQuota(
      docCount + sourceDocs.length - 1,
      ctx.entitlements,
    );
    if (workspace) {
      const totalCloneBytes = sourceDocs.reduce(
        (sum, d) => sum + (d.size_bytes ?? 0),
        0,
      );
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        totalCloneBytes,
        ctx.entitlements,
      );
    }
  }

  let targetFolder: FolderRecord;

  if (
    typeof input.targetSpaceId === "string" &&
    input.targetSpaceId.trim().length > 0
  ) {
    const validatedTargetId = validateUuid(input.targetSpaceId);
    const myFolders = await store.listFolders(ctx.db, ctx.actor.workspaceId);
    const folderIndex = buildFolderIndex(myFolders);
    const rootSpace = resolveRootSpaceId(folderIndex, validatedTargetId);
    targetFolder = {
      id: rootSpace.id,
      workspaceId: rootSpace.workspace_id,
      name: rootSpace.name,
      parentId: rootSpace.parent_id,
      icon: rootSpace.icon,
      createdAt: rootSpace.created_at,
      updatedAt: rootSpace.updated_at,
    };
  } else {
    const desiredName =
      typeof input.newSpaceName === "string" && input.newSpaceName.trim().length > 0
        ? input.newSpaceName.trim().slice(0, 100)
        : (sourceSpace?.name || sourceExam.title).slice(0, 100);
    targetFolder = await createFolder(ctx, {
      name: desiredName,
      parentId: null,
      icon: sourceSpace?.icon ?? "📚",
    });
  }

  const clonedDocuments: DocumentMetadata[] = [];
  for (const doc of sourceDocs) {
    const cloned = await cloneSharedDocument(ctx, {
      sourceDocumentId: doc.id,
      folderId: targetFolder.id,
      bypassVisibilityCheck: true,
    });
    clonedDocuments.push(cloned.document);
  }

  const createdExam = await createExam(ctx, {
    spaceId: targetFolder.id,
    title: sourceExam.title,
    examDate: sourceExam.exam_date,
    totalMarks: sourceExam.total_marks,
    weightPercent: sourceExam.weight_percent,
    rubricNotes: sourceExam.rubric_notes,
    status: sourceExam.status,
    visibility: "private",
    topics: sourceTopics.map((t) => ({
      title: t.title,
      description: t.description,
      marksWeight: t.marks_weight,
      isCovered: false,
      sortOrder: t.sort_order,
    })),
  });

  if (!isSameWorkspace) {
    await store.incrementExamCloneCount(ctx.db, sourceExam.id);
  }

  return {
    exam: createdExam,
    folder: targetFolder,
    clonedDocuments,
    sourceExamId: sourceExam.id,
  };
}
