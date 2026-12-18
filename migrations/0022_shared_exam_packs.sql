-- Shared Exam Packs:
-- Allow students & teachers to share an Exam Pack (/e/:id) as an unlisted link
-- containing the exam date, total marks, rubric notes, syllabus checklist, and
-- explicitly selected quizzes, flashcard decks, and study files from that Space.

ALTER TABLE space_exams
  ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private', 'unlisted'));

ALTER TABLE space_exams
  ADD COLUMN clone_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE space_exams
  ADD COLUMN shared_document_ids_json TEXT;

CREATE INDEX idx_space_exams_visibility
  ON space_exams(visibility, id);
