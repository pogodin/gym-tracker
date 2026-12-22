import { describe, expect, it } from 'vitest';
import { EXERCISE_CATALOG, MUSCLES, exerciseNameKey, findInCatalog, suggestFromCatalog } from './exerciseCatalog';

const names = (text: string) => suggestFromCatalog(text).map((e) => e.name);

describe('exercise catalogue (TP-6)', () => {
  it('covers the popular exercises, and each muscle is the main target of at least two', () => {
    expect(EXERCISE_CATALOG).toHaveLength(213);
    for (const m of MUSCLES) expect(EXERCISE_CATALOG.filter((e) => e.primary.includes(m)).length, m).toBeGreaterThan(1);
  });

  it('has a primary muscle for every exercise and never lists a muscle twice', () => {
    for (const e of EXERCISE_CATALOG) {
      expect(e.primary.length, e.name).toBeGreaterThan(0);
      const all = [...e.primary, ...e.secondary];
      expect(new Set(all).size, e.name).toBe(all.length);
    }
  });

  it('gives every name and alias to exactly one exercise', () => {
    const owner = new Map<string, string>();
    for (const e of EXERCISE_CATALOG) for (const n of [e.name, ...e.aliases]) {
      expect(owner.get(exerciseNameKey(n)) ?? e.name, n).toBe(e.name);
      owner.set(exerciseNameKey(n), e.name);
    }
  });

  it('covers every kind of equipment', () => {
    expect(new Set(EXERCISE_CATALOG.map((e) => e.equipment))).toEqual(new Set(['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell']));
    expect(findInCatalog('Plank')?.kind).toBe('timed');
    expect(findInCatalog('Leg Press')?.kind).toBe('dumbbell_machine');
  });

  it('knows a name however it is written', () => {
    for (const n of ['incline bench press', 'Inclined Bench Press', 'Bench press, incline']) expect(findInCatalog(n)?.name, n).toBe('Incline Bench Press');
    for (const n of ['push ups', 'Pushups', 'push-up']) expect(findInCatalog(n)?.name, n).toBe('Push-Up');
    expect(findInCatalog('DB curl')?.name).toBe('Dumbbell Curl');
    expect(findInCatalog('Zercher carry')).toBeUndefined();
  });

  it('suggests by the start of any word: names before aliases, popular exercises first', () => {
    expect(names('bench')).toEqual(['Bench Press', 'Bench Dip', 'Dumbbell Bench Press', 'Incline Bench Press', 'Close-Grip Bench Press']);
    expect(names('inc be')[0]).toBe('Incline Bench Press');
    expect(names('ohp')).toEqual(['Overhead Press']);
    expect(names('rdl')[0]).toBe('Romanian Deadlift');
    for (const n of ['pushups', 'push ups']) expect(names(n)[0], n).toBe('Push-Up');
    expect(names('sit ups')[0]).toBe('Sit-Up');
    expect(names('curls')).toContain('Barbell Curl');
    expect(names('squat')[0]).toBe('Squat');
    expect(names('  ')).toEqual([]);
    expect(names('xyz')).toEqual([]);
  });

  it('bench press and incline bench press share the main muscle; a row does not', () => {
    const main = (n: string) => findInCatalog(n)!.primary;
    expect(main('Bench Press')).toEqual(main('Incline Bench Press'));
    expect(main('Barbell Row')).not.toContain('chest');
  });
});
