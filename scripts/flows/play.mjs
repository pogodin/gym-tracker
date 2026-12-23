// Plays Maestro flow files, as written, on the web build in Chromium. Seconds instead of the emulator's minutes;
// the emulator still runs the same files on the real phone build. docs/testing/flows-in-browser.md
// Usage: node scripts/flows/play.mjs --url http://localhost:5175/ [--json] [--no-retry] flow.yaml...
import { readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { parseAllDocuments } from 'yaml';

const STEP_MS = Number(process.env.FLOW_STEP_MS ?? 5000);
const LAUNCH_MS = 20000;
const SHOTS = process.env.FLOW_SHOTS ?? 'flow-failures';

export const STEPS = ['launchApp', 'stopApp', 'tapOn', 'inputText', 'eraseText', 'pressKey', 'back', 'assertVisible',
  'assertNotVisible', 'extendedWaitUntil', 'runFlow'];

/** A flow file is two YAML documents: settings, then steps. */
export function readFlow(file) {
  const docs = parseAllDocuments(readFileSync(file, 'utf8'));
  if (docs.length !== 2) throw new Error(`${file}: expected settings, "---", steps`);
  for (const d of docs) if (d.errors.length) throw d.errors[0];
  return { name: basename(file, '.yaml'), file, settings: docs[0].toJS() ?? {}, steps: docs[1].toJS() ?? [] };
}

export function fill(value, env) {
  if (typeof value === 'string') {
    return value.replace(/\$\{(\w+)\}/g, (_, k) => {
      if (!(k in env)) throw new Error(`\${${k}} has no value`);
      return env[k];
    });
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, env));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, env)]));
  return value;
}

/** Maestro: a bare string is a text selector; id and text are regular expressions for the whole value. */
export function selector(s) {
  const sel = typeof s === 'object' && s !== null ? s : { text: String(s) };
  const unknown = Object.keys(sel).filter((k) => k !== 'id' && k !== 'text');
  if (unknown.length || !Object.keys(sel).length) throw new Error(`unsupported selector ${JSON.stringify(s)}`);
  return sel;
}

/** Runs in the page: the first visible element that matches, in the open dialog if there is one, innermost first. */
function match({ id, text }) {
  const whole = (re) => new RegExp(`^(?:${re})$`, 's');
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  let found = [...document.querySelectorAll(id ? '[id]' : 'body *')].filter((e) => visible(e) && (!id || whole(id).test(e.id)));
  if (text !== undefined) {
    const texts = (e) => [e.getAttribute('aria-label'), e.value, e.placeholder, (e.innerText ?? '').replace(/\s+/g, ' ').trim()]
      .filter((t) => typeof t === 'string' && t !== '');
    found = found.filter((e) => texts(e).some((t) => whole(text).test(t)));
  }
  if (!id) {
    const dialog = [...document.querySelectorAll('[role=dialog]')].pop();
    const inDialog = (e) => (dialog?.contains(e) ? 1 : 0);
    found.sort((a, b) => inDialog(b) - inDialog(a) || (a.contains(b) ? 1 : b.contains(a) ? -1 : 0));
  }
  return found[0] ?? null;
}

class Player {
  constructor(context, url) { this.context = context; this.url = url; this.page = null; }

  async find(sel) {
    // A navigation can end the page's script halfway: treat that as "not there yet".
    try { return (await this.page.evaluateHandle(match, sel)).asElement(); } catch { return null; }
  }

  async until(sel, wanted, ms) {
    const end = Date.now() + ms;
    for (;;) {
      const e = await this.find(sel);
      if (Boolean(e) === wanted) return e;
      if (Date.now() > end) throw new Error(`${wanted ? 'not visible' : 'still visible'}: ${JSON.stringify(sel)}`);
      await this.page.waitForTimeout(50);
    }
  }

  async step(cmd, arg, dir) {
    // Never skip silently: a step that did not run would make the flow look proven.
    if (!STEPS.includes(cmd)) throw new Error(`the browser player does not know the step "${cmd}"`);
    switch (cmd) {
      case 'launchApp': {
        if (this.page && arg?.clearState) throw new Error('clearState is supported only for the first launch');
        await this.page?.close();
        this.page = await this.context.newPage();
        await this.page.goto(this.url);
        return void await this.until({ id: 'start-workout|finish-workout' }, true, LAUNCH_MS);
      }
      case 'stopApp': return void await this.page.close();
      case 'tapOn': {
        await (await this.until(selector(arg), true, STEP_MS)).click({ timeout: STEP_MS });
        return void await this.page.waitForTimeout(100);
      }
      case 'inputText': return void await this.page.keyboard.type(String(arg));
      case 'eraseText':
        await this.page.keyboard.press('Control+A');
        return void await this.page.keyboard.press('Backspace');
      case 'pressKey':
        if (arg !== 'Enter') throw new Error(`unsupported key ${arg}`);
        await this.page.keyboard.press('Enter');
        return void await this.page.waitForTimeout(100);
      case 'back': // Android's back closes an open sheet first
        if (await this.page.$('[role=dialog]')) await this.page.keyboard.press('Escape');
        else await this.page.goBack();
        return void await this.page.waitForTimeout(100);
      case 'assertVisible': return void await this.until(selector(arg), true, STEP_MS);
      case 'assertNotVisible': return void await this.until(selector(arg), false, STEP_MS);
      case 'extendedWaitUntil': {
        const ms = Math.min(arg.timeout ?? STEP_MS, 15000);
        if (arg.visible) return void await this.until(selector(arg.visible), true, ms);
        return void await this.until(selector(arg.notVisible), false, ms);
      }
      case 'runFlow': {
        const { file, env = {}, ...rest } = arg;
        if (!file || Object.keys(rest).length) throw new Error('runFlow supports only file and env');
        return void await this.run(readFlow(join(dir, file)).steps, dir, env);
      }
      default: throw new Error(`step "${cmd}" is listed but not implemented`);
    }
  }

  async run(steps, dir, env = {}) {
    for (const [i, s] of steps.entries()) {
      const [cmd, raw] = typeof s === 'string' ? [s, undefined] : Object.entries(s)[0];
      try { await this.step(cmd, fill(raw, env), dir); } catch (e) {
        throw new Error(`step ${i + 1} ${cmd} ${JSON.stringify(raw ?? '')}: ${e.message.split('\n')[0]}`, { cause: e });
      }
    }
  }
}

async function playOnce(browser, url, flow, attempt) {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const player = new Player(context, url);
  const start = Date.now();
  try {
    await player.run(flow.steps, dirname(flow.file));
    return { ok: true, ms: Date.now() - start };
  } catch (e) {
    mkdirSync(SHOTS, { recursive: true });
    await player.page?.screenshot({ path: join(SHOTS, `${flow.name}-${attempt}.png`) }).catch(() => {});
    return { ok: false, ms: Date.now() - start, error: e.message };
  } finally { await context.close(); }
}

/** Plays the files, `workers` at a time. A failed flow is played once more; passing only then is "flaky". */
export async function play(files, { url, retry = true, workers = 3 }) {
  const flows = files.map(readFlow);
  const queue = [...flows];
  const results = {};
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  try {
    await Promise.all(Array.from({ length: workers }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const first = await playOnce(browser, url, f, 1);
        const second = !first.ok && retry ? await playOnce(browser, url, f, 2) : null;
        results[f.name] = { status: first.ok ? 'passed' : second?.ok ? 'flaky' : 'failed', ms: first.ms, error: second?.error ?? first.error };
      }
    }));
  } finally { await browser.close(); }
  return Object.fromEntries(flows.map((f) => [f.name, results[f.name]]));
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--url');
  const url = args[args.indexOf('--url') + 1];
  if (!args.includes('--url') || !files.length) { console.error('usage: play.mjs --url URL [--json] [--no-retry] flow.yaml...'); process.exit(2); }
  const results = await play(files, { url, retry: !args.includes('--no-retry') });
  if (args.includes('--json')) console.log(JSON.stringify(results));
  else {
    const lines = Object.entries(results).map(([n, r]) => `${{ passed: 'ok   ', flaky: 'FLAKY', failed: 'FAIL ' }[r.status]} ${n} (${(r.ms / 1000).toFixed(1)} s)${r.error ? `\n      ${r.error}` : ''}`);
    console.log(lines.join('\n'));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Acceptance flows in the browser\n\`\`\`\n${lines.join('\n')}\n\`\`\`\n`);
    for (const [n, r] of Object.entries(results)) if (r.status === 'flaky') console.log(`::warning::Flaky flow, passed only on the second attempt: ${n} (first: ${r.error})`);
  }
  process.exit(Object.values(results).some((r) => r.status === 'failed') ? 1 : 0);
}
