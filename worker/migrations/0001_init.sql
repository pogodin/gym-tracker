-- D1 schema for gym-api (docs/architecture/data-model.md, adaptive-ui.md).
CREATE TABLE IF NOT EXISTS row (
  user_id TEXT NOT NULL, entity TEXT NOT NULL, id TEXT NOT NULL,
  updated_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT, device_id TEXT NOT NULL, server_seq INTEGER NOT NULL,
  PRIMARY KEY (user_id, entity, id));
CREATE INDEX IF NOT EXISTS ix_row_seq ON row(user_id, server_seq);
CREATE TABLE IF NOT EXISTS user_seq (user_id TEXT PRIMARY KEY, seq INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS ai_usage (user_id TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));

CREATE TABLE IF NOT EXISTS ai_request (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, anon_id TEXT NOT NULL, text TEXT NOT NULL, norm_text TEXT NOT NULL,
  screen TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('filed','duplicate','not_filed','fulfilled','applied')),
  issue_number INTEGER, fulfilled_in_version TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_ai_request_user ON ai_request(user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_ai_request_norm ON ai_request(norm_text, screen, created_at);
