// End-to-end check of the two AI scenarios on the web build against a local Worker (recorded answers):
//   1. a request the blocks can do changes the UI at once, and undo restores it;
//   (also: the server finds the muscles of an exercise it did not know, TP-8)
//   2. a request they cannot do gets an honest answer and files exactly one GitHub issue with no personal data.
// Run: npx tsx scripts/e2e-web/ai-server.ts 8787 &
//      VITE_AUTH_MODE=test VITE_AI_MODE=recorded VITE_API_URL=http://localhost:8787 npx vite --port 5174 &
//      node scripts/e2e-web/ai-flows.cjs
const { chromium } = require('playwright');
const BASE = process.env.APP_URL ?? 'http://localhost:5174/';
const API = process.env.API_URL ?? 'http://localhost:8787';

const id = (page, x) => page.locator(`[id="${x}"]`).first();

async function openWorkout(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('  pageerror', e.message));
  await page.goto(BASE);
  await id(page, 'start-workout').click({ timeout: 20000 });
  await id(page, 'start-empty').click();
  await id(page, 'finish-workout').waitFor({ timeout: 5000 });
  return { ctx, page };
}

async function ask(page, text) {
  await id(page, 'assistant-open').click();
  await id(page, 'assistant-input').fill(text);
  await id(page, 'assistant-send').click();
  await page.locator('text=Thinking…').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  const reply = id(page, 'assistant-reply');
  await reply.waitFor({ timeout: 10000 });
  return (await reply.textContent()).trim();
}

async function close(page) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }

const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const finishClass = (page) => id(page, 'finish-workout').getAttribute('class');
const github = async () => (await fetch(`${API}/__github`)).json();

const flows = {
  async 'ai-change-applies-and-undoes'(browser) {
    const { ctx, page } = await openWorkout(browser);
    expect(!/rounded-full/.test(await finishClass(page)), 'finish starts not round');
    await ask(page, 'make the finish button round');
    await close(page);
    expect(/rounded-full/.test(await finishClass(page)), 'finish became round without reload');

    await ask(page, 'make the app green');
    await close(page);
    expect((await page.locator('html').getAttribute('data-accent')) === 'green', 'accent became green');

    await page.reload();
    await id(page, 'finish-workout').waitFor({ timeout: 10000 });
    expect(/rounded-full/.test(await finishClass(page)), 'change survives a reload');

    await id(page, 'assistant-open').click();
    await id(page, 'layout-undo').click();
    await page.getByText('Undone.').first().waitFor({ timeout: 3000 });
    await close(page);
    expect((await page.locator('html').getAttribute('data-accent')) === 'blue', 'undo restored blue accent');
    expect(/rounded-full/.test(await finishClass(page)), 'undo only reverts the last change');
    await ctx.close();
  },

  async 'ai-locked-block-is-refused'(browser) {
    const before = (await github()).length;
    const { ctx, page } = await openWorkout(browser);
    const reply = await ask(page, 'remove the finish button');
    await close(page);
    expect(await id(page, 'finish-workout').isVisible(), `finish still there (reply: ${reply})`);
    expect(/core action/.test(reply), `explains why: ${reply}`);
    expect((await github()).length === before, 'a refused core-action request files no issue');
    await ctx.close();
  },

  async 'ai-unmet-request-files-one-issue'(browser) {
    const before = (await github()).length;
    const { ctx, page } = await openWorkout(browser);
    const reply = await ask(page, 'show my heart rate during the workout');
    expect(/can.?t|cannot|not able|developer|request/i.test(reply), `honest answer: ${reply}`);
    await close(page);
    const calls = (await github()).slice(before);
    expect(calls.length === 1, `exactly one GitHub call, got ${calls.length}`);
    const [c] = calls;
    expect(c.path.endsWith('/issues') && c.body.labels.includes('ai-request'), 'issue labelled ai-request');
    expect(/heart rate/.test(c.body.body) && /anon-/.test(c.body.body), 'issue has the words and an anonymous id');
    expect(!/e2e-user|test:|@/.test(JSON.stringify(c.body)), 'no user id or email in the issue');
    await ctx.close();
  },

  // TP-8: the server finds the muscles in the background; the next app start collects them.
  async 'unknown-exercise-gets-a-rest-mark'(browser) {
    const { ctx, page } = await openWorkout(browser);
    await id(page, 'add-exercise').click();
    await page.keyboard.type('Zercher Lunge');
    await page.getByText('Barbell', { exact: true }).first().click();
    for (const set of [0, 1]) {
      await id(page, 'add-set-0').click();
      await id(page, `set-0-${set}-weight`).fill('95');
      await id(page, `set-0-${set}-reps`).fill('8'); // entering the reps marks the set done (WR-10)
      await page.keyboard.press('Enter');
    }
    const asked = page.waitForResponse((r) => r.url().endsWith('/exercises/muscles') && r.request().method() === 'POST');
    await id(page, 'finish-workout').click();
    expect((await (await asked).json()).answers[0].status === 'pending', 'a new name is answered as pending');
    await id(page, 'journal-item-0').waitFor();
    const collected = page.waitForResponse((r) => r.url().endsWith('/exercises/muscles') && r.request().method() === 'POST');
    await page.reload();
    expect((await (await collected).json()).answers[0].status === 'done', 'the next start gets the muscles');
    await id(page, 'start-workout').click();
    await id(page, 'start-empty').click();
    await id(page, 'add-exercise').click();
    await page.keyboard.type('leg press');
    await page.getByText('Quads: Zercher Lunge, today').first().waitFor({ timeout: 5000 });
    await ctx.close();
  },
};

(async () => {
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  let failed = 0;
  for (const [name, run] of Object.entries(flows)) {
    try { await run(browser); console.log(`PASS ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message.split('\n')[0]}`); }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
