import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';

// Every Must rule in spec/features needs a check that names it (or an explicit waiver),
// The report itself is not committed, so two pull requests cannot conflict in it. Details: scripts/spec-trace.mjs.
describe('spec trace', () => {
  it('every Must rule is traced to a check or an explicit waiver', () => {
    const run = spawnSync(process.execPath, ['scripts/spec-trace.mjs', '--check'], { encoding: 'utf8' });
    expect(run.stderr + run.stdout).toContain('spec-trace: ok');
    expect(run.status).toBe(0);
  });
});
