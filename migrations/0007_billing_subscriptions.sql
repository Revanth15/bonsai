-- Stage 4: Billing subscriptions, Stripe webhook idempotency & entitlement cache backing.
-- Designed for Free vs. Demon now and seat-based Centre organization workspaces in Stage 5.

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE REFERENCES workspaces(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('stripe', 'paddle', 'polar')),
  provider_customer_id TEXT NOT NULL,
  provider_sub_id TEXT UNIQUE,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('free', 'demon', 'centre')),
  billing_cycle TEXT NOT NULL CHECK(billing_cycle IN ('monthly', 'annual', 'semester_pass')),
  status TEXT NOT NULL CHECK(status IN ('active', 'trialing', 'past_due', 'canceled', 'expired')),
  seat_limit INTEGER NOT NULL DEFAULT 1 CHECK(seat_limit >= 1),
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK(cancel_at_period_end IN (0, 1)),
  last_event_created INTEGER NOT NULL DEFAULT 0 CHECK(last_event_created >= 0),
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX subscriptions_customer ON subscriptions(provider, provider_customer_id);
CREATE INDEX subscriptions_status_period ON subscriptions(status, current_period_end);

CREATE TABLE billing_webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL
) STRICT;

CREATE INDEX billing_webhook_events_processed ON billing_webhook_events(processed_at DESC);
