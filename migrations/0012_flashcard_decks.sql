-- Native Flashcards / Quick Recall Decks:
-- 1. Extend documents.kind and document_versions.kind to include 'deck'.
-- 2. Add per-user SM-2 spaced repetition state (flashcard_reviews) and review logs.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE documents_new (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_id TEXT,
  kind TEXT NOT NULL DEFAULT 'html' CHECK(kind IN ('html', 'quiz', 'file', 'deck')),
  schema_version INTEGER,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
  filename TEXT NOT NULL CHECK(length(filename) BETWEEN 1 AND 200),
  mime_type TEXT,
  description TEXT,
  r2_key TEXT,
  extracted_text_r2_key TEXT,
  html TEXT,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0),
  content_sha256 TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private', 'unlisted', 'workspace', 'assigned')),
  passcode_hash TEXT,
  expires_at TEXT,
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  subject TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  question_count INTEGER CHECK(question_count IS NULL OR question_count >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

INSERT INTO documents_new (
  id,
  workspace_id,
  owner_id,
  kind,
  schema_version,
  title,
  filename,
  mime_type,
  description,
  r2_key,
  extracted_text_r2_key,
  html,
  size_bytes,
  content_sha256,
  version,
  visibility,
  passcode_hash,
  expires_at,
  folder_id,
  subject,
  tags_json,
  question_count,
  created_at,
  updated_at
)
SELECT
  id,
  workspace_id,
  owner_id,
  kind,
  schema_version,
  title,
  filename,
  mime_type,
  description,
  r2_key,
  extracted_text_r2_key,
  html,
  size_bytes,
  content_sha256,
  version,
  visibility,
  passcode_hash,
  expires_at,
  folder_id,
  subject,
  tags_json,
  question_count,
  created_at,
  updated_at
FROM documents;

CREATE TABLE document_versions_new (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents_new(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version > 0),
  kind TEXT NOT NULL CHECK(kind IN ('html', 'quiz', 'file', 'deck')),
  r2_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0),
  content_sha256 TEXT NOT NULL,
  created_by TEXT,
  change_summary TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(document_id, version)
) STRICT;

INSERT INTO document_versions_new (
  id,
  document_id,
  version,
  kind,
  r2_key,
  size_bytes,
  content_sha256,
  created_by,
  change_summary,
  created_at
)
SELECT
  id,
  document_id,
  version,
  kind,
  r2_key,
  size_bytes,
  content_sha256,
  created_by,
  change_summary,
  created_at
FROM document_versions;

DROP TABLE document_versions;
DROP TABLE documents;
ALTER TABLE documents_new RENAME TO documents;
ALTER TABLE document_versions_new RENAME TO document_versions;

CREATE INDEX documents_workspace_list ON documents(workspace_id, created_at DESC, id DESC);
CREATE INDEX documents_workspace_folder ON documents(workspace_id, folder_id, created_at DESC, id DESC);
CREATE INDEX documents_workspace_kind ON documents(workspace_id, kind, created_at DESC, id DESC);
CREATE INDEX document_versions_doc ON document_versions(document_id, version DESC);

CREATE TABLE flashcard_reviews (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL,
  ease_factor REAL NOT NULL DEFAULT 2.5,
  interval_days REAL NOT NULL DEFAULT 0,
  repetitions INTEGER NOT NULL DEFAULT 0 CHECK(repetitions >= 0),
  lapses INTEGER NOT NULL DEFAULT 0 CHECK(lapses >= 0),
  state TEXT NOT NULL DEFAULT 'new' CHECK(state IN ('new', 'learning', 'review', 'relearning')),
  last_rating TEXT CHECK(last_rating IS NULL OR last_rating IN ('again', 'hard', 'good', 'easy')),
  last_reviewed_at TEXT,
  due_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, user_id, document_id, card_id)
) STRICT;

CREATE INDEX flashcard_reviews_user_due
  ON flashcard_reviews(workspace_id, user_id, due_at ASC);
CREATE INDEX flashcard_reviews_user_doc_due
  ON flashcard_reviews(workspace_id, user_id, document_id, due_at ASC);

CREATE TABLE flashcard_review_logs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL,
  rating TEXT NOT NULL CHECK(rating IN ('again', 'hard', 'good', 'easy')),
  interval_days REAL NOT NULL,
  ease_factor REAL NOT NULL,
  reviewed_at TEXT NOT NULL
) STRICT;

CREATE INDEX flashcard_review_logs_user_time
  ON flashcard_review_logs(workspace_id, user_id, reviewed_at DESC);
