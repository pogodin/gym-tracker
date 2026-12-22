#!/usr/bin/env node
// Rule traceability: maps every rule ID in spec/features to the checks that name it
// and writes docs/spec-trace.md. See docs/plans/app-next-steps.md, section 4.2.
//
//   node scripts/spec-trace.mjs           regenerate docs/spec-trace.md
//   node scripts/spec-trace.mjs --check   fail if a Must rule has no check, a check names
//                                         an unknown rule, a waiver is stale, or the
//                                         committed report is out of date
//
// A "check" is a file that tests behaviour and names the rule ID: unit tests, the
// protected rule tables and flows in spec/scenarios, Worker tests and web e2e scripts.
// Comments in product code do not count. Rules that cannot be checked by a machine
// (or are not checked yet) are listed in scripts/spec-trace.waivers.json with a reason.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPORT = 'docs/spec-trace.md';
const WAIVERS = 'scripts/spec-trace.waivers.json';
const ID = /\b([A-Z]{2})-(\d+)\b/g;
// "WR-1..WR-6" and "WR-1..6" mean every rule in between.
const RANGE = /\b([A-Z]{2})-(\d+)\.\.(?:\1-)?(\d+)\b/g;

const CHECK_SOURCES = [
  { kind: 'unit test', dir: 'src', match: /\.test\.tsx?$/ },
  { kind: 'worker test', dir: 'worker/test', match: /\.test\.ts$/ },
  { kind: 'rule table', dir: 'spec/scenarios/rules', match: /\.json$/ },
  { kind: 'flow', dir: 'spec/scenarios/flows', match: /\.yaml$/ },
  { kind: 'release check', dir: 'spec/scenarios/release', match: /\.yaml$/ },
  { kind: 'web e2e', dir: 'scripts/e2e-web', match: /\.(cjs|ts)$/ },
];

function walk(dir) {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(p);
    return [p];
  });
}

function idsIn(text) {
  const found = new Set();
  for (const m of text.matchAll(RANGE)) {
    for (let n = Number(m[2]); n <= Number(m[3]); n++) found.add(`${m[1]}-${n}`);
  }
  for (const m of text.matchAll(ID)) found.add(`${m[1]}-${m[2]}`);
  return found;
}

function readRules() {
  const rules = new Map();
  for (const file of walk('spec/features').filter((f) => f.endsWith('.md')).sort()) {
    const text = readFileSync(join(root, file), 'utf8');
    for (const m of text.matchAll(/\*\*([A-Z]{2}-\d+) \((Must|Should)\)\*\*\s*([^\n]*?)(?=\s*\*\*[A-Z]{2}-\d+ \(|\n|$)/g)) {
      rules.set(m[1], { id: m[1], level: m[2], text: m[3].trim(), file });
    }
  }
  return rules;
}

function readChecks() {
  const byRule = new Map();
  for (const src of CHECK_SOURCES) {
    for (const file of walk(src.dir).filter((f) => src.match.test(f)).sort()) {
      for (const id of idsIn(readFileSync(join(root, file), 'utf8'))) {
        if (!byRule.has(id)) byRule.set(id, []);
        byRule.get(id).push({ kind: src.kind, file });
      }
    }
  }
  return byRule;
}

const natural = (a, b) => {
  const [pa, na] = a.split('-'), [pb, nb] = b.split('-');
  return pa === pb ? Number(na) - Number(nb) : pa.localeCompare(pb);
};
const short = (t) => (t.length > 90 ? `${t.slice(0, 87)}...` : t).replace(/\|/g, '\\|');

const rules = readRules();
const checks = readChecks();
const waivers = JSON.parse(readFileSync(join(root, WAIVERS), 'utf8')).waivers;
const problems = [];

for (const id of [...checks.keys()].sort(natural)) {
  if (!rules.has(id)) {
    problems.push(`${id} is named by ${checks.get(id).map((c) => c.file).join(', ')} but is not a rule in spec/features`);
  }
}
for (const id of Object.keys(waivers)) {
  if (!rules.has(id)) problems.push(`waiver for ${id}: no such rule`);
  else if (waivers[id].kind === 'gap' && checks.has(id)) problems.push(`waiver for ${id} is stale: the rule now has a check, remove the waiver`);
}

const rows = [];
const count = { verified: 0, manual: 0, gap: 0, unchecked: 0 };
for (const id of [...rules.keys()].sort(natural)) {
  const rule = rules.get(id);
  const found = checks.get(id) ?? [];
  const waiver = waivers[id];
  let status, where;
  if (found.length > 0) {
    status = 'verified';
    where = found.map((c) => `[${c.kind}](../${c.file})`).join(', ');
    if (waiver?.kind === 'manual') where += `; also by hand: ${waiver.reason}`;
  } else if (waiver?.kind === 'manual') {
    status = 'manual';
    where = waiver.reason;
  } else if (waiver?.kind === 'gap') {
    status = 'gap';
    where = `**no check yet**: ${waiver.reason}`;
  } else {
    status = 'unchecked';
    where = '**no check**';
    if (rule.level === 'Must') problems.push(`${id} (Must) has no check and no waiver: ${short(rule.text)}`);
  }
  count[status]++;
  rows.push(`| ${id} | ${rule.level} | ${short(rule.text)} | ${status} | ${where} |`);
}

const report = `# Spec trace: rule → checks

Generated by \`node scripts/spec-trace.mjs\`. Do not edit by hand; CI fails if this file is out of date.

${rules.size} rules: **${count.verified} verified** by an automatic check, ${count.manual} checked by hand at a gate, **${count.gap} known gaps** (waived, to be closed), ${count.unchecked} unchecked.

- **verified**: at least one test, rule table or flow names the rule.
- **manual**: cannot be checked by a machine; checked by a person, as noted.
- **gap**: no check yet. Listed in \`${WAIVERS}\` so it stays visible. A new Must rule cannot be added to that list silently: the file is reviewed like any other change.
- **unchecked**: a Should rule with no check.

| Rule | Level | Text | Status | Checked by |
|---|---|---|---|---|
${rows.join('\n')}
`;

if (process.argv.includes('--check')) {
  const reportPath = join(root, REPORT);
  if (!existsSync(reportPath) || readFileSync(reportPath, 'utf8') !== report) {
    problems.push(`${REPORT} is out of date: run "npm run spec:trace" and commit the result`);
  }
  if (problems.length > 0) {
    console.error(`spec-trace: ${problems.length} problem(s)\n` + problems.map((p) => `  - ${p}`).join('\n'));
    process.exit(1);
  }
  console.log(`spec-trace: ok (${rules.size} rules, ${count.verified} verified, ${count.manual} manual, ${count.gap} known gaps)`);
} else {
  writeFileSync(join(root, REPORT), report);
  console.log(`wrote ${relative(root, join(root, REPORT))}`);
  if (problems.length > 0) console.error(problems.map((p) => `  - ${p}`).join('\n'));
}
