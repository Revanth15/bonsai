-- Digital Drive: arbitrary study files (PDF, DOCX, Markdown, images, etc.) in R2,
-- MIME metadata, optional descriptions, extracted text R2 pointers, and FTS5 indexing.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE documents_new (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_id TEXT,
  kind TEXT NOT NULL DEFAULT 'html' CHECK(kind IN ('html', 'quiz', 'file')),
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
  CASE WHEN kind = 'quiz' THEN 'application/json' ELSE 'text/html' END,
  NULL,
  r2_key,
  NULL,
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
  kind TEXT NOT NULL CHECK(kind IN ('html', 'quiz', 'file')),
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

DROP TABLE documents_fts;
CREATE VIRTUAL TABLE documents_fts USING fts5(
  document_id UNINDEXED,
  workspace_id UNINDEXED,
  title,
  subject,
  tags,
  filename,
  description,
  tokenize = 'unicode61'
);

INSERT INTO documents_fts (document_id, workspace_id, title, subject, tags, filename, description)
SELECT id, workspace_id, title, COALESCE(subject, ''), COALESCE(tags_json, ''), filename, COALESCE(description, '')
FROM documents;
