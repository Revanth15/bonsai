-- Support multiple misconception tags per flashcard review.
ALTER TABLE flashcard_reviews
  ADD COLUMN last_miss_reasons_json TEXT;

ALTER TABLE flashcard_review_logs
  ADD COLUMN miss_reasons_json TEXT;
