import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fill, readFlow, selector, STEPS } from './play.mjs';
import deviceOnly from './device-only.json';

const dir = 'spec/scenarios/flows';
const names = readdirSync(dir).filter((f) => f.endsWith('.yaml')).map((f) => f.slice(0, -5));

describe('browser player for the acceptance flows', () => {
  it.each(names.filter((n) => !(n in deviceOnly)))('%s uses only steps the player knows', (name) => {
    const steps = readFlow(`${dir}/${name}.yaml`).steps.map((s) => (typeof s === 'string' ? s : Object.keys(s)[0]));
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.filter((s) => !STEPS.includes(s))).toEqual([]);
  });

  it('lists only existing flows as device-only, each with a reason', () => {
    for (const [name, reason] of Object.entries(deviceOnly)) {
      expect(names).toContain(name);
      expect(reason.length).toBeGreaterThan(20);
    }
  });

  it('fills variables and refuses one without a value', () => {
    expect(fill({ id: 'template-${NAME}' }, { NAME: 'Legs' })).toEqual({ id: 'template-Legs' });
    expect(() => fill('${NAME}', {})).toThrow('NAME');
  });

  it('refuses a selector it would have to guess at', () => {
    expect(selector('Save')).toEqual({ text: 'Save' });
    expect(() => selector({ id: 'x', index: 1 })).toThrow('unsupported');
  });
});
