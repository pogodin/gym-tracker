// Before/after screenshots of every screen a pull request changes (contract: dim-forge factory/ui-shots.md).
//
//   node ui-shots.mjs --config <screens.mjs> --base <checkout> --head <checkout> --out <dir> [--only name,name]
//
// Builds and serves both checkouts, takes the screens listed in the product's config in each, compares them,
// and writes PNG pairs plus manifest.json for the screens that differ. <name>-pair.png is both versions in one
// picture, side by side with the changes framed, for showing in chat.
//
// The head's config drives both versions, so both show the same demo data. If a screen can't be reached that way
// in the base (a button was renamed), the base's own config is tried; if that fails too, the screen is new.
//
// Keep this file identical in every factory repository (source of truth: dim-forge factory/ui-shots/).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PARALLEL = 3;
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const [configPath, baseDir, headDir, out] = ['config', 'base', 'head', 'out'].map((n) => {
  const v = arg(n);
  if (!v) { console.error(`--${n} is required`); process.exit(2); }
  return resolve(v);
});
const only = arg('only')?.split(',');
const load = async (path) => (await import(pathToFileURL(path).href)).default;
const config = await load(configPath);
const { chromium } = createRequire(configPath)('playwright');

const servers = [];
function stopServers() { for (const s of servers) { try { process.kill(-s.pid); } catch { /* already gone */ } } }
process.on('exit', stopServers);

async function serve(dir, port) {
  const { command, cwd, env } = config.serve(dir, port);
  const child = spawn('bash', ['-c', command], { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  servers.push(child);
  let log = '', exited = false;
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { log = (log + d).slice(-4000); });
  child.on('exit', () => { exited = true; });
  const url = `http://localhost:${port}/`;
  for (let i = 0; i < 180; i++) {
    if (exited) break;
    if (await fetch(url).then((r) => r.ok, () => false)) return url;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`the app in ${dir} did not start:\n${log}`);
}

/** Runs in the page before its code: "random" values that repeat on every run and only ever grow, so ids and orders match. */
function steadyRandom() {
  let load = 1, n = 0;
  try { load = Number(sessionStorage.getItem('ui-shots-load') ?? 0) + 1; sessionStorage.setItem('ui-shots-load', String(load)); } catch { /* no storage on this page */ }
  crypto.getRandomValues = (array) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength).fill(0);
    let v = load * 1e9 + ++n;
    for (let i = bytes.length - 1; i >= 0 && v; i--) { bytes[i] = v % 256; v = Math.floor(v / 256); }
    return array;
  };
  crypto.randomUUID = () => `00000000-0000-4000-8000-${(load * 1e9 + ++n).toString(16).padStart(12, '0')}`;
  let seed = 1;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Takes the given screens; returns { name: png } and { name: error }. Each screen starts from a clean browser. */
async function capture(browser, url, cfg, screens) {
  const shots = {}, errors = {};
  const queue = [...screens];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let s; (s = queue.shift());) {
      const ctx = await browser.newContext({
        viewport: cfg.viewport, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce', ...s.context,
      });
      await ctx.addInitScript(steadyRandom);
      ctx.setDefaultTimeout(8000);
      try {
        const page = await ctx.newPage();
        const target = (await s.open(page, url)) ?? page;
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);
        shots[s.name] = await target.screenshot({ animations: 'disabled', caret: 'hide' });
      } catch (e) {
        errors[s.name] = e.message.split('\n')[0];
      }
      await ctx.close();
    }
  }));
  return { shots, errors };
}

/** Runs in the browser: which parts of the picture differ, as boxes in fractions of the picture. */
async function diffInPage([a, b]) {
  const read = async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    return img;
  };
  const [ia, ib] = [await read(a), await read(b)];
  const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
  const pixels = (img) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    return c.getImageData(0, 0, w, h).data;
  };
  const pa = pixels(ia), pb = pixels(ib);
  const CELL = 16, cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
  const cells = new Uint16Array(cols * rows);
  let count = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const d = Math.max(Math.abs(pa[i] - pb[i]), Math.abs(pa[i + 1] - pb[i + 1]), Math.abs(pa[i + 2] - pb[i + 2]), Math.abs(pa[i + 3] - pb[i + 3]));
    if (d > 12) { count++; cells[Math.floor(y / CELL) * cols + Math.floor(x / CELL)]++; }
  }
  // Neighbouring cells (up to two apart) belong to one change.
  const seen = new Uint8Array(cells.length);
  let boxes = [];
  for (let start = 0; start < cells.length; start++) {
    if (!cells[start] || seen[start]) continue;
    const box = { x0: cols, y0: rows, x1: 0, y1: 0 }, stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const c = stack.pop(), cx = c % cols, cy = (c - cx) / cols;
      box.x0 = Math.min(box.x0, cx); box.x1 = Math.max(box.x1, cx + 1); box.y0 = Math.min(box.y0, cy); box.y1 = Math.max(box.y1, cy + 1);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = cx + dx, ny = cy + dy, n = ny * cols + nx;
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && cells[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    boxes.push(box);
  }
  // More than four frames is noise: one frame around everything says the same.
  if (boxes.length > 4) boxes = [boxes.reduce((p, q) => ({ x0: Math.min(p.x0, q.x0), y0: Math.min(p.y0, q.y0), x1: Math.max(p.x1, q.x1), y1: Math.max(p.y1, q.y1) }))];
  const PAD = 10, round = (n) => Math.round(n * 1e4) / 1e4;
  const frame = (r) => {
    const x0 = Math.max(0, r.x0 * CELL - PAD), y0 = Math.max(0, r.y0 * CELL - PAD);
    return { x: round(x0 / w), y: round(y0 / h), w: round((Math.min(w, r.x1 * CELL + PAD) - x0) / w), h: round((Math.min(h, r.y1 * CELL + PAD) - y0) / h) };
  };
  return {
    share: count / (w * h),
    changed: count >= 12,
    regions: boxes.map(frame),
  };
}

/** Both versions side by side in one picture. */
function pairHtml(title, a, b, regions) {
  const side = (label, png) => `<figure><figcaption>${label}</figcaption>${png
    ? `<div><img src="data:image/png;base64,${png.toString('base64')}" width="${size(png).width}">${regions.map((r) => `<i style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%"></i>`).join('')}</div>`
    : '<p>No such screen</p>'}</figure>`;
  return `<style>body{margin:0;font:600 18px system-ui,sans-serif;color:#111827}main{display:inline-block;padding:20px;background:#fff}
    section{display:flex;gap:20px;align-items:flex-start}figure{margin:12px 0 0}figcaption{margin-bottom:8px;color:#4b5563}
    div{position:relative;border:1px solid #d1d5db;border-radius:10px;overflow:hidden}img{display:block}p{width:300px;color:#6b7280;font-weight:400}
    i{position:absolute;box-sizing:border-box;border:3px solid #ea580c;border-radius:6px}</style>
    <main>${title}<section>${side('Before', a)}${side('After', b)}</section></main>`;
}

const size = (png) => ({ width: png.readUInt32BE(16) / 2, height: png.readUInt32BE(20) / 2 });

async function main() {
  mkdirSync(out, { recursive: true });
  config.prepare?.(baseDir, headDir);
  const [baseUrl, headUrl] = await Promise.all([serve(baseDir, 4301), serve(headDir, 4302)]);
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const screens = config.screens.filter((s) => !only || only.includes(s.name));

  // One screen first, on both: it warms the servers up, and an app that does not start fails at once, not once per screen.
  const warm = await Promise.all([headUrl, baseUrl].map((url) => capture(browser, url, config, screens.slice(0, 1))));
  if (Object.keys(warm[0].errors).length) throw new Error(`the new version does not open "${screens[0].name}": ${Object.values(warm[0].errors)[0]}`);

  const after = await capture(browser, headUrl, config, screens);
  const failed = Object.entries(after.errors);
  if (failed.length) {
    for (const [n, e] of failed) console.error(`::error::Screen "${n}" could not be opened in the new version: ${e}`);
    throw new Error('update the screens config so that it follows the new interface');
  }

  const before = await capture(browser, baseUrl, config, screens);
  const baseConfigPath = join(baseDir, relative(headDir, configPath));
  if (existsSync(baseConfigPath)) {
    const old = await load(baseConfigPath);
    const names = new Set(screens.map((s) => s.name));
    // Screens the head can't reach in the base, and screens the pull request removed from its config.
    const retry = old.screens.filter((s) => before.errors[s.name] || (!only && !names.has(s.name)));
    Object.assign(before.shots, (await capture(browser, baseUrl, old, retry)).shots);
    for (const s of retry) if (!names.has(s.name) && before.shots[s.name]) screens.push(s);
  }

  // A second look at every screen that differs. A real change is there both times; one that is gone the second time
  // was chance, for example a screen photographed before its data was ready (gym-tracker#88).
  const page = await browser.newPage({ viewport: { width: 2800, height: 1000 }, deviceScaleFactor: 1.5 });
  const compare = (a, b) => page.evaluate(diffInPage, [a.toString('base64'), b.toString('base64')]);
  const suspects = [];
  for (const s of screens) if (before.shots[s.name] && after.shots[s.name] && (await compare(before.shots[s.name], after.shots[s.name])).changed) suspects.push(s);
  const baseConfig = existsSync(baseConfigPath) ? await load(baseConfigPath) : config;
  const usedOld = suspects.filter((s) => before.errors[s.name]);   // the base needed its own way to this screen
  const again = {
    after: (await capture(browser, headUrl, config, suspects)).shots,
    before: {
      ...(await capture(browser, baseUrl, config, suspects.filter((s) => !usedOld.includes(s)))).shots,
      ...(await capture(browser, baseUrl, baseConfig, baseConfig.screens.filter((s) => usedOld.some((u) => u.name === s.name)))).shots,
    },
  };
  for (const { name } of suspects) {
    const a = again.before[name], b = again.after[name];
    if (!a || !b || (await compare(a, b)).changed) continue;
    console.log(`::warning::Screen "${name}" looked different the first time and the same the second time: not counted as a change. Its \`open\` in the screens config probably does not wait for the right content.`);
    before.shots[name] = a; after.shots[name] = b;
  }

  const changed = [];
  let unchanged = 0;
  for (const { name, title } of screens) {
    const a = before.shots[name], b = after.shots[name];
    const d = a && b ? await compare(a, b) : { share: 1, changed: true, regions: [] };
    if (!d.changed) { unchanged++; continue; }
    if (a) writeFileSync(join(out, `${name}-before.png`), a);
    if (b) writeFileSync(join(out, `${name}-after.png`), b);
    await page.setContent(pairHtml(title, a, b, d.regions));
    await page.locator('main').screenshot({ path: join(out, `${name}-pair.png`) });
    changed.push({
      name, title, share: Math.round(d.share * 1e5) / 1e5, regions: d.regions,
      before: a ? { file: `${name}-before.png`, ...size(a) } : null,
      after: b ? { file: `${name}-after.png`, ...size(b) } : null,
    });
    console.log(`${!a ? 'new    ' : !b ? 'removed' : 'changed'} ${name}${a && b ? ` (${(d.share * 100).toFixed(2)}% of pixels)` : ` ${before.errors[name] ?? ''}`}`);
  }
  await browser.close();
  changed.sort((x, y) => y.share - x.share);
  const extra = process.env.PR_NUMBER ? { pr: Number(process.env.PR_NUMBER), sha: process.env.HEAD_SHA } : {};
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify({ version: 1, ...extra, unchanged, screens: changed }, null, 2)}\n`);
  console.log(`${changed.length} changed, ${unchanged} unchanged`);
}

try { await main(); } catch (e) { console.error(`::error::${e.message}`); process.exitCode = 1; }
stopServers();
process.exit();
