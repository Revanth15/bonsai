import {
  ApiError,
  buildExamStudyDeepLinks,
  type ExamDetail,
  type ExamListResponse,
  type ExamPriorityTopic,
  type ExamReadinessSummary,
  type ExamRubricDocumentSummary,
  type ExamStatus,
  type ExamSyllabusTopicDetail,
  type ExamTopicStatus,
} from "../../contracts/src/index";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { validateUuid } from "./validation";

const VALID_EXAM_STATUSES = new Set<ExamStatus>([
  "upcoming",
  "completed",
  "archived",
]);

const MAX_TOPICS_PER_EXAM = 80;
const MAX_RUBRIC_NOTES_CHARS = 16_000;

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
