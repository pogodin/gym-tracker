import { describe, expect, it } from 'vitest';
import { nextWorkingSetNumber, planWorkout, templateDiff, weightForNewSet } from './workoutRules';
import type { WorkoutSet } from './model';

const set = (setNumber: number, weightG: number | null, reps: number | null = 8, isWarmup = false): WorkoutSet =>
  ({ id: `s${setNumber}${isWarmup ? 'w' : ''}`, setNumber, isWarmup, weightG, reps, durationS: null, done: true });

describe('WR-1..3 planWorkout', () => {
  it('WR-1 copies sets (weight, reps, set number) from the last workout of the template', () => {
    const plan = planWorkout(['squat', 'row'], [
      { exerciseId: 'squat', sets: [set(1, 20412, 10, true), set(1, 100000, 5), set(2, 105000, 5)] },
      { exerciseId: 'row', sets: [] },
    ]);
    expect(plan).toEqual([
      { exerciseId: 'squat', sets: [{ setNumber: 1, weightG: 100000, reps: 5, durationS: null }, { setNumber: 2, weightG: 105000, reps: 5, durationS: null }] },
      { exerciseId: 'row', sets: [] },
    ]);
  });

  it('WR-1 follows the current template list (added exercise starts empty, removed one is dropped)', () => {
    const plan = planWorkout(['squat', 'dips'], [{ exerciseId: 'squat', sets: [set(1, 1)] }, { exerciseId: 'curl', sets: [set(1, 1)] }]);
    expect(plan.map((p) => [p.exerciseId, p.sets.length])).toEqual([['squat', 1], ['dips', 0]]);
  });

  it('WR-2 template exercises with no sets when there is no previous workout', () => {
    expect(planWorkout(['a', 'b'], null)).toEqual([{ exerciseId: 'a', sets: [] }, { exerciseId: 'b', sets: [] }]);
  });

  it('WR-3 empty with neither', () => {
    expect(planWorkout(null, null)).toEqual([]);
  });
});

describe('WR-4 weightForNewSet', () => {
  it('takes the last working set weight; explicit wins; warm-ups ignored', () => {
    expect(weightForNewSet([set(1, 100), set(2, 110)])).toBe(110);
    expect(weightForNewSet([set(1, 100)], 120)).toBe(120);
    expect(weightForNewSet([set(1, 45, 10, true)])).toBeNull();
    expect(weightForNewSet([])).toBeNull();
  });
});

describe('WR-5 nextWorkingSetNumber', () => {
  it('continues from the highest working set number, keeping gaps', () => {
    expect(nextWorkingSetNumber([set(1, 1), set(3, 1)])).toBe(4);
    expect(nextWorkingSetNumber([set(1, 1, 1, true), set(2, 1, 1, true)])).toBe(1);
  });
});

describe('WR-12 templateDiff', () => {
  it('lists added and removed exercises', () => {
    expect(templateDiff(['a', 'b'], ['a', 'c'])).toEqual({ added: ['c'], removed: ['b'] });
  });
});
