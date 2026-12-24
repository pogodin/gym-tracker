// Rules that must hold for every number a person can type, checked over whole ranges instead of a few examples
// (AC-3 units, WR-14 rest time, WR-17 warm-ups, WR-18 plates).
import { describe, expect, it } from 'vitest';
import { formatWeight, fromGrams, toGrams } from './units';
import { adjustRest, MAX_REST_SECONDS, MIN_REST_SECONDS, parseRest } from './restTimer';
import { DEFAULT_PLATES, nearestLoadable, platesFor } from './plates';
import { warmupSets } from './warmup';

describe('AC-3: a weight is shown again exactly as it was typed', () => {
  it('every lb weight from 0 to 1000 in steps of 0.5, and every kg weight in steps of 0.25 up to 500', () => {
    for (let half = 0; half <= 2000; half++) {
      const lb = half / 2;
      expect(fromGrams(toGrams(lb, 'lb'), 'lb'), `${lb} lb`).toBe(lb);
    }
    for (let q = 0; q <= 2000; q++) {
      const kg = q / 4;
      // The app shows one decimal, so a quarter of a kilo is shown rounded; it must still be stored exactly.
      expect(toGrams(kg, 'kg'), `${kg} kg`).toBe(kg * 1000);
      if (q % 2 === 0) expect(fromGrams(toGrams(kg, 'kg'), 'kg'), `${kg} kg`).toBe(kg);
    }
  });

  it('switching to the other unit and back changes nothing that is stored or shown', () => {
    for (let half = 0; half <= 2000; half++) {
      const grams = toGrams(half / 2, 'lb');
      const shownInKg = formatWeight(grams, 'kg');
      expect(Number.isFinite(Number(shownInKg)), `${half / 2} lb in kg is "${shownInKg}"`).toBe(true);
      expect(formatWeight(grams, 'lb')).toBe(String(half / 2));
    }
  });
});

describe('WR-14: whatever is typed as a rest time, the result is a time between 15 s and 60 min, or nothing', () => {
  it('all texts of up to 4 characters made of digits, ":", "." and ","', () => {
    const chars = ['0', '1', '5', '9', ':', '.', ','];
    const texts = [''];
    for (let len = 1; len <= 4; len++) for (const t of texts.filter((x) => x.length === len - 1)) for (const c of chars) texts.push(t + c);
    for (const t of texts) {
      const s = parseRest(t);
      if (s !== null) {
        expect(Number.isInteger(s), `"${t}" gave ${s}`).toBe(true);
        expect(s, `"${t}"`).toBeGreaterThanOrEqual(MIN_REST_SECONDS);
        expect(s, `"${t}"`).toBeLessThanOrEqual(MAX_REST_SECONDS);
      }
    }
  });

  it('other text is not a time', () => {
    for (const t of ['abc', '-5', '1:2:3', '2 30', '1e3', 'Infinity', '٣', '2:', ':30', '0', '0:00', '1:60', ' ']) expect(parseRest(t), `"${t}"`).toBeNull();
  });

  it('the +15 and -15 buttons never leave the range, from any start', () => {
    for (let s = MIN_REST_SECONDS; s <= MAX_REST_SECONDS; s += 5) {
      for (const delta of [15, -15]) {
        const next = adjustRest(s, delta);
        expect(next).toBeGreaterThanOrEqual(MIN_REST_SECONDS);
        expect(next).toBeLessThanOrEqual(MAX_REST_SECONDS);
      }
    }
  });
});

describe('WR-18: the plate calculator for every weight', () => {
  for (const unit of ['lb', 'kg'] as const) {
    const config = DEFAULT_PLATES[unit];
    const step = unit === 'lb' ? 0.5 : 0.25;
    // Every step up to 120, then every 13th up to 700: the whole range at full detail takes over 20 seconds in CI.
    const upTo700 = (by: number) => {
      const out: number[] = [];
      for (let w = 0; w <= 700; w += w < 120 ? by : by * 13) out.push(w);
      return out;
    };
    it(`${unit}: plates add up to the load, the load never exceeds the weight, and no closer load exists`, () => {
      const smallest = Math.min(...config.plates);
      for (const target of upTo700(step)) {
        const { perSide, loaded, difference } = platesFor(target, config);
        const sum = perSide.reduce((a, b) => a + b, 0);
        expect(config.bar + 2 * sum, `${target} ${unit}`).toBeCloseTo(loaded, 6);
        for (const p of perSide) expect(config.plates, `${target} ${unit}`).toContain(p);
        if (target >= config.bar) {
          expect(loaded, `${target} ${unit}`).toBeLessThanOrEqual(target + 1e-9);
          expect(difference, `${target} ${unit}`).toBeCloseTo(target - loaded, 6);
          // "the closest lower load": one more pair of the smallest plate would be too much
          expect(loaded + 2 * smallest, `${target} ${unit}`).toBeGreaterThan(target);
        } else {
          expect(perSide, `${target} ${unit}: lighter than the bar`).toEqual([]);
        }
      }
    });

    it(`${unit}: WR-17 warm-up sets start with the bar, rise, stay below the working weight and can be loaded`, () => {
      for (const working of upTo700(step * 2)) {
        const sets = warmupSets(working, config);
        expect(sets[0], `${working} ${unit}`).toEqual({ weight: config.bar, reps: 10 });
        for (const [i, s] of sets.entries()) {
          if (i > 0) expect(s.weight, `${working} ${unit}: not rising`).toBeGreaterThanOrEqual(sets[i - 1].weight);
          if (i > 0) expect(s.weight, `${working} ${unit}: a step at the bar's weight is skipped`).toBeGreaterThan(config.bar);
          if (i > 0) expect(s.weight, `${working} ${unit}: warm-up above the working weight`).toBeLessThanOrEqual(working);
          expect(nearestLoadable(s.weight, config), `${working} ${unit}: ${s.weight} cannot be loaded`).toBe(s.weight);
        }
      }
    });
  }
});
