-- Rename paid tier 'demon' to 'bloom' across workspaces and subscriptions.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE workspaces_new (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('personal', 'organization')),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  slug TEXT UNIQUE,
  plan_tier TEXT NOT NULL DEFAULT 'free' CHECK(plan_tier IN ('free', 'bloom', 'centre')),
  storage_used_bytes INTEGER NOT NULL DEFAULT 0 CHECK(storage_used_bytes >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

INSERT INTO workspaces_new (
  id,
  type,
  name,
  slug,
  plan_tier,
  storage_used_bytes,
  created_at,
  updated_at
)
SELECT
  id,
  type,
  name,
  slug,
  CASE WHEN plan_tier = 'demon' THEN 'bloom' ELSE plan_tier END,
  storage_used_bytes,
  created_at,
  updated_at
FROM workspaces;

DROP TABLE workspaces;
ALTER TABLE workspaces_new RENAME TO workspaces;

CREATE TABLE subscriptions_new (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE REFERENCES workspaces(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('stripe', 'paddle', 'polar')),
  provider_customer_id TEXT NOT NULL,
  provider_sub_id TEXT UNIQUE,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('free', 'bloom', 'centre')),
  billing_cycle TEXT NOT NULL CHECK(billing_cycle IN ('monthly', 'annual', 'semester_pass')),
  status TEXT NOT NULL CHECK(status IN ('active', 'trialing', 'past_due', 'canceled', 'expired')),
  seat_limit INTEGER NOT NULL DEFAULT 1 CHECK(seat_limit >= 1),
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK(cancel_at_period_end IN (0, 1)),
  last_event_created INTEGER NOT NULL DEFAULT 0 CHECK(last_event_created >= 0),
  updated_at TEXT NOT NULL
) STRICT;

INSERT INTO subscriptions_new (
  id,
  workspace_id,
  provider,
  provider_customer_id,
  provider_sub_id,
  plan_tier,
  billing_cycle,
  status,
  seat_limit,
  current_period_start,
  current_period_end,
  cancel_at_period_end,
  last_event_created,
  updated_at
)
SELECT
  id,
  workspace_id,
  provider,
  provider_customer_id,
  provider_sub_id,
  CASE WHEN plan_tier = 'demon' THEN 'bloom' ELSE plan_tier END,
  billing_cycle,
  status,
  seat_limit,
  current_period_start,
  current_period_end,
  cancel_at_period_end,
  last_event_created,
  updated_at
FROM subscriptions;

DROP TABLE subscriptions;
ALTER TABLE subscriptions_new RENAME TO subscriptions;

CREATE INDEX subscriptions_customer ON subscriptions(provider, provider_customer_id);
CREATE INDEX subscriptions_status_period ON subscriptions(status, current_period_end);
