-- Extensible per-user settings stored as validated JSON in D1.
-- Adding new user preference keys only requires extending the UserSettings
-- contract & validator without schema migrations.

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
