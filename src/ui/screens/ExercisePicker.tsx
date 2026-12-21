// Add-exercise sheet: type a name (suggestions from existing exercises, TP-5), then pick its type.
import { useState } from 'react';
import { useRead } from '../../features/data';
import { suggestExercises } from '../../data/repos/exercises';
import { EXERCISE_KINDS, type ExerciseKind } from '../../domain/model';
import { Sheet } from '../kit/Sheet';

export function ExercisePicker({ open, onClose, onPick }: {
  open: boolean; onClose: () => void; onPick: (name: string, kind: ExerciseKind) => void;
}) {
  const [name, setName] = useState('');
  const { data: suggestions = [] } = useRead(['suggest', name], (ctx) => suggestExercises(ctx, name));
  const close = () => { setName(''); onClose(); };
  const pick = (n: string, kind: ExerciseKind) => { setName(''); onPick(n.trim(), kind); };
  const exact = suggestions.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());

  return (
    <Sheet open={open} onClose={close} title="Add exercise" testId="exercise-picker">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Exercise name" aria-label="Exercise name"
        id="exercise-name-input" data-testid="exercise-name-input"
        className="w-full rounded-xl bg-gray-100 px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 dark:bg-gray-800" />
      {suggestions.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-800">
          {suggestions.map((s) => (
            <li key={s.id}>
              <button className="w-full px-1 py-2 text-left" onClick={() => pick(s.name, s.kind)}>
                {`${s.name} · ${EXERCISE_KINDS.find((k) => k.kind === s.kind)?.label ?? ''}`}
              </button>
            </li>
          ))}
        </ul>
      )}
      {name.trim() && !exact && (
        <>
          <p className="mb-2 mt-4 text-sm text-gray-500">Type of “{name.trim()}”:</p>
          <div className="grid grid-cols-2 gap-2">
            {EXERCISE_KINDS.map((k) => (
              <button key={k.kind} className="rounded-xl bg-accent-50 py-3 font-medium text-accent-700 dark:bg-accent-900/30 dark:text-accent-200" onClick={() => pick(name, k.kind)}>
                {k.label}
              </button>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
