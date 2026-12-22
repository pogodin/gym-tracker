-- Muscles of exercise names the app's catalogue lacks (docs/decisions/0002). One row per name for all users;
-- nothing says who typed it.
CREATE TABLE IF NOT EXISTS exercise_muscles (
  name_key TEXT NOT NULL, key_version INTEGER NOT NULL, name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','unclear')),
  primary_json TEXT, secondary_json TEXT, model TEXT,
  tries INTEGER NOT NULL DEFAULT 0, claimed_at INTEGER NOT NULL DEFAULT 0,
  asked INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (name_key, key_version));
