// Playwright replay of spec/scenarios/flows (Maestro) against the web build, for local checking.
const { chromium } = require('playwright');
const BASE = 'http://localhost:5173/';
async function fresh(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('  pageerror', e.message));
  await page.goto(BASE);
  await page.locator('[data-testid="start-workout"]').waitFor({ timeout: 20000 });
  return { ctx, page };
}
const id = (page, x) => page.locator(`[id="${x}"]`).first();
const text = (page, t) => page.getByText(new RegExp(`^${t}$`)).first();
async function setup(page, name, ex1, ex2) {
  await id(page, 'start-workout').click();
  await text(page, 'New template').click();
  await id(page, 'template-name-input').click(); await page.keyboard.type(name);
  for (const ex of [ex1, ex2]) { await id(page, 'add-exercise').click(); await page.keyboard.type(ex); await text(page, 'Barbell').click(); }
  await text(page, 'Save').click();
}
async function visible(page, x, re) {
  const l = id(page, x); await l.waitFor({ timeout: 5000 });
  if (re) { const v = (await l.inputValue().catch(() => null)) ?? (await l.textContent()); if (!new RegExp(`^${re}$`).test(v.trim())) throw new Error(`${x}: "${v}" !~ ${re}`); }
}
// WR-10: typing the reps marks the set done.
async function absent(page, x) { if (await id(page, x).count()) throw new Error(`${x} is visible`); }
async function reps(page, set, n) { await id(page, `set-0-${set}-reps`).click(); await page.keyboard.type(n); await page.keyboard.press('Enter'); }
const back = (page) => page.goBack();
const flows = {
  async 'template-versions'(page) {
    await setup(page, 'Legs', 'Squat', 'Lunge');
    await id(page, 'template-menu-Legs').click(); await text(page, 'Duplicate').click();
    await visible(page, 'template-item-Legs (copy)');
    await id(page, 'template-item-Legs').click(); await text(page, 'Edit').click();
    await text(page, 'Remove Lunge').click(); await text(page, 'Save').click();
    await id(page, 'template-menu-Legs').click(); await text(page, 'Versions').click();
    await text(page, 'Version 2').waitFor({ timeout: 3000 });
    await text(page, 'Version 1').click(); await text(page, 'Restore').click();
    await text(page, 'Version 3').waitFor({ timeout: 3000 }); await page.getByText('restored v1').first().waitFor({ timeout: 3000 });
    await back(page);
    await id(page, 'template-item-Legs (copy)').click(); await text(page, 'Lunge').waitFor({ timeout: 3000 });
  },
  async 'template-change-prompt'(page) {
    await setup(page, 'Pull Day', 'Deadlift', 'Row');
    await id(page, 'template-start-Pull Day').click();
    await id(page, 'add-exercise').click(); await page.keyboard.type('Curl'); await text(page, 'Dumbbell / machine').click();
    await id(page, 'finish-workout').click();
    await text(page, 'Update template\\?').waitFor({ timeout: 3000 });
    await text(page, 'Save as new template').waitFor(); await text(page, 'Only this time').waitFor();
    await text(page, 'Update template').click();
    await id(page, 'start-workout').click(); await id(page, 'template-item-Pull Day').click();
    await text(page, 'Curl').waitFor({ timeout: 3000 });
  },
  async 'template-delete-keeps-history'(page) {
    await setup(page, 'Arms', 'Curl', 'Dips');
    await id(page, 'template-start-Arms').click();
    await id(page, 'add-set-0').click(); await reps(page, 0, '8');
    await id(page, 'finish-workout').click();
    await id(page, 'start-workout').click(); await id(page, 'template-menu-Arms').click();
    await text(page, 'Delete').click(); await text(page, 'Move to trash').click();
    await back(page);
    await visible(page, 'journal-item-0'); await text(page, 'Arms').waitFor({ timeout: 3000 });
    await id(page, 'profile').click(); await id(page, 'trash').click();
    await visible(page, 'trash-item-0'); await text(page, 'Arms').waitFor();
    await id(page, 'trash-restore-0').click();
    await page.waitForTimeout(300);
    if (await id(page, 'trash-item-0').count()) throw new Error('trash item still visible');
  },
  async 'edit-past-workout'(page) {
    await setup(page, 'Push Day', 'Bench Press', 'Dips');
    await id(page, 'template-start-Push Day').click();
    await id(page, 'add-set-0').click();
    await id(page, 'set-0-0-weight').click(); await page.keyboard.type('135');
    await reps(page, 0, '8'); await visible(page, 'set-0-0-done');
    await id(page, 'finish-workout').click();
    await id(page, 'journal-item-0').click(); await id(page, 'workout-edit').click();
    await id(page, 'set-0-0-weight').click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace'); await page.keyboard.type('145');
    await text(page, 'Save').click();
    await visible(page, 'edited-badge'); await text(page, '145').waitFor({ timeout: 3000 });
    await id(page, 'workout-versions').click(); await text(page, 'Version 1').click();
    await text(page, '135').waitFor({ timeout: 3000 });
    await text(page, 'Restore').click(); await text(page, '135').waitFor({ timeout: 3000 });
  },
  async 'units-switch'(page) {
    await setup(page, 'Push Day', 'Bench Press', 'Dips');
    await id(page, 'template-start-Push Day').click();
    await id(page, 'add-set-0').click(); await id(page, 'set-0-0-weight').click(); await page.keyboard.type('135');
    await text(page, 'lb').waitFor();
    await reps(page, 0, '8'); await id(page, 'finish-workout').click();
    await id(page, 'profile').click(); await id(page, 'settings-units').click(); await text(page, 'kg').click();
    await back(page);
    await id(page, 'journal-item-0').click(); await text(page, '61.2 kg').waitFor({ timeout: 3000 });
  },
  async 'previous-sets'(page) {
    await setup(page, 'Push Day', 'Bench Press', 'Dips');
    await id(page, 'template-start-Push Day').click();
    for (const [j, weight, n] of [[0, '135', '5'], [1, null, '4'], [2, '115', null]]) {
      await id(page, 'add-set-0').click();
      if (weight) { await id(page, `set-0-${j}-weight`).click(); await page.keyboard.type(weight); await page.keyboard.press('Enter'); }
      if (n) await reps(page, j, n);
    }
    await visible(page, 'set-0-1-done'); await absent(page, 'set-0-2-done');
    await id(page, 'finish-workout').click(); await visible(page, 'journal-item-0');
    await id(page, 'start-workout').click(); await id(page, 'template-start-Push Day').click();
    for (const [j, weight, previous, n] of [[0, '135', '135 × 5', '5'], [1, '135', '135 × 4', '4'], [2, '115', '–', '']]) {
      await visible(page, `set-0-${j}-weight`, weight); await visible(page, `set-0-${j}-previous`, previous);
      const hint = await id(page, `set-0-${j}-reps`).getAttribute('placeholder') ?? '';
      if (hint !== n) throw new Error(`set ${j}: suggested reps "${hint}", expected "${n}"`);
    }
    // Other weight and reps than last time.
    await id(page, 'set-0-0-weight').click(); await page.keyboard.type('145'); await reps(page, 0, '6');
    await visible(page, 'set-0-0-done'); await visible(page, 'set-0-0-weight', '145'); await visible(page, 'set-0-0-reps', '6');
    await visible(page, 'set-0-0-previous', '135 × 5'); await visible(page, 'set-0-1-previous', '135 × 4');
    // The same reps: a tap is enough, also when the user leaves by tapping another field.
    await absent(page, 'set-0-1-done');
    await id(page, 'set-0-1-reps').click(); await id(page, 'set-0-2-weight').click();
    await visible(page, 'set-0-1-done'); await visible(page, 'set-0-1-reps', '4');
    // A set filled in by mistake: emptying the field clears it.
    await id(page, 'set-0-1-reps').click(); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
    await id(page, 'set-0-1-done').waitFor({ state: 'detached', timeout: 3000 });
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  },
  async 'app-closed-while-typing'(page) {
    const reopen = async () => {
      await page.waitForTimeout(500);
      await page.reload(); // no blur: the page goes away like an app that is stopped
      await id(page, 'set-0-0-weight').waitFor({ timeout: 20000 });
    };
    await setup(page, 'Push Day', 'Bench Press', 'Dips');
    await id(page, 'template-start-Push Day').click();
    await id(page, 'add-set-0').click();
    // WR-22: closed while the weight, then the reps are being typed.
    await id(page, 'set-0-0-weight').click(); await page.keyboard.type('135'); await reopen();
    await visible(page, 'set-0-0-weight', '135'); await absent(page, 'set-0-0-done');
    await id(page, 'set-0-0-reps').click(); await page.keyboard.type('12');
    await absent(page, 'set-0-0-done'); await absent(page, 'rest-timer'); // both wait until the field is left
    await reopen();
    await visible(page, 'set-0-0-weight', '135'); await visible(page, 'set-0-0-reps', '12'); await visible(page, 'set-0-0-done');
    // Leaving the screen with "back" while typing keeps the number, marks the set and starts the rest.
    await id(page, 'add-set-0').click(); await id(page, 'set-0-1-reps').click(); await page.keyboard.type('10');
    await page.evaluate(() => { history.pushState(null, '', '/'); dispatchEvent(new PopStateEvent('popstate')); });
    await id(page, 'start-workout').click();
    await visible(page, 'set-0-1-reps', '10'); await visible(page, 'set-0-1-done'); await visible(page, 'rest-timer');
    // Emptied and closed: the set stays not done.
    await id(page, 'set-0-1-reps').click(); await page.keyboard.press('Backspace'); await reopen();
    await visible(page, 'set-0-0-done'); await absent(page, 'set-0-1-done');
    // A suggestion filled in by a tap is kept too.
    await id(page, 'finish-workout').click(); await visible(page, 'journal-item-0');
    await id(page, 'start-workout').click(); await id(page, 'template-start-Push Day').click();
    await id(page, 'set-0-0-reps').click(); await reopen();
    await visible(page, 'set-0-0-reps', '12'); await visible(page, 'set-0-0-done');
    // WR-1: a suggestion filled in by mistake and emptied is a suggestion again, also for a set skipped last time
    // (its reps are known only from the set itself).
    await page.evaluate(async () => {
      const { db } = window.__ctx;
      await db.run("UPDATE workout_set SET reps = 9 WHERE set_number = 2 AND workout_exercise_id IN (SELECT we.id FROM workout_exercise we JOIN workout w ON w.id = we.workout_id WHERE w.finished_at IS NULL)");
    });
    await reopen();
    await id(page, 'set-0-1-reps').click(); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
    await reopen();
    await absent(page, 'set-0-1-done');
    const hint = await id(page, 'set-0-1-reps').getAttribute('placeholder');
    if (hint !== '9') throw new Error(`suggestion after emptying: "${hint}", expected "9"`);
  },
  async 'workout-from-template'(page) {
    await setup(page, 'Push Day', 'Bench Press', 'Overhead Press');
    await id(page, 'template-start-Push Day').click();
    await id(page, 'add-set-0').click();
    await id(page, 'set-0-0-weight').click(); await page.keyboard.type('135');
    await reps(page, 0, '8'); await visible(page, 'set-0-0-done');
    await visible(page, 'rest-timer'); await page.waitForTimeout(1200); await visible(page, 'rest-timer-value', '2:5.*');
    await id(page, 'finish-workout').click();
    await visible(page, 'journal-item-0'); await text(page, 'Push Day').waitFor();
    await id(page, 'start-workout').click(); await id(page, 'template-start-Push Day').click();
    await page.waitForTimeout(500);
    await visible(page, 'set-0-0-previous', '135 × 8');
    await id(page, 'cancel-workout').click(); await text(page, 'Yes, cancel').click();
  },
};
(async () => {
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  for (const [name, fn] of Object.entries(flows)) {
    const { ctx, page } = await fresh(browser);
    try { await fn(page); console.log('PASS', name); }
    catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); await page.screenshot({ path: `/tmp/e2e/fail-${name}.png` }); }
    await ctx.close();
  }
  await browser.close();
})();
