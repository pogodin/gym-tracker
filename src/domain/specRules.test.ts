// Runs every tests-as-data file in spec/scenarios/rules/ (protected; see spec/scenarios/README.md).
// A rules file without a runner here fails CI.
import { describe, expect, it } from 'vitest';
import { platesFor } from './plates';
import { warmupSets } from './warmup';
import { adjustRest, restSecondsFor } from './restTimer';
import { fromGrams, toGrams, type WeightUnit } from './units';

interface RuleFile {
  rule: string;
  description: string;
  cases: { name: string; input: Record<string, unknown>; expected: unknown }[];
}

const files = import.meta.glob<RuleFile>('../../spec/scenarios/rules/*.json', { eager: true, import: 'default' });

type Runner = (input: Record<string, unknown>) => unknown;

/* eslint-disable @typescript-eslint/no-explicit-any */
const runners: Record<string, Runner> = {
  'WR-18': (i: any) => platesFor(i.target, { bar: i.bar, plates: i.plates }),
  'WR-17': (i: any) => warmupSets(i.working, { bar: i.bar, plates: i.plates }),
  'WR-14': (i: any) => (i.op === 'adjust' ? adjustRest(i.seconds, i.delta) : restSecondsFor(i.history, i.exercise)),
  'AC-3': (i: any) => {
    const unit = i.unit as WeightUnit;
    if (i.op === 'toGrams') return toGrams(i.value, unit);
    if (i.op === 'display') return fromGrams(i.grams, unit);
    if (i.op === 'roundTrip') return fromGrams(toGrams(i.value, unit), unit);
    throw new Error(`unknown op ${i.op}`);
  },
};
/* eslint-enable @typescript-eslint/no-explicit-any */

describe('spec/scenarios/rules', () => {
  it('has at least one rules file', () => {
    expect(Object.keys(files).length).toBeGreaterThan(0);
  });

  for (const [path, file] of Object.entries(files)) {
    describe(`${file.rule} (${path.split('/').pop()})`, () => {
      it('has a runner', () => {
        expect(runners[file.rule], `no runner for ${file.rule}`).toBeDefined();
      });
      for (const c of file.cases) {
        it(c.name, () => {
          expect(runners[file.rule]?.(c.input)).toEqual(c.expected);
        });
      }
    });
  }
});
