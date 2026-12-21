import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';

// Every Must rule in spec/features needs a check that names it (or an explicit waiver),
// and docs/spec-trace.md must be current. Details: scripts/spec-trace.mjs.
describe('spec trace', () => {
  it('every rule is traced to a check and the report is up to date', () => {
    const run = spawnSync(process.execPath, ['scripts/spec-trace.mjs', '--check'], { encoding: 'utf8' });
    expect(run.stderr + run.stdout).toContain('spec-trace: ok');
    expect(run.status).toBe(0);
  });
});
