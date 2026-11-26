CREATE TABLE document_states (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  owner_id TEXT,
  token_hash TEXT UNIQUE,
  data TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes BETWEEN 1 AND 524288),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(token_hash IS NOT NULL OR owner_id IS NOT NULL)
) STRICT;
CREATE INDEX document_states_doc ON document_states(document_id, updated_at DESC);
CREATE UNIQUE INDEX document_states_owner ON document_states(document_id, owner_id) WHERE owner_id IS NOT NULL;
