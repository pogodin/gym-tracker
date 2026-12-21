import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';

// Generated diagrams (docs/architecture/diagrams/data-model.md, modules.md) must match the code.
// Details: scripts/gen-diagrams.mjs.
describe('generated diagrams', () => {
  it('are up to date with the migrations and imports', () => {
    const run = spawnSync(process.execPath, ['scripts/gen-diagrams.mjs', '--check'], { encoding: 'utf8' });
    expect(run.stderr + run.stdout).toContain('gen-diagrams: ok');
    expect(run.status).toBe(0);
  });
});
