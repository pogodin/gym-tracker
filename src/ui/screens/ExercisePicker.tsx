// Add-exercise sheet: type a name (suggestions: the user's exercises, TP-5, then the catalogue, TP-6) or pick a type for a new one.
// In a live workout, exercises whose main muscle was trained in the last days carry a rest mark (TP-7).
import { useState } from 'react';
import { useRead } from '../../features/data';
import { suggestForPicker } from '../../data/repos/exercises';
import { trainedSince } from '../../data/repos/progress';
import { EXERCISE_KINDS, type ExerciseKind } from '../../domain/model';
import { recentLoads, REST_DAYS, restMark, restReason, startOfDay } from '../../domain/muscleRest';
import { Sheet } from '../kit/Sheet';

const MARK_STYLE = {
  rest: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  light: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200',
};

export function ExercisePicker({ open, onClose, onPick, showRest = false }: {
  /** TP-7: only where the exercise is about to be done, so not in the template editor or a past workout. */
  showRest?: boolean; open: boolean; onClose: () => void; onPick: (name: string, kind: ExerciseKind) => void;
}) {
  const [name, setName] = useState('');
  const { data: suggestions = [] } = useRead(['suggest', name], (ctx) => suggestForPicker(ctx, name));
  const { data: loads = [] } = useRead(['recent-loads', open && showRest], async (ctx) => {
    if (!open || !showRest) return [];
    return recentLoads(await trainedSince(ctx, startOfDay(ctx.now(), REST_DAYS)), ctx.now());
  });
  const close = () => { setName(''); onClose(); };
  const pick = (n: string, kind: ExerciseKind) => { setName(''); onPick(n.trim(), kind); };
  const exact = suggestions.find((s) => s.own && s.name.toLowerCase() === name.trim().toLowerCase());

  return (
    <Sheet open={open} onClose={close} title="Add exercise" testId="exercise-picker">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Exercise name" aria-label="Exercise name"
        id="exercise-name-input" data-testid="exercise-name-input"
        className="w-full rounded-xl bg-gray-100 px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-accent-500 dark:bg-gray-800" />
      {suggestions.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-800">
          {suggestions.map((s) => {
            const mark = restMark(s.name, loads);
            return (
              <li key={s.name}>
                <button className="w-full px-1 py-2 text-left" onClick={() => pick(s.name, s.kind)}>
                  <span className="block">{`${s.name} · ${s.label}`}</span>
                  {mark && (
                    <span className="mt-0.5 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                      <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold ${MARK_STYLE[mark.level]}`}>{mark.level === 'rest' ? 'Rest' : 'Go light'}</span>
                      <span className="min-w-0 truncate">{restReason(mark)}</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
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
