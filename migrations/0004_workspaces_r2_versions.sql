PRAGMA defer_foreign_keys = ON;

CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('personal', 'organization')),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  slug TEXT UNIQUE,
  plan_tier TEXT NOT NULL DEFAULT 'free' CHECK(plan_tier IN ('free', 'demon', 'centre')),
  storage_used_bytes INTEGER NOT NULL DEFAULT 0 CHECK(storage_used_bytes >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

INSERT OR IGNORE INTO workspaces (
  id,
  type,
  name,
  slug,
  plan_tier,
  storage_used_bytes,
  created_at,
  updated_at
) VALUES (
  'ws_default',
  'personal',
  'Personal Library',
  'default',
  'free',
  0,
  '2026-01-01T00:00:00.000Z',
  '2026-01-01T00:00:00.000Z'
);

CREATE TABLE folders (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX folders_workspace ON folders(workspace_id, parent_id, name);

CREATE TABLE documents_new (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_id TEXT,
  kind TEXT NOT NULL DEFAULT 'html' CHECK(kind IN ('html', 'quiz')),
  schema_version INTEGER,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
  filename TEXT NOT NULL CHECK(length(filename) BETWEEN 1 AND 200),
  r2_key TEXT,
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
  r2_key,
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
  'ws_default',
  NULL,
  'html',
  NULL,
  title,
  filename,
  NULL,
  html,
  size_bytes,
  content_sha256,
  version,
  'private',
  NULL,
  NULL,
  NULL,
  NULL,
  '[]',
  NULL,
  created_at,
  updated_at
FROM documents;

CREATE TABLE document_states_new (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents_new(id) ON DELETE CASCADE,
  owner_id TEXT,
  token_hash TEXT UNIQUE,
  data TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(token_hash IS NOT NULL OR owner_id IS NOT NULL)
) STRICT;

INSERT INTO document_states_new (
  id,
  document_id,
  owner_id,
  token_hash,
  data,
  size_bytes,
  version,
  created_at,
  updated_at
)
SELECT
  id,
  document_id,
  owner_id,
  token_hash,
  data,
  size_bytes,
  version,
  created_at,
  updated_at
FROM document_states;

DROP TABLE document_states;
DROP TABLE documents;
ALTER TABLE documents_new RENAME TO documents;
ALTER TABLE document_states_new RENAME TO document_states;

CREATE INDEX document_states_doc ON document_states(document_id, updated_at DESC);
CREATE UNIQUE INDEX document_states_owner ON document_states(document_id, owner_id) WHERE owner_id IS NOT NULL;

CREATE INDEX documents_workspace_list ON documents(workspace_id, created_at DESC, id DESC);
CREATE INDEX documents_workspace_folder ON documents(workspace_id, folder_id, created_at DESC, id DESC);
CREATE INDEX documents_workspace_kind ON documents(workspace_id, kind, created_at DESC, id DESC);

UPDATE workspaces
SET storage_used_bytes = COALESCE(
  (SELECT SUM(size_bytes) FROM documents WHERE workspace_id = 'ws_default'),
  0
)
WHERE id = 'ws_default';

CREATE TABLE document_versions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version > 0),
  kind TEXT NOT NULL CHECK(kind IN ('html', 'quiz')),
  r2_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0),
  content_sha256 TEXT NOT NULL,
  created_by TEXT,
  change_summary TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(document_id, version)
) STRICT;
CREATE INDEX document_versions_doc ON document_versions(document_id, version DESC);

CREATE VIRTUAL TABLE documents_fts USING fts5(
  document_id UNINDEXED,
  workspace_id UNINDEXED,
  title,
  subject,
  tags,
  filename,
  tokenize = 'unicode61'
);

INSERT INTO documents_fts (document_id, workspace_id, title, subject, tags, filename)
SELECT id, workspace_id, title, COALESCE(subject, ''), '', filename
FROM documents;
