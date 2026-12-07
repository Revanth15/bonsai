import type {
  FlashcardMissReason,
  FlashcardRating,
  FlashcardReviewState,
} from "../../contracts/src/index";
import type { D1Queryable } from "./session";

export interface FlashcardReviewRow {
  workspace_id: string;
  user_id: string;
  document_id: string;
  card_id: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  state: FlashcardReviewState;
  last_rating: FlashcardRating | null;
  last_miss_reason: FlashcardMissReason | null;
  last_miss_reasons_json: string | null;
  last_user_note: string | null;
  last_reviewed_at: string | null;
  due_at: string;
  updated_at: string;
}

export interface FlashcardReviewLogRow {
  id: string;
  workspace_id: string;
  user_id: string;
  document_id: string;
  card_id: string;
  rating: FlashcardRating;
  miss_reason: FlashcardMissReason | null;
  miss_reasons_json: string | null;
  user_note: string | null;
  interval_days: number;
  ease_factor: number;
  reviewed_at: string;
}

const reviewColumns =
  "workspace_id,user_id,document_id,card_id,ease_factor,interval_days,repetitions,lapses,state,last_rating,last_miss_reason,last_miss_reasons_json,last_user_note,last_reviewed_at,due_at,updated_at";

export async function listFlashcardReviewsForDocument(
  db: D1Queryable,
  workspaceId: string,
  userId: string,
  documentId: string,
): Promise<FlashcardReviewRow[]> {
  const result = await db
    .prepare(
      `SELECT ${reviewColumns}
       FROM flashcard_reviews
       WHERE workspace_id = ? AND user_id = ? AND document_id = ?`,
    )
    .bind(workspaceId, userId, documentId)
    .all<FlashcardReviewRow>();
  return result.results ?? [];
}

export async function getFlashcardReview(
  db: D1Queryable,
  workspaceId: string,
  userId: string,
  documentId: string,
  cardId: string,
): Promise<FlashcardReviewRow | null> {
  return db
    .prepare(
      `SELECT ${reviewColumns}
       FROM flashcard_reviews
       WHERE workspace_id = ? AND user_id = ? AND document_id = ? AND card_id = ?`,
    )
    .bind(workspaceId, userId, documentId, cardId)
    .first<FlashcardReviewRow>();
}

export async function listFlashcardReviewsForWorkspace(
  db: D1Queryable,
  workspaceId: string,
  userId: string,
  documentIds?: string[],
): Promise<FlashcardReviewRow[]> {
  if (documentIds && documentIds.length === 0) return [];
  if (documentIds && documentIds.length > 0) {
    const placeholders = documentIds.map(() => "?").join(",");
    const result = await db
      .prepare(
        `SELECT ${reviewColumns}
         FROM flashcard_reviews
         WHERE workspace_id = ? AND user_id = ? AND document_id IN (${placeholders})`,
      )
      .bind(workspaceId, userId, ...documentIds)
      .all<FlashcardReviewRow>();
    return result.results ?? [];
  }
  const result = await db
    .prepare(
      `SELECT ${reviewColumns}
       FROM flashcard_reviews
       WHERE workspace_id = ? AND user_id = ?`,
    )
    .bind(workspaceId, userId)
    .all<FlashcardReviewRow>();
  return result.results ?? [];
}

export async function upsertFlashcardReviewWithLog(
  db: D1Queryable,
  review: FlashcardReviewRow,
  log: FlashcardReviewLogRow,
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO flashcard_reviews (
          ${reviewColumns}
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(workspace_id, user_id, document_id, card_id)
        DO UPDATE SET
          ease_factor = excluded.ease_factor,
          interval_days = excluded.interval_days,
          repetitions = excluded.repetitions,
          lapses = excluded.lapses,
          state = excluded.state,
          last_rating = excluded.last_rating,
          last_miss_reason = excluded.last_miss_reason,
          last_miss_reasons_json = excluded.last_miss_reasons_json,
          last_user_note = excluded.last_user_note,
          last_reviewed_at = excluded.last_reviewed_at,
          due_at = excluded.due_at,
          updated_at = excluded.updated_at`,
      )
      .bind(
        review.workspace_id,
        review.user_id,
        review.document_id,
        review.card_id,
        review.ease_factor,
        review.interval_days,
        review.repetitions,
        review.lapses,
        review.state,
        review.last_rating,
        review.last_miss_reason,
        review.last_miss_reasons_json,
        review.last_user_note,
        review.last_reviewed_at,
        review.due_at,
        review.updated_at,
      ),
    db
      .prepare(
        `INSERT INTO flashcard_review_logs (
          id,workspace_id,user_id,document_id,card_id,rating,miss_reason,miss_reasons_json,user_note,interval_days,ease_factor,reviewed_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        log.id,
        log.workspace_id,
        log.user_id,
        log.document_id,
        log.card_id,
        log.rating,
        log.miss_reason,
        log.miss_reasons_json,
        log.user_note,
        log.interval_days,
        log.ease_factor,
        log.reviewed_at,
      ),
  ]);
}

export async function resetFlashcardReviewsForDocument(
  db: D1Queryable,
  workspaceId: string,
  userId: string,
  documentId: string,
): Promise<void> {
  await db
    .prepare(
      `DELETE FROM flashcard_reviews
       WHERE workspace_id = ? AND user_id = ? AND document_id = ?`,
    )
    .bind(workspaceId, userId, documentId)
    .run();
}

/**
 * Removes review rows for cards that no longer exist in a deck after edit/patch
 * so SQL-only due summaries (`question_count` vs `flashcard_reviews`) stay exact.
 */
export async function deleteOrphanedFlashcardReviewsForDocument(
  db: D1Queryable,
  workspaceId: string,
  documentId: string,
  validCardIds: readonly string[],
): Promise<void> {
  if (validCardIds.length === 0) {
    await db
      .prepare(
        `DELETE FROM flashcard_reviews WHERE workspace_id = ? AND document_id = ?`,
      )
      .bind(workspaceId, documentId)
      .run();
    return;
  }
  // D1 supports up to 100 bound parameters per statement; for large decks (>95 cards),
  // read distinct reviewed card_ids and delete only the missing ones.
  if (validCardIds.length <= 95) {
    const placeholders = validCardIds.map(() => "?").join(",");
    await db
      .prepare(
        `DELETE FROM flashcard_reviews
         WHERE workspace_id = ? AND document_id = ? AND card_id NOT IN (${placeholders})`,
      )
      .bind(workspaceId, documentId, ...validCardIds)
      .run();
    return;
  }
  const validSet = new Set(validCardIds);
  const existing = await db
    .prepare(
      `SELECT DISTINCT card_id FROM flashcard_reviews WHERE workspace_id = ? AND document_id = ?`,
    )
    .bind(workspaceId, documentId)
    .all<{ card_id: string }>();
  const orphaned = (existing.results ?? [])
    .map((r) => r.card_id)
    .filter((id) => !validSet.has(id));
  if (orphaned.length === 0) return;
  for (let i = 0; i < orphaned.length; i += 95) {
    const chunk = orphaned.slice(i, i + 95);
    const placeholders = chunk.map(() => "?").join(",");
    await db
      .prepare(
        `DELETE FROM flashcard_reviews
         WHERE workspace_id = ? AND document_id = ? AND card_id IN (${placeholders})`,
      )
      .bind(workspaceId, documentId, ...chunk)
      .run();
  }
}
