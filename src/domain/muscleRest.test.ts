import { describe, expect, it } from 'vitest';
import { recentLoads, restMark, restReason, type TrainedExercise } from './muscleRest';

const now = new Date(2027, 2, 15, 8).getTime();
const on = (daysAgo: number, name: string, sets = 3, hour = 20): TrainedExercise =>
  ({ name, sets, date: new Date(2027, 2, 15 - daysAgo, hour).getTime() });
const mark = (name: string, ...trained: TrainedExercise[]) => {
  const m = restMark(name, recentLoads(trained, now));
  return m && `${m.level} ${restReason(m)}`;
};

describe('rest mark (TP-7)', () => {
  it('marks a similar exercise for two calendar days, and not on the third', () => {
    expect(mark('Incline Bench Press', on(0, 'Bench Press', 3, 7))).toBe('rest Chest: Bench Press, today');
    expect(mark('Incline Bench Press', on(1, 'Bench Press'))).toBe('rest Chest: Bench Press, yesterday');
    expect(mark('Incline Bench Press', on(2, 'Bench Press', 3, 1))).toBe('rest Chest: Bench Press, 2 days ago');
    expect(mark('Incline Bench Press', on(3, 'Bench Press', 3, 23))).toBeUndefined();
    expect(mark('Squat', on(1, 'Bench Press'))).toBeUndefined();
  });

  it('a muscle that only helped is a light mark, for one day less', () => {
    expect(mark('Triceps Pushdown', on(1, 'Bench Press'))).toBe('light Triceps: Bench Press, yesterday');
    expect(mark('Triceps Pushdown', on(2, 'Bench Press'))).toBeUndefined();
  });

  it('needs two sets in a day, which may come from two exercises', () => {
    expect(mark('Dumbbell Fly', on(1, 'Bench Press', 1))).toBeUndefined();
    expect(mark('Dumbbell Fly', on(1, 'Bench Press', 1), on(2, 'Bench Press', 1))).toBeUndefined();
    expect(mark('Dumbbell Fly', on(1, 'Push-Up', 1), on(1, 'Bench Press', 2))).toBe('rest Chest: Bench Press, yesterday');
  });

  it('prefers "rest" over "light", then the latest day', () => {
    // Dips: chest and triceps are main muscles.
    expect(mark('Dips', on(0, 'Overhead Press', 3, 7), on(2, 'Bench Press'))).toBe('rest Chest: Bench Press, 2 days ago');
    expect(mark('Dips', on(1, 'Triceps Pushdown'), on(2, 'Bench Press'))).toBe('rest Triceps: Triceps Pushdown, yesterday');
  });

  it('finds muscles by another common name and says nothing about unknown exercises or future dates', () => {
    expect(mark('OHP', on(1, 'overhead press'))).toBe('rest Front shoulders: overhead press, yesterday');
    expect(mark('Garage Thing', on(1, 'Bench Press'))).toBeUndefined();
    expect(mark('Bench Press', on(1, 'Garage Thing'))).toBeUndefined();
    expect(mark('Bench Press', on(-1, 'Bench Press'))).toBeUndefined();
  });
});
