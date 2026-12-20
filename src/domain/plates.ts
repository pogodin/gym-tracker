// WR-18 plate calculator and the loadable-weight helpers used by WR-17 warm-ups.
// All values are in the user's display unit (lb or kg). Plates come in unlimited pairs.

export interface PlateConfig {
  bar: number;
  plates: number[];
}

export const DEFAULT_PLATES = {
  lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] },
  kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] },
} as const satisfies Record<'lb' | 'kg', PlateConfig>;

// Work in hundredths to avoid floating-point drift (1.25 kg plates).
const SCALE = 100;
const toInt = (v: number) => Math.round(v * SCALE);
const fromInt = (v: number) => v / SCALE;

/** reachable[x] = a combination of plates sums to exactly x (one side, scaled). */
function reachableTable(maxPerSide: number, plates: number[]): Uint8Array {
  const table = new Uint8Array(maxPerSide + 1);
  table[0] = 1;
  const ints = plates.map(toInt).filter((p) => p > 0);
  for (let x = 1; x <= maxPerSide; x++) {
    for (const p of ints) {
      if (p <= x && table[x - p]) {
        table[x] = 1;
        break;
      }
    }
  }
  return table;
}

export interface PlateLoad {
  perSide: number[];
  loaded: number;
  difference: number;
}

/** Plates per side (largest first) for the heaviest load not above the target. */
export function platesFor(target: number, { bar, plates }: PlateConfig): PlateLoad {
  const perSideMax = Math.max(0, Math.floor((toInt(target) - toInt(bar)) / 2));
  const table = reachableTable(perSideMax, plates);
  let best = perSideMax;
  while (best > 0 && !table[best]) best--;

  const sorted = plates.map(toInt).filter((p) => p > 0).sort((a, b) => b - a);
  const perSide: number[] = [];
  let rest = best;
  while (rest > 0) {
    const p = sorted.find((plate) => plate <= rest && table[rest - plate]);
    if (p === undefined) break; // unreachable by construction
    perSide.push(fromInt(p));
    rest -= p;
  }
  const loaded = fromInt(toInt(bar) + 2 * best);
  return { perSide, loaded, difference: fromInt(toInt(target) - toInt(loaded)) };
}

/** Nearest loadable total weight (bar + pairs); ties round down. Never below the bar. */
export function nearestLoadable(weight: number, { bar, plates }: PlateConfig): number {
  const barI = toInt(bar);
  const w = toInt(weight);
  if (w <= barI) return bar;
  const maxPlate = Math.max(0, ...plates.map(toInt));
  const perSideTarget = (w - barI) / 2;
  const limit = Math.ceil(perSideTarget) + maxPlate;
  const table = reachableTable(limit, plates);
  let below = Math.floor(perSideTarget);
  while (below > 0 && !table[below]) below--;
  let above = Math.ceil(perSideTarget);
  while (above <= limit && !table[above]) above++;
  const lowTotal = barI + 2 * below;
  if (above > limit) return fromInt(lowTotal);
  const highTotal = barI + 2 * above;
  return fromInt(w - lowTotal <= highTotal - w ? lowTotal : highTotal);
}
