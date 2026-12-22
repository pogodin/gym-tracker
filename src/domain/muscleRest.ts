// TP-7: which muscles were trained in the last days, and the rest mark for an exercise about to be added.
// Why these limits: docs/research/exercise-catalogue.md, section 3.
import { findInCatalog, type Muscle } from './exerciseCatalog';

/** One exercise of a finished workout: working sets marked done. */
export interface TrainedExercise { name: string; date: number; sets: number }

/** Muscles of an exercise by its name; undefined when unknown. */
export type MuscleLookup = (name: string) => { primary: Muscle[]; secondary: Muscle[] } | undefined;

export interface RestMark {
  /** 'rest': it was a main muscle of that exercise. 'light': it only helped. */
  level: 'rest' | 'light';
  muscle: Muscle;
  exercise: string;
  /** Calendar days: 0 is today, 1 yesterday. */
  daysAgo: number;
}

/** A muscle counts as trained on a day with at least this many sets. */
const MIN_SETS = 2;
/** Marked up to this many calendar days later. */
const DAYS: Record<RestMark['level'], number> = { rest: 2, light: 1 };
export const REST_DAYS = DAYS.rest;

/** Start of the local day `daysBack` days before `ms`. */
export function startOfDay(ms: number, daysBack = 0): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysBack).getTime();
}

// Rounded, because a day has 23 or 25 hours when the clocks change.
const daysBetween = (from: number, to: number) => Math.round((startOfDay(to) - startOfDay(from)) / 86_400_000);

export interface MuscleLoad extends RestMark { sets: number }

/** Every muscle that still needs rest, with the exercise that did most of its sets that day. */
export function recentLoads(trained: TrainedExercise[], now: number, musclesOf: MuscleLookup = findInCatalog): MuscleLoad[] {
  const loads = new Map<string, MuscleLoad & { best: number }>();
  for (const t of trained) {
    const known = musclesOf(t.name);
    const daysAgo = daysBetween(t.date, now);
    if (!known || daysAgo < 0) continue;
    const add = (level: RestMark['level'], muscle: Muscle) => {
      if (daysAgo > DAYS[level]) return;
      const key = `${level}:${muscle}:${daysAgo}`;
      const load = loads.get(key) ?? { level, muscle, daysAgo, exercise: t.name, sets: 0, best: 0 };
      load.sets += t.sets;
      if (t.sets > load.best) { load.best = t.sets; load.exercise = t.name; }
      loads.set(key, load);
    };
    for (const m of known.primary) add('rest', m);
    for (const m of known.secondary) add('light', m);
  }
  return [...loads.values()].filter((l) => l.sets >= MIN_SETS)
    .map(({ level, muscle, daysAgo, exercise, sets }) => ({ level, muscle, daysAgo, exercise, sets }));
}

/** The mark for an exercise: its main muscles only; "rest" before "light", then the most recent. */
export function restMark(name: string, loads: MuscleLoad[], musclesOf: MuscleLookup = findInCatalog): RestMark | undefined {
  const main = musclesOf(name)?.primary ?? [];
  const [top] = loads.filter((l) => main.includes(l.muscle))
    .sort((a, b) => Number(b.level === 'rest') - Number(a.level === 'rest') || a.daysAgo - b.daysAgo || b.sets - a.sets);
  return top && { level: top.level, muscle: top.muscle, exercise: top.exercise, daysAgo: top.daysAgo };
}

const MUSCLE_LABEL: Partial<Record<Muscle, string>> = {
  front_delts: 'Front shoulders', side_delts: 'Side shoulders', rear_delts: 'Rear shoulders', upper_back: 'Upper back', lower_back: 'Lower back',
  adductors: 'Inner thighs', abductors: 'Outer hips',
};

/** "Chest: Bench Press, 2 days ago" */
export function restReason(mark: RestMark): string {
  const muscle = MUSCLE_LABEL[mark.muscle] ?? mark.muscle[0].toUpperCase() + mark.muscle.slice(1);
  const when = mark.daysAgo === 0 ? 'today' : mark.daysAgo === 1 ? 'yesterday' : `${mark.daysAgo} days ago`;
  return `${muscle}: ${mark.exercise}, ${when}`;
}
