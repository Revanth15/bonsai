import {
  ApiError,
  DECK_SCHEMA_VERSION,
  MAX_DECK_BYTES,
  deckObjectKey,
  type DeckDocumentResponse,
  type DeckDocumentV1,
  type DeckPatchOperation,
  type DeckStatsSummary,
  type DocumentVisibility,
  type DueFlashcardItem,
  type DueFlashcardsResponse,
  type FlashcardIntervalPreview,
  type FlashcardItem,
  type FlashcardMissReason,
  type FlashcardProgressRecord,
  type FlashcardRating,
  type FlashcardReviewState,
  type ReviewFlashcardResponse,
  type StrugglingFlashcardItem,
} from "../../contracts/src/index";
import {
  DeckDocumentV1Schema,
  DeckPatchRequestSchema,
} from "../../contracts/src/deck";
import { checksum } from "../../contracts/src/http";
import * as store from "../../storage/src/index";
import { assertPermission } from "./authz";
import { currentTimestamp, type CoreContext } from "./context";
import { toDocumentMetadata } from "./documents";
import {
  assertDocumentCountWithinQuota,
  assertStorageWithinQuota,
} from "./entitlements";
import {
  validateChangeSummary,
  validatePositiveVersion,
  validateSubject,
  validateTags,
  validateTextField,
  validateUuid,
  validateVisibility,
} from "./validation";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TEN_MINUTES_DAYS = 10 / (24 * 60);
const TWELVE_HOURS_DAYS = 0.5;
const MIN_EASE_FACTOR = 1.3;
const DEFAULT_EASE_FACTOR = 2.5;
const MAX_EASE_FACTOR = 3.5;

const VALID_RATINGS = new Set<FlashcardRating>(["again", "hard", "good", "easy"]);
const VALID_MISS_REASONS = new Set<FlashcardMissReason>([
  "forgot",
  "mixed_up",
  "wrong_steps",
  "misunderstood",
]);

export function validateFlashcardRating(value: unknown): FlashcardRating {
  if (typeof value !== "string" || !VALID_RATINGS.has(value as FlashcardRating)) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "rating must be one of: again, hard, good, easy.",
    );
  }
  return value as FlashcardRating;
}

export function validateFlashcardMissReason(
  value: unknown,
): FlashcardMissReason | null {
  if (value === undefined || value === null || value === "") return null;
  if (
    typeof value !== "string" ||
    !VALID_MISS_REASONS.has(value as FlashcardMissReason)
  ) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "missReason must be one of: forgot, mixed_up, wrong_steps, misunderstood.",
    );
  }
  return value as FlashcardMissReason;
}

export function validateFlashcardUserNote(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new ApiError(400, "INVALID_FIELD", "userNote must be a string.");
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new ApiError(
      400,
      "INVALID_FIELD",
      "userNote must be 500 characters or fewer.",
    );
  }
  return trimmed;
}

export function validateFlashcardMissReasons(
  single: unknown,
  many: unknown,
): FlashcardMissReason[] {
  const out: FlashcardMissReason[] = [];
  const seen = new Set<FlashcardMissReason>();
  const pushValid = (v: unknown) => {
    const parsed = validateFlashcardMissReason(v);
    if (parsed && !seen.has(parsed)) {
      seen.add(parsed);
      out.push(parsed);
    }
  };
  if (Array.isArray(many)) {
    for (const item of many) {
      pushValid(item);
    }
  } else if (many !== undefined && many !== null) {
    throw new ApiError(400, "INVALID_FIELD", "missReasons must be an array.");
  }
  if (single !== undefined && single !== null && single !== "") {
    pushValid(single);
  }
  return out;
}

function parseMissReasonsJson(
  json: string | null | undefined,
  fallbackSingle: FlashcardMissReason | null | undefined,
): FlashcardMissReason[] {
  if (json) {
    try {
      const parsed = JSON.parse(json);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (v): v is FlashcardMissReason =>
            typeof v === "string" && VALID_MISS_REASONS.has(v as FlashcardMissReason),
        );
        if (valid.length > 0) return valid;
      }
    } catch {
      // fall through
    }
  }
  return fallbackSingle ? [fallbackSingle] : [];
}

function isStrugglingCard(
  lapses: number,
  lastMissReasons: ReadonlyArray<FlashcardMissReason>,
  lastUserNote: string | null,
): boolean {
  return (
    lapses >= 2 ||
    lastMissReasons.some(
      (r) => r === "mixed_up" || r === "wrong_steps" || r === "misunderstood",
    ) ||
    Boolean(lastUserNote)
  );
}

export function formatIntervalLabel(intervalDays: number): string {
  if (intervalDays <= 0) return "Now";
  const minutes = Math.round(intervalDays * 24 * 60);
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  const hours = Math.round(intervalDays * 24);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(intervalDays);
  if (days < 30) return `${days}d`;
  if (days < 365) {
    const months = Math.round((days / 30) * 10) / 10;
    return `${months % 1 === 0 ? months.toFixed(0) : months}mo`;
  }
  const years = Math.round((days / 365) * 10) / 10;
  return `${years % 1 === 0 ? years.toFixed(0) : years}y`;
}

export interface Sm2StateInput {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  state: FlashcardReviewState;
}

export interface Sm2NextState extends Sm2StateInput {
  dueAt: string;
}

export function computeNextSm2State(
  prev: Sm2StateInput | null,
  rating: FlashcardRating,
  nowMs: number,
): Sm2NextState {
  const ease = prev?.easeFactor ?? DEFAULT_EASE_FACTOR;
  const interval = prev?.intervalDays ?? 0;
  const reps = prev?.repetitions ?? 0;
  const lapses = prev?.lapses ?? 0;
  const prevState = prev?.state ?? "new";

  let nextEase = ease;
  let nextInterval = interval;
  let nextReps = reps;
  let nextLapses = lapses;
  let nextState: FlashcardReviewState = prevState;

  if (rating === "again") {
    nextLapses = prevState === "new" ? lapses : lapses + 1;
    nextReps = 0;
    nextEase = Math.max(MIN_EASE_FACTOR, Number((ease - 0.2).toFixed(2)));
    nextInterval = TEN_MINUTES_DAYS;
    nextState = prevState === "new" ? "learning" : "relearning";
  } else if (rating === "hard") {
    nextEase = Math.max(MIN_EASE_FACTOR, Number((ease - 0.15).toFixed(2)));
    if (reps === 0) {
      nextInterval = TWELVE_HOURS_DAYS;
      nextReps = 1;
      nextState = "learning";
    } else {
      nextInterval = Math.max(1, Math.round(interval * 1.2));
      nextReps = reps + 1;
      nextState = "review";
    }
  } else if (rating === "good") {
    if (reps === 0) {
      nextInterval = 1;
    } else if (reps === 1) {
      nextInterval = 6;
    } else {
      nextInterval = Math.max(interval + 1, Math.round(interval * ease));
    }
    nextReps = reps + 1;
    nextState = "review";
  } else {
    // easy
    nextEase = Math.min(MAX_EASE_FACTOR, Number((ease + 0.15).toFixed(2)));
    if (reps === 0) {
      nextInterval = 4;
    } else if (reps === 1) {
      nextInterval = 10;
    } else {
      nextInterval = Math.max(interval + 2, Math.round(interval * ease * 1.3));
    }
    nextReps = reps + 1;
    nextState = "review";
  }

  const dueAt = new Date(nowMs + Math.round(nextInterval * MS_PER_DAY)).toISOString();

  return {
    easeFactor: nextEase,
    intervalDays: nextInterval,
    repetitions: nextReps,
    lapses: nextLapses,
    state: nextState,
    dueAt,
  };
}

export function previewNextIntervals(
  prev: Sm2StateInput | null,
  nowMs: number,
): FlashcardIntervalPreview {
  return {
    again: formatIntervalLabel(computeNextSm2State(prev, "again", nowMs).intervalDays),
    hard: formatIntervalLabel(computeNextSm2State(prev, "hard", nowMs).intervalDays),
    good: formatIntervalLabel(computeNextSm2State(prev, "good", nowMs).intervalDays),
    easy: formatIntervalLabel(computeNextSm2State(prev, "easy", nowMs).intervalDays),
  };
}

function toProgressRecord(
  cardId: string,
  row: store.FlashcardReviewRow | undefined,
  nowIso: string,
): FlashcardProgressRecord {
  if (!row) {
    return {
      cardId,
      easeFactor: DEFAULT_EASE_FACTOR,
      intervalDays: 0,
      repetitions: 0,
      lapses: 0,
      state: "new",
      lastRating: null,
      lastMissReason: null,
      lastMissReasons: [],
      lastUserNote: null,
      isStruggling: false,
      lastReviewedAt: null,
      dueAt: nowIso,
      isDue: true,
    };
  }
  const lastMissReasons = parseMissReasonsJson(
    row.last_miss_reasons_json,
    row.last_miss_reason,
  );
  const lastMissReason = lastMissReasons[0] ?? null;
  const lastUserNote = row.last_user_note ?? null;
  return {
    cardId,
    easeFactor: row.ease_factor,
    intervalDays: row.interval_days,
    repetitions: row.repetitions,
    lapses: row.lapses,
    state: row.state,
    lastRating: row.last_rating,
    lastMissReason,
    lastMissReasons,
    lastUserNote,
    isStruggling: isStrugglingCard(row.lapses, lastMissReasons, lastUserNote),
    lastReviewedAt: row.last_reviewed_at,
    dueAt: row.due_at,
    isDue: row.due_at <= nowIso,
  };
}

function computeDeckStats(
  cards: ReadonlyArray<FlashcardItem>,
  progressByCard: Record<string, FlashcardProgressRecord>,
): DeckStatsSummary {
  let dueNow = 0;
  let newCount = 0;
  let learningCount = 0;
  let reviewCount = 0;
  let masteredCount = 0;
  let strugglingCount = 0;

  for (const card of cards) {
    const p = progressByCard[card.id];
    if (!p || p.state === "new") {
      newCount += 1;
      dueNow += 1;
      continue;
    }
    if (p.isDue) dueNow += 1;
    if (p.isStruggling) strugglingCount += 1;
    if (p.state === "learning" || p.state === "relearning") {
      learningCount += 1;
    } else {
      reviewCount += 1;
      if (p.intervalDays >= 21) {
        masteredCount += 1;
      }
    }
  }

  return {
    totalCards: cards.length,
    dueNow,
    newCount,
    learningCount,
    reviewCount,
    masteredCount,
    strugglingCount,
  };
}

export function parseDeckDocumentV1(input: unknown): DeckDocumentV1 {
  const parsed = DeckDocumentV1Schema.safeParse(input);
  if (!parsed.success) {
    const summary = parsed.error.issues
      .slice(0, 8)
      .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
      .join("; ");
    throw new ApiError(400, "INVALID_DECK_SCHEMA", `Invalid deck-v1 payload: ${summary}`, {
      issues: parsed.error.issues.slice(0, 12).map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
  }
  return parsed.data;
}

function slugifyDeckFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return `${slug || "flashcards"}.deck.json`;
}

function encodeDeckPayload(deck: DeckDocumentV1): Uint8Array {
  const bytes = new TextEncoder().encode(JSON.stringify(deck, null, 2));
  if (bytes.length > MAX_DECK_BYTES) {
    throw new ApiError(
      413,
      "DOCUMENT_TOO_LARGE",
      "Flashcard deck JSON exceeds the 2 MiB size limit.",
    );
  }
  return bytes;
}

export function extractSearchableDeckText(deck: DeckDocumentV1): string {
  const parts: string[] = [deck.title];
  if (deck.description) parts.push(deck.description);
  if (deck.subject) parts.push(deck.subject);
  if (deck.tags?.length) parts.push(deck.tags.join(" "));
  for (const card of deck.cards) {
    if (card.topic) parts.push(card.topic);
    parts.push(card.front);
    parts.push(card.back);
    if (card.hint) parts.push(card.hint);
    if (card.tags?.length) parts.push(card.tags.join(" "));
  }
  return parts.join("\n").trim();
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

function requireUserId(ctx: CoreContext): string {
  if (!ctx.actor.userId) {
    throw new ApiError(401, "UNAUTHORIZED", "Authentication required.");
  }
  return ctx.actor.userId;
}

/**
 * Fast structural validation for immutable deck blobs already validated via Zod
 * on write (`createDeck` / `replaceDeck` / `patchDeck`).
 */
function parseStoredDeckDocumentV1(input: unknown): DeckDocumentV1 {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(500, "CORRUPT_DECK", "Stored deck JSON is invalid.");
  }
  const rec = input as Record<string, unknown>;
  if (
    rec.schemaVersion !== DECK_SCHEMA_VERSION ||
    rec.kind !== "deck" ||
    typeof rec.title !== "string" ||
    !Array.isArray(rec.cards)
  ) {
    throw new ApiError(500, "CORRUPT_DECK", "Stored deck JSON is invalid.");
  }
  return rec as unknown as DeckDocumentV1;
}

async function loadDeckPayloadFromR2(
  ctx: CoreContext,
  row: store.DocumentMetadataRow,
): Promise<DeckDocumentV1> {
  if (!row.r2_key) {
    throw new ApiError(500, "CONTENT_BLOB_MISSING", "Deck storage key is missing.");
  }
  const cacheKey = store.rawBlobCacheKey(row.r2_key);
  const cached = await ctx.cache?.match(cacheKey);
  let rawText: string | null = null;
  if (cached) {
    rawText = await cached.text();
  } else {
    rawText = await store.getBlobText(ctx.bucket, row.r2_key);
    if (rawText !== null) {
      await ctx.cache?.put(
        cacheKey,
        store.createImmutableCachedResponse(
          rawText,
          "application/json; charset=utf-8",
          `"${row.version}"`,
        ),
        ctx.waitUntil,
      );
    }
  }
  if (rawText === null) {
    throw new ApiError(500, "CONTENT_BLOB_MISSING", "Deck content could not be loaded.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ApiError(500, "CORRUPT_DECK", "Stored deck JSON is invalid.");
  }
  return parseStoredDeckDocumentV1(parsed);
}

export interface CreateDeckInput {
  deck: unknown;
  title?: unknown;
  filename?: unknown;
  folderId?: unknown;
  subject?: unknown;
  tags?: unknown;
  visibility?: unknown;
  changeSummary?: unknown;
}

export async function createDeck(
  ctx: CoreContext,
  input: CreateDeckInput,
): Promise<DeckDocumentResponse> {
  assertPermission(ctx.actor, "documents:write");

  const parsedDeck = parseDeckDocumentV1(input.deck);
  const title =
    input.title !== undefined
      ? validateTextField(input.title, "title")
      : validateTextField(parsedDeck.title, "title");
  const filename =
    input.filename !== undefined
      ? validateTextField(input.filename, "filename", "deck")
      : slugifyDeckFilename(title);

  const folderId =
    input.folderId !== undefined && input.folderId !== null
      ? validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID")
      : null;
  await verifyFolderInWorkspace(ctx, folderId);

  const subject =
    input.subject !== undefined
      ? validateSubject(input.subject)
      : parsedDeck.subject !== undefined
        ? validateSubject(parsedDeck.subject)
        : null;
  const tags =
    input.tags !== undefined
      ? validateTags(input.tags)
      : parsedDeck.tags !== undefined
        ? validateTags(parsedDeck.tags)
        : [];
  const visibility: DocumentVisibility =
    input.visibility !== undefined
      ? validateVisibility(input.visibility)
      : "private";
  const changeSummary = validateChangeSummary(input.changeSummary);

  const normalizedDeck: DeckDocumentV1 = {
    ...parsedDeck,
    title,
    ...(subject ? { subject } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  };

  const bytes = encodeDeckPayload(normalizedDeck);

  if (ctx.entitlements.enforceQuotas) {
    const [workspace, docCount] = await Promise.all([
      store.getWorkspace(ctx.db, ctx.actor.workspaceId),
      store.countWorkspaceDocuments(ctx.db, ctx.actor.workspaceId),
    ]);
    assertDocumentCountWithinQuota(docCount, ctx.entitlements);
    if (workspace) {
      assertStorageWithinQuota(
        workspace.storage_used_bytes,
        bytes.length,
        ctx.entitlements,
      );
    }
  }

  const now = currentTimestamp(ctx);
  const id = crypto.randomUUID();
  const sha256 = await checksum(bytes);
  const r2Key = deckObjectKey(ctx.actor.workspaceId, id, 1);

  const putResult = await store.putImmutableBlob(ctx.bucket, r2Key, bytes, {
    contentType: "application/json; charset=utf-8",
    sha256,
    customMetadata: {
      documentId: id,
      workspaceId: ctx.actor.workspaceId,
      version: "1",
      kind: "deck",
      sha256,
    },
  });

  if (!putResult.written) {
    await store.deleteBlobs(ctx.bucket, [r2Key]).catch(() => undefined);
    throw new ApiError(409, "STORAGE_CONFLICT", "Object version key already exists.");
  }

  const docRow: store.DocumentRow = {
    id,
    workspace_id: ctx.actor.workspaceId,
    owner_id: ctx.actor.userId,
    kind: "deck",
    schema_version: DECK_SCHEMA_VERSION,
    title,
    filename,
    mime_type: "application/json",
    description: normalizedDeck.description ?? null,
    r2_key: r2Key,
    extracted_text_r2_key: null,
    html: null,
    size_bytes: bytes.length,
    content_sha256: sha256,
    version: 1,
    visibility,
    passcode_hash: null,
    expires_at: null,
    folder_id: folderId,
    subject,
    tags_json: JSON.stringify(tags),
    question_count: normalizedDeck.cards.length,
    created_at: now,
    updated_at: now,
  };

  const versionRow: store.DocumentVersionRow = {
    id: crypto.randomUUID(),
    document_id: id,
    version: 1,
    kind: "deck",
    r2_key: r2Key,
    size_bytes: bytes.length,
    content_sha256: sha256,
    created_by: ctx.actor.userId,
    change_summary: changeSummary ?? "Initial flashcard deck creation",
    created_at: now,
  };

  try {
    await store.insertDocumentWithVersion(ctx.db, {
      doc: docRow,
      version: versionRow,
      ftsTags: store.formatTagsForFts(tags),
      contentText: extractSearchableDeckText(normalizedDeck),
    });
  } catch (err) {
    await store.deleteBlobs(ctx.bucket, [r2Key]).catch(() => undefined);
    throw err;
  }

  const progress: Record<string, FlashcardProgressRecord> = {};
  for (const card of normalizedDeck.cards) {
    progress[card.id] = toProgressRecord(card.id, undefined, now);
  }

  return {
    document: toDocumentMetadata(docRow, ctx.contentBaseUrl, ctx.appBaseUrl),
    deck: normalizedDeck,
    progress,
    stats: computeDeckStats(normalizedDeck.cards, progress),
  };
}

export async function getDeck(
  ctx: CoreContext,
  documentIdInput: string,
): Promise<DeckDocumentResponse> {
  assertPermission(ctx.actor, "documents:read");
  const userId = requireUserId(ctx);
  const documentId = validateUuid(documentIdInput);
  const row = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
  );
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Flashcard deck not found.");
  }
  if (row.kind !== "deck") {
    throw new ApiError(400, "INVALID_DOCUMENT_KIND", "Document is not a flashcard deck.");
  }

  const [deck, reviewRows] = await Promise.all([
    loadDeckPayloadFromR2(ctx, row),
    store.listFlashcardReviewsForDocument(
      ctx.db,
      ctx.actor.workspaceId,
      userId,
      documentId,
    ),
  ]);

  const now = currentTimestamp(ctx);
  const byCardId = new Map(reviewRows.map((r) => [r.card_id, r]));
  const progress: Record<string, FlashcardProgressRecord> = {};
  for (const card of deck.cards) {
    progress[card.id] = toProgressRecord(card.id, byCardId.get(card.id), now);
  }

  return {
    document: toDocumentMetadata(row, ctx.contentBaseUrl, ctx.appBaseUrl),
    deck,
    progress,
    stats: computeDeckStats(deck.cards, progress),
  };
}

function applyDeckPatchOperations(
  current: DeckDocumentV1,
  operations: ReadonlyArray<DeckPatchOperation>,
): DeckDocumentV1 {
  const next: DeckDocumentV1 = {
    ...current,
    cards: current.cards.map((c) => ({ ...c })),
    tags: current.tags ? [...current.tags] : undefined,
  };

  for (const op of operations) {
    switch (op.op) {
      case "update_metadata":
        if (op.title !== undefined) next.title = op.title;
        if (op.description !== undefined) {
          next.description = op.description ?? undefined;
        }
        if (op.subject !== undefined) {
          next.subject = op.subject ?? undefined;
        }
        if (op.tags !== undefined) {
          next.tags = op.tags;
        }
        break;
      case "add_card": {
        if (next.cards.some((c) => c.id === op.card.id)) {
          throw new ApiError(
            409,
            "DUPLICATE_CARD_ID",
            `Card '${op.card.id}' already exists in this deck.`,
          );
        }
        const idx =
          op.index === undefined
            ? next.cards.length
            : Math.min(Math.max(0, op.index), next.cards.length);
        next.cards.splice(idx, 0, op.card);
        break;
      }
      case "update_card": {
        const idx = next.cards.findIndex((c) => c.id === op.cardId);
        if (idx === -1) {
          throw new ApiError(404, "CARD_NOT_FOUND", `Card '${op.cardId}' not found.`);
        }
        if (
          op.card.id !== op.cardId &&
          next.cards.some((c) => c.id === op.card.id)
        ) {
          throw new ApiError(
            409,
            "DUPLICATE_CARD_ID",
            `Card '${op.card.id}' already exists in this deck.`,
          );
        }
        next.cards[idx] = op.card;
        break;
      }
      case "remove_card": {
        const idx = next.cards.findIndex((c) => c.id === op.cardId);
        if (idx === -1) {
          throw new ApiError(404, "CARD_NOT_FOUND", `Card '${op.cardId}' not found.`);
        }
        if (next.cards.length <= 1) {
          throw new ApiError(
            400,
            "INVALID_DECK_SCHEMA",
            "A flashcard deck must contain at least 1 card.",
          );
        }
        next.cards.splice(idx, 1);
        break;
      }
      case "reorder_cards": {
        if (op.cardIds.length !== next.cards.length) {
          throw new ApiError(
            400,
            "INVALID_REORDER",
            "reorder_cards must include every card ID in the deck.",
          );
        }
        const map = new Map(next.cards.map((c) => [c.id, c]));
        const reordered: FlashcardItem[] = [];
        for (const id of op.cardIds) {
          const found = map.get(id);
          if (!found) {
            throw new ApiError(400, "INVALID_REORDER", `Unknown card ID '${id}'.`);
          }
          reordered.push(found);
          map.delete(id);
        }
        if (map.size > 0) {
          throw new ApiError(400, "INVALID_REORDER", "Duplicate card IDs in reorder_cards.");
        }
        next.cards = reordered;
        break;
      }
    }
  }

  return parseDeckDocumentV1(next);
}

export async function replaceDeck(
  ctx: CoreContext,
  input: {
    documentId: string;
    expectedVersion: number;
    deck: unknown;
    changeSummary?: unknown;
  },
): Promise<DeckDocumentResponse> {
  assertPermission(ctx.actor, "documents:write");
  const userId = requireUserId(ctx);
  const documentId = validateUuid(input.documentId);
  const expectedVersion = validatePositiveVersion(input.expectedVersion);
  const changeSummary = validateChangeSummary(input.changeSummary);

  const current = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
  );
  if (!current) {
    throw new ApiError(404, "NOT_FOUND", "Flashcard deck not found.");
  }
  if (current.kind !== "deck") {
    throw new ApiError(400, "INVALID_DOCUMENT_KIND", "Document is not a flashcard deck.");
  }
  if (current.version !== expectedVersion) {
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  const nextDeck = parseDeckDocumentV1(input.deck);
  const bytes = encodeDeckPayload(nextDeck);
  const nextVersion = current.version + 1;
  const sha256 = await checksum(bytes);
  const r2Key = deckObjectKey(ctx.actor.workspaceId, current.id, nextVersion);

  const putRes = await store.putImmutableBlob(ctx.bucket, r2Key, bytes, {
    contentType: "application/json; charset=utf-8",
    sha256,
    customMetadata: {
      documentId: current.id,
      workspaceId: ctx.actor.workspaceId,
      version: String(nextVersion),
      kind: "deck",
      sha256,
    },
  });

  if (!putRes.written) {
    await store.deleteBlobs(ctx.bucket, [r2Key]).catch(() => undefined);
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
      kind: "deck",
      r2Key,
      sizeBytes: bytes.length,
      contentSha256: sha256,
      versionId: crypto.randomUUID(),
      createdBy: ctx.actor.userId,
      changeSummary: changeSummary ?? `Updated flashcard deck to v${nextVersion}`,
      questionCount: nextDeck.cards.length,
      title: nextDeck.title,
      hasSubject: nextDeck.subject !== undefined,
      subject: nextDeck.subject ?? null,
      hasTags: nextDeck.tags !== undefined,
      tagsJson: JSON.stringify(nextDeck.tags ?? []),
      hasContentText: true,
      contentText: extractSearchableDeckText(nextDeck),
      now,
    });
  } catch (err) {
    await store.deleteBlobs(ctx.bucket, [r2Key]).catch(() => undefined);
    throw err;
  }

  if (!updated) {
    await store.deleteBlobs(ctx.bucket, [r2Key]).catch(() => undefined);
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  await store.deleteOrphanedFlashcardReviewsForDocument(
    ctx.db,
    ctx.actor.workspaceId,
    current.id,
    nextDeck.cards.map((c) => c.id),
  );

  const reviewRows = await store.listFlashcardReviewsForDocument(
    ctx.db,
    ctx.actor.workspaceId,
    userId,
    current.id,
  );
  const byCardId = new Map(reviewRows.map((r) => [r.card_id, r]));
  const progress: Record<string, FlashcardProgressRecord> = {};
  for (const card of nextDeck.cards) {
    progress[card.id] = toProgressRecord(card.id, byCardId.get(card.id), now);
  }

  return {
    document: toDocumentMetadata(updated, ctx.contentBaseUrl, ctx.appBaseUrl),
    deck: nextDeck,
    progress,
    stats: computeDeckStats(nextDeck.cards, progress),
  };
}

export async function patchDeck(
  ctx: CoreContext,
  input: {
    documentId: string;
    expectedVersion: number;
    operations: unknown;
    changeSummary?: unknown;
  },
): Promise<DeckDocumentResponse> {
  assertPermission(ctx.actor, "documents:write");
  const documentId = validateUuid(input.documentId);
  const expectedVersion = validatePositiveVersion(input.expectedVersion);

  const parsedPatch = DeckPatchRequestSchema.safeParse({
    operations: input.operations,
    changeSummary: input.changeSummary,
  });
  if (!parsedPatch.success) {
    const msg = parsedPatch.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new ApiError(400, "INVALID_DECK_PATCH", `Invalid deck patch: ${msg}`);
  }

  const current = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
  );
  if (!current) {
    throw new ApiError(404, "NOT_FOUND", "Flashcard deck not found.");
  }
  if (current.kind !== "deck") {
    throw new ApiError(400, "INVALID_DOCUMENT_KIND", "Document is not a flashcard deck.");
  }
  if (current.version !== expectedVersion) {
    throw new ApiError(
      412,
      "VERSION_CONFLICT",
      "Document changed. Fetch its current version before retrying.",
    );
  }

  const currentDeck = await loadDeckPayloadFromR2(ctx, current);
  const nextDeck = applyDeckPatchOperations(currentDeck, parsedPatch.data.operations);

  return replaceDeck(ctx, {
    documentId,
    expectedVersion,
    deck: nextDeck,
    changeSummary: parsedPatch.data.changeSummary,
  });
}

export async function reviewFlashcard(
  ctx: CoreContext,
  input: {
    documentId: string;
    cardId: string;
    rating: unknown;
    missReason?: unknown;
    missReasons?: unknown;
    userNote?: unknown;
  },
): Promise<ReviewFlashcardResponse> {
  assertPermission(ctx.actor, "documents:read");
  const userId = requireUserId(ctx);
  const documentId = validateUuid(input.documentId);
  const cardId = typeof input.cardId === "string" ? input.cardId.trim() : "";
  if (!cardId) {
    throw new ApiError(400, "INVALID_FIELD", "cardId is required.");
  }
  const rating = validateFlashcardRating(input.rating);
  const missReasons = validateFlashcardMissReasons(
    input.missReason,
    input.missReasons,
  );
  const userNote = validateFlashcardUserNote(input.userNote);

  const row = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
  );
  if (!row || row.kind !== "deck") {
    throw new ApiError(404, "NOT_FOUND", "Flashcard deck not found.");
  }

  const deck = await loadDeckPayloadFromR2(ctx, row);
  if (!deck.cards.some((c) => c.id === cardId)) {
    throw new ApiError(404, "CARD_NOT_FOUND", `Card '${cardId}' not found in deck.`);
  }

  const nowIso = currentTimestamp(ctx);
  const nowMs = Date.parse(nowIso);
  const existing = await store.getFlashcardReview(
    ctx.db,
    ctx.actor.workspaceId,
    userId,
    documentId,
    cardId,
  );

  const prevState: Sm2StateInput | null = existing
    ? {
        easeFactor: existing.ease_factor,
        intervalDays: existing.interval_days,
        repetitions: existing.repetitions,
        lapses: existing.lapses,
        state: existing.state,
      }
    : null;

  const next = computeNextSm2State(prevState, rating, nowMs);

  // Clear misconception flags when the student recalls the card cleanly (good/easy)
  // unless they explicitly provided tags/note on this review.
  const existingReasons = existing
    ? parseMissReasonsJson(existing.last_miss_reasons_json, existing.last_miss_reason)
    : [];
  const isMiss = rating === "again" || rating === "hard";
  const persistedReasons: FlashcardMissReason[] = isMiss
    ? missReasons.length > 0
      ? missReasons
      : existingReasons
    : missReasons;
  const persistedPrimaryReason: FlashcardMissReason | null =
    persistedReasons[0] ?? null;
  const persistedReasonsJson: string | null =
    persistedReasons.length > 0 ? JSON.stringify(persistedReasons) : null;
  const persistedUserNote: string | null = isMiss
    ? (userNote ?? existing?.last_user_note ?? null)
    : userNote;

  const reviewRow: store.FlashcardReviewRow = {
    workspace_id: ctx.actor.workspaceId,
    user_id: userId,
    document_id: documentId,
    card_id: cardId,
    ease_factor: next.easeFactor,
    interval_days: next.intervalDays,
    repetitions: next.repetitions,
    lapses: next.lapses,
    state: next.state,
    last_rating: rating,
    last_miss_reason: persistedPrimaryReason,
    last_miss_reasons_json: persistedReasonsJson,
    last_user_note: persistedUserNote,
    last_reviewed_at: nowIso,
    due_at: next.dueAt,
    updated_at: nowIso,
  };

  const logRow: store.FlashcardReviewLogRow = {
    id: crypto.randomUUID(),
    workspace_id: ctx.actor.workspaceId,
    user_id: userId,
    document_id: documentId,
    card_id: cardId,
    rating,
    miss_reason: missReasons[0] ?? null,
    miss_reasons_json:
      missReasons.length > 0 ? JSON.stringify(missReasons) : null,
    user_note: userNote,
    interval_days: next.intervalDays,
    ease_factor: next.easeFactor,
    reviewed_at: nowIso,
  };

  await store.upsertFlashcardReviewWithLog(ctx.db, reviewRow, logRow);

  const allReviews = await store.listFlashcardReviewsForDocument(
    ctx.db,
    ctx.actor.workspaceId,
    userId,
    documentId,
  );
  const byCard = new Map(allReviews.map((r) => [r.card_id, r]));
  const progressMap: Record<string, FlashcardProgressRecord> = {};
  for (const card of deck.cards) {
    progressMap[card.id] = toProgressRecord(card.id, byCard.get(card.id), nowIso);
  }

  const cardProgress = progressMap[cardId];
  return {
    documentId,
    cardId,
    rating,
    progress: cardProgress,
    nextIntervals: previewNextIntervals(next, nowMs),
    stats: computeDeckStats(deck.cards, progressMap),
  };
}

export async function resetDeckProgress(
  ctx: CoreContext,
  documentIdInput: string,
): Promise<DeckDocumentResponse> {
  assertPermission(ctx.actor, "documents:read");
  const userId = requireUserId(ctx);
  const documentId = validateUuid(documentIdInput);
  const row = await store.getDocumentMetadata(
    ctx.db,
    ctx.actor.workspaceId,
    documentId,
  );
  if (!row || row.kind !== "deck") {
    throw new ApiError(404, "NOT_FOUND", "Flashcard deck not found.");
  }
  await store.resetFlashcardReviewsForDocument(
    ctx.db,
    ctx.actor.workspaceId,
    userId,
    documentId,
  );
  return getDeck(ctx, documentId);
}

export interface GetDueCardsInput {
  documentId?: string;
  subject?: string;
  topic?: string;
  folderId?: string;
  includeNew?: boolean;
  limit?: number;
  summaryOnly?: boolean;
  cram?: boolean;
}

const DUE_DECK_FETCH_CONCURRENCY = 8;

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = nextIdx;
        nextIdx += 1;
        if (idx >= items.length) break;
        results[idx] = await fn(items[idx], idx);
      }
    }),
  );
  return results;
}

function summarizeDeckFromDbRows(
  row: store.DocumentMetadataRow,
  deckReviews: readonly store.FlashcardReviewRow[],
  nowIso: string,
  includeNew: boolean,
): {
  totalCards: number;
  dueNow: number;
  dueForQuery: number;
  newCount: number;
  masteredCount: number;
  canSkipR2: boolean;
} {
  if (row.question_count === null || row.question_count === undefined) {
    return {
      totalCards: 0,
      dueNow: 0,
      dueForQuery: 0,
      newCount: 0,
      masteredCount: 0,
      canSkipR2: false,
    };
  }
  const totalCards = Math.max(0, row.question_count);
  let nonNewReviewed = 0;
  let dueReviewed = 0;
  let masteredCount = 0;

  for (const r of deckReviews) {
    if (r.state === "new") continue;
    nonNewReviewed += 1;
    if (r.due_at <= nowIso) {
      dueReviewed += 1;
    }
    if (r.state === "review" && r.interval_days >= 21) {
      masteredCount += 1;
    }
  }

  const newCount = Math.max(0, totalCards - nonNewReviewed);
  const dueNow = Math.min(totalCards, dueReviewed + newCount);
  const dueForQuery = Math.min(
    totalCards,
    dueReviewed + (includeNew ? newCount : 0),
  );
  return {
    totalCards,
    dueNow,
    dueForQuery,
    newCount,
    masteredCount,
    canSkipR2: dueForQuery === 0,
  };
}

export async function getDueCards(
  ctx: CoreContext,
  input: GetDueCardsInput = {},
): Promise<DueFlashcardsResponse> {
  assertPermission(ctx.actor, "documents:read");
  const userId = requireUserId(ctx);
  const includeNew = input.includeNew !== false;
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
  const topicFilter = input.topic?.trim().toLowerCase() || undefined;
  const subjectFilter = input.subject?.trim().toLowerCase() || undefined;
  const summaryOnly = Boolean(input.summaryOnly);
  const cram = Boolean(input.cram);

  let deckRows: store.DocumentMetadataRow[] = [];
  if (input.documentId) {
    const docId = validateUuid(input.documentId);
    const row = await store.getDocumentMetadata(
      ctx.db,
      ctx.actor.workspaceId,
      docId,
    );
    if (!row || row.kind !== "deck") {
      throw new ApiError(404, "NOT_FOUND", "Flashcard deck not found.");
    }
    deckRows = [row];
  } else {
    const folderId = input.folderId
      ? validateUuid(input.folderId, "INVALID_FOLDER_ID", "folder ID")
      : undefined;
    deckRows = await store.listDocuments(ctx.db, {
      workspaceId: ctx.actor.workspaceId,
      kind: "deck",
      folderId,
      includeSubfolders: Boolean(folderId),
      limit: 100,
    });
  }

  if (subjectFilter) {
    deckRows = deckRows.filter(
      (r) => (r.subject ?? "").trim().toLowerCase() === subjectFilter,
    );
  }

  if (deckRows.length === 0) {
    return {
      totalDue: 0,
      totalNew: 0,
      returned: 0,
      cards: [],
      decks: [],
    };
  }

  const nowIso = currentTimestamp(ctx);
  const nowMs = Date.parse(nowIso);

  const reviewRows = await store.listFlashcardReviewsForWorkspace(
    ctx.db,
    ctx.actor.workspaceId,
    userId,
    deckRows.map((r) => r.id),
  );
  const reviewMap = new Map<string, store.FlashcardReviewRow>();
  const reviewsByDocId = new Map<string, store.FlashcardReviewRow[]>();
  for (const r of reviewRows) {
    reviewMap.set(`${r.document_id}:${r.card_id}`, r);
    const list = reviewsByDocId.get(r.document_id);
    if (list) {
      list.push(r);
    } else {
      reviewsByDocId.set(r.document_id, [r]);
    }
  }

  // Fast SQL-only path: computes workspace/subject due totals & per-deck counts
  // directly from D1 metadata + flashcard_reviews with ZERO R2 reads.
  if (summaryOnly && !topicFilter && !cram) {
    let totalDue = 0;
    let totalNew = 0;
    const decks: DueFlashcardsResponse["decks"] = [];
    let missingCounts = false;

    for (const row of deckRows) {
      if (row.question_count === null || row.question_count === undefined) {
        missingCounts = true;
        break;
      }
      const s = summarizeDeckFromDbRows(
        row,
        reviewsByDocId.get(row.id) ?? [],
        nowIso,
        includeNew,
      );
      totalDue += s.dueForQuery;
      totalNew += s.newCount;
      decks.push({
        documentId: row.id,
        title: row.title,
        subject: row.subject,
        folderId: row.folder_id,
        totalCards: s.totalCards,
        dueNow: s.dueNow,
        newCount: s.newCount,
        masteredCount: s.masteredCount,
      });
    }

    if (!missingCounts) {
      return {
        totalDue,
        totalNew,
        returned: 0,
        cards: [],
        decks,
      };
    }
  }

  const dueItems: Array<{ priority: number; sortKey: string; item: DueFlashcardItem }> = [];
  const deckSummaries: Array<DueFlashcardsResponse["decks"][number] | null> =
    new Array(deckRows.length).fill(null);
  let totalDue = 0;
  let totalNew = 0;

  const rowsToFetchFromR2: Array<{ index: number; row: store.DocumentMetadataRow }> =
    [];

  for (let i = 0; i < deckRows.length; i += 1) {
    const row = deckRows[i];
    if (!topicFilter && !cram) {
      const dbSummary = summarizeDeckFromDbRows(
        row,
        reviewsByDocId.get(row.id) ?? [],
        nowIso,
        includeNew,
      );
      if (dbSummary.canSkipR2) {
        totalNew += dbSummary.newCount;
        deckSummaries[i] = {
          documentId: row.id,
          title: row.title,
          subject: row.subject,
          folderId: row.folder_id,
          totalCards: dbSummary.totalCards,
          dueNow: dbSummary.dueNow,
          newCount: dbSummary.newCount,
          masteredCount: dbSummary.masteredCount,
        };
        continue;
      }
    }
    rowsToFetchFromR2.push({ index: i, row });
  }

  const loadedDecks = await mapWithConcurrency(
    rowsToFetchFromR2,
    DUE_DECK_FETCH_CONCURRENCY,
    async (entry) => {
      try {
        const deck = await loadDeckPayloadFromR2(ctx, entry.row);
        return { ...entry, deck };
      } catch {
        return { ...entry, deck: null as DeckDocumentV1 | null };
      }
    },
  );

  for (const { index, row, deck } of loadedDecks) {
    if (!deck) continue;

    const progressMap: Record<string, FlashcardProgressRecord> = {};
    for (const card of deck.cards) {
      const reviewRow = reviewMap.get(`${row.id}:${card.id}`);
      const progress = toProgressRecord(card.id, reviewRow, nowIso);
      progressMap[card.id] = progress;

      if (topicFilter && (card.topic ?? "").trim().toLowerCase() !== topicFilter) {
        continue;
      }

      const isNew = progress.state === "new";
      if (isNew) totalNew += 1;
      const shouldInclude = cram
        ? includeNew || !isNew
        : progress.isDue && (includeNew || !isNew);
      if (shouldInclude) {
        totalDue += 1;
        // In cram mode, prioritize 'again' and 'hard' cards first regardless of SRS interval.
        // In normal SRS mode: 0 = relearning/learning due, 1 = review due, 2 = new.
        const priority = cram
          ? reviewRow?.last_rating === "again"
            ? 0
            : reviewRow?.last_rating === "hard"
              ? 1
              : progress.state === "learning" ||
                  progress.state === "relearning" ||
                  progress.lapses > 0
                ? 2
                : isNew
                  ? 3
                  : reviewRow?.last_rating === "good"
                    ? 4
                    : 5
          : isNew
            ? 2
            : progress.state === "learning" || progress.state === "relearning"
              ? 0
              : 1;
        const sortKey = cram
          ? `${String(9999 - Math.min(progress.lapses, 9999)).padStart(4, "0")}:${progress.dueAt}`
          : progress.dueAt;
        const prevSm2: Sm2StateInput | null = reviewRow
          ? {
              easeFactor: reviewRow.ease_factor,
              intervalDays: reviewRow.interval_days,
              repetitions: reviewRow.repetitions,
              lapses: reviewRow.lapses,
              state: reviewRow.state,
            }
          : null;
        dueItems.push({
          priority,
          sortKey,
          item: {
            documentId: row.id,
            deckTitle: row.title,
            subject: row.subject,
            folderId: row.folder_id,
            card,
            progress,
            nextIntervals: previewNextIntervals(prevSm2, nowMs),
          },
        });
      }
    }

    const stats = computeDeckStats(deck.cards, progressMap);
    deckSummaries[index] = {
      documentId: row.id,
      title: row.title,
      subject: row.subject,
      folderId: row.folder_id,
      totalCards: stats.totalCards,
      dueNow: stats.dueNow,
      newCount: stats.newCount,
      masteredCount: stats.masteredCount,
    };
  }

  dueItems.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.sortKey.localeCompare(b.sortKey);
  });

  const sliced = summaryOnly
    ? []
    : dueItems.slice(0, limit).map((x) => x.item);

  return {
    totalDue,
    totalNew,
    returned: sliced.length,
    cards: sliced,
    decks: deckSummaries.filter(
      (d): d is DueFlashcardsResponse["decks"][number] => d !== null,
    ),
  };
}

export async function getStrugglingFlashcards(
  ctx: CoreContext,
  input: {
    subject?: string;
    topic?: string;
    documentId?: string;
    limit?: number;
  } = {},
): Promise<StrugglingFlashcardItem[]> {
  assertPermission(ctx.actor, "documents:read");
  if (!ctx.actor.userId) return [];
  const userId = ctx.actor.userId;
  const limit = Math.min(Math.max(input.limit ?? 25, 1), 100);
  const subjectFilter = input.subject?.trim().toLowerCase() || undefined;
  const topicFilter = input.topic?.trim().toLowerCase() || undefined;

  let deckRows: store.DocumentMetadataRow[] = [];
  if (input.documentId) {
    const row = await store.getDocumentMetadata(
      ctx.db,
      ctx.actor.workspaceId,
      input.documentId,
    );
    if (row && row.kind === "deck") deckRows = [row];
  } else {
    deckRows = await store.listDocuments(ctx.db, {
      workspaceId: ctx.actor.workspaceId,
      kind: "deck",
      limit: 100,
    });
  }

  if (subjectFilter) {
    deckRows = deckRows.filter(
      (r) => (r.subject ?? "").trim().toLowerCase() === subjectFilter,
    );
  }
  if (deckRows.length === 0) return [];

  const reviewRows = await store.listFlashcardReviewsForWorkspace(
    ctx.db,
    ctx.actor.workspaceId,
    userId,
    deckRows.map((r) => r.id),
  );
  const strugglingReviews = reviewRows.filter((r) => {
    const reasons = parseMissReasonsJson(
      r.last_miss_reasons_json,
      r.last_miss_reason,
    );
    return isStrugglingCard(r.lapses, reasons, r.last_user_note ?? null);
  });
  if (strugglingReviews.length === 0) return [];

  const deckById = new Map(deckRows.map((r) => [r.id, r]));
  const loadedDecks = new Map<string, DeckDocumentV1>();
  const neededDocIds = Array.from(new Set(strugglingReviews.map((r) => r.document_id)));
  await Promise.all(
    neededDocIds.map(async (docId) => {
      const row = deckById.get(docId);
      if (!row) return;
      try {
        loadedDecks.set(docId, await loadDeckPayloadFromR2(ctx, row));
      } catch {
        // Skip unreadable decks
      }
    }),
  );

  const items: StrugglingFlashcardItem[] = [];
  for (const r of strugglingReviews) {
    const docRow = deckById.get(r.document_id);
    const deck = loadedDecks.get(r.document_id);
    if (!docRow || !deck) continue;
    const card = deck.cards.find((c) => c.id === r.card_id);
    if (!card) continue;
    if (topicFilter && (card.topic ?? "").trim().toLowerCase() !== topicFilter) {
      continue;
    }
    const reasons = parseMissReasonsJson(
      r.last_miss_reasons_json,
      r.last_miss_reason,
    );
    items.push({
      documentId: docRow.id,
      deckTitle: docRow.title,
      subject: docRow.subject,
      cardId: card.id,
      topic: card.topic ?? null,
      front: card.front,
      back: card.back,
      hint: card.hint ?? null,
      lapses: r.lapses,
      lastRating: r.last_rating,
      lastMissReason: reasons[0] ?? null,
      lastMissReasons: reasons,
      lastUserNote: r.last_user_note ?? null,
      lastReviewedAt: r.last_reviewed_at,
    });
  }

  items.sort((a, b) => {
    const aHasConceptFlag =
      a.lastMissReason === "misunderstood" || a.lastMissReason === "mixed_up"
        ? 1
        : 0;
    const bHasConceptFlag =
      b.lastMissReason === "misunderstood" || b.lastMissReason === "mixed_up"
        ? 1
        : 0;
    if (aHasConceptFlag !== bHasConceptFlag) return bHasConceptFlag - aHasConceptFlag;
    if (a.lapses !== b.lapses) return b.lapses - a.lapses;
    return (b.lastReviewedAt ?? "").localeCompare(a.lastReviewedAt ?? "");
  });

  return items.slice(0, limit);
}
