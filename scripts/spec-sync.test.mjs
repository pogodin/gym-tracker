import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { parseItems, changedLines, check, coverage, matches } from './spec-sync.mjs';

// Link 2 of the spec-sync contract (scripts/spec-sync.mjs): a hand-written spec item names the code
// it describes and must change when that code changes.
const DOC = `<!-- spec: covers=src/sync/** -->
# Sync

Intro.

<!-- spec: covers=worker/src/sync.ts -->
<!-- map: sync -->
\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

## Schedule

<!-- spec: covers=worker/wrangler.toml -->
| a | b |
|---|---|
| 1 | 2 |

Trailing paragraph.

<!-- spec: covers=src/ui/screens/** -->
### Screens

Text.

## Other

\`\`\`
<!-- spec: covers=src/** -->
## Example only
\`\`\`
`;
const TRACKED = ['src/sync/engine.ts', 'worker/src/sync.ts', 'worker/wrangler.toml', 'src/ui/screens/Journal.tsx',
  'docs/sync.md', 'README.md'];
const items = () => parseItems('docs/sync.md', DOC);
const run = (changed, touched, body = '') => check(items(), TRACKED, changed, touched ? { 'docs/sync.md': touched } : {}, body);

describe('spec-sync: reading items', () => {
  it('finds four items and skips the fenced example', () => {
    expect(items().map((i) => i.title)).toEqual(['Sync', '```mermaid', '| a | b |', 'Screens']);
  });
  it('gives the whole document to a marker on the title', () => {
    expect([items()[0].start, items()[0].end]).toEqual([1, DOC.split('\n').length]);
  });
  it('gives a fenced block, a table and a section their own extent', () => {
    const [, fence, table, section] = items();
    expect([fence.start, fence.end]).toEqual([6, 11]);
    expect([table.start, table.end]).toEqual([15, 18]);
    expect([section.start, section.end]).toEqual([22, 26]);
  });
  it('matches folders and globs', () => {
    expect(matches('src/sync/engine.ts', ['src/sync/**'])).toBe(true);
    expect(matches('src/syncx.ts', ['src/sync/**'])).toBe(false);
    expect(matches('worker/src/sync.ts', ['worker/*/sync.ts'])).toBe(true);
    expect(matches('worker/src/sync.tsx', ['worker/src/sync.ts'])).toBe(false);
  });
  it('reads changed line ranges from a zero-context diff', () => {
    expect(changedLines('@@ -3 +3,2 @@\n+x\n@@ -9,2 +10,0 @@\n-y\n@@ -20 +19 @@\n')).toEqual([[3, 4], [10, 10], [19, 19]]);
  });
});

describe('spec-sync: the check', () => {
  it('passes when nothing an item describes changed', () => {
    expect(run(['README.md']).stale).toEqual([]);
  });
  it('fails an item whose code changed while the item did not', () => {
    const { stale, waiver } = run(['worker/wrangler.toml']);
    expect(stale.map(([it]) => it.title)).toEqual(['| a | b |']);
    expect(waiver).toBeNull();
  });
  it('passes when the item was edited in the same change', () => {
    expect(run(['worker/wrangler.toml', 'docs/sync.md'], [[17, 17]]).stale).toEqual([]);
  });
  it('does not count an edit elsewhere in the document', () => {
    expect(run(['worker/wrangler.toml', 'docs/sync.md'], [[20, 20]]).stale).toHaveLength(1);
  });
  it('counts an edit anywhere in the document for the title item', () => {
    expect(run(['src/sync/engine.ts', 'docs/sync.md'], [[20, 20]]).stale).toEqual([]);
  });
  it('accepts a declared reason and still lists what was left', () => {
    const { stale, waiver } = run(['src/sync/engine.ts'], null, 'Summary\n\nNo spec impact: tests only, behaviour unchanged\n');
    expect(stale).toHaveLength(1);
    expect(waiver).toBe('tests only, behaviour unchanged');
  });
  it('ignores a reason too short to mean anything', () => {
    expect(run(['src/sync/engine.ts'], null, 'No spec impact: n/a').waiver).toBeNull();
  });
  it('reports a link to code that is gone', () => {
    const { dead } = check(items(), TRACKED.filter((f) => f !== 'worker/wrangler.toml'), [], {}, '');
    expect(dead.map(([it, p]) => [it.title, p])).toEqual([['| a | b |', 'worker/wrangler.toml']]);
  });
  it('counts code files no item describes', () => {
    const { total, uncovered } = coverage(items(), [...TRACKED, 'src/domain/units.ts']);
    expect([total, uncovered]).toEqual([5, ['src/domain/units.ts']]);
  });
});

describe('spec-sync: this repository', () => {
  it('has no spec item pointing at code that is gone', () => {
    const out = spawnSync(process.execPath, ['scripts/spec-sync.mjs', '--links'], { encoding: 'utf8' });
    expect(out.stdout + out.stderr).toContain('spec-sync: ok');
    expect(out.status).toBe(0);
  });
});
