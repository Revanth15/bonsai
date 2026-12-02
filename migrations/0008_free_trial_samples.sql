-- Action-based Free tier sample usage counters per workspace.
-- Monotonic lifetime counters prevent resetting free samples by deleting attempts or drills.

CREATE TABLE workspace_feature_usage (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  feature TEXT NOT NULL CHECK(feature IN ('exam_runs', 'retry_drills', 'pdf_exports')),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK(used_count >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, feature)
) STRICT;
