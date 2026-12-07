import {
  ApiError,
  MAX_QUIZ_BYTES,
  QUIZ_SCHEMA_VERSION,
  quizObjectKey,
  quizPublicObjectKey,
  type DocumentMetadata,
  type DocumentVisibility,
  type PublicQuizDocumentV1,
  type QuizAttemptDetail,
  type QuizAttemptItemRecord,
  type QuizDocumentResponse,
  type QuizDocumentV1,
  type QuizItem,
  type QuizMode,
  type QuizPatchOperation,
} from "../../contracts/src/index";
import {
  QuizDocumentV1Schema,
  QuizPatchRequestSchema,
  countQuizQuestions,
  stripQuizSolutions,
} from "../../contracts/src/quiz";
import { checksum } from "../../contracts/src/http";
import * as store from "../../storage/src/index";
import { assertPermission, hasPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { toAttemptSummary } from "./attempts";
import { toDocumentMetadata } from "./documents";
import { gradeQuizAttempt } from "./quiz-grader";
import {
  assertDocumentCountWithinQuota,
  assertStorageWithinQuota,
} from "./entitlements";
import { verifyDocumentPasscode } from "./passcode";
import {
  validateChangeSummary,
  validatePositiveVersion,
  validateSubject,
  validateTags,
  validateTextField,
  validateUuid,
  validateVisibility,
} from "./validation";

interface ZodIssueLike {
  code?: string;
  path: PropertyKey[];
  message: string;
  errors?: ReadonlyArray<ReadonlyArray<ZodIssueLike>>;
}

function flattenZodIssues(
  issues: ReadonlyArray<ZodIssueLike>,
  prefix: PropertyKey[] = [],
  depth = 0,
): Array<{ path: string; message: string }> {
  const out: Array<{ path: string; message: string }> = [];
  for (const issue of issues) {
    const fullPath = [...prefix, ...issue.path];
    if (
      issue.code === "invalid_union" &&
      Array.isArray(issue.errors) &&
      issue.errors.length > 0 &&
      depth < 3
    ) {
      const branchMessages = issue.errors
        .slice(0, 3)
        .map((branch) =>
          flattenZodIssues(branch, fullPath, depth + 1)
            .slice(0, 3)
            .map((b) =>
              b.path && b.path !== fullPath.map(String).join(".")
                ? `${b.path}: ${b.message}`
                : b.message,
            )
            .join(", "),
        )
        .filter(Boolean);
      if (branchMessages.length > 0) {
        out.push({
          path: fullPath.map(String).join("."),
          message: branchMessages.join(" OR "),
        });
        continue;
      }
    }
    out.push({
      path: fullPath.map(String).join("."),
      message: issue.message,
    });
  }
  return out;
}

function formatZodIssues(issues: ReadonlyArray<ZodIssueLike>): string {
  return flattenZodIssues(issues)
    .slice(0, 8)
    .map((issue) =>
      issue.path ? `${issue.path}: ${issue.message}` : issue.message,
    )
    .join("; ");
}

export function parseQuizDocumentV1(input: unknown): QuizDocumentV1 {
  const parsed = QuizDocumentV1Schema.safeParse(input);
  if (!parsed.success) {
    const detailedIssues = flattenZodIssues(parsed.error.issues);
    throw new ApiError(
      400,
      "INVALID_QUIZ_SCHEMA",
      `Invalid quiz-v1 payload: ${formatZodIssues(parsed.error.issues)}`,
      {
        issues: detailedIssues.slice(0, 12),
      },
    );
  }
  return parsed.data;
}

function slugifyQuizFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return `${slug || "quiz"}.quiz.json`;
}

function encodeQuizPayload(quiz: QuizDocumentV1): {
  fullBytes: Uint8Array;
  publicBytes: Uint8Array;
} {
  const encoder = new TextEncoder();
  const fullJson = JSON.stringify(quiz, null, 2);
  const fullBytes = encoder.encode(fullJson);
  if (fullBytes.length > MAX_QUIZ_BYTES) {
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      "Quiz JSON exceeds the 2 MiB size limit.",
    );
  }
  const publicQuiz = stripQuizSolutions(quiz, { stripHints: true });
  const publicBytes = encoder.encode(JSON.stringify(publicQuiz));
  return { fullBytes, publicBytes };
}

async function verifyFolderInWorkspace(
  ctx: CoreContext,
  folderId: string | null,
): Promise<void> {
  if (folderId === null) return;
  const exists = await store.folderExists(
    ctx.db,
    ctx.actor.workspaceId,
    folderId,
  );
  if (!exists) {
    throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder not found.");
  }
}

export interface CreateQuizInput {
  quiz: unknown;
  title?: unknown;
  filename?: unknown;
  folderId?: unknown;
  subject?: unknown;
  tags?: unknown;
  visibility?: unknown;
  changeSummary?: unknown;
}

export function extractSearchableQuizText(quiz: QuizDocumentV1): string {
  const parts: string[] = [quiz.title];
  if (quiz.description) parts.push(quiz.description);
  if (quiz.subject) parts.push(quiz.subject);
  if (quiz.tags?.length) parts.push(quiz.tags.join(" "));

  const pushQuestion = (q: Record<string, unknown>) => {
    if (typeof q.topic === "string" && q.topic) parts.push(q.topic);
    if (typeof q.prompt === "string" && q.prompt) parts.push(q.prompt);
    if (typeof q.hint === "string" && q.hint) parts.push(q.hint);
    if (typeof q.explanation === "string" && q.explanation) {
      parts.push(q.explanation);
    }
    if (typeof q.template === "string" && q.template) parts.push(q.template);
    if (Array.isArray(q.options)) {
      for (const opt of q.options) {
        if (opt && typeof opt === "object") {
          const rec = opt as Record<string, unknown>;
          if (typeof rec.text === "string") parts.push(rec.text);
          if (typeof rec.explanation === "string") parts.push(rec.explanation);
        }
      }
    }
  };

  for (const item of quiz.items) {
    if (item.type === "stimulus_group") {
      if (item.title) parts.push(item.title);
      if (item.stimulus?.markdown) parts.push(item.stimulus.markdown);
      for (const q of item.questions) {
        pushQuestion(q as unknown as Record<string, unknown>);
      }
    } else {
      pushQuestion(item as unknown as Record<string, unknown>);
    }
  }

  return parts.join("\n").trim();
}

export async function createQuiz(
  ctx: CoreContext,
  input: CreateQuizInput,
): Promise<QuizDocumentResponse> {
  assertPermission(ctx.actor, "documents:write");

  const parsedQuiz = parseQuizDocumentV1(input.quiz);
  const title =
    input.title !== undefined
      ? validateTextField(input.title, "title")
      : validateTextField(parsedQuiz.title, "title");
  const filename =
    input.filename !== undefined
      ? validateTextField(input.filename, "filename", "quiz")
      : slugifyQuizFilename(title);

  const folderId =
    input.folderId !== undefined && input.folderId !== null
      ? validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID")
      : null;
  await verifyFolderInWorkspace(ctx, folderId);

  const subject =
    input.subject !== undefined
      ? validateSubject(input.subject)
      : parsedQuiz.subject !== undefined
        ? validateSubject(parsedQuiz.subject)
        : null;
  const tags =
    input.tags !== undefined
      ? validateTags(input.tags)
      : parsedQuiz.tags !== undefined
        ? validateTags(parsedQuiz.tags)
        : [];
  const visibility: DocumentVisibility =
    input.visibility !== undefined
      ? validateVisibility(input.visibility)
      : "private";
  const changeSummary = validateChangeSummary(input.changeSummary);

  const normalizedQuiz: QuizDocumentV1 = {
    ...parsedQuiz,
    title,
    ...(subject ? { subject } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  };

  const { fullBytes, publicBytes } = encodeQuizPayload(normalizedQuiz);
  const questionCount = countQuizQuestions(normalizedQuiz);

  if (ctx.entitlements.enforceQuotas) {
    const [workspace, docCount] = await Promise.all([
      store.getWorkspace(ctx.db, ctx.actor.workspaceId),
      store.countWorkspaceDocuments(ctx.db, ctx.actor.workspaceId),
    ]);
    assertDocumentCountWithinQuota(docCount, ctx.entitlements);
    if (workspace) {
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        fullBytes.length,
        ctx.entitlements,
      );
    }
  }

  const now = currentTimestamp(ctx);
  const id = crypto.randomUUID();
  const sha256 = await checksum(fullBytes);
  const publicSha = await checksum(publicBytes);
  const r2Key = quizObjectKey(ctx.actor.workspaceId, id, 1);
  const publicR2Key = quizPublicObjectKey(ctx.actor.workspaceId, id, 1);

  const [fullPut, publicPut] = await Promise.all([
    store.putImmutableBlob(ctx.bucket, r2Key, fullBytes, {
      contentType: "application/json; charset=utf-8",
      sha256,
      customMetadata: {
        documentId: id,
        workspaceId: ctx.actor.workspaceId,
        version: "1",
        kind: "quiz",
        sha256,
      },
    }),
    store.putImmutableBlob(ctx.bucket, publicR2Key, publicBytes, {
      contentType: "application/json; charset=utf-8",
      sha256: publicSha,
      customMetadata: {
        documentId: id,
        workspaceId: ctx.actor.workspaceId,
        version: "1",
        kind: "quiz-public",
        sha256: publicSha,
      },
    }),
  ]);

  if (!fullPut.written || !publicPut.written) {
    await store
      .deleteBlobs(ctx.bucket, [r2Key, publicR2Key])
      .catch(() => undefined);
    throw new ApiError(
      409,
      "STORAGE_CONFLICT",
      "Object version key already exists.",
    );
  }

  const docRow: store.DocumentRow = {
    id,
    workspace_id: ctx.actor.workspaceId,
    owner_id: ctx.actor.userId,
    kind: "quiz",
    schema_version: QUIZ_SCHEMA_VERSION,
    title,
    filename,
    mime_type: "application/json",
    description: parsedQuiz.description ?? null,
    r2_key: r2Key,
    extracted_text_r2_key: null,
    html: null,
    size_bytes: fullBytes.length,
    content_sha256: sha256,
    version: 1,
    visibility,
    passcode_hash: null,
    expires_at: null,
    folder_id: folderId,
    subject,
    tags_json: JSON.stringify(tags),
    question_count: questionCount,
    created_at: now,
    updated_at: now,
  };

  const versionRow: store.DocumentVersionRow = {
    id: crypto.randomUUID(),
    document_id: id,
    version: 1,
    kind: "quiz",
    r2_key: r2Key,
    size_bytes: fullBytes.length,
    content_sha256: sha256,
    created_by: ctx.actor.userId,
    change_summary: changeSummary ?? "Initial quiz creation",
    created_at: now,
  };

  try {
    await store.insertDocumentWithVersion(ctx.db, {
      doc: docRow,
      version: versionRow,
      ftsTags: store.formatTagsForFts(tags),
      contentText: extractSearchableQuizText(normalizedQuiz),
    });
  } catch (err) {
    await store
      .deleteBlobs(ctx.bucket, [r2Key, publicR2Key])
      .catch(() => undefined);
    throw err;
  }

  return {
    document: toDocumentMetadata(docRow, ctx.contentBaseUrl, ctx.appBaseUrl),
    quiz: normalizedQuiz,
    solutionsStripped: false,
  };
}

/**
 * Fast structural validation for immutable quiz blobs already validated via Zod
 * on write (`createQuiz` / `replaceQuiz` / `patchQuiz`). Avoids paying full Zod
 * schema parsing cost on every read path.
 */
function parseStoredQuizDocumentV1(input: unknown): QuizDocumentV1 {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(
      500,
      "INVALID_STORED_QUIZ",
      "Stored quiz JSON is corrupt.",
    );
  }
  const rec = input as Record<string, unknown>;
  if (
    rec.schemaVersion !== QUIZ_SCHEMA_VERSION ||
    rec.kind !== "quiz" ||
    typeof rec.title !== "string" ||
    !Array.isArray(rec.items)
  ) {
    throw new ApiError(
      500,
      "INVALID_STORED_QUIZ",
      "Stored quiz JSON is corrupt.",
    );
  }
  if (
    !rec.settings ||
    typeof rec.settings !== "object" ||
    Array.isArray(rec.settings)
  ) {
    rec.settings = {
      defaultMode: "practice",
      shuffleQuestions: false,
      shuffleOptions: false,
      showHintsInPractice: true,
      allowSelfGradeInPractice: true,
    };
  }
  return rec as unknown as QuizDocumentV1;
}

export async function loadQuizByR2Key(
  ctx: CoreContext,
  r2Key: string,
  version: number,
): Promise<QuizDocumentV1> {
  const cacheKey = store.rawBlobCacheKey(r2Key);
  const cached = await ctx.cache?.match(cacheKey);
  let rawText: string | null = null;
  if (cached) {
    rawText = await cached.text();
  } else {
    rawText = await store.getBlobText(ctx.bucket, r2Key);
    if (rawText !== null) {
      await ctx.cache?.put(
        cacheKey,
        store.createImmutableCachedResponse(
          rawText,
          "application/json; charset=utf-8",
          `"${version}"`,
        ),
        ctx.waitUntil,
      );
    }
  }

  if (rawText === null) {
    throw new ApiError(
      500,
      "CONTENT_BLOB_MISSING",
      "Quiz content could not be loaded from storage.",
    );
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new ApiError(
      500,
      "INVALID_STORED_QUIZ",
      "Stored quiz JSON is corrupt.",
    );
  }
  return parseStoredQuizDocumentV1(parsedJson);
}

/**
 * Resolves the exact pinned quiz version payload (important when a quiz is
 * edited while a student has an in-progress or previously submitted attempt).
 */
export async function loadPinnedQuizVersion(
  ctx: CoreContext,
  doc: Pick<store.DocumentMetadataRow, "id" | "version" | "r2_key" | "kind">,
  targetVersion: number,
): Promise<QuizDocumentV1> {
  if (doc.kind !== "quiz") {
    throw new ApiError(
      400,
      "NOT_A_QUIZ",
      "The requested document is not a structured quiz.",
    );
  }
  if (targetVersion === doc.version && doc.r2_key) {
    return loadQuizByR2Key(ctx, doc.r2_key, doc.version);
  }
  const versionRow = await store.getDocumentVersion(
    ctx.db,
    doc.id,
    targetVersion,
  );
  if (!versionRow) {
    // Metadata-only PATCH bumps document.version without creating a new content version row;
    // fall back to the latest version row <= targetVersion.
    const versions = await store.listDocumentVersions(ctx.db, doc.id, 100);
    const matching = versions.find((v) => v.version <= targetVersion);
    if (matching) {
      return loadQuizByR2Key(ctx, matching.r2_key, matching.version);
    }
    if (doc.r2_key) {
      return loadQuizByR2Key(ctx, doc.r2_key, doc.version);
    }
    throw new ApiError(404, "VERSION_NOT_FOUND", "Quiz version not found.");
  }
  return loadQuizByR2Key(ctx, versionRow.r2_key, versionRow.version);
}

export async function getQuizDocument(
  ctx: CoreContext,
  documentIdInput: string,
  options: {
    mode?: "practice" | "exam" | "author";
    version?: number;
    includeAttempts?: boolean;
  } = {},
): Promise<QuizDocumentResponse> {
  assertPermission(ctx.actor, "documents:read");
  const id = validateUuid(documentIdInput);
  const shouldLoadAttempts = Boolean(
    options.includeAttempts &&
      ctx.actor.userId &&
      hasPermission(ctx.actor, "attempts:read"),
  );

  const [doc, attemptRows] = await Promise.all([
    store.getDocumentMetadata(ctx.db, ctx.actor.workspaceId, id),
    shouldLoadAttempts
      ? store.listQuizAttempts(ctx.db, {
          workspaceId: ctx.actor.workspaceId,
          userId: ctx.actor.userId!,
          documentId: id,
          limit: 25,
        })
      : Promise.resolve(null),
  ]);
  if (!doc) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (doc.kind !== "quiz") {
    throw new ApiError(
      400,
      "NOT_A_QUIZ",
      "The requested document is not a structured quiz.",
    );
  }

  const targetVersion =
    options.version !== undefined
      ? validatePositiveVersion(options.version)
      : doc.version;
  const fullQuiz = await loadPinnedQuizVersion(ctx, doc, targetVersion);

  const canAuthor = hasPermission(ctx.actor, "documents:write");
  const shouldStrip = options.mode === "exam" || !canAuthor;
  const payload: QuizDocumentV1 | PublicQuizDocumentV1 = shouldStrip
    ? stripQuizSolutions(fullQuiz, { stripHints: options.mode === "exam" })
    : fullQuiz;

  return {
    document: toDocumentMetadata(doc, ctx.contentBaseUrl, ctx.appBaseUrl),
    quiz: payload,
    solutionsStripped: shouldStrip,
    ...(attemptRows !== null
      ? { attempts: attemptRows.map(toAttemptSummary) }
      : {}),
  };
}

async function saveNewQuizVersion(
  ctx: CoreContext,
  current: store.DocumentMetadataRow,
  expectedVersion: number,
  nextQuiz: QuizDocumentV1,
  changeSummary: string | null,
): Promise<QuizDocumentResponse> {
  const { fullBytes, publicBytes } = encodeQuizPayload(nextQuiz);
  const questionCount = countQuizQuestions(nextQuiz);

  if (ctx.entitlements.enforceQuotas) {
    const workspace = await store.getWorkspace(ctx.db, ctx.actor.workspaceId);
    if (workspace) {
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        fullBytes.length,
        ctx.entitlements,
      );
    }
  }

  const nextVersion = expectedVersion + 1;
  const sha256 = await checksum(fullBytes);
  const publicSha = await checksum(publicBytes);
  const r2Key = quizObjectKey(ctx.actor.workspaceId, current.id, nextVersion);
  const publicR2Key = quizPublicObjectKey(
    ctx.actor.workspaceId,
    current.id,
    nextVersion,
  );

  const [fullPut, publicPut] = await Promise.all([
    store.putImmutableBlob(ctx.bucket, r2Key, fullBytes, {
      contentType: "application/json; charset=utf-8",
      sha256,
      customMetadata: {
        documentId: current.id,
        workspaceId: ctx.actor.workspaceId,
        version: String(nextVersion),
        kind: "quiz",
        sha256,
      },
    }),
    store.putImmutableBlob(ctx.bucket, publicR2Key, publicBytes, {
      contentType: "application/json; charset=utf-8",
      sha256: publicSha,
      customMetadata: {
        documentId: current.id,
        workspaceId: ctx.actor.workspaceId,
        version: String(nextVersion),
        kind: "quiz-public",
        sha256: publicSha,
      },
    }),
  ]);

  if (!fullPut.written || !publicPut.written) {
    await store
      .deleteBlobs(ctx.bucket, [r2Key, publicR2Key])
      .catch(() => undefined);
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  const now = currentTimestamp(ctx);
  let updated: store.DocumentMetadataRow | null = null;
  try {
    updated = await store.replaceDocumentContentVersion(ctx.db, {
      workspaceId: ctx.actor.workspaceId,
      documentId: current.id,
      expectedVersion,
      kind: "quiz",
      r2Key,
      sizeBytes: fullBytes.length,
      contentSha256: sha256,
      versionId: crypto.randomUUID(),
      createdBy: ctx.actor.userId,
      changeSummary: changeSummary ?? `Updated quiz to v${nextVersion}`,
      questionCount,
      title: nextQuiz.title,
      hasSubject: nextQuiz.subject !== undefined,
      subject: nextQuiz.subject ?? null,
      hasTags: nextQuiz.tags !== undefined,
      tagsJson: JSON.stringify(nextQuiz.tags ?? []),
      hasContentText: true,
      contentText: extractSearchableQuizText(nextQuiz),
      now,
    });
  } catch (err) {
    await store
      .deleteBlobs(ctx.bucket, [r2Key, publicR2Key])
      .catch(() => undefined);
    throw err;
  }

  if (!updated) {
    await store
      .deleteBlobs(ctx.bucket, [r2Key, publicR2Key])
      .catch(() => undefined);
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  return {
    document: toDocumentMetadata(updated, ctx.contentBaseUrl, ctx.appBaseUrl),
    quiz: nextQuiz,
    solutionsStripped: false,
  };
}

export async function replaceQuiz(
  ctx: CoreContext,
  input: {
    documentId: string;
    expectedVersion: number;
    quiz: unknown;
    changeSummary?: unknown;
  },
): Promise<QuizDocumentResponse> {
  assertPermission(ctx.actor, "documents:write");
  const id = validateUuid(input.documentId);
  const expectedVersion = validatePositiveVersion(input.expectedVersion);
  const nextQuiz = parseQuizDocumentV1(input.quiz);
  const changeSummary = validateChangeSummary(input.changeSummary);

  const current = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!current) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (current.kind !== "quiz") {
    throw new ApiError(
      400,
      "NOT_A_QUIZ",
      "The requested document is not a structured quiz.",
    );
  }
  if (current.version !== expectedVersion) {
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  return saveNewQuizVersion(
    ctx,
    current,
    expectedVersion,
    nextQuiz,
    changeSummary,
  );
}

function applyQuizPatchOperations(
  base: QuizDocumentV1,
  operations: QuizPatchOperation[],
): QuizDocumentV1 {
  const draft: QuizDocumentV1 = structuredClone(base);

  for (const op of operations) {
    switch (op.op) {
      case "update_metadata": {
        if (op.title !== undefined) draft.title = op.title;
        if (op.description !== undefined) {
          if (op.description === null || op.description === "") {
            delete draft.description;
          } else {
            draft.description = op.description;
          }
        }
        if (op.subject !== undefined) {
          if (op.subject === null || op.subject === "") {
            delete draft.subject;
          } else {
            draft.subject = op.subject;
          }
        }
        if (op.tags !== undefined) draft.tags = op.tags;
        break;
      }

      case "update_settings": {
        draft.settings = {
          ...draft.settings,
          ...op.settings,
        };
        break;
      }

      case "add_item": {
        if (op.groupId) {
          if (op.item.type === "stimulus_group") {
            throw new ApiError(
              400,
              "INVALID_PATCH",
              "Cannot nest a stimulus_group inside another stimulus_group.",
            );
          }
          const group = draft.items.find(
            (i) => i.type === "stimulus_group" && i.id === op.groupId,
          );
          if (!group || group.type !== "stimulus_group") {
            throw new ApiError(
              404,
              "GROUP_NOT_FOUND",
              `Stimulus group '${op.groupId}' not found.`,
            );
          }
          const idx =
            op.index !== undefined
              ? Math.min(op.index, group.questions.length)
              : group.questions.length;
          group.questions.splice(idx, 0, op.item);
        } else {
          const idx =
            op.index !== undefined
              ? Math.min(op.index, draft.items.length)
              : draft.items.length;
          draft.items.splice(idx, 0, op.item);
        }
        break;
      }

      case "update_question": {
        let replaced = false;
        draft.items = draft.items.map((item): QuizItem => {
          if (item.type === "stimulus_group") {
            return {
              ...item,
              questions: item.questions.map((q) => {
                if (q.id === op.questionId) {
                  replaced = true;
                  return op.question;
                }
                return q;
              }),
            };
          }
          if (item.id === op.questionId) {
            replaced = true;
            return op.question;
          }
          return item;
        });
        if (!replaced) {
          throw new ApiError(
            404,
            "QUESTION_NOT_FOUND",
            `Question '${op.questionId}' not found.`,
          );
        }
        break;
      }

      case "remove_question": {
        let removed = false;
        const nextItems: QuizItem[] = [];
        for (const item of draft.items) {
          if (item.type === "stimulus_group") {
            if (item.id === op.questionId) {
              removed = true;
              continue;
            }
            const remaining = item.questions.filter((q) => {
              if (q.id === op.questionId) {
                removed = true;
                return false;
              }
              return true;
            });
            if (remaining.length > 0) {
              nextItems.push({ ...item, questions: remaining });
            }
          } else if (item.id === op.questionId) {
            removed = true;
          } else {
            nextItems.push(item);
          }
        }
        if (!removed) {
          throw new ApiError(
            404,
            "QUESTION_NOT_FOUND",
            `Question '${op.questionId}' not found.`,
          );
        }
        draft.items = nextItems;
        break;
      }

      case "reorder_items": {
        const byId = new Map(draft.items.map((i) => [i.id, i]));
        if (
          op.itemIds.length !== draft.items.length ||
          new Set(op.itemIds).size !== draft.items.length ||
          op.itemIds.some((id) => !byId.has(id))
        ) {
          throw new ApiError(
            400,
            "INVALID_PATCH",
            "reorder_items.itemIds must be an exact permutation of top-level item IDs.",
          );
        }
        draft.items = op.itemIds.map((id) => byId.get(id)!);
        break;
      }
    }
  }

  return parseQuizDocumentV1(draft);
}

export async function patchQuiz(
  ctx: CoreContext,
  input: {
    documentId: string;
    expectedVersion: number;
    patch: unknown;
  },
): Promise<QuizDocumentResponse> {
  assertPermission(ctx.actor, "documents:write");
  const id = validateUuid(input.documentId);
  const expectedVersion = validatePositiveVersion(input.expectedVersion);

  const parsedPatch = QuizPatchRequestSchema.safeParse(input.patch);
  if (!parsedPatch.success) {
    throw new ApiError(
      400,
      "INVALID_PATCH",
      `Invalid quiz patch: ${formatZodIssues(parsedPatch.error.issues)}`,
    );
  }

  const current = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    id,
  );
  if (!current) {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (current.kind !== "quiz") {
    throw new ApiError(
      400,
      "NOT_A_QUIZ",
      "The requested document is not a structured quiz.",
    );
  }
  if (current.version !== expectedVersion) {
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  const currentQuiz = await loadPinnedQuizVersion(
    ctx,
    current,
    current.version,
  );
  const nextQuiz = applyQuizPatchOperations(
    currentQuiz,
    parsedPatch.data.operations,
  );
  const changeSummary =
    parsedPatch.data.changeSummary ??
    `Patched quiz (${parsedPatch.data.operations.length} op${parsedPatch.data.operations.length === 1 ? "" : "s"})`;

  return saveNewQuizVersion(
    ctx,
    current,
    expectedVersion,
    nextQuiz,
    changeSummary,
  );
}

function toPublicUnlistedMetadata(
  row: store.DocumentMetadataRow,
  contentBaseUrl: string,
  appBaseUrl?: string,
): DocumentMetadata {
  const meta = toDocumentMetadata(row, contentBaseUrl, appBaseUrl);
  return {
    ...meta,
    workspaceId: "",
    folderId: null,
  };
}

async function resolvePublicUnlistedQuizRow(
  ctx: CoreContext,
  documentIdInput: string,
  passcode?: string | null,
): Promise<store.DocumentMetadataRow> {
  const id = validateUuid(documentIdInput);
  const row = await store.getDocumentMetadataById(ctx.db, id);
  if (!row || row.kind !== "quiz" || row.visibility !== "unlisted") {
    throw new ApiError(404, "NOT_FOUND", "Document not found.");
  }
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    throw new ApiError(
      410,
      "DOCUMENT_EXPIRED",
      "This document link has expired.",
    );
  }
  if (row.passcode_hash) {
    const trimmed = passcode?.trim() ?? "";
    if (!trimmed) {
      throw new ApiError(
        401,
        "PASSCODE_REQUIRED",
        "Enter the passcode to open this shared quiz.",
        { documentTitle: row.title, hasPasscode: true },
      );
    }
    const ok = await verifyDocumentPasscode(row.passcode_hash, trimmed);
    if (!ok) {
      throw new ApiError(
        403,
        "INVALID_PASSCODE",
        "Incorrect passcode. Please try again.",
        { documentTitle: row.title, hasPasscode: true },
      );
    }
  }
  return row;
}

export async function getPublicUnlistedQuiz(
  ctx: CoreContext,
  documentIdInput: string,
  options: { passcode?: string | null } = {},
): Promise<QuizDocumentResponse> {
  const row = await resolvePublicUnlistedQuizRow(
    ctx,
    documentIdInput,
    options.passcode,
  );
  const fullQuiz = await loadPinnedQuizVersion(ctx, row, row.version);
  const stripped = stripQuizSolutions(fullQuiz, { stripHints: false });
  return {
    document: toPublicUnlistedMetadata(row, ctx.contentBaseUrl, ctx.appBaseUrl),
    quiz: stripped,
    solutionsStripped: true,
  };
}

export async function gradePublicUnlistedQuiz(
  ctx: CoreContext,
  documentIdInput: string,
  input: {
    answers: unknown;
    mode?: unknown;
    durationSec?: unknown;
    passcode?: string | null;
  },
): Promise<QuizAttemptDetail> {
  const row = await resolvePublicUnlistedQuizRow(
    ctx,
    documentIdInput,
    input.passcode,
  );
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
  const answers = input.answers as Record<string, unknown>;
  const mode: QuizMode = input.mode === "exam" ? "exam" : "practice";
  const durationSec =
    typeof input.durationSec === "number" &&
    Number.isFinite(input.durationSec) &&
    input.durationSec >= 0
      ? Math.round(input.durationSec)
      : null;

  const fullQuiz = await loadPinnedQuizVersion(ctx, row, row.version);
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
  const pendingManualCount = items.filter(
    (i) => i.gradedBy === "pending",
  ).length;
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
