import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getVersion, migrate, NewerDatabaseError } from './migrate';
import { LATEST_VERSION, migrations } from './migrations';
import { sql as legacySql } from './migrations/001_legacy';
import { openTestDb } from './testing/openTestDb';

const v1Fixture = readFileSync(new URL('./fixtures/v1.sql', import.meta.url), 'utf8');

describe('migrations', () => {
  it('creates a fresh database at the latest version', async () => {
    const { db } = await openTestDb();
    expect(await migrate(db)).toEqual(migrations.map((m) => m.version));
    expect(await getVersion(db)).toBe(LATEST_VERSION);
    expect(await db.all('SELECT * FROM template')).toEqual([]);
    expect(await migrate(db)).toEqual([]); // idempotent
  });

  it('migrates a v1 fixture database to v2 without losing data', async () => {
    const { db } = await openTestDb();
    await db.exec(legacySql + v1Fixture);
    await migrate(db);

    const templates = await db.all<{ name: string; exercises_json: string; version_no: number }>(
      `SELECT v.name, v.exercises_json, v.version_no FROM template t JOIN template_version v ON v.id = t.current_version_id ORDER BY v.name`);
    expect(templates.map((t) => [t.name, t.version_no, JSON.parse(t.exercises_json).length])).toEqual([
      ['Leg Day', 1, 1],
      ['Push Day', 1, 2],
    ]);

    // "Bench Press" and "bench press " collapse into one exercise.
    const exercises = await db.all<{ name: string; kind: string }>('SELECT name, kind FROM exercise ORDER BY name');
    expect(exercises).toEqual([
      { name: 'Bench Press', kind: 'barbell' },
      { name: 'Overhead Press', kind: 'barbell' },
      { name: 'Squat', kind: 'barbell' },
    ]);

    const workouts = await db.all<{ template_name: string; finished_at: number | null; finish_reason: string | null }>(
      'SELECT template_name, finished_at, finish_reason FROM workout ORDER BY started_at');
    expect(workouts).toEqual([
      { template_name: 'Push Day', finished_at: 1700103600000, finish_reason: 'user' },
      { template_name: 'Push Day', finished_at: null, finish_reason: null },
    ]);

    const sets = await db.all<{ weight_g: number | null; reps: number; done: number }>(
      'SELECT weight_g, reps, done FROM workout_set ORDER BY set_number, weight_g');
    expect(sets).toEqual([
      { weight_g: null, reps: 10, done: 0 },
      { weight_g: 61235, reps: 8, done: 1 },
      { weight_g: 62369, reps: 6, done: 0 },
    ]);

    // v1 tables are kept as a backup.
    const [{ n }] = await db.all<{ n: number }>('SELECT COUNT(*) AS n FROM legacy_v1_session_sets');
    expect(n).toBe(3);
  });

  it('refuses a database written by a newer app and leaves it as it is', async () => {
    const { db } = await openTestDb();
    await migrate(db);
    await db.exec(`PRAGMA user_version = ${LATEST_VERSION + 1}`);
    await expect(migrate(db)).rejects.toThrow(NewerDatabaseError);
    expect(await getVersion(db)).toBe(LATEST_VERSION + 1);
  });

  it('rolls back a failing step and keeps the previous version', async () => {
    const { db } = await openTestDb();
    await migrate(db);
    const broken = [...migrations, {
      version: LATEST_VERSION + 1, name: 'broken',
      up: async (tx: Parameters<typeof migrations[0]['up']>[0]) => {
        await tx.exec('CREATE TABLE half_done (x)');
        await tx.exec('THIS IS NOT SQL');
      },
    }];
    await expect(migrate(db, broken)).rejects.toThrow();
    expect(await getVersion(db)).toBe(LATEST_VERSION);
    expect(await db.all("SELECT name FROM sqlite_master WHERE name = 'half_done'")).toEqual([]);
  });
});
