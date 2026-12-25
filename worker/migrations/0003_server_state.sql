-- Facts about this server as a whole. `restored_at` is set when its data went back to an earlier moment
-- (worker/ops/backup.mjs): phones that see a new value send everything they hold once more.
CREATE TABLE IF NOT EXISTS server_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
