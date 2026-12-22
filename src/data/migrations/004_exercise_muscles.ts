// v4: muscles of exercise names outside the catalogue, as answered by the server (TP-8). A local copy:
// not synced, and removed with the user's data. Keyed by exerciseNameKey(name).
import type { Db } from '../db';

export const up = (tx: Db): Promise<void> => tx.exec(`CREATE TABLE exercise_muscles (
  name_key TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('done','unclear')),
  primary_json TEXT NOT NULL, secondary_json TEXT NOT NULL, fetched_at INTEGER NOT NULL)`);
