// One exercise in a workout: set rows (WR-9, WR-10, WR-11), warm-ups (WR-17), plates (WR-18), rest timer (WR-13).
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WorkoutExercise, WorkoutSet } from '../../domain/model';
import { fromGrams, toGrams, type WeightUnit } from '../../domain/units';
import { platesFor, type PlateConfig } from '../../domain/plates';
import { isPerformed, previousForSet } from '../../domain/workoutRules';
import { warmupSets } from '../../domain/warmup';
import { formatCountdown, parseRest } from '../../domain/restTimer';
import { useAction, useData } from '../../features/data';
import { useRestRemaining, useRestTimer } from '../../features/restTimer';
import { addSet, removeSet, removeWorkoutExercise, moveWorkoutExercise, setWarmups, updateSet, type SetPatch } from '../../data/repos/workouts';
import { updateExercise } from '../../data/repos/exercises';
import { NumberField, type FieldStart } from '../kit/NumberField';
import { Icon } from '../kit/Icon';
import { tid } from '../kit/tid';
import { softButtonClass } from '../kit/blockStyle';
import type { CommonProps } from '../layout/blocks';
import { Sheet } from '../kit/Sheet';
import { fmtSet } from '../kit/format';

export interface CardOptions {
  showPrevious: boolean;
  showPlates: boolean;
  showAddSet: boolean;
  showWarmup: boolean;
  /** Where the rest timer renders inside the card, or null when hidden/placed elsewhere. */
  restTimer: 'top' | 'bottom' | null;
  /** Live logging with the rest-timer block visible somewhere: entering a set's reps starts it (WR-13, WR-16). */
  startRest: boolean;
  actionOrder: string[];
  /** Style props of the per-exercise buttons, from the layout (color, shape, size). */
  actionProps?: Record<string, CommonProps>;
}

export function ExerciseCard({ we, index, count, workoutId, previous, unit, plates, options }: {
  we: WorkoutExercise; index: number; count: number; workoutId: string; previous: WorkoutSet[];
  unit: WeightUnit; plates: PlateConfig; options: CardOptions;
}) {
  const run = useAction();
  const data = useData();
  const navigate = useNavigate();
  const rest = useRestTimer();
  const [menu, setMenu] = useState(false);
  const [plateFor, setPlateFor] = useState<number | null>(null);
  const [setMenuFor, setSetMenuFor] = useState<WorkoutSet | null>(null);
  const kind = we.exercise.kind;
  const hasWeight = kind === 'barbell' || kind === 'dumbbell_machine' || kind === 'bodyweight';
  const timed = kind === 'timed';
  const working = we.sets.filter((s) => !s.isWarmup);
  // A weight being typed counts before it is saved: on a phone, tapping "Add warm-up" is what
  // closes the keyboard and saves the field, so the button must not wait for that save. The draft
  // stays after the save; it then equals the saved weight.
  const [draft, setDraft] = useState<{ setId: string; weightG: number | null } | null>(null);
  const firstWorkingWeight = working
    .map((s) => (draft?.setId === s.id ? draft.weightG : s.weightG))
    .find((w) => w !== null) ?? null;

  const patch = (s: WorkoutSet, p: SetPatch) => run((ctx) => updateSet(ctx, s.id, p));

  // WR-22: stored on every keystroke, so closing the app loses nothing. Without useAction's refresh: the
  // check mark and the rest timer wait until the field is left, when the number is complete.
  const keep = (s: WorkoutSet, p: SetPatch) => void updateSet(data, s.id, p);

  // A suggestion that was filled in (and so stored) and then emptied goes back to being a suggestion (WR-1).
  const entered = (v: number | null, start: FieldStart): SetPatch => {
    const undo = v === null && start.value === null && start.suggested !== null;
    const n = undo ? start.suggested : v;
    return { ...(timed ? { durationS: n } : { reps: n }), ...(undo ? { done: false } : {}) };
  };

  // WR-10: reps (seconds for timed exercises) entered = set done. The rest starts at once, not after the
  // save, so that tapping Finish right after typing can't leave a timer running.
  const enter = (s: WorkoutSet, v: number | null, start: FieldStart) => {
    if (options.startRest && !isPerformed(start.value) && isPerformed(v)) {
      rest.start({ workoutExerciseId: we.id, exerciseId: we.exercise.id, exerciseName: we.exercise.name, seconds: we.exercise.restSeconds });
    }
    void patch(s, entered(v, start));
  };

  const addWarmups = async () => {
    if (firstWorkingWeight === null) return;
    const sets = warmupSets(fromGrams(firstWorkingWeight, unit), plates).map((w) => ({ weightG: toGrams(w.weight, unit), reps: w.reps }));
    await run((ctx) => setWarmups(ctx, we.id, sets));
  };

  const rows = we.sets.map((s, j) => ({ s, j, prev: previousForSet(s, previous) }));

  const actions: Record<string, ReactNode> = {
    'add-set-button': options.showAddSet && (
      <button key="add-set" {...tid(`add-set-${index}`)} onClick={() => run((ctx) => addSet(ctx, we.id))}
        className={`flex-1 ${softButtonClass({ color: 'gray', size: 's', ...options.actionProps?.['add-set-button'] })}`}>+ Add set</button>
    ),
    'warmup-button': options.showWarmup && kind === 'barbell' && (
      <button key="warmup" {...tid(`add-warmup-${index}`)} disabled={firstWorkingWeight === null} onClick={addWarmups}
        className={`flex-1 disabled:opacity-40 ${softButtonClass({ color: 'gray', size: 's', ...options.actionProps?.['warmup-button'] })}`}>Add warm-up</button>
    ),
  };

  const timer = options.restTimer && rest.workoutExerciseId === we.id ? <RestTimerBlock /> : null;

  return (
    <section {...tid(`exercise-${index}`)} className="mx-3 my-3 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
      <div className="mb-2 flex items-center gap-2">
        <button {...tid(`exercise-${index}-name`)} className="min-w-0 flex-1 truncate text-left text-base font-semibold text-accent-700 dark:text-accent-300"
          onClick={() => navigate(`/exercise/${we.exercise.id}`)}>
          {we.exercise.name}
        </button>
        <button aria-label={`More for ${we.exercise.name}`} className="rounded-full p-1.5 text-gray-500" onClick={() => setMenu(true)}><Icon name="more" /></button>
      </div>
      {options.restTimer === 'top' && timer}
      <div className="grid items-center gap-x-2 gap-y-1.5 text-sm"
        style={{ gridTemplateColumns: `2rem ${options.showPrevious ? 'minmax(3.5rem,1fr)' : ''} ${hasWeight ? 'minmax(3.5rem,1fr)' : ''} minmax(3rem,1fr) 1.5rem` }}>
        <div className="text-center text-xs text-gray-500">Set</div>
        {options.showPrevious && <div className="text-center text-xs text-gray-500">Last time</div>}
        {hasWeight && <div className="text-center text-xs text-gray-500">{kind === 'bodyweight' ? `+${unit}` : unit}</div>}
        <div className="text-center text-xs text-gray-500">{timed ? 'Sec' : 'Reps'}</div>
        <div />
        {rows.map(({ s, j, prev }) => {
          const id = `set-${index}-${j}`;
          const weight = s.weightG === null ? null : fromGrams(s.weightG, unit);
          return (
            <Fragment key={s.id}>
              <button {...tid(`${id}-options`)} className={`text-center font-semibold ${s.isWarmup ? 'text-orange-500' : 'text-gray-600 dark:text-gray-300'}`} onClick={() => setSetMenuFor(s)}
                aria-label={`Set ${s.isWarmup ? 'W' : s.setNumber} options`}>
                {s.isWarmup ? 'W' : s.setNumber}
              </button>
              {options.showPrevious && (
                <div {...tid(`${id}-previous`)} className="truncate text-center font-medium tabular-nums text-gray-600 dark:text-gray-300">{prev ? fmtSet(prev, unit) || '–' : '–'}</div>
              )}
              {hasWeight && (
                <div className="relative">
                  <NumberField testId={`${id}-weight`} label="Weight" value={weight}
                    placeholder={prev?.weightG != null ? fromGrams(prev.weightG, unit) : null}
                    onDraft={(v) => {
                      const weightG = v === null ? null : toGrams(v, unit);
                      setDraft({ setId: s.id, weightG });
                      keep(s, { weightG });
                    }}
                    onCommit={(v) => patch(s, { weightG: v === null ? null : toGrams(v, unit) })}
                    className={options.showPlates && kind === 'barbell' && weight !== null ? 'pr-6' : ''} />
                  {options.showPlates && kind === 'barbell' && weight !== null && (
                    <button {...tid(`${id}-plates`)} aria-label="Plate calculator" onClick={() => setPlateFor(weight)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400"><Icon name="plate" className="h-4 w-4" /></button>
                  )}
                </div>
              )}
              {/* Grey = suggested, not done yet. A tap fills it in, so the same reps as last time need no typing. */}
              {timed ? (
                <NumberField testId={`${id}-reps`} label="Seconds" value={s.done ? s.durationS : null} decimals={false}
                  placeholder={s.durationS ?? prev?.durationS ?? null}
                  onDraft={(v, start) => keep(s, entered(v, start))} onCommit={(v, start) => enter(s, v, start)} />
              ) : (
                <NumberField testId={`${id}-reps`} label="Reps" value={s.done ? s.reps : null} decimals={false}
                  placeholder={s.reps ?? prev?.reps ?? null}
                  onDraft={(v, start) => keep(s, entered(v, start))} onCommit={(v, start) => enter(s, v, start)} />
              )}
              <div className="flex justify-center text-green-600">
                {s.done && <span {...tid(`${id}-done`)} role="img" aria-label="Done"><Icon name="check" /></span>}
              </div>
            </Fragment>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">{options.actionOrder.map((a) => actions[a]).filter(Boolean)}</div>
      {options.restTimer === 'bottom' && timer}

      <Sheet open={menu} onClose={() => setMenu(false)} title={we.exercise.name}>
        <div className="flex flex-col">
          <button disabled={index === 0} className="py-3 text-left disabled:opacity-40" onClick={() => { setMenu(false); void run((ctx) => moveWorkoutExercise(ctx, workoutId, index, index - 1)); }}>Move up</button>
          <button disabled={index === count - 1} className="py-3 text-left disabled:opacity-40" onClick={() => { setMenu(false); void run((ctx) => moveWorkoutExercise(ctx, workoutId, index, index + 1)); }}>Move down</button>
          <button className="py-3 text-left text-red-600" onClick={() => { setMenu(false); void run((ctx) => removeWorkoutExercise(ctx, we.id)); }}>Remove exercise</button>
        </div>
      </Sheet>
      <Sheet open={!!setMenuFor} onClose={() => setSetMenuFor(null)} title="Set">
        <button className="w-full py-3 text-left text-red-600" onClick={() => { const s = setMenuFor!; setSetMenuFor(null); void run((ctx) => removeSet(ctx, s.id)); }}>Remove set</button>
      </Sheet>
      <PlateSheet weight={plateFor} unit={unit} plates={plates} onClose={() => setPlateFor(null)} />
    </section>
  );
}

function PlateSheet({ weight, unit, plates, onClose }: { weight: number | null; unit: WeightUnit; plates: PlateConfig; onClose: () => void }) {
  const load = weight === null ? null : platesFor(weight, plates);
  return (
    <Sheet open={weight !== null} onClose={onClose} title={`Plates for ${weight} ${unit}`} testId="plate-calculator">
      {load && (
        <>
          <p className="text-sm text-gray-500">Bar {plates.bar} {unit}. Each side:</p>
          <p {...tid('plate-calculator-per-side')} className="my-2 text-2xl font-bold">{load.perSide.length ? load.perSide.join(' + ') : 'Empty bar'}</p>
          {load.difference > 0 && (
            <p className="text-sm text-amber-600">{weight} {unit} can't be loaded exactly. Closest lower: {load.loaded} {unit} ({load.difference} {unit} less).</p>
          )}
        </>
      )}
    </Sheet>
  );
}

/** The rest countdown block (WR-13, WR-14). testIDs: rest-timer, rest-timer-value, rest-timer-plus/minus. */
export function RestTimerBlock() {
  const rest = useRestTimer();
  const run = useAction();
  const remaining = useRestRemaining();
  const [typing, setTyping] = useState<string | null>(null);
  // Enter and Escape close the field themselves; the blur that follows must not apply the text again.
  const closed = useRef(false);
  if (remaining === null) return null;
  const remember = (seconds: number) => {
    const exerciseId = rest.exerciseId;
    if (exerciseId) void run((ctx) => updateExercise(ctx, exerciseId, { restSeconds: seconds }));
  };
  const adjust = (delta: number) => remember(rest.adjust(delta));
  // WR-14: tap the time to type a rest time ("2:30", "3" = 3 min, "90" = 90 s); it is remembered for the exercise.
  const commitTyped = () => {
    if (closed.current) return;
    closed.current = true;
    const seconds = typing === null ? null : parseRest(typing);
    setTyping(null);
    if (seconds === null) return;
    rest.setTotal(seconds);
    remember(seconds);
  };
  return (
    <div {...tid('rest-timer')} className={`mt-2 flex items-center gap-2 rounded-xl px-3 py-2 ${remaining === 0 ? 'bg-green-100 dark:bg-green-900/40' : 'bg-accent-50 dark:bg-accent-900/30'}`}>
      <Icon name="timer" className="h-5 w-5 text-accent-600" />
      <span className="text-sm text-gray-600 dark:text-gray-300">Rest</span>
      {typing === null ? (
        <>
          {/* The countdown itself is the button's name (screen readers and Android's accessibility
              tree read "2:58"); the hint is its description. */}
          <button {...tid('rest-timer-value')} aria-describedby="rest-timer-hint" onClick={() => { closed.current = false; setTyping(formatCountdown(rest.seconds)); }}
            className="flex-1 text-left text-xl font-bold tabular-nums">{formatCountdown(remaining)}</button>
          <span id="rest-timer-hint" className="sr-only">Rest time left. Tap to type a rest time</span>
        </>
      ) : (
        <input {...tid('rest-timer-input')} autoFocus inputMode="decimal" aria-label="Rest time, minutes and seconds" value={typing}
          onFocus={(e) => e.target.select()} onChange={(e) => setTyping(e.target.value)} onBlur={commitTyped}
          onKeyDown={(e) => { if (e.key === 'Enter') commitTyped(); if (e.key === 'Escape') { closed.current = true; setTyping(null); } }}
          className="w-0 flex-1 rounded-lg bg-white px-2 py-0.5 text-xl font-bold tabular-nums text-gray-900 dark:bg-gray-800 dark:text-gray-100" />
      )}
      <button {...tid('rest-timer-minus')} aria-label="15 seconds less" onClick={() => adjust(-15)} className="rounded-lg bg-white px-2.5 py-1 text-sm font-semibold dark:bg-gray-800">−15</button>
      <button {...tid('rest-timer-plus')} aria-label="15 seconds more" onClick={() => adjust(15)} className="rounded-lg bg-white px-2.5 py-1 text-sm font-semibold dark:bg-gray-800">+15</button>
      <button aria-label="Skip rest" onClick={rest.stop} className="rounded-lg px-2 py-1 text-sm text-gray-500">Skip</button>
    </div>
  );
}
