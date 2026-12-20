// WR-17: warm-up sets before the first working set of a barbell exercise.
import { nearestLoadable, type PlateConfig } from './plates';

export interface WarmupSet {
  weight: number;
  reps: number;
}

const STEPS: { pct: number; reps: number }[] = [
  { pct: 0.5, reps: 5 },
  { pct: 0.7, reps: 3 },
  { pct: 0.85, reps: 1 },
];

/** Bar x10, then 50% x5, 70% x3, 85% x1 rounded to loadable weights; steps below the bar are skipped. */
export function warmupSets(working: number, config: PlateConfig): WarmupSet[] {
  const sets: WarmupSet[] = [{ weight: config.bar, reps: 10 }];
  for (const { pct, reps } of STEPS) {
    const raw = working * pct;
    if (raw < config.bar) continue;
    const weight = nearestLoadable(raw, config);
    if (weight <= config.bar) continue;
    sets.push({ weight, reps });
  }
  return sets;
}
