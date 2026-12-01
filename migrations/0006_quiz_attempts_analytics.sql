-- Stage 3: Quiz attempts, per-question analytics (Mistake Bank & Growth Summary),
-- and OAuth 2.1 tables for Remote MCP (/mcp).

CREATE TABLE quiz_attempts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  document_version INTEGER NOT NULL CHECK(document_version > 0),
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  assignment_id TEXT,
  mode TEXT NOT NULL CHECK(mode IN ('practice', 'exam')),
  status TEXT NOT NULL CHECK(status IN ('in_progress', 'submitted', 'ai_draft', 'graded', 'returned')),
  started_at TEXT NOT NULL,
  submitted_at TEXT,
  duration_sec INTEGER CHECK(duration_sec IS NULL OR duration_sec >= 0),
  auto_score REAL NOT NULL DEFAULT 0,
  manual_score REAL NOT NULL DEFAULT 0,
  final_score REAL NOT NULL DEFAULT 0,
  max_score REAL NOT NULL DEFAULT 0,
  answers_json TEXT NOT NULL DEFAULT '{}',
  overall_feedback TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX quiz_attempts_user_doc
  ON quiz_attempts(user_id, document_id, started_at DESC);
CREATE INDEX quiz_attempts_user_time
  ON quiz_attempts(user_id, submitted_at DESC);
CREATE INDEX quiz_attempts_workspace_user
  ON quiz_attempts(workspace_id, user_id, started_at DESC);
CREATE INDEX quiz_attempts_assignment
  ON quiz_attempts(assignment_id, status) WHERE assignment_id IS NOT NULL;

CREATE TABLE quiz_attempt_items (
  attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL,
  topic TEXT,
  difficulty TEXT CHECK(difficulty IS NULL OR difficulty IN ('easy', 'medium', 'hard')),
  response_json TEXT NOT NULL DEFAULT 'null',
  is_correct INTEGER CHECK(is_correct IS NULL OR is_correct IN (0, 1)),
  points_awarded REAL NOT NULL DEFAULT 0,
  max_points REAL NOT NULL DEFAULT 0,
  graded_by TEXT NOT NULL DEFAULT 'pending' CHECK(graded_by IN ('pending', 'auto', 'self', 'mcp_ai_draft', 'teacher')),
  feedback TEXT,
  answered_at TEXT NOT NULL,
  PRIMARY KEY (attempt_id, question_id)
) STRICT;

CREATE INDEX attempt_items_mistakes
  ON quiz_attempt_items(workspace_id, user_id, is_correct, answered_at DESC);
CREATE INDEX attempt_items_topic
  ON quiz_attempt_items(workspace_id, user_id, topic, answered_at DESC);
CREATE INDEX attempt_items_doc_question
  ON quiz_attempt_items(workspace_id, user_id, document_id, question_id, answered_at DESC);

-- OAuth 2.1 tables for Remote MCP (/mcp)
-- All secrets, authorization codes, access tokens, and refresh tokens are stored strictly as SHA-256 hashes.

CREATE TABLE oauth_clients (
  id TEXT PRIMARY KEY,
  client_secret_hash TEXT,
  client_name TEXT NOT NULL CHECK(length(client_name) BETWEEN 1 AND 120),
  redirect_uris_json TEXT NOT NULL,
  grant_types_json TEXT NOT NULL DEFAULT '["authorization_code","refresh_token"]',
  response_types_json TEXT NOT NULL DEFAULT '["code"]',
  token_endpoint_auth_method TEXT NOT NULL DEFAULT 'none' CHECK(token_endpoint_auth_method IN ('none', 'client_secret_post', 'client_secret_basic')),
  scopes_json TEXT NOT NULL DEFAULT '[]',
  client_uri TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE oauth_authorization_codes (
  code_hash TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  redirect_uri TEXT NOT NULL,
  scope TEXT NOT NULL,
  resource TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  code_challenge_method TEXT NOT NULL CHECK(code_challenge_method = 'S256'),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX oauth_auth_codes_expires ON oauth_authorization_codes(expires_at);

CREATE TABLE oauth_tokens (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  refresh_token_hash TEXT UNIQUE,
  token_family_id TEXT NOT NULL,
  client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  resource TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  refresh_expires_at TEXT,
  revoked_at TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX oauth_tokens_user_ws ON oauth_tokens(user_id, workspace_id, created_at DESC);
CREATE INDEX oauth_tokens_family ON oauth_tokens(token_family_id);
CREATE INDEX oauth_tokens_client_user ON oauth_tokens(client_id, user_id);
