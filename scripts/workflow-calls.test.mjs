// A workflow that this repository calls from the factory gets a key only when the call names it, also when the
// key lives in the environment `factory` (https://github.com/actions/runner/issues/4453). A call that leaves one out
// still starts, and the called job goes on without the key. gym-tracker #121 did that to the reviewer; #122 repaired it.
// This check reads the called file as fetched by scripts/factory.sh and compares it with every call here.
// WORKFLOWS_DIR points it at another copy of the workflows.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const DIR = process.env.WORKFLOWS_DIR ?? '.github/workflows';
const FACTORY = 'node_modules/.cache/dim-forge';
const CALL = /^pogodin\/dim-forge\/(\.github\/workflows\/[\w.-]+\.yml)@(.+)$/;

const calls = readdirSync(DIR).filter((f) => f.endsWith('.yml')).flatMap((file) => {
  const flow = parse(readFileSync(join(DIR, file), 'utf8'));
  return Object.entries(flow.jobs ?? {}).filter(([, job]) => CALL.test(job.uses ?? '')).map(([name, job]) => {
    const [, path, ref] = CALL.exec(job.uses);
    return { file, name, job, path, ref, top: flow.permissions };
  });
});

describe.skipIf(!existsSync(FACTORY))('calls of the factory\'s workflows', () => {
  it('there are some, and each called file exists in the factory', () => {
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(existsSync(join(FACTORY, c.path)), `${c.file}: ${c.path}`).toBe(true);
  });

  it.each(calls)('$file names every key and input that $path declares', ({ job, path }) => {
    const called = parse(readFileSync(join(FACTORY, path), 'utf8'));
    const on = called.on?.workflow_call ?? {};
    const declared = Object.keys(on.secrets ?? {});
    const passed = job.secrets === 'inherit' ? declared : Object.keys(job.secrets ?? {});
    expect(declared.filter((k) => !passed.includes(k)), 'keys the call does not name, so the called job gets them empty').toEqual([]);
    expect(passed.filter((k) => !declared.includes(k)), 'keys the called workflow does not know').toEqual([]);
    const inputs = on.inputs ?? {};
    const required = Object.keys(inputs).filter((k) => inputs[k]?.required);
    expect(required.filter((k) => !(k in (job.with ?? {}))), 'required inputs that are missing').toEqual([]);
    expect(Object.keys(job.with ?? {}).filter((k) => !(k in inputs)), 'inputs the called workflow does not know').toEqual([]);
  });

  it.each(calls)('$file gives the called workflow every permission its jobs ask for', ({ job, path, top }) => {
    const given = job.permissions ?? top;
    if (!given) return; // nothing stated here: the repository's default applies, which this check cannot read
    const called = parse(readFileSync(join(FACTORY, path), 'utf8'));
    const rank = { none: 0, read: 1, write: 2 };
    const wanted = {};
    for (const p of [called.permissions, ...Object.values(called.jobs).map((j) => j.permissions)]) {
      for (const [k, v] of Object.entries(p ?? {})) wanted[k] = Math.max(wanted[k] ?? 0, rank[v]);
    }
    const missing = Object.entries(wanted).filter(([k, v]) => (rank[given[k]] ?? 0) < v).map(([k, v]) => `${k}: ${Object.keys(rank)[v]}`);
    expect(missing, 'GitHub refuses to start a called job that asks for more than the caller gives').toEqual([]);
  });
});
