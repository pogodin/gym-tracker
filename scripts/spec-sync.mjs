#!/usr/bin/env node
// Link 2 of the spec-sync contract: hand-written spec items stay in step with the code they describe.
// Contract: https://github.com/pogodin/dim-forge/blob/main/factory/spec-sync.md ("Product repositories").
// This is a port of dim-forge factory/scripts/spec_sync.py with the same marker and the same rules.
//
// A spec item is any part of a Markdown document: a whole document, a section, a paragraph, a table,
// a diagram. It declares what it describes with a comment on the line before it:
//
//     <!-- spec: covers=src/sync/**,worker/src/sync.ts -->
//     ## Sync protocol
//
// The item runs from the marker to the end of what follows it: a heading owns its section (the document
// title owns the whole document), a code fence owns the fenced block (this is how a diagram is linked),
// anything else owns the paragraph or table up to the next blank line. "dir/**" covers everything under
// dir; other patterns are shell globs on the whole path.
//
// Usage:
//   node scripts/spec-sync.mjs --links     dead links only (runs in `npm test`, needs no git history)
//   node scripts/spec-sync.mjs BASE_REF    full check of BASE_REF...HEAD; PR description in $PR_BODY
//
// Fails when:
//   - a cover pattern matches no tracked file (the item points at code that is gone);
//   - covered files changed, the item did not, and the PR description has no line
//     `No spec impact: <reason>`.
// Also prints how much of the repository is described by at least one item (information only).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MARKER = /^<!--\s*spec:\s*covers=(\S+?)\s*-->\s*$/;
const COMMENT = /^<!--.*-->\s*$/;
const FENCE = /^(`{3,}|~{3,})/;
const HEADING = /^(#{1,6})\s/;
const WAIVER = /^\s*No spec impact:\s*(\S.{9,})$/im;
// Files that are spec or bookkeeping themselves, or native shells and binary assets, not something
// a spec item should describe.
const NOT_CODE = ['*.md', 'docs/**', 'spec/**', '*.lock', '*package-lock.json', '.gitignore', 'LICENSE',
  '*.png', '*.jpg', '*.svg', '*.webp', '*.ico', '*.jar', '*.keystore', 'android/**', 'ios/**'];

const globs = new Map();
function glob(pattern) {
  if (!globs.has(pattern)) {
    const body = pattern.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    globs.set(pattern, new RegExp(`^${body}$`));
  }
  return globs.get(pattern);
}

/** "dir/**" covers everything under dir; other patterns are shell globs on the whole path. */
export function matches(path, patterns) {
  return patterns.some((p) => (p.endsWith('/**') ? path.startsWith(p.slice(0, -2)) : glob(p).test(path)));
}

/** Items of one document: { doc, start, end (1-based lines, marker included), patterns, title }. */
export function parseItems(doc, text) {
  const lines = text.split('\n');
  // Lines inside a fenced block, both fence lines included.
  const fenced = new Array(lines.length).fill(false);
  let fence = null;
  lines.forEach((line, i) => {
    const m = FENCE.exec(line);
    if (fence === null && m) {
      fence = m[1];
      fenced[i] = true;
    } else if (fence !== null) {
      fenced[i] = true;
      const t = line.trim();
      if (line.startsWith(fence) && t === fence[0].repeat(t.length)) fence = null;
    }
  });
  const isHeading = (k) => !fenced[k] && HEADING.test(lines[k]);
  const firstHeading = lines.findIndex((_, k) => isHeading(k));
  const firstFrom = (from, test) => {
    for (let k = from; k < lines.length; k++) if (test(k)) return k;
    return lines.length;
  };
  const items = [];
  lines.forEach((line, i) => {
    const m = MARKER.exec(line);
    if (!m || fenced[i]) return;
    let j = i + 1;
    while (j < lines.length && COMMENT.test(lines[j])) j++;
    if (j >= lines.length) return;
    let end;
    if (isHeading(j)) {
      const level = j === firstHeading ? 0 : HEADING.exec(lines[j])[1].length; // the title owns everything
      end = firstFrom(j + 1, (k) => isHeading(k) && HEADING.exec(lines[k])[1].length <= level) - 1;
    } else if (fenced[j]) {
      end = firstFrom(j, (k) => !fenced[k]) - 1;
    } else {
      end = firstFrom(j, (k) => !lines[k].trim()) - 1;
    }
    const title = lines[j].replace(/^[# ]+/, '').trim().slice(0, 60) || '(block)';
    items.push({ doc, start: i + 1, end: end + 1, patterns: m[1].split(',').filter(Boolean), title });
  });
  return items;
}

/** New-side line ranges touched by a `git diff -U0` of one file. A pure deletion counts as its position. */
export function changedLines(diff) {
  const ranges = [];
  for (const m of diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = Number(m[1]);
    const count = Number(m[2] ?? 1);
    ranges.push([start, start + Math.max(count, 1) - 1]);
  }
  return ranges;
}

/** Items with a pattern that matches no tracked file: [item, pattern]. */
export function deadLinks(items, tracked) {
  return items.flatMap((it) => it.patterns.filter((p) => !tracked.some((f) => matches(f, [p]))).map((p) => [it, p]));
}

/** touched: doc -> changed [start, end] line ranges. Returns { dead, stale: [item, files], waiver }. */
export function check(items, tracked, changed, touched, prBody) {
  const stale = [];
  for (const it of items) {
    const hits = changed.filter((f) => matches(f, it.patterns));
    const updated = (touched[it.doc] ?? []).some(([a, b]) => a <= it.end && b >= it.start);
    if (hits.length && !updated) stale.push([it, hits]);
  }
  const waiver = WAIVER.exec(prBody ?? '');
  return { dead: deadLinks(items, tracked), stale, waiver: waiver ? waiver[1].trim() : null };
}

export function coverage(items, tracked) {
  const code = tracked.filter((f) => !matches(f, NOT_CODE));
  const patterns = items.flatMap((it) => it.patterns);
  return { total: code.length, uncovered: code.filter((f) => !matches(f, patterns)) };
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const list = (out) => out.split('\n').filter(Boolean);

function main(argv) {
  const mode = argv[0];
  if (!mode) {
    console.error('usage: spec-sync.mjs --links | BASE_REF');
    return 2;
  }
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  const tracked = list(git('ls-files'));
  const items = tracked.filter((f) => f.endsWith('.md')).flatMap((doc) => parseItems(doc, readFileSync(doc, 'utf8')));

  let result = { dead: deadLinks(items, tracked), stale: [], waiver: null };
  if (mode !== '--links') {
    const range = `${mode}...HEAD`;
    const changed = list(git('diff', '--name-only', range));
    const touched = {};
    for (const doc of new Set(items.map((it) => it.doc))) {
      if (changed.includes(doc)) touched[doc] = changedLines(git('diff', '-U0', range, '--', doc));
    }
    result = check(items, tracked, changed, touched, process.env.PR_BODY ?? '');
  }
  const { dead, stale, waiver } = result;

  for (const [it, pattern] of dead) {
    console.log(`::error file=${it.doc},line=${it.start}::Spec item "${it.title}" covers ${pattern}, which matches no file. `
      + 'Point it at the code it describes, or remove the item.');
  }
  for (const [it, hits] of stale) {
    const shown = hits.slice(0, 5).join(', ') + (hits.length > 5 ? ' ...' : '');
    console.log(`::${waiver ? 'notice' : 'error'} file=${it.doc},line=${it.start}::Spec item "${it.title}" describes ${shown}, `
      + 'which this change touches without touching the item.'
      + (waiver ? '' : ' Update the item, or add a line `No spec impact: <reason>` to the PR description.'));
  }
  if (stale.length && waiver) {
    console.log(`${stale.length} spec item(s) left as they are. Declared reason: ${waiver}`);
    console.log('The reviewer checks that reason against the diff.');
  }

  const { total, uncovered } = coverage(items, tracked);
  console.log(`Coverage: ${total - uncovered.length} of ${total} non-document files are described by a spec item (${items.length} items).`);
  const groups = [...new Set(uncovered.map((f) => f.split('/').slice(0, 2).join('/')))].sort();
  if (groups.length) console.log(`Not described by any item: ${groups.join(', ')}`);

  const failed = dead.length > 0 || (stale.length > 0 && !waiver);
  console.log(failed ? 'spec-sync: FAILED' : 'spec-sync: ok');
  return failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
