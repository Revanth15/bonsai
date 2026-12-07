-- Confidence tags ("sure" | "unsure" | "guessed") and handwritten work photo attachments
-- on quiz attempts and attempt items.

ALTER TABLE quiz_attempts
  ADD COLUMN confidence_json TEXT NOT NULL DEFAULT '{}';

ALTER TABLE quiz_attempts
  ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '{}';

ALTER TABLE quiz_attempt_items
  ADD COLUMN confidence TEXT DEFAULT NULL
    CHECK (confidence IS NULL OR confidence IN ('sure', 'unsure', 'guessed'));

ALTER TABLE quiz_attempt_items
  ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]';
