// v2: schema from docs/architecture/data-model.md, plus a transform of v1 rows.
// v1 tables are renamed to legacy_v1_* (kept as the pre-migration backup), not dropped.
import type { Db } from '../db';
import { toGrams } from '../../domain/units';
import { Hlc, uuidv7 } from '../ids';

export const schema = `
CREATE TABLE exercise (
  id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE,
  kind TEXT NOT NULL CHECK (kind IN ('barbell','dumbbell_machine','bodyweight','timed')),
  rest_seconds INTEGER NOT NULL DEFAULT 180,
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE UNIQUE INDEX ux_exercise_name ON exercise(name) WHERE deleted_at IS NULL;

CREATE TABLE template (
  id TEXT PRIMARY KEY, current_version_id TEXT,
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE TABLE template_version (
  id TEXT PRIMARY KEY, template_id TEXT NOT NULL REFERENCES template(id),
  version_no INTEGER NOT NULL, name TEXT NOT NULL,
  exercises_json TEXT NOT NULL,
  change_note TEXT,
  created_at INTEGER NOT NULL, device_id TEXT NOT NULL,
  UNIQUE (template_id, version_no));
CREATE INDEX ix_template_version_template ON template_version(template_id);

CREATE TABLE workout (
  id TEXT PRIMARY KEY,
  template_id TEXT, template_version_id TEXT, template_name TEXT,
  started_at INTEGER NOT NULL, finished_at INTEGER,
  finish_reason TEXT CHECK (finish_reason IN ('user','auto_inactive')),
  last_activity_at INTEGER NOT NULL,
  trash_reason TEXT CHECK (trash_reason IN ('deleted','cancelled')),
  edit_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE INDEX ix_workout_template ON workout(template_id);
CREATE INDEX ix_workout_finished ON workout(finished_at);
CREATE INDEX ix_workout_deleted ON workout(deleted_at);

CREATE TABLE workout_exercise (
  id TEXT PRIMARY KEY, workout_id TEXT NOT NULL REFERENCES workout(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercise(id), position INTEGER NOT NULL,
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE INDEX ix_workout_exercise_workout ON workout_exercise(workout_id);
CREATE INDEX ix_workout_exercise_exercise ON workout_exercise(exercise_id);

CREATE TABLE workout_set (
  id TEXT PRIMARY KEY, workout_exercise_id TEXT NOT NULL REFERENCES workout_exercise(id) ON DELETE CASCADE,
  set_number INTEGER NOT NULL, is_warmup INTEGER NOT NULL DEFAULT 0,
  weight_g INTEGER, reps INTEGER, duration_s INTEGER, done INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL);
CREATE INDEX ix_workout_set_exercise ON workout_set(workout_exercise_id);

CREATE TABLE workout_version (
  id TEXT PRIMARY KEY, workout_id TEXT NOT NULL REFERENCES workout(id),
  version_no INTEGER NOT NULL, snapshot_json TEXT NOT NULL,
  created_at INTEGER NOT NULL, device_id TEXT NOT NULL, UNIQUE (workout_id, version_no));
CREATE INDEX ix_workout_version_workout ON workout_version(workout_id);

CREATE TABLE setting (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL);

CREATE TABLE layout_version (
  id TEXT PRIMARY KEY, version_no INTEGER NOT NULL UNIQUE,
  config_json TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('default','ai','undo','reset','app_update')),
  ai_request_id TEXT, created_at INTEGER NOT NULL, device_id TEXT NOT NULL);

CREATE TABLE sync_outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, row_id TEXT NOT NULL, op TEXT NOT NULL, payload_json TEXT NOT NULL);
CREATE TABLE sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const LEGACY_TABLES = ['day_templates', 'day_template_exercises', 'workout_sessions', 'session_exercises', 'session_sets'];

interface LegacyTemplate { id: number; name: string; created_at: number; updated_at: number }
interface LegacyNamed { id: number; parent: number; name: string; order_index: number }
interface LegacySession { id: number; template_id: number; started_at: number; completed_at: number | null }
interface LegacySet { id: number; exercise_id: number; set_number: number; weight: number | null; reps: number | null; completed: number }

export async function up(tx: Db): Promise<void> {
  await tx.exec(schema);

  const deviceId = uuidv7();
  await tx.run('INSERT INTO sync_state (key, value) VALUES (?, ?)', ['device_id', deviceId]);
  const hlc = new Hlc(deviceId);

  const templates = await tx.all<LegacyTemplate>('SELECT * FROM day_templates ORDER BY id');
  const templateExercises = await tx.all<LegacyNamed>(
    'SELECT id, template_id AS parent, name, order_index FROM day_template_exercises ORDER BY template_id, order_index, id');
  const sessions = await tx.all<LegacySession>('SELECT * FROM workout_sessions ORDER BY id');
  const sessionExercises = await tx.all<LegacyNamed>(
    'SELECT id, session_id AS parent, name, order_index FROM session_exercises ORDER BY session_id, order_index, id');
  const sets = await tx.all<LegacySet>('SELECT * FROM session_sets ORDER BY exercise_id, set_number, id');

  // Exercise names → exercise rows (case-insensitive; kind guessed barbell, editable later).
  const exerciseIds = new Map<string, string>();
  const exerciseId = async (rawName: string): Promise<string> => {
    const name = rawName.trim() || 'Exercise';
    const key = name.toLowerCase();
    let id = exerciseIds.get(key);
    if (!id) {
      id = uuidv7();
      exerciseIds.set(key, id);
      await tx.run(
        "INSERT INTO exercise (id, name, kind, updated_at, device_id) VALUES (?, ?, 'barbell', ?, ?)",
        [id, name, hlc.now(), deviceId]);
    }
    return id;
  };

  const templateMap = new Map<number, { id: string; versionId: string; name: string }>();
  for (const t of templates) {
    const id = uuidv7(t.created_at);
    const versionId = uuidv7(t.updated_at);
    const exercises = [];
    for (const e of templateExercises.filter((x) => x.parent === t.id)) {
      exercises.push({ exerciseId: await exerciseId(e.name), order: exercises.length });
    }
    await tx.run('INSERT INTO template (id, current_version_id, updated_at, device_id) VALUES (?, ?, ?, ?)',
      [id, versionId, hlc.now(), deviceId]);
    await tx.run(
      `INSERT INTO template_version (id, template_id, version_no, name, exercises_json, change_note, created_at, device_id)
       VALUES (?, ?, 1, ?, ?, 'imported', ?, ?)`,
      [versionId, id, t.name, JSON.stringify(exercises), t.updated_at, deviceId]);
    templateMap.set(t.id, { id, versionId, name: t.name });
  }

  const sessionExerciseMap = new Map<number, string>();
  for (const s of sessions) {
    const id = uuidv7(s.started_at);
    const tpl = templateMap.get(s.template_id);
    await tx.run(
      `INSERT INTO workout (id, template_id, template_version_id, template_name, started_at, finished_at, finish_reason,
                            last_activity_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, tpl?.id ?? null, tpl?.versionId ?? null, tpl?.name ?? null, s.started_at, s.completed_at,
        s.completed_at ? 'user' : null, s.completed_at ?? s.started_at, hlc.now(), deviceId]);
    let position = 0;
    for (const e of sessionExercises.filter((x) => x.parent === s.id)) {
      const weId = uuidv7(s.started_at);
      await tx.run(
        'INSERT INTO workout_exercise (id, workout_id, exercise_id, position, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)',
        [weId, id, await exerciseId(e.name), position++, hlc.now(), deviceId]);
      sessionExerciseMap.set(e.id, weId);
    }
  }

  for (const set of sets) {
    const weId = sessionExerciseMap.get(set.exercise_id);
    if (!weId) continue; // orphan row in v1
    await tx.run(
      `INSERT INTO workout_set (id, workout_exercise_id, set_number, weight_g, reps, done, updated_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv7(), weId, set.set_number, set.weight === null ? null : toGrams(set.weight, 'lb'), set.reps,
        set.completed ? 1 : 0, hlc.now(), deviceId]);
  }

  // Keep v1 data as a backup; drop its indexes so names stay free.
  for (const idx of ['idx_template_exercises_template', 'idx_sessions_template', 'idx_sessions_completed',
    'idx_session_exercises_session', 'idx_session_sets_exercise']) {
    await tx.exec(`DROP INDEX IF EXISTS ${idx}`);
  }
  for (const table of LEGACY_TABLES) {
    await tx.exec(`ALTER TABLE ${table} RENAME TO legacy_v1_${table}`);
  }
}
