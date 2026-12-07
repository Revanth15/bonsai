-- Track optional flashcard miss reasons and misconception notes on reviews and review logs.
ALTER TABLE flashcard_reviews
  ADD COLUMN last_miss_reason TEXT CHECK(last_miss_reason IS NULL OR last_miss_reason IN ('forgot', 'mixed_up', 'wrong_steps', 'misunderstood'));

ALTER TABLE flashcard_reviews
  ADD COLUMN last_user_note TEXT;

ALTER TABLE flashcard_review_logs
  ADD COLUMN miss_reason TEXT CHECK(miss_reason IS NULL OR miss_reason IN ('forgot', 'mixed_up', 'wrong_steps', 'misunderstood'));

ALTER TABLE flashcard_review_logs
  ADD COLUMN user_note TEXT;
