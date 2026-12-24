// AC-2, the same property as convergence.test.ts, with the actions that delete rows for good: removing sets and
// exercises, editing and restoring past workouts, "Delete forever". CONV_SEEDS=500 tries more, CONV_ONLY=111 replays one.
import { describe, expect, it } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { syncOnce } from './engine';
import { createTemplate, deleteTemplateForever, listTemplates, saveTemplate, trashTemplate } from '../data/repos/templates';
import { addSet, addWorkoutExercise, finishWorkout, loadWorkout, removeSet, removeWorkoutExercise, startWorkout, updateSet } from '../data/repos/workouts';
import { beginEdit, changeWorkoutDate, deleteWorkoutForever, endEdit, listJournal, listTrash, listWorkoutVersions, restoreWorkout, restoreWorkoutVersion, trashWorkout } from '../data/repos/history';
import { dump, rng, server, SYNCED, type Device } from './testing/twoPhones';

const EXERCISES = ['Squat', 'Bench Press', 'Deadlift', 'Row'];
const ACTIONS = ['createTemplate', 'saveTemplate', 'workout', 'workout', 'editPast', 'removeExercise', 'removeSet', 'restoreVersion',
  'trashWorkout', 'deleteForever', 'deleteTemplateForever', 'changeDate'];

async function randomAction(r: ReturnType<typeof rng>, ctx: Device, log: string[]) {
  const templates = await listTemplates(ctx);
  const journal = await listJournal(ctx);
  const exercises = () => Array.from({ length: 1 + r.int(3) }, () => ({ name: r.pick(EXERCISES) })).filter((e, i, all) => all.findIndex((x) => x.name === e.name) === i);
  const action = templates.length === 0 ? 'createTemplate' : r.pick(ACTIONS);
  log.push(action);
  if (action === 'createTemplate') await createTemplate(ctx, `T${r.int(1000)}`, exercises());
  else if (action === 'saveTemplate') { const t = r.pick(templates); await saveTemplate(ctx, t.id, `${t.name}x`, exercises()); }
  else if (action === 'workout') {
    const w = await startWorkout(ctx, r.pick(templates).id);
    for (const we of w.exercises) { const s = await addSet(ctx, we.id, 20000 + r.int(80) * 1000); await updateSet(ctx, s, { reps: 1 + r.int(12) }); }
    ctx.advance(60_000 * (5 + r.int(40)));
    await finishWorkout(ctx, w.id);
  } else if (!journal.length) { log[log.length - 1] += '(skipped)'; }
  else if (action === 'editPast') {
    const w = await loadWorkout(ctx.db, r.pick(journal).id);
    const v = await beginEdit(ctx, w.id);
    const sets = w.exercises.flatMap((e) => e.sets);
    if (sets.length) await updateSet(ctx, r.pick(sets).id, { reps: 1 + r.int(12) });
    if (r.int(2)) await addWorkoutExercise(ctx, w.id, r.pick(EXERCISES));
    await endEdit(ctx, w.id, v);
  } else if (action === 'removeExercise') {
    const w = await loadWorkout(ctx.db, r.pick(journal).id);
    if (w.exercises.length) { const v = await beginEdit(ctx, w.id); await removeWorkoutExercise(ctx, r.pick(w.exercises).id); await endEdit(ctx, w.id, v); }
  } else if (action === 'removeSet') {
    const w = await loadWorkout(ctx.db, r.pick(journal).id);
    const sets = w.exercises.flatMap((e) => e.sets);
    if (sets.length) { const v = await beginEdit(ctx, w.id); await removeSet(ctx, r.pick(sets).id); await endEdit(ctx, w.id, v); }
  } else if (action === 'restoreVersion') {
    const id = r.pick(journal).id;
    const versions = await listWorkoutVersions(ctx, id);
    if (versions.length) await restoreWorkoutVersion(ctx, id, r.pick(versions).versionNo);
  } else if (action === 'trashWorkout') { const id = r.pick(journal).id; await trashWorkout(ctx, id); if (r.int(2)) await restoreWorkout(ctx, id); }
  else if (action === 'deleteForever') {
    const trash = (await listTrash(ctx)).filter((x) => x.kind === 'workout');
    if (trash.length) await deleteWorkoutForever(ctx, r.pick(trash).id); else await trashWorkout(ctx, r.pick(journal).id);
  } else if (action === 'deleteTemplateForever') {
    const trash = (await listTrash(ctx)).filter((x) => x.kind === 'template');
    if (trash.length) await deleteTemplateForever(ctx, r.pick(trash).id); else if (templates.length > 1) await trashTemplate(ctx, r.pick(templates).id);
  } else if (action === 'changeDate') { const j = r.pick(journal); await changeWorkoutDate(ctx, j.id, j.startedAt - 86_400_000 * (1 + r.int(5))); }
}

// The last sixteen are the seeds of the first 500 that failed before deletions were made final (issue #125).
const SEEDS = process.env.CONV_ONLY ? process.env.CONV_ONLY.split(',').map(Number)
  : process.env.CONV_SEEDS ? Array.from({ length: Number(process.env.CONV_SEEDS) }, (_, i) => i + 1)
  : [...Array.from({ length: 40 }, (_, i) => i + 1), 111, 112, 225, 235, 252, 253, 262, 341, 345, 368, 396, 402, 424, 445, 480, 483];

describe('sync convergence (AC-2), with removals, edits of past workouts and deleting forever', () => {
  it.each(SEEDS)('seed %i: both devices, and a new one, end with identical data', async (seed) => {
    const r = rng(seed);
    const send = (await server()).as('alice');
    const a = await testContext();
    const b = await testContext();
    const devices = [a, b];
    const log: string[] = [];
    const sync = async (ctx: Device, who: string) => {
      try { return await syncOnce(ctx, send); } catch (e) { throw new Error(`sync of phone ${who} failed with "${String(e)}" after: ${log.join(', ')}`, { cause: e }); }
    };
    for (let step = 0; step < 30; step++) {
      const i = r.int(2);
      const ctx = devices[i];
      a.advance(1000 * (1 + r.int(600))); b.advance(1000 * (1 + r.int(600)));
      if (r.int(4) === 0) { log.push(`sync ${'ab'[i]}`); await sync(ctx, 'ab'[i]); }
      else { const before = log.length; await randomAction(r, ctx, log); log[before] = `${'ab'[i]}:${log[before]}`; }
    }
    let idle: { pushed: number; pulled: number }[] = [];
    for (let round = 0; round < 10; round++) {
      idle = [await sync(a, 'a'), await sync(b, 'b')];
      if (idle.every((x) => x.pushed + x.pulled === 0)) break;
    }
    expect(idle, `not settled after: ${log.join(', ')}`).toEqual([{ pushed: 0, pulled: 0, more: false }, { pushed: 0, pulled: 0, more: false }]);
    const [da, db] = [await dump(a), await dump(b)];
    for (const table of SYNCED) expect(da[table], `${table} differs after: ${log.join(', ')}`).toEqual(db[table]);
    const c = await testContext();
    await sync(c, 'c (new)');
    const dc = await dump(c);
    for (const table of SYNCED) expect(dc[table], `${table} differs on a new device after: ${log.join(', ')}`).toEqual(da[table]);
  });
});
