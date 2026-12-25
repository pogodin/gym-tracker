// A write that no random test makes is where sync bugs stay hidden: importing was missing there until 2026-12-24, and it
// held two. So every exported function of src/data/repos that changes data must be a step in testing/steps.ts, by itself
// or through a function that is one.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const REPOS = 'src/data/repos';
const STEPS = 'src/sync/testing/steps.ts';

/** Names a piece of code calls or hands over, e.g. `renumberVersions(tx)` or `ctx.db.transaction(body)`. */
function names(node: ts.Node): Set<string> {
  const out = new Set<string>();
  const visit = (n: ts.Node) => { if (ts.isIdentifier(n)) out.add(n.text); ts.forEachChild(n, visit); };
  visit(node);
  return out;
}

const parse = (file: string) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);

/** Every top-level function of the repositories: what it uses, whether it writes by itself, whether it is exported. */
function functions(files: string[]) {
  const all = new Map<string, { file: string; uses: Set<string>; writes: boolean; exported: boolean }>();
  for (const file of files) {
    for (const s of parse(file).statements) {
      const exported = ts.canHaveModifiers(s) && !!ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      const found: [string, ts.Node][] = ts.isFunctionDeclaration(s) && s.name && s.body ? [[s.name.text, s.body]]
        : ts.isVariableStatement(s) ? s.declarationList.declarations.flatMap((d) => (ts.isIdentifier(d.name) && d.initializer && ts.isArrowFunction(d.initializer) ? [[d.name.text, d.initializer.body] as [string, ts.Node]] : []))
          : [];
      for (const [name, body] of found) {
        const uses = names(body);
        all.set(name, { file, uses, writes: uses.has('recordChange') || uses.has('run') || uses.has('exec'), exported });
      }
    }
  }
  return all;
}

/** `start` and everything reached from it. */
function reach(all: ReturnType<typeof functions>, start: Iterable<string>): Set<string> {
  const seen = new Set<string>();
  const queue = [...start];
  for (let n = queue.pop(); n !== undefined; n = queue.pop()) {
    const f = all.get(n);
    if (!f || seen.has(n)) continue;
    seen.add(n);
    queue.push(...f.uses);
  }
  return seen;
}

it('every function that changes data is tried by the random tests of sync', () => {
  const files = readdirSync(REPOS).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => join(REPOS, f));
  const all = functions(files);
  const writers = [...all].filter(([name, f]) => f.exported && [...reach(all, [name])].some((n) => all.get(n)!.writes)).map(([name]) => name);
  expect(writers).toEqual(expect.arrayContaining(['updateSet', 'importAll', 'purgeTrash', 'setSetting', 'autoFinishIfIdle'])); // the search itself works
  expect(writers).not.toContain('listTrash');
  const steps = parse(STEPS).statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === 'possibleSteps')!;
  const tried = reach(all, names(steps));
  expect(writers.filter((w) => !tried.has(w)).map((w) => `${w} (${all.get(w)!.file})`), `add a step for each of these to ${STEPS}`).toEqual([]);
});
