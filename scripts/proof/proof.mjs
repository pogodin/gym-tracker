#!/usr/bin/env node
// The proof map: which test proves each case of each rule in spec/features, and a planted break that test must notice.
// How it works and how to add a case: docs/testing/proof-map.md
//
//   node scripts/proof/proof.mjs --check            the map is complete and consistent (part of `npm test`)
//   node scripts/proof/proof.mjs [WR-7 ...]         plant the breaks of these rules, or of all, in a copy of the app
//   node scripts/proof/proof.mjs --changed BASE     only cases that were added or edited since BASE, or whose test was
//
// Set PW_CHROMIUM to use a preinstalled Chromium.
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const MAP = 'spec/proof';
const FLOWS = 'spec/scenarios/flows';
/** Levels whose test runs on a planted break here; the others need a phone or a person. */
const BREAKABLE = ['unit', 'flow'];
const LEVELS = [...BREAKABLE, 'device', 'release', 'manual', 'gap'];
const WORKERS = 4;
/** Rule tables (JSON) are run by this file, one test per case. */
const TABLES = 'spec/scenarios/rules/';
const TABLE_RUNNER = 'src/domain/specRules.test.ts';

const read = (f) => readFileSync(join(root, f), 'utf8');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const list = (dir, re) => readdirSync(join(root, dir), { recursive: true }).filter((f) => re.test(f) && !f.includes('node_modules')).map((f) => `${dir}/${f}`).sort();

/** Rule id -> Must or Should. */
export function rulesIn(text) {
  return new Map([...text.matchAll(/\*\*([A-Z]{2}-\d+) \((Must|Should)\)\*\*/g)].map((m) => [m[1], m[2]]));
}

export function casesIn(text) {
  return Object.entries(parse(text) ?? {}).flatMap(([rule, cases]) => (cases ?? []).map((c) => ({ rule, ...c })));
}

/** What is wrong with the map, without running anything. */
export function problems(rules, cases, { exists, text, flows, named }) {
  const out = [];
  const seen = new Set();
  for (const c of cases) {
    const say = (what) => out.push(`${c.rule} "${c.case}": ${what}`);
    if (!rules.has(c.rule)) say('no such rule in spec/features');
    if (!c.case) say('has no "case" text');
    if (seen.has(`${c.rule} ${c.case}`)) say('listed twice');
    seen.add(`${c.rule} ${c.case}`);
    if (!LEVELS.includes(c.level)) { say(`level must be one of ${LEVELS.join(', ')}`); continue; }
    if (c.level === 'manual' || c.level === 'gap') { if (!c.reason) say('needs a "reason"'); continue; }
    if (!c.check || !exists(c.check)) { say(`its check ${c.check} does not exist`); continue; }
    if (c.level === 'unit' && !(c.test && text(c.check).replaceAll("\\'", "'").includes(c.test))) say(`${c.check} has no test named "${c.test}"`);
    if (c.level === 'flow' && !c.check.startsWith(`${FLOWS}/`)) say(`a flow lives in ${FLOWS}`);
    if (!BREAKABLE.includes(c.level)) continue;
    const { file, find, replace } = c.break ?? {};
    if (!file || !find || replace === undefined || find === replace) say('needs a break: { file, find, replace }');
    else if (!/^(src|worker\/src)\//.test(file) || /\.test\.tsx?$/.test(file)) say('a break changes the app, not a test');
  }
  const mapped = new Set(cases.map((c) => c.rule));
  for (const [id, level] of rules) if (level === 'Must' && !mapped.has(id)) out.push(`${id} (Must) has no case in ${MAP}`);
  const used = new Set(cases.map((c) => c.check));
  for (const f of flows) if (!used.has(f)) out.push(`${f} proves no case in ${MAP}`);
  for (const [id, files] of named) if (!rules.has(id)) out.push(`${id} is named by ${files.join(', ')} but is not a rule in spec/features`);
  return out;
}

/** Functional coverage: a Must rule counts when none of its cases is a gap. */
export function summary(rules, cases) {
  const must = [...rules].filter(([, l]) => l === 'Must').map(([id]) => id);
  const without = (id) => cases.filter((c) => c.rule === id).some((c) => c.level === 'gap');
  const by = LEVELS.map((l) => [l, cases.filter((c) => c.level === l).length]).filter(([, n]) => n);
  return `${must.filter((id) => !without(id)).length} of ${must.length} Must rules have every case covered; ${cases.length} cases (${by.map(([l, n]) => `${n} ${l}`).join(', ')})`;
}

function namedRules() {
  const named = new Map();
  for (const f of [...list('src', /\.test\.tsx?$/), ...list('worker/test', /\.test\.ts$/), ...list('spec/scenarios', /\.(yaml|json)$/), ...list('scripts/e2e-web', /\.(cjs|ts)$/)]) {
    for (const id of new Set(read(f).match(/\b[A-Z]{2}-\d+\b/g))) named.set(id, [...(named.get(id) ?? []), f]);
  }
  return named;
}

/** Cases that are new or edited since `base`, and cases whose test file was edited. */
function changedSince(base, cases) {
  const from = git('merge-base', base, 'HEAD').trim();
  const touched = new Set(git('diff', '--name-only', from).split('\n'));
  const before = new Set(git('ls-tree', '-r', '--name-only', from, '--', MAP).split('\n').filter(Boolean)
    .flatMap((f) => casesIn(git('show', `${from}:${f}`))).map((c) => JSON.stringify(c)));
  return cases.filter((c) => !before.has(JSON.stringify(c)) || touched.has(c.check));
}

/** Breaks are planted in copies, so an interrupted run never leaves one in the working tree. */
function makeCopy(dir) {
  mkdirSync(dir);
  for (const f of new Set(git('ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean))) {
    if (/^(android|ios|docs)\//.test(f) || !existsSync(join(root, f))) continue;
    cpSync(join(root, f), join(dir, f));
  }
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
  return dir;
}

const LIMIT_MS = 5 * 60_000; // one break takes seconds; a break that makes the code loop would otherwise never end

/** Runs a command in its own process group, so that at the time limit everything it started stops too. */
export function exec(cmd, args, cwd, env = {}, limit = LIMIT_MS) {
  return new Promise((done) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, GITHUB_STEP_SUMMARY: '', ...env }, detached: true });
    let out = '';
    const stop = setTimeout(() => {
      out += `\ndid not finish in ${limit / 1000} s: does the break make the code loop forever? Choose another`;
      process.kill(-p.pid, 'SIGKILL');
    }, limit);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => { clearTimeout(stop); done({ code, out }); });
  });
}

/** Unit tests of one file: full name -> passed. Null when the file could not be run at all. */
async function units(dir, files) {
  const report = join(dir, 'proof-report.json');
  rmSync(report, { force: true });
  const { out } = await exec(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...files, '--reporter=json', `--outputFile=${report}`, '--coverage.enabled=false'], dir);
  if (!existsSync(report)) return { error: out.slice(-600), tests: [] };
  const suites = JSON.parse(readFileSync(report, 'utf8')).testResults;
  return {
    error: suites.filter((s) => !s.assertionResults.length).map((s) => s.message).join('\n').slice(0, 600),
    tests: suites.flatMap((s) => s.assertionResults.map((t) => ({ file: s.name, title: t.title, group: t.ancestorTitles.join(' '), passed: t.status === 'passed', message: t.failureMessages?.[0]?.split('\n')[0] }))),
  };
}

/** Flows: name -> { passed, step }. Empty when the app could not be built or served. */
async function flows(dir, names, slot) {
  const { out } = await exec('bash', ['scripts/flows/run.sh', ...names], dir, { FLOW_API_PORT: String(8800 + slot), FLOW_APP_PORT: String(5300 + slot) });
  const lines = out.split('\n');
  const found = new Map();
  lines.forEach((l, i) => {
    const m = /^(ok|FLAKY|FAIL)\s+(\S+) \(/.exec(l);
    if (m) found.set(m[2], { passed: m[1] !== 'FAIL', step: (lines[i + 1] ?? '').trim() });
  });
  return { found, error: found.size ? '' : out.slice(-600) };
}

const flowName = (c) => basename(c.check, '.yaml');
const testFile = (c) => (c.check.startsWith(TABLES) ? TABLE_RUNNER : c.check);
const isTest = (c) => (t) => t.file.endsWith(`/${testFile(c)}`) && t.title.includes(c.test)
  && (testFile(c) === c.check || t.group.includes(`(${basename(c.check)})`));

/** Null when the test notices the break, otherwise what went wrong. */
async function tryBreak(c, dir, slot) {
  const target = join(dir, c.break.file);
  const original = existsSync(target) ? readFileSync(target, 'utf8') : '';
  const parts = original.split(c.break.find);
  if (parts.length !== 2) return `the text to break occurs ${parts.length - 1} times in ${c.break.file}, expected once`;
  writeFileSync(target, parts.join(c.break.replace));
  try {
    if (c.level === 'unit') {
      const { tests, error } = await units(dir, [testFile(c)]);
      const mine = tests.filter(isTest(c));
      if (!mine.length) return `the test did not run on the broken app: ${error}`;
      return mine.some((t) => !t.passed) ? null : 'the test still passes on the broken app';
    }
    const { found, error } = await flows(dir, [flowName(c)], slot);
    const r = found.get(flowName(c));
    if (!r) return `the flow did not run on the broken app: ${error}`;
    if (r.passed) return 'the flow still passes on the broken app';
    if (/^step \d+ launchApp/.test(r.step)) return `the break stops the app from starting, which proves nothing about this case: ${r.step}`;
    c.noticed = r.step;
    return null;
  } finally { writeFileSync(target, original); }
}

async function prove(cases) {
  const work = mkdtempSync(join(tmpdir(), 'proof-'));
  const bad = [];
  const report = (c, why) => {
    if (why) bad.push(`${c.rule} "${c.case}" (${c.check}): ${why}`);
    console.log(`${why ? 'NOT PROVEN' : 'proven    '} ${c.rule} ${c.case}${why ? `\n      ${why}` : c.noticed ? `  [${c.noticed.slice(0, 110)}]` : ''}`);
  };
  try {
    const clean = makeCopy(join(work, 'clean'));
    // First the unchanged app: a test that fails there proves nothing.
    const unit = cases.filter((c) => c.level === 'unit');
    const flow = cases.filter((c) => c.level === 'flow');
    const [u, f] = [
      unit.length ? await units(clean, [...new Set(unit.map(testFile))]) : { tests: [] },
      flow.length ? await flows(clean, [...new Set(flow.map(flowName))], 0) : { found: new Map() },
    ];
    const queue = cases.filter((c) => {
      const mine = c.level === 'unit' ? u.tests.filter(isTest(c)) : [f.found.get(flowName(c))].filter(Boolean);
      if (mine.length && mine.every((t) => t.passed)) return true;
      report(c, mine.length ? `fails on the unchanged app: ${mine.find((t) => !t.passed).message ?? mine[0].step}` : `did not run on the unchanged app: ${u.error || f.error || ''}`);
      return false;
    });
    await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, async (_, slot) => {
      const dir = makeCopy(join(work, `copy-${slot}`));
      for (let c = queue.shift(); c; c = queue.shift()) report(c, await tryBreak(c, dir, slot + 1));
    }));
  } finally { rmSync(work, { recursive: true, force: true }); }
  return bad;
}

async function main(args) {
  const rules = rulesIn(list('spec/features', /\.md$/).map(read).join('\n'));
  const cases = list(MAP, /\.yaml$/).flatMap((f) => casesIn(read(f)));
  const wrong = problems(rules, cases, {
    exists: (f) => existsSync(join(root, f)), text: read, named: namedRules(),
    flows: list(FLOWS, /\.yaml$/).filter((f) => !basename(f).startsWith('_')),
  });
  if (wrong.length) { console.error(`proof map: ${wrong.length} problem(s)\n${wrong.map((w) => `  - ${w}`).join('\n')}`); return 1; }
  console.log(`proof map: ok. ${summary(rules, cases)}`);
  if (args[0] === '--check') return 0;

  let chosen = cases.filter((c) => BREAKABLE.includes(c.level));
  if (args[0] === '--changed') chosen = changedSince(args[1], chosen);
  else if (args.length) chosen = chosen.filter((c) => args.includes(c.rule));
  const [part, parts] = (process.env.PROOF_PART || '1/1').split('/').map(Number); // CI shares the breaks out over machines
  chosen = chosen.filter((_, i) => i % parts === part - 1);
  if (!chosen.length) { console.log('No case to prove.'); return 0; }
  const bad = await prove(chosen);
  const line = `${chosen.length - bad.length} of ${chosen.length} planted breaks were noticed.`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Proof map\n${summary(rules, cases)}\n\n${line}\n${bad.map((b) => `- ${b}`).join('\n')}\n`);
  for (const b of bad) console.log(`::error::${b.replace(/\n/g, ' ')}`);
  return bad.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main(process.argv.slice(2)));
