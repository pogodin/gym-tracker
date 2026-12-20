import { describe, expect, it } from 'vitest';
import { initialWeightForNewSet, nextSetNumber, planNewSession, reindexExercises } from './workoutRules';
import type { DayTemplateWithExercises, SessionSet, WorkoutSessionWithExercises } from '../types';

const set = (setNumber: number, weight: number | null, reps: number | null = 8): SessionSet =>
  ({ id: setNumber, exerciseId: 1, setNumber, weight, reps, completed: false }) as unknown as SessionSet;

const session = (exercises: { name: string; orderIndex: number; sets: SessionSet[] }[]) =>
  ({ id: 1, templateId: 1, exercises: exercises.map((e, i) => ({ id: i + 1, sessionId: 1, ...e })) }) as unknown as WorkoutSessionWithExercises;

const template = (names: string[]) =>
  ({ id: 1, name: 'Day A', exercises: names.map((name, i) => ({ id: i + 1, templateId: 1, name, orderIndex: i })) }) as unknown as DayTemplateWithExercises;

describe('WR-1..3 planNewSession', () => {
  it('WR-1 copies exercises and sets from the last completed session', () => {
    const last = session([
      { name: 'Squat', orderIndex: 0, sets: [set(1, 100, 5), set(2, 105, 5)] },
      { name: 'Row', orderIndex: 1, sets: [] },
    ]);
    expect(planNewSession(last, template(['Bench']))).toEqual([
      { name: 'Squat', orderIndex: 0, sets: [{ setNumber: 1, weight: 100, reps: 5 }, { setNumber: 2, weight: 105, reps: 5 }] },
      { name: 'Row', orderIndex: 1, sets: [] },
    ]);
  });

  it('WR-2 falls back to template exercises without sets', () => {
    expect(planNewSession(session([]), template(['Bench', 'Pull-up']))).toEqual([
      { name: 'Bench', orderIndex: 0, sets: [] },
      { name: 'Pull-up', orderIndex: 1, sets: [] },
    ]);
    expect(planNewSession(null, template(['Bench']))).toHaveLength(1);
  });

  it('WR-3 starts empty with neither history nor template exercises', () => {
    expect(planNewSession(undefined, template([]))).toEqual([]);
    expect(planNewSession(null, null)).toEqual([]);
  });
});

describe('WR-4 initialWeightForNewSet', () => {
  it('uses the last set weight', () => expect(initialWeightForNewSet([set(1, 60), set(2, 70)])).toBe(70));
  it('is null with no sets', () => expect(initialWeightForNewSet([])).toBeNull());
  it('explicit weight wins, including 0', () => {
    expect(initialWeightForNewSet([set(1, 60)], 80)).toBe(80);
    expect(initialWeightForNewSet([set(1, 60)], 0)).toBe(0);
  });
  it('null explicit falls back to last set', () => expect(initialWeightForNewSet([set(1, 60)], null)).toBe(60));
});

describe('WR-5 nextSetNumber', () => {
  it('starts at 1', () => expect(nextSetNumber([])).toBe(1));
  it('continues after the highest number, keeping gaps', () => expect(nextSetNumber([{ setNumber: 1 }, { setNumber: 3 }])).toBe(4));
});

describe('WR-6 reindexExercises', () => {
  it('renumbers 0..n-1 in display order', () => {
    const out = reindexExercises([{ orderIndex: 5, name: 'b' }, { orderIndex: 2, name: 'a' }]);
    expect(out.map((e) => [e.name, e.orderIndex])).toEqual([['b', 0], ['a', 1]]);
  });
});
