// Workout details, editing a finished workout with versions (HI-2, HI-3), delete to trash (HI-4).
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAction, useLayout, useRead, useSettings } from '../../features/data';
import { loadWorkout, addWorkoutExercise } from '../../data/repos/workouts';
import { beginEdit, changeWorkoutDate, endEdit, listWorkoutVersions, restoreWorkoutVersion, trashWorkout, type WorkoutVersion } from '../../data/repos/history';
import { listExercises } from '../../data/repos/exercises';
import { Page } from '../kit/Page';
import { tid } from '../kit/tid';
import { Confirm, Sheet } from '../kit/Sheet';
import { fmtDate, fmtDuration, fmtTime } from '../kit/format';
import { ExerciseCard } from './ExerciseCard';
import { ExercisePicker } from './ExercisePicker';
import { cardOptions } from './cardOptions';
import { fromGrams, type WeightUnit } from '../../domain/units';

export function WorkoutDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const run = useAction();
  const settings = useSettings();
  const layout = useLayout();
  const { data: w } = useRead(['workout', id], (ctx) => loadWorkout(ctx.db, id));
  const [editToken, setEditToken] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!w) return null;
  const unit = settings.unit;
  const editing = editToken !== null;

  const save = async () => {
    const token = editToken!;
    setEditToken(null);
    await run((ctx) => endEdit(ctx, w.id, token));
  };

  return (
    <Page
      title={w.templateName ?? 'Workout'}
      back={!editing}
      actions={editing
        ? <button className="px-3 font-semibold text-accent-600" onClick={save}>Save</button>
        : <button {...tid('workout-edit')} className="px-3 font-semibold text-accent-600" onClick={async () => setEditToken(await run((ctx) => beginEdit(ctx, w.id)))}>Edit</button>}
    >
      <div className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300">
        <div className="flex flex-wrap items-center gap-2">
          <span>{fmtDate(w.startedAt)}, {fmtTime(w.startedAt)}</span>
          {w.finishedAt && <span>· {fmtDuration(w.finishedAt - w.startedAt)}</span>}
          {w.editCount > 0 && !editing && (
            <span {...tid('edited-badge')} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Edited</span>
          )}
        </div>
        {w.finishReason === 'auto_inactive' && <div className="mt-1 text-xs text-gray-500">Finished automatically after 20 minutes without activity.</div>}
        {editing && (
          <label className="mt-2 flex items-center gap-2">
            Date
            <input type="date" className="rounded-lg bg-gray-100 px-2 py-1 dark:bg-gray-800" value={new Date(w.startedAt - new Date(w.startedAt).getTimezoneOffset() * 60000).toISOString().slice(0, 10)}
              onChange={(e) => {
                const [y, m, d] = e.target.value.split('-').map(Number);
                if (!y) return;
                const s = new Date(w.startedAt);
                s.setFullYear(y, m - 1, d);
                void run((ctx) => changeWorkoutDate(ctx, w.id, s.getTime()));
              }} />
          </label>
        )}
      </div>

      {editing ? (
        <>
          {w.exercises.map((we, i) => (
            <ExerciseCard key={we.id} we={we} index={i} count={w.exercises.length} workoutId={w.id} previous={[]} unit={unit}
              plates={settings.plates[unit]} options={{ ...cardOptions(layout, false), showPrevious: false }} />
          ))}
          <div className="p-4">
            <button {...tid('add-exercise')} onClick={() => setPicker(true)} className="w-full rounded-xl bg-accent-50 py-3 font-semibold text-accent-700 dark:bg-accent-900/30 dark:text-accent-200">+ Add exercise</button>
          </div>
          <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={(n, kind) => { setPicker(false); void run((ctx) => addWorkoutExercise(ctx, w.id, n, kind)); }} />
        </>
      ) : (
        <>
          <SnapshotView unit={unit} exercises={w.exercises.map((e) => ({ name: e.exercise.name, sets: e.sets }))} />
          <div className="flex flex-col gap-2 p-4">
            {w.editCount > 0 && (
              <button {...tid('workout-versions')} className="rounded-xl bg-gray-100 py-3 font-medium dark:bg-gray-800" onClick={() => navigate(`/history/${w.id}/versions`)}>
                Earlier versions
              </button>
            )}
            <button className="rounded-xl py-3 font-medium text-red-600" onClick={() => setConfirmDelete(true)}>Delete workout</button>
          </div>
        </>
      )}
      <Confirm open={confirmDelete} title="Delete this workout?" message="It moves to the trash, where you can restore it for 30 days."
        confirmLabel="Move to trash" danger onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => { setConfirmDelete(false); await run((ctx) => trashWorkout(ctx, w.id)); navigate(-1); }} />
    </Page>
  );
}

type SnapSet = { isWarmup: boolean; setNumber: number; weightG: number | null; reps: number | null; durationS: number | null; done: boolean };

/** Read-only exercises and sets. The top weight among sets marked done is shown next to each exercise; sets not done are dimmed. */
function SnapshotView({ exercises, unit }: { exercises: { name: string; sets: SnapSet[] }[]; unit: WeightUnit }) {
  return (
    <div className="space-y-3 px-3">
      {exercises.map((e, i) => {
        const weights = e.sets.filter((s) => !s.isWarmup && s.done && s.weightG !== null).map((s) => s.weightG!);
        const best = weights.length ? fromGrams(Math.max(...weights), unit) : null;
        return (
          <section key={i} className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <h3 className="font-semibold">{e.name}</h3>
              {best !== null && <span className="text-sm font-semibold text-accent-700 dark:text-accent-300">{`${best} ${unit}`}</span>}
            </div>
            {!e.sets.length && <p className="text-sm text-gray-500">No sets</p>}
            <ol className="space-y-0.5 text-sm">
              {e.sets.map((s, j) => (
                <li key={j} className={`flex gap-2 tabular-nums ${s.done || s.isWarmup ? '' : 'text-gray-400'}`}>
                  <span className={`w-6 text-center ${s.isWarmup ? 'text-orange-500' : 'text-gray-500'}`}>{s.isWarmup ? 'W' : s.setNumber}</span>
                  {s.durationS !== null ? <span>{`${s.durationS} s`}</span> : (
                    <>
                      <span>{s.weightG !== null ? String(fromGrams(s.weightG, unit)) : 'BW'}</span>
                      <span className="text-gray-500">{`${s.weightG !== null ? unit + ' ' : ''}× ${s.reps ?? '–'}`}</span>
                    </>
                  )}
                  {!s.done && !s.isWarmup && <span className="text-xs">not done</span>}
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

export function WorkoutVersions() {
  const { id = '' } = useParams();
  const run = useAction();
  const settings = useSettings();
  const { data: versions = [] } = useRead(['workout-versions', id], (ctx) => listWorkoutVersions(ctx, id));
  const { data: exercises = [] } = useRead(['exercises'], listExercises);
  const [open, setOpen] = useState<WorkoutVersion | null>(null);
  const nameOf = (exerciseId: string) => exercises.find((e) => e.id === exerciseId)?.name ?? 'Exercise';
  return (
    <Page title="Earlier versions" back>
      <p className="px-4 pt-3 text-sm text-gray-500">Each edit keeps the workout as it was before. Restoring keeps the current state as a new version.</p>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {versions.map((v) => (
          <li key={v.versionNo}>
            <button className="w-full px-4 py-3 text-left" onClick={() => setOpen(v)}
              aria-label={`Version ${v.versionNo}`} aria-describedby={`workout-version-${v.versionNo}-details`}>
              <div className="font-semibold">Version {v.versionNo}</div>
              <div id={`workout-version-${v.versionNo}-details`} className="text-sm text-gray-500">Saved {fmtDate(v.createdAt)}, {fmtTime(v.createdAt)}</div>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `Version ${open.versionNo}` : ''}>
        {open && (
          <>
            <SnapshotView unit={settings.unit} exercises={open.snapshot.exercises.map((e) => ({ name: nameOf(e.exerciseId), sets: e.sets }))} />
            <button className="mt-4 w-full rounded-xl bg-accent-600 py-3 font-semibold text-white"
              onClick={async () => { const v = open; setOpen(null); await run((ctx) => restoreWorkoutVersion(ctx, id, v.versionNo)); history.back(); }}>
              Restore
            </button>
          </>
        )}
      </Sheet>
    </Page>
  );
}
