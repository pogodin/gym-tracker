// Everything the app can do to its data, one named step each. The random tests of sync pick from this list, so a new
// kind of write is tried in every order with the others as soon as it is added here. everyWrite.test.ts fails when a
// function that writes is missing from this file.
import type { Transport } from '../engine';
import { syncOnce } from '../engine';
import {
  createTemplate, deleteTemplateForever, duplicateTemplate, listTemplates, listTemplateVersions, restoreTemplate,
  restoreTemplateVersion, saveTemplate, trashTemplate,
} from '../../data/repos/templates';
import {
  addSet, addWorkoutExercise, applyTemplateChoice, autoFinishIfIdle, cancelWorkout, finishWorkout, getActiveWorkout,
  loadWorkout, moveWorkoutExercise, removeSet, removeWorkoutExercise, setWarmups, startWorkout, updateSet,
} from '../../data/repos/workouts';
import {
  beginEdit, changeWorkoutDate, deleteWorkoutForever, endEdit, listJournal, listTrash, listWorkoutVersions, purgeTrash,
  restoreWorkout, restoreWorkoutVersion, trashWorkout,
} from '../../data/repos/history';
import { appendLayout, resetLayout, undoLayout } from '../../data/repos/layout';
import { setSetting } from '../../data/repos/settings';
import { listExercises, updateExercise } from '../../data/repos/exercises';
import { exportAll, importAll } from '../../data/repos/exportImport';
import { saveMuscles } from '../../data/repos/muscles';
import { pendingChanges, wipeLocalData } from '../../data/repos/account';
import type { rng, Device } from './twoPhones';

type Random = ReturnType<typeof rng>;
/** What the steps share: the connection, the clock of every phone in the test, the last exported file. */
export interface World { send: Transport; advance(ms: number): void; file: string | null }

const NAMES = ['Squat', 'Bench Press', 'Deadlift', 'Row', 'Plank'];
const DAY = 86_400_000;
const some = (r: Random) => Array.from({ length: 1 + r.int(3) }, () => ({ name: r.pick(NAMES), kind: r.pick(['barbell', 'timed', 'bodyweight'] as const) }))
  .filter((e, i, all) => all.findIndex((x) => x.name === e.name) === i);

/** The steps that are possible on this phone right now, with their names. */
export async function possibleSteps(ctx: Device, r: Random, world: World): Promise<[string, () => Promise<unknown>][]> {
  const templates = await listTemplates(ctx);
  const journal = await listJournal(ctx);
  const trash = await listTrash(ctx);
  const live = await getActiveWorkout(ctx);
  const past = journal.length ? await loadWorkout(ctx.db, r.pick(journal).id) : null;
  const steps: Record<string, (() => Promise<unknown>) | false> = {
    createTemplate: () => createTemplate(ctx, `T${r.int(1000)}`, some(r)),
    saveTemplate: templates.length > 0 && (() => { const t = r.pick(templates); return saveTemplate(ctx, t.id, r.int(2) ? t.name : `${t.name}x`, some(r)); }),
    duplicateTemplate: templates.length > 0 && (() => duplicateTemplate(ctx, r.pick(templates).id)),
    restoreTemplateVersion: templates.length > 0 && (async () => { const t = r.pick(templates); const v = await listTemplateVersions(ctx, t.id); await restoreTemplateVersion(ctx, t.id, r.pick(v).versionNo); }),
    trashTemplate: templates.length > 1 && (() => trashTemplate(ctx, r.pick(templates).id)),
    restoreTemplate: trash.some((x) => x.kind === 'template') && (() => restoreTemplate(ctx, r.pick(trash.filter((x) => x.kind === 'template')).id)),
    deleteTemplateForever: trash.some((x) => x.kind === 'template') && (() => deleteTemplateForever(ctx, r.pick(trash.filter((x) => x.kind === 'template')).id)),
    startWorkout: () => startWorkout(ctx, templates.length && r.int(4) ? r.pick(templates).id : null),
    addExercise: !!live && (() => addWorkoutExercise(ctx, live!.id, r.pick(NAMES))),
    addSet: !!live?.exercises.length && (async () => { const s = await addSet(ctx, r.pick(live!.exercises).id, r.int(3) ? 20000 + r.int(50) * 2500 : undefined); if (r.int(3)) await updateSet(ctx, s, { reps: r.int(13) }); }),
    typeReps: !!live?.exercises.some((e) => e.sets.length) && (() => updateSet(ctx, r.pick(live!.exercises.flatMap((e) => e.sets)).id, r.int(4) ? { reps: r.int(13) } : { reps: null })),
    typeWeight: !!live?.exercises.some((e) => e.sets.length) && (() => updateSet(ctx, r.pick(live!.exercises.flatMap((e) => e.sets)).id, { weightG: r.int(100) * 1000 })),
    typeSeconds: !!live?.exercises.some((e) => e.sets.length) && (() => updateSet(ctx, r.pick(live!.exercises.flatMap((e) => e.sets)).id, r.int(3) ? { durationS: r.int(90) } : { durationS: 30, done: false })),
    removeSet: !!live?.exercises.some((e) => e.sets.length) && (() => removeSet(ctx, r.pick(live!.exercises.flatMap((e) => e.sets)).id)),
    warmups: !!live?.exercises.length && (() => setWarmups(ctx, r.pick(live!.exercises).id, r.int(2) ? [{ weightG: 20000, reps: 10 }, { weightG: 40000, reps: 5 }] : [])),
    moveExercise: !!live && live.exercises.length > 1 && (() => moveWorkoutExercise(ctx, live!.id, r.int(live!.exercises.length), r.int(live!.exercises.length))),
    removeExercise: !!live?.exercises.length && (() => removeWorkoutExercise(ctx, r.pick(live!.exercises).id)),
    finish: !!live && (async () => { await finishWorkout(ctx, live!.id); const w = await loadWorkout(ctx.db, live!.id); if (w.templateId) await applyTemplateChoice(ctx, w, r.pick(['update', 'new', 'once'] as const)).catch(() => undefined); }),
    cancel: !!live && (() => cancelWorkout(ctx, live!.id)),
    leaveFor25Minutes: !!live && (async () => { world.advance(25 * 60_000); await autoFinishIfIdle(ctx); }),
    editPast: !!past && (async () => {
      const v = await beginEdit(ctx, past!.id);
      const sets = past!.exercises.flatMap((e) => e.sets);
      const what = r.int(5);
      if (what === 0 && sets.length) await updateSet(ctx, r.pick(sets).id, { reps: r.int(13) });
      if (what === 1 && sets.length) await removeSet(ctx, r.pick(sets).id);
      if (what === 2 && past!.exercises.length) await removeWorkoutExercise(ctx, r.pick(past!.exercises).id);
      if (what === 3) await addWorkoutExercise(ctx, past!.id, r.pick(NAMES));
      await endEdit(ctx, past!.id, v);
    }),
    changeDate: !!past && (() => changeWorkoutDate(ctx, past!.id, past!.startedAt - DAY * (1 + r.int(40)))),
    restoreVersion: !!past && (async () => { const v = await listWorkoutVersions(ctx, past!.id); if (v.length) await restoreWorkoutVersion(ctx, past!.id, r.pick(v).versionNo); }),
    trashWorkout: !!past && (() => trashWorkout(ctx, past!.id)),
    restoreWorkout: trash.some((x) => x.kind === 'workout') && (() => restoreWorkout(ctx, r.pick(trash.filter((x) => x.kind === 'workout')).id)),
    deleteForever: trash.some((x) => x.kind === 'workout') && (() => deleteWorkoutForever(ctx, r.pick(trash.filter((x) => x.kind === 'workout')).id)),
    fortyDaysLater: r.int(6) === 0 && !live && (async () => { world.advance(40 * DAY); await purgeTrash(ctx); }),
    unit: () => setSetting(ctx, 'unit', r.pick(['lb', 'kg'] as const)),
    theme: () => setSetting(ctx, 'theme', r.pick(['system', 'light', 'dark'] as const)),
    layout: async () => { const what = r.int(3); if (what === 0) await appendLayout(ctx, { marker: r.int(1e6) }, 'ai'); else if (what === 1) await undoLayout(ctx, {}); else await resetLayout(ctx, {}); },
    restTime: async () => { const all = await listExercises(ctx); if (all.length) await updateExercise(ctx, r.pick(all).id, { restSeconds: 15 * (1 + r.int(20)) }); },
    exerciseKind: async () => { const all = await listExercises(ctx); if (all.length) await updateExercise(ctx, r.pick(all).id, { kind: r.pick(['barbell', 'timed', 'bodyweight'] as const) }); },
    muscles: () => saveMuscles(ctx, [{ name: r.pick(NAMES), status: 'done', primary: ['chest'], secondary: [] }]),
    exportFile: async () => { world.file = JSON.stringify(await exportAll(ctx)); },
    importFile: !!world.file && !live && (() => importAll(ctx, world.file!)),
    sync: () => syncOnce(ctx, world.send),
    signOutAndIn: r.int(4) === 0 && (async () => {
      for (let i = 0; i < 10 && await pendingChanges(ctx) > 0; i++) await syncOnce(ctx, world.send);
      if (await pendingChanges(ctx) > 0) throw new Error('changes stay unsent');
      await wipeLocalData(ctx);
      while ((await syncOnce(ctx, world.send)).more);
    }),
  };
  return Object.entries(steps).filter(([, f]) => f) as [string, () => Promise<unknown>][];
}
