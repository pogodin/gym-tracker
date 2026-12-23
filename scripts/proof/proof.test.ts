import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { casesIn, exec, problems, rulesIn } from './proof.mjs';

// The map is spec/proof/*.yaml. What it is and how to add a case: docs/testing/proof-map.md.
describe('proof map', () => {
  it('every Must rule has its cases, and every case has a test and a break', () => {
    const run = spawnSync(process.execPath, ['scripts/proof/proof.mjs', '--check'], { encoding: 'utf8' });
    expect(run.stderr + run.stdout).toContain('proof map: ok');
    expect(run.status).toBe(0);
  });

  const rules = rulesIn('- **AA-1 (Must)** One. **AA-2 (Must)** Two.\n- **AA-3 (Should)** Three.');
  const repo = { exists: (f: string) => f === 'a.test.ts', text: () => "it('works', () => {})", flows: [], named: new Map() };
  const good = `
AA-1:
  - { case: One works., level: unit, check: a.test.ts, test: works, break: { file: src/a.ts, find: x, replace: "" } }
AA-2:
  - { case: Two rings., level: manual, reason: needs ears }`;
  const check = (yaml: string, more = {}) => problems(rules, casesIn(yaml), { ...repo, ...more }).join('\n');

  it('accepts a complete map', () => expect(check(good)).toBe(''));
  it.each([
    ['a Must rule without a case', good.replace('AA-2', 'AA-3'), 'AA-2 (Must) has no case'],
    ['an unknown rule', good.replace('AA-2', 'AA-9'), 'no such rule'],
    ['a test that does not exist', good.replace('test: works', 'test: sleeps'), 'has no test named'],
    ['a missing break', good.replace(/, break: \{.*?\}/, ''), 'needs a break'],
    ['a break in a test', good.replace('src/a.ts', 'src/a.test.ts'), 'changes the app, not a test'],
    ['a manual check without a reason', good.replace(', reason: needs ears', ''), 'needs a "reason"'],
  ])('refuses %s', (_, yaml, message) => expect(check(yaml)).toContain(message));
  it('refuses a flow that proves nothing', () => expect(check(good, { flows: ['b.yaml'] })).toContain('b.yaml proves no case'));
  it('refuses a test that names an unknown rule', () => expect(check(good, { named: new Map([['ZZ-1', ['b.test.ts']]]) })).toContain('ZZ-1 is named by'));
  it('stops a run that never ends, with everything it started', async () => {
    const late = join(mkdtempSync(join(tmpdir(), 'exec-')), 'late');
    const { code, out } = await exec('bash', ['-c', `(sleep 1; touch '${late}') & wait`], '.', {}, 300);
    expect(code).toBeNull();
    expect(out).toContain('did not finish in 0.3 s');
    await new Promise((r) => setTimeout(r, 1500));
    expect(existsSync(late)).toBe(false);   // the child was stopped too
  });
});
