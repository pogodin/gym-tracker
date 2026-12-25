# Data model, migrations, versioning, sync

Part of [architecture](README.md). Local SQLite is the source of truth on the phone; D1 holds a synced copy per user.

<!-- spec: covers=src/data/migrations/**,worker/migrations/** -->
## Conventions

- Primary keys: UUID v7 text (sortable, generated offline). No autoincrement ids in synced tables.
- Every synced table has `updated_at` (HLC string), `deleted_at` (null or ms; set = in trash) and `device_id`.
- **Weights are stored in grams** (`weight_g INTEGER`), the one canonical unit (spec conventions, AC-3). Display converts to lb or kg and rounds to 0.1; entry converts back. 135 lb → 61,235 g → shows 135.0 lb.
- Durations in seconds, timestamps in ms since epoch (UTC).
- No `ON DELETE CASCADE` from templates to workouts. Child rows (exercises, sets) cascade only inside one workout or one template version.

<!-- spec: covers=src/data/migrations/**,worker/migrations/** -->
## Schema v2 (sketch)

The design sketch from the architecture gate. The current tables, generated from the migrations: [diagrams/data-model.md](diagrams/data-model.md).

```sql
-- exercises: free-text names reused across templates (TP-5)
CREATE TABLE exercise (
  id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE,
  kind TEXT NOT NULL CHECK (kind IN ('barbell','dumbbell_machine','bodyweight','timed')),
  rest_seconds INTEGER NOT NULL DEFAULT 180,          -- WR-14, last used value
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE UNIQUE INDEX ux_exercise_name ON exercise(name) WHERE deleted_at IS NULL;

-- template = stable identity; content lives in versions (TP-3)
CREATE TABLE template (
  id TEXT PRIMARY KEY, current_version_id TEXT,
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE TABLE template_version (            -- immutable
  id TEXT PRIMARY KEY, template_id TEXT NOT NULL REFERENCES template(id),
  version_no INTEGER NOT NULL, name TEXT NOT NULL,
  exercises_json TEXT NOT NULL,            -- [{exerciseId, order}]
  change_note TEXT,                        -- "added Dips", "restored v3"
  created_at INTEGER NOT NULL, device_id TEXT NOT NULL,
  UNIQUE (template_id, version_no));

-- workouts
CREATE TABLE workout (
  id TEXT PRIMARY KEY,
  template_id TEXT, template_version_id TEXT, template_name TEXT,  -- name kept even if template is trashed (TP-4)
  started_at INTEGER NOT NULL, finished_at INTEGER,
  finish_reason TEXT CHECK (finish_reason IN ('user','auto_inactive')),   -- WR-20
  last_activity_at INTEGER NOT NULL,
  trash_reason TEXT CHECK (trash_reason IN ('deleted','cancelled')),      -- HI-5
  edit_count INTEGER NOT NULL DEFAULT 0,                                  -- HI-3 "Edited"
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE TABLE workout_exercise (
  id TEXT PRIMARY KEY, workout_id TEXT NOT NULL REFERENCES workout(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercise(id), position INTEGER NOT NULL,
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE TABLE workout_set (
  id TEXT PRIMARY KEY, workout_exercise_id TEXT NOT NULL REFERENCES workout_exercise(id) ON DELETE CASCADE,
  set_number INTEGER NOT NULL, is_warmup INTEGER NOT NULL DEFAULT 0,      -- WR-17
  weight_g INTEGER, reps INTEGER, duration_s INTEGER, done INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE TABLE workout_version (             -- immutable snapshot of a finished workout before each edit (HI-3)
  id TEXT PRIMARY KEY, workout_id TEXT NOT NULL REFERENCES workout(id),
  version_no INTEGER NOT NULL, snapshot_json TEXT NOT NULL,
  created_at INTEGER NOT NULL, device_id TEXT NOT NULL, UNIQUE (workout_id, version_no));

-- per-user settings and layout (AC-3, AC-4, AC-8, AI-3)
CREATE TABLE setting (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL);
CREATE TABLE layout_version (              -- append-only; current = highest version_no (AI-8)
  id TEXT PRIMARY KEY, version_no INTEGER NOT NULL UNIQUE,
  config_json TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('default','ai','undo','reset','app_update')),
  ai_request_id TEXT, created_at INTEGER NOT NULL, device_id TEXT NOT NULL);

-- local only
CREATE TABLE sync_outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, row_id TEXT NOT NULL, op TEXT NOT NULL, payload_json TEXT NOT NULL);
CREATE TABLE sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);   -- cursor, device_id, user_id
CREATE TABLE exercise_muscles (                                        -- server's answers for names outside the catalogue (TP-8)
  name_key TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('done','unclear')),
  primary_json TEXT NOT NULL, secondary_json TEXT NOT NULL, fetched_at INTEGER NOT NULL);
```

Indexes on every foreign key, `workout(finished_at)`, `workout(deleted_at)`.

<!-- spec: covers=src/data/repos/templates.ts,src/data/repos/history.ts,src/data/repos/layout.ts,src/data/repos/workouts.ts -->
## Versioning rules

- **Template save** (TP-3): in one transaction, insert `template_version` with `version_no + 1`, point `template.current_version_id` at it. Restore v3 = new version whose content equals v3, note "restored v3".
- **Duplicate** (TP-2): new `template` + version 1 copied from the source's current version.
- **Edit finished workout** (HI-3): in one transaction, snapshot the current workout (exercises + sets as JSON) into `workout_version`, apply the edit, `edit_count + 1`. Restore = snapshot current, then write the old snapshot back.
- **Trash** (HI-4, HI-5, TP-4, WR-19): set `deleted_at` (+ `trash_reason`). Trash screen = rows with `deleted_at` set. Restore clears it. "Delete forever" and the 30-day purge hard-delete the row and its versions, the only hard delete in the app. Queries for history/progress always filter `deleted_at IS NULL`.
- **Done sets only** (decided 2026-12-22): progress charts, exercise history, the journal's set count and the "Last time" column count only working sets with `done = 1`. `updateSet` sets `done` when reps (or seconds) above 0 are entered and clears it when they are emptied. Sets that were only suggested stay stored and visible in the workout's details (dimmed, "not done"), are offered again next time, and count once their reps are entered in an edit.

<!-- spec: covers=src/data/repos/exportImport.ts,src/data/versions.ts -->
## Export and import (AC-5)

- Import **merges**. A row with the same id takes the file's content and counts as edited now, so it also wins on other devices. Rows the file does not have stay, including sets logged after the export.
- A stored version never changes; versions new to this phone are added and each scope is renumbered by date. What the file brings is sent marked as restored and stamped with the time of the import, so an item that was deleted forever comes back on every phone.
- An exercise or a set that comes back may find its place taken by one added after the export. The file's rows keep their order and the newer one moves behind; positions stay 0..n-1 and no two working sets share a number.
- An exercise with the same name as one already on the phone reuses that one.
- All or nothing: a file that does not fit the schema changes nothing.

<!-- spec: covers=src/data/migrate.ts -->
## Migrations

- Files `src/data/migrations/NNN_name.sql` (+ optional `NNN_name.ts` for data transforms). Runner reads `PRAGMA user_version`, runs each pending step in its own transaction, sets `user_version`. Failure = rollback, so the data stays as it was. A failure is sent as a crash report. There is no copy of the database file yet (planned before the beta); 002 keeps the old app's tables as `legacy_v1_*`.
- **002_v2** converts today's schema: integer ids → UUIDs, `weight` (lb, as entered today) → `weight_g`, template exercises → `template_version` v1, sessions → `workout` with `template_name` copied, exercise names → `exercise` rows (kind guessed `barbell`, editable).
- **003_enqueue_all** puts every existing row in the sync outbox, because 002 did not record the rows it converted and they were never uploaded. Rows the server already has are ignored there.
- **004_exercise_muscles** adds the phone's copy of muscles found by the server. It is not synced and is removed with the user's data.
- CI: fixture DBs for v1 and every later version are migrated to head and checked against expected rows.
- D1 has its own migrations in `worker/migrations/` (Wrangler). `0002_exercise_muscles` holds the muscles of unknown exercise names, one row per name for all users, without a user id, so deleting an account does not touch it. The Worker's tests run all of them in order.
- A merged migration is never edited: `src/data/migrations.lock.test.ts` compares each file with its recorded hash.
- A database newer than the app is refused (`NewerDatabaseError`); nothing is written to it.

<!-- spec: covers=src/data/migrations/**,worker/migrations/** -->
### Changing a schema

Old and new versions of the app and the Worker run at the same time, so a change must work for both.

1. **Add first, remove later.** Add the new field next to the old one and write both. Remove the old one in a later release, once no supported app version uses it. The same goes for changing what a field means, such as its unit.
2. **A new synced column is nullable, with no default.** Older apps do not send it, and an updated app fills it from the server only where it is empty.
3. **A rollback returns the code and leaves the database.** We write no undo scripts: they cannot bring back data from a dropped column.

<!-- spec: covers=src/sync/**,worker/src/sync.ts -->
## Sync protocol

```
POST /sync  { deviceId, cursor, changes: [{entity, id, updatedAt, deletedAt, row}] }
→          { accepted: [ids], cursor: newCursor, changes: [...rows from other devices since cursor], restoredAt }
```

- D1 table `row(user_id, entity, id, updated_at, deleted_at, payload_json, server_seq)`; primary key `(user_id, entity, id)`. Upsert only if incoming `updated_at` > stored (last writer wins by HLC). Fields the incoming row does not mention keep their stored value, so an older app cannot erase what a newer one wrote; a field sent as null is cleared.
- Version tables (`template_version`, `workout_version`, `layout_version`) are insert-only, so they never conflict; two devices editing offline both keep their versions. 
- **A deletion is final.** Once a row is deleted for good ("Delete forever", a removed set or exercise), the server refuses later edits of it from a phone that had not heard of the deletion, and that phone removes the row on its next sync, together with any part it had added to it (an exercise, a set), and reports those parts as deleted too. The deletion applies whatever the clocks of the two phones say. Only an import (`restore: true`) brings it back; if the clock of that phone is behind the deletion, it sends the row once more with a later time.
- **A part goes with its whole.** A set, exercise or version that arrives without its parent, because another phone deleted the parent, is removed on the phone that receives it, which also tells the server.
- The Worker handles a request in **one D1 batch**: it counts as one query (the free plan allows 50 per request) and is one transaction, so sequence numbers, rows and the returned cursor always agree, even when two devices sync at the same moment. Numbers may have gaps.
- Pull applies remote rows inside one local transaction per batch. Batches of 500 rows or about 2 MB, repeated in the same run until the outbox is empty. The Worker refuses a body over 8 MB or a single row over 900,000 characters (413).
- Only a signed-in (linked) account may sync; an anonymous login gets 403. The app then asks once for a fresh token, because the cached one may date from before the sign-in.
- When the synced tables or columns changed since the last sync (an app update), the app first reads everything once more with `full: true`, and only then pushes. Every read from the beginning (new phone, sign-in after a sign-out, app update) also returns the rows this device wrote itself: a phone that signed out is empty but keeps its device id. Tables an older app does not have are skipped.
- `restoredAt` changes when the server's data went back to an earlier moment. A phone that sees a new value queues all its rows again and reads from the beginning.
- Sync runs on app start, on resume, after finishing a workout, and every 5 min while open and online.
