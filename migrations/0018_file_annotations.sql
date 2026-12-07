-- Active Reading annotations on Study Drive files:
-- Lightweight page bookmarks, highlighted excerpts, and margin notes scoped per workspace,
-- document, and user, readable by students in the file previewer and by AI tutors via MCP.

CREATE TABLE file_annotations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('bookmark', 'highlight', 'note')),
  page_number INTEGER CHECK(page_number IS NULL OR (page_number >= 1 AND page_number <= 10000)),
  label TEXT,
  quote TEXT,
  note TEXT,
  color TEXT NOT NULL DEFAULT 'amber' CHECK(color IN ('amber', 'green', 'blue', 'pink', 'purple')),
  char_start INTEGER CHECK(char_start IS NULL OR char_start >= 0),
  char_end INTEGER CHECK(char_end IS NULL OR (char_start IS NOT NULL AND char_end >= char_start)),
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_file_annotations_doc
  ON file_annotations(workspace_id, document_id, user_id, page_number ASC, created_at ASC);

CREATE INDEX idx_file_annotations_workspace_user
  ON file_annotations(workspace_id, user_id, updated_at DESC);
