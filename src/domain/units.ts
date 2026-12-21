// AC-3: weights are stored in grams; shown and entered in the user's unit.
export type WeightUnit = 'lb' | 'kg';

export const GRAMS_PER_LB = 453.59237;

const gramsPerUnit = (unit: WeightUnit) => (unit === 'lb' ? GRAMS_PER_LB : 1000);

/** Entered value in the user's unit → integer grams (nearest gram). */
export function toGrams(value: number, unit: WeightUnit): number {
  return Math.round(value * gramsPerUnit(unit));
}

/** Stored grams → value in the user's unit, rounded to 0.1. */
export function fromGrams(grams: number, unit: WeightUnit): number {
  return Math.round((grams / gramsPerUnit(unit)) * 10) / 10;
}

/** Display string without trailing ".0" (135, 61.2). */
export function formatWeight(grams: number | null | undefined, unit: WeightUnit): string {
  if (grams === null || grams === undefined) return '';
  return String(fromGrams(grams, unit));
}
