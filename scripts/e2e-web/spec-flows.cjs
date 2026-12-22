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
    await id(page, 'add-set-0').click(); await id(page, 'set-0-0-done').click();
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
    await id(page, 'set-0-0-reps').click(); await page.keyboard.type('8');
    await id(page, 'set-0-0-done').click();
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
    await id(page, 'set-0-0-done').click(); await id(page, 'finish-workout').click();
    await id(page, 'profile').click(); await id(page, 'settings-units').click(); await text(page, 'kg').click();
    await back(page);
    await id(page, 'journal-item-0').click(); await text(page, '61.2 kg').waitFor({ timeout: 3000 });
  },
  async 'previous-sets'(page) {
    await setup(page, 'Push Day', 'Bench Press', 'Dips');
    await id(page, 'template-start-Push Day').click();
    for (const [j, weight, reps] of [[0, '135', '5'], [1, null, '4'], [2, '115', '3']]) {
      await id(page, 'add-set-0').click();
      if (weight) { await id(page, `set-0-${j}-weight`).click(); await page.keyboard.type(weight); }
      await id(page, `set-0-${j}-reps`).click(); await page.keyboard.type(reps);
      await id(page, `set-0-${j}-done`).click();
    }
    await id(page, 'finish-workout').click(); await visible(page, 'journal-item-0');
    await id(page, 'start-workout').click(); await id(page, 'template-start-Push Day').click();
    for (const [j, weight, reps] of [[0, '135', '5'], [1, '135', '4'], [2, '115', '3']]) {
      await visible(page, `set-0-${j}-weight`, weight); await visible(page, `set-0-${j}-reps`, reps);
    }
    await id(page, 'set-0-0-weight').click(); await page.keyboard.type('145');
    await id(page, 'set-0-0-done').click();
    await visible(page, 'set-0-0-weight', '145'); await visible(page, 'set-0-0-previous', '135 × 5');
    await visible(page, 'set-0-2-previous', '115 × 3');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  },
  async 'workout-from-template'(page) {
    await setup(page, 'Push Day', 'Bench Press', 'Overhead Press');
    await id(page, 'template-start-Push Day').click();
    await id(page, 'add-set-0').click();
    await id(page, 'set-0-0-weight').click(); await page.keyboard.type('135');
    await id(page, 'set-0-0-reps').click(); await page.keyboard.type('8');
    await id(page, 'set-0-0-done').click();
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
