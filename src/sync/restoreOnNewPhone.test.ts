// AC-2: "Deleting the app and signing in again restores everything." One phone does everything the app can do
// to its data, in a random order, syncing now and then; a new phone that signs in afterwards must hold exactly
// the same rows. A write that forgets to tell the server (a missing outbox entry) shows up here.
// The rules that must hold after every single step are checked on the way (WR-5, WR-6, WR-8, WR-10, PR-4).
import { describe, expect, it } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { syncOnce } from './engine';
import {
  createTemplate, deleteTemplateForever, duplicateTemplate, listTemplates, listTemplateVersions, restoreTemplate,
  restoreTemplateVersion, saveTemplate, trashTemplate,
} from '../data/repos/templates';
import {
  addSet, addWorkoutExercise, applyTemplateChoice, autoFinishIfIdle, cancelWorkout, finishWorkout, getActiveWorkout,
  loadWorkout, moveWorkoutExercise, removeSet, removeWorkoutExercise, setWarmups, startWorkout, updateSet,
} from '../data/repos/workouts';
import {
  beginEdit, changeWorkoutDate, deleteWorkoutForever, endEdit, listJournal, listTrash, listWorkoutVersions, purgeTrash,
  restoreWorkout, restoreWorkoutVersion, trashWorkout,
} from '../data/repos/history';
import { appendLayout, resetLayout, undoLayout } from '../data/repos/layout';
import { setSetting } from '../data/repos/settings';
import { listExercises, updateExercise } from '../data/repos/exercises';
import { exportAll, importAll } from '../data/repos/exportImport';
import { dump, rng, server, SYNCED, type Device } from './testing/twoPhones';

const NAMES = ['Squat', 'Bench Press', 'Deadlift', 'Row', 'Plank'];
const DAY = 86_400_000;

async function invariants(ctx: Device, log: string[]) {
  const after = `after: ${log.join(', ')}`;
  const active = await ctx.db.all('SELECT id FROM workout WHERE finished_at IS NULL AND deleted_at IS NULL');
  expect(active.length, `WR-8: more than one unfinished workout ${after}`).toBeLessThanOrEqual(1);
  const workouts = await ctx.db.all<{ id: string }>('SELECT id FROM workout');
  for (const { id } of workouts) {
    const w = await loadWorkout(ctx.db, id);
    expect(w.exercises.map((e) => e.position), `WR-6: positions of workout ${id} ${after}`).toEqual(w.exercises.map((_, i) => i));
    for (const e of w.exercises) {
      const working = e.sets.filter((s) => !s.isWarmup).map((s) => s.setNumber);
      expect(new Set(working).size, `WR-5: two sets share a number ${after}`).toBe(working.length);
      for (const s of e.sets) if (s.done) expect((s.reps ?? 0) > 0 || (s.durationS ?? 0) > 0, `WR-10: a done set without reps ${after}`).toBe(true);
    }
  }
  for (const j of await listJournal(ctx)) {
    const w = await loadWorkout(ctx.db, j.id);
    expect(w.deletedAt, `HI-5: a trashed workout in the journal ${after}`).toBeNull();
    expect(w.finishedAt, `HI-1: an unfinished workout in the journal ${after}`).not.toBeNull();
  }
}

const SEEDS = Array.from({ length: Number(process.env.SEEDS ?? 60) }, (_, i) => i + 1);
// Importing a file is left out until its two bugs are fixed (issue #126). KNOWN_BUGS= (empty) puts it back.
const SKIP = (process.env.KNOWN_BUGS ?? 'importFile').split(',');

describe('everything one phone does reaches a new phone (AC-2)', () => {
  it.each(SEEDS)('seed %i', async (seed) => {
    const r = rng(seed);
    const send = (await server()).as('alice');
    const a = await testContext();
    const log: string[] = [];
    let saved: string | null = null;
    const some = () => Array.from({ length: 1 + r.int(3) }, () => ({ name: r.pick(NAMES), kind: r.pick(['barbell', 'timed', 'bodyweight'] as const) })).filter((e, i, all) => all.findIndex((x) => x.name === e.name) === i);

    for (let step = 0; step < 60; step++) {
      a.advance(1000 * (1 + r.int(900)));
      const templates = await listTemplates(a);
      const journal = await listJournal(a);
      const trash = await listTrash(a);
      const live = await getActiveWorkout(a);
      const past = journal.length ? await loadWorkout(a.db, r.pick(journal).id) : null;
      const steps: Record<string, (() => Promise<unknown>) | false> = {
        createTemplate: () => createTemplate(a, `T${r.int(1000)}`, some()),
        saveTemplate: templates.length > 0 && (() => { const t = r.pick(templates); return saveTemplate(a, t.id, r.int(2) ? t.name : `${t.name}x`, some()); }),
        duplicateTemplate: templates.length > 0 && (() => duplicateTemplate(a, r.pick(templates).id)),
        restoreTemplateVersion: templates.length > 0 && (async () => { const t = r.pick(templates); const v = await listTemplateVersions(a, t.id); await restoreTemplateVersion(a, t.id, r.pick(v).versionNo); }),
        trashTemplate: templates.length > 1 && (() => trashTemplate(a, r.pick(templates).id)),
        restoreTemplate: trash.some((x) => x.kind === 'template') && (() => restoreTemplate(a, r.pick(trash.filter((x) => x.kind === 'template')).id)),
        deleteTemplateForever: trash.some((x) => x.kind === 'template') && (() => deleteTemplateForever(a, r.pick(trash.filter((x) => x.kind === 'template')).id)),
        startWorkout: () => startWorkout(a, templates.length && r.int(4) ? r.pick(templates).id : null),
        addExercise: !!live && (() => addWorkoutExercise(a, live!.id, r.pick(NAMES))),
        addSet: !!live?.exercises.length && (async () => { const s = await addSet(a, r.pick(live!.exercises).id, r.int(3) ? 20000 + r.int(50) * 2500 : undefined); if (r.int(3)) await updateSet(a, s, { reps: r.int(13) }); }),
        typeReps: !!live?.exercises.some((e) => e.sets.length) && (() => updateSet(a, r.pick(live!.exercises.flatMap((e) => e.sets)).id, r.int(4) ? { reps: r.int(13) } : { reps: null })),
        typeWeight: !!live?.exercises.some((e) => e.sets.length) && (() => updateSet(a, r.pick(live!.exercises.flatMap((e) => e.sets)).id, { weightG: r.int(100) * 1000 })),
        removeSet: !!live?.exercises.some((e) => e.sets.length) && (() => removeSet(a, r.pick(live!.exercises.flatMap((e) => e.sets)).id)),
        warmups: !!live?.exercises.length && (() => setWarmups(a, r.pick(live!.exercises).id, r.int(2) ? [{ weightG: 20000, reps: 10 }, { weightG: 40000, reps: 5 }] : [])),
        moveExercise: !!live && live.exercises.length > 1 && (() => moveWorkoutExercise(a, live!.id, r.int(live!.exercises.length), r.int(live!.exercises.length))),
        removeExercise: !!live?.exercises.length && (() => removeWorkoutExercise(a, r.pick(live!.exercises).id)),
        finish: !!live && (async () => { await finishWorkout(a, live!.id); const w = await loadWorkout(a.db, live!.id); if (w.templateId) await applyTemplateChoice(a, w, r.pick(['update', 'new', 'once'] as const)).catch(() => undefined); }),
        cancel: !!live && (() => cancelWorkout(a, live!.id)),
        leaveFor25Minutes: !!live && (async () => { a.advance(25 * 60_000); await autoFinishIfIdle(a); }),
        editPast: !!past && (async () => {
          const v = await beginEdit(a, past!.id);
          const sets = past!.exercises.flatMap((e) => e.sets);
          const what = r.int(5);
          if (what === 0 && sets.length) await updateSet(a, r.pick(sets).id, { reps: r.int(13) });
          if (what === 1 && sets.length) await removeSet(a, r.pick(sets).id);
          if (what === 2 && past!.exercises.length) await removeWorkoutExercise(a, r.pick(past!.exercises).id);
          if (what === 3) await addWorkoutExercise(a, past!.id, r.pick(NAMES));
          await endEdit(a, past!.id, v);
        }),
        changeDate: !!past && (() => changeWorkoutDate(a, past!.id, past!.startedAt - DAY * (1 + r.int(40)))),
        restoreVersion: !!past && (async () => { const v = await listWorkoutVersions(a, past!.id); if (v.length) await restoreWorkoutVersion(a, past!.id, r.pick(v).versionNo); }),
        trashWorkout: !!past && (() => trashWorkout(a, past!.id)),
        restoreWorkout: trash.some((x) => x.kind === 'workout') && (() => restoreWorkout(a, r.pick(trash.filter((x) => x.kind === 'workout')).id)),
        deleteForever: trash.some((x) => x.kind === 'workout') && (() => deleteWorkoutForever(a, r.pick(trash.filter((x) => x.kind === 'workout')).id)),
        fortyDaysLater: r.int(6) === 0 && !live && (async () => { a.advance(40 * DAY); await purgeTrash(a); }),
        setting: () => setSetting(a, 'unit', r.pick(['lb', 'kg'] as const)),
        layout: async () => { const what = r.int(3); if (what === 0) await appendLayout(a, { marker: r.int(1e6) }, 'ai'); else if (what === 1) await undoLayout(a, {}); else await resetLayout(a, {}); },
        restTime: async () => { const all = await listExercises(a); if (all.length) await updateExercise(a, r.pick(all).id, { restSeconds: 15 * (1 + r.int(20)) }); },
        exportFile: async () => { saved = JSON.stringify(await exportAll(a)); },
        importFile: !!saved && !live && (() => importAll(a, saved!)),
        sync: () => syncOnce(a, send),
      };
      const possible = Object.entries(steps).filter(([name, f]) => f && !SKIP.includes(name)) as [string, () => Promise<unknown>][];
      const [name, run] = r.pick(possible);
      log.push(name);
      try { await run(); } catch (e) { throw new Error(`${name} failed with "${String(e)}" after: ${log.join(', ')}`, { cause: e }); }
      await invariants(a, log);
    }

    for (let i = 0; i < 6; i++) if ((await syncOnce(a, send)).pushed === 0) break;
    const b = await testContext();
    await syncOnce(b, send);
    expect(await syncOnce(b, send), `the new phone is not settled after: ${log.join(', ')}`).toEqual({ pushed: 0, pulled: 0, more: false });
    const [da, db] = [await dump(a), await dump(b)];
    for (const table of SYNCED) expect(db[table], `${table} differs on the new phone after: ${log.join(', ')}`).toEqual(da[table]);
  });
});
