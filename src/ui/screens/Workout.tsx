// The live workout screen (WR-*), built from the workout.* layout slots.
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAction, useLayout, useRead, useSettings } from '../../features/data';
import { useNow, useRestTimer } from '../../features/restTimer';
import {
  addWorkoutExercise, applyTemplateChoice, cancelWorkout, finishWorkout, getActiveWorkout, previousSets,
  workoutTemplateChanges, type TemplateChoice,
} from '../../data/repos/workouts';
import type { Workout as WorkoutModel } from '../../domain/model';
import { Slot } from '../layout/Slot';
import { buttonClass } from '../kit/blockStyle';
import { tid } from '../kit/tid';
import { Confirm, Sheet } from '../kit/Sheet';
import { fmtDuration } from '../kit/format';
import { Empty } from '../kit/Page';
import { AssistantButton } from './Assistant';
import { ExerciseCard, RestTimerBlock } from './ExerciseCard';
import { cardOptions } from './cardOptions';
import { ExercisePicker } from './ExercisePicker';
import { requestSync } from '../../features/identity';

export function Workout() {
  const { data: workout, isFetching } = useRead(['active-workout'], getActiveWorkout);
  // Cached "no workout" may be stale right after starting one: wait for the refetch.
  if (!workout && isFetching) return null;
  if (!workout) return <Navigate to="/" replace />; // finished, cancelled or never started
  return <LiveWorkout workout={workout} />;
}

function LiveWorkout({ workout }: { workout: WorkoutModel }) {
  const layout = useLayout();
  const settings = useSettings();
  const navigate = useNavigate();
  const run = useAction();
  const stopRest = useRestTimer((s) => s.stop);
  const now = useNow(1000);
  const [picker, setPicker] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [changes, setChanges] = useState<{ added: string[]; removed: string[] } | null>(null);
  const [newName, setNewName] = useState('');
  const { data: previous } = useRead(['previous', workout.id, workout.exercises.map((e) => e.exercise.id).join()],
    (ctx) => previousSets(ctx, workout.exercises.map((e) => e.exercise.id), workout.id));
  const unit = settings.unit;
  const options = cardOptions(layout, true);

  const done = async (choice?: TemplateChoice) => {
    if (choice) await run((ctx) => applyTemplateChoice(ctx, workout, choice, newName));
    await run((ctx) => finishWorkout(ctx, workout.id));
    void requestSync();
    stopRest();
    navigate('/', { replace: true });
  };

  const finish = async () => {
    const diff = await run((ctx) => workoutTemplateChanges(ctx, workout));
    if (diff) {
      setNewName(`${workout.templateName ?? 'Workout'} (new)`);
      setChanges(diff);
    } else {
      await done();
    }
  };

  const renderers = {
    'elapsed-time': () => (
      <span key="elapsed" {...tid('elapsed-time')} className="tabular-nums text-sm text-gray-500">{fmtDuration(now - workout.startedAt)}</span>
    ),
    'assistant-button': () => <AssistantButton key="assistant" screen="workout" />,
    'finish-button': (p: Parameters<typeof buttonClass>[0]) => (
      <button key="finish" {...tid('finish-workout')} onClick={finish} className={buttonClass({ size: 's', ...p })}>Finish</button>
    ),
    'cancel-button': (p: Parameters<typeof buttonClass>[0]) => (
      <button key="cancel" {...tid('cancel-workout')} onClick={() => setConfirmCancel(true)}
        className={`${p.color === 'red' || !p.color ? 'text-red-600' : ''} rounded-xl px-3 py-2 text-sm font-semibold`}>Cancel workout</button>
    ),
    'rest-timer': () => <div key="rest" className="w-full px-3"><RestTimerBlock /></div>,
    'add-exercise-button': () => (
      <button key="add-ex" {...tid('add-exercise')} onClick={() => setPicker(true)}
        className="w-full rounded-xl bg-blue-50 py-3 font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-200">+ Add exercise</button>
    ),
  };

  return (
    <div className="flex h-full flex-col bg-gray-50 dark:bg-gray-950">
      <header className="safe-area-header sticky top-0 z-10 border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="flex h-14 items-center gap-2 px-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{workout.templateName ?? 'Workout'}</div>
          </div>
          <Slot layout={layout} screen="workout" slot="header" className="flex items-center gap-2" render={renderers} />
        </div>
      </header>
      <main className="flex-1 overflow-y-auto pb-6">
        {!workout.exercises.length && <Empty>Add your first exercise.</Empty>}
        {workout.exercises.map((we, i) => (
          <ExerciseCard key={we.id} we={we} index={i} count={workout.exercises.length} workoutId={workout.id}
            previous={previous?.get(we.exercise.id) ?? []} unit={unit} plates={settings.plates[unit]} options={options} />
        ))}
        <Slot layout={layout} screen="workout" slot="footer" className="flex flex-col items-center gap-3 px-3 pt-2" render={renderers} />
      </main>

      <ExercisePicker open={picker} onClose={() => setPicker(false)}
        onPick={(name, kind) => { setPicker(false); void run((ctx) => addWorkoutExercise(ctx, workout.id, name, kind)); }} />

      <Confirm open={confirmCancel} title="Cancel workout?" message="It moves to the trash, where you can restore it for 30 days."
        confirmLabel="Yes, cancel" cancelLabel="Keep going" danger onCancel={() => setConfirmCancel(false)}
        onConfirm={async () => { setConfirmCancel(false); stopRest(); await run((ctx) => cancelWorkout(ctx, workout.id)); navigate('/', { replace: true }); }} />

      <Sheet open={!!changes} onClose={() => setChanges(null)} title="Update template?">
        {changes && (
          <>
            <p className="mb-3 text-sm text-gray-600 dark:text-gray-300">
              You {[changes.added.length && `added ${changes.added.join(', ')}`, changes.removed.length && `removed ${changes.removed.join(', ')}`].filter(Boolean).join(' and ')} in this workout.
            </p>
            <div className="flex flex-col gap-2">
              <button className="rounded-xl bg-blue-600 py-3 font-semibold text-white" onClick={() => done('update')}>Update template</button>
              <div className="flex gap-2">
                <input value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="New template name"
                  className="min-w-0 flex-1 rounded-xl bg-gray-100 px-3 dark:bg-gray-800" />
                <button className="rounded-xl bg-gray-100 px-3 py-3 font-semibold dark:bg-gray-800" onClick={() => done('new')}>Save as new template</button>
              </div>
              <button className="rounded-xl py-3 font-medium text-gray-600 dark:text-gray-300" onClick={() => done('once')}>Only this time</button>
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
}
