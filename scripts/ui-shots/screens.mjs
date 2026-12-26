// The screens that every pull request is photographed on, before and after (docs/testing/ui-screenshots.md).
// Add a screen or a state here when you build one. Each `open` starts from an empty app in a clean browser.
// The clock is frozen, so timers and dates look the same in both versions.
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2027-03-15T18:00:00Z');

const id = (page, x) => page.locator(`[id="${x}"]`).first();
const text = (page, t) => page.getByText(t, { exact: true }).first();

async function openApp(page, url, now = NOW) {
  await page.clock.setFixedTime(now);
  await page.goto(url);
  await id(page, 'start-workout').waitFor({ timeout: 30000 });
}

async function createProgram(page) {
  await id(page, 'start-workout').click();
  await text(page, 'New template').click();
  await id(page, 'template-name-input').fill('Push Day');
  for (const name of ['Bench Press', 'Overhead Press']) {
    await id(page, 'add-exercise').click();
    await page.keyboard.type(name);
    await text(page, 'Barbell').click();
  }
  await text(page, 'Save').click();
  await id(page, 'template-start-Push Day').waitFor();
}

async function logSet(page, exercise, set, weight, reps) {
  // Typed like a user does: a tap can pre-fill the field, and fill() would add to that value.
  for (const [field, value] of [['weight', weight], ['reps', reps]]) {
    await id(page, `set-${exercise}-${set}-${field}`).click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(String(value));
    await page.keyboard.press('Enter');
  }
  // The "before" shots may be of a version where a set was marked done with a button.
  const button = page.locator(`button[id="set-${exercise}-${set}-done"]`);
  if (await button.count()) await button.click();
}

/** An app that has been used: one program and three finished workouts with growing weights. The last one skips a set. */
async function usedApp(page, url) {
  const start = NOW - 14 * DAY;
  await openApp(page, url, start);
  await createProgram(page);
  for (const [i, weight] of [135, 140, 150].entries()) {
    if (i) {
      await page.clock.setFixedTime(start + i * 5 * DAY);
      await id(page, 'start-workout').click();
    }
    await id(page, 'template-start-Push Day').click();
    if (!i) for (const exercise of [0, 0, 1]) await id(page, `add-set-${exercise}`).click(); // later workouts repeat these sets
    await logSet(page, 0, 0, weight, 8);
    if (i < 2) await logSet(page, 0, 1, weight, 6);
    await logSet(page, 1, 0, weight - 50, 10);
    await id(page, 'finish-workout').click();
    await id(page, `journal-item-${i}`).waitFor(); // item 0 is there from the first workout on, so it does not tell that this one is in
  }
  await page.clock.setFixedTime(NOW);
}

async function workout(page, url) {
  await usedApp(page, url);
  await id(page, 'start-workout').click();
  await id(page, 'template-start-Push Day').click();
  await logSet(page, 0, 0, 155, 8);
}

/** WR-1, WR-9: an exercise done before (5, 4 and 3 reps), added by hand; the first set is logged with other numbers. */
async function repeatedExercise(page, url) {
  const addBench = async () => { await id(page, 'start-workout').click(); await id(page, 'start-empty').click(); await id(page, 'add-exercise').click(); await page.keyboard.type('Bench Press'); };
  await openApp(page, url, NOW - 2 * DAY);
  await addBench();
  await text(page, 'Barbell').click();
  for (const [set, reps] of [5, 4, 3].entries()) {
    await id(page, 'add-set-0').click();
    await logSet(page, 0, set, set === 2 ? 115 : 135, reps);
  }
  await id(page, 'finish-workout').click();
  await id(page, 'journal-item-0').waitFor();
  await page.clock.setFixedTime(NOW);
  await addBench();
  await text(page, 'Bench Press · Barbell').click();
  await id(page, 'exercise-0').waitFor();
  // Older versions add the exercise without sets.
  if (!await id(page, 'set-0-0-reps').isVisible()) await id(page, 'add-set-0').click();
  await logSet(page, 0, 0, 145, 6);
}

async function profile(page, url) {
  await openApp(page, url);
  await id(page, 'profile').click();
}

/** TP-7: two sets of an exercise two days ago; picking another one for an empty workout today. */
async function restMarks(page, url, done = 'Bench Press', typed = 'incline', expected = 'Incline Bench Press · Barbell') {
  const addTyped = async (typed) => {
    await id(page, 'start-workout').click();
    await id(page, 'start-empty').click();
    await id(page, 'add-exercise').click();
    await page.keyboard.type(typed);
  };
  await openApp(page, url, NOW - 2 * DAY);
  await addTyped(done);
  await text(page, 'Barbell').click();
  for (const set of [0, 1]) {
    await id(page, 'add-set-0').click();
    await logSet(page, 0, set, 135, 8);
  }
  await id(page, 'finish-workout').click();
  await id(page, 'journal-item-0').waitFor();
  await page.clock.setFixedTime(NOW);
  await addTyped(typed);
  await text(page, expected).waitFor();
}

/** TP-8: the same after an exercise outside the catalogue. The server is played by the test. */
async function restMarksFromServer(page, url) {
  await page.route('**/exercises/muscles', (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    json: { answers: [{ name: 'Zercher Lunge', status: 'done', primary: ['quads', 'glutes'], secondary: [] }] },
  }));
  await restMarks(page, url, 'Zercher Lunge', 'leg press', 'Leg Press · Machine');
}

/**
 * The account section exists only in the phone app, where Firebase signs people in. Here the Firebase plugin is
 * replaced by a signed-in account, inside the one module that talks to it; everything else is the app's own code.
 * `sync` plays the server: 'ok' answers, 'offline' does not.
 */
async function account(page, url, { signedIn = true, sync = 'ok' } = {}) {
  await page.route('**/src/platform/auth.ts*', async (route) => {
    const response = await route.fetch();
    const user = signedIn
      ? { uid: 'u1', isAnonymous: false, email: 'demo@example.com', providerData: [{ providerId: 'google.com' }] }
      : { uid: 'u1', isAnonymous: true, email: null, providerData: [] };
    const plugin = `{ getCurrentUser: async () => ({ user: ${JSON.stringify(user)} }), getIdToken: async () => ({ token: 't' }), addListener: async () => ({ remove() {} }), signOut: async () => {}, signInAnonymously: async () => ({ user: { uid: 'u2', isAnonymous: true, email: null, providerData: [] } }) }`;
    let code = await response.text();
    for (const [what, by] of [
      [/^import \{ FirebaseAuthentication \} from .*$/m, `const FirebaseAuthentication = ${plugin};`],
      [/firebaseEnabled = \(\) => .*$/m, 'firebaseEnabled = () => true;'],
    ]) {
      if (!what.test(code)) throw new Error(`src/platform/auth.ts changed: ${what} not found, update account() in screens.mjs`);
      code = code.replace(what, by);
    }
    await route.fulfill({ response, body: code });
  });
  await page.route('http://localhost:9/sync', (route) => (sync === 'offline' ? route.abort('internetdisconnected') : route.fulfill({
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    json: { cursor: 0, changes: [], more: false },
  })));
  await profile(page, url);
  await id(page, signedIn ? 'account' : 'account-signin').click();
}

async function syncNow(page, url, sync) {
  await account(page, url, { sync });
  await text(page, 'Sync now').click();
}

/** AC-1: signing out without internet, with a change that never reached the account. */
async function signOutUnsaved(page, url) {
  await usedApp(page, url);
  await account(page, url, { sync: 'offline' });
  await text(page, 'Sign out').click();
  await text(page, 'Sign out anyway').click();
  await id(page, 'account-signin').waitFor();
}

/**
 * AI-6: the first start after an update that brought what this user had asked for. No such block exists yet, so an
 * example one is put into the app's catalogue as the dev server hands it out; the server is played by the test.
 */
async function requestDelivered(page, url) {
  await usedApp(page, url);
  const replace = async (file, what, by, before = '') => page.route(`**/src/ui/blocks/${file}*`, async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    if (!what.test(code)) throw new Error(`src/ui/blocks/${file} changed: update requestDelivered() in screens.mjs`);
    await route.fulfill({ response, body: before + code.replace(what, by) });
  });
  await replace('catalog.ts', /GENERATED_CATALOG = \[/, "GENERATED_CATALOG = [{ id: 'example', slots: ['journal.footer'], description: 'Example', issue: 1 }, ");
  // The example is drawn with the app's own copy of React, whose address the dev server puts into every screen.
  const screen = await (await page.request.get(new URL('/src/ui/screens/Journal.tsx', url).href)).text();
  const react = /"([^"]*react_jsx-dev-runtime[^"]*)"/.exec(screen)[1];
  await replace('renderers.tsx', /GENERATED_RENDERERS = \{/, `GENERATED_RENDERERS = { example: () => runtime.jsxDEV('div', {
    className: 'rounded-xl bg-gray-100 p-4 text-center font-semibold dark:bg-gray-800', children: 'Workouts in the last 30 days: 3',
  }, undefined, false), `, `import runtime from '${react}';\n`);
  let waiting = [{ id: 'r1', text: 'show how many workouts I did this month' }];
  const answer = (path, json) => page.route(`http://localhost:9${path}*`, (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: json(),
  }));
  await answer('/ai/pending', () => ({ requests: waiting }));
  await answer('/ai/deliver', () => ({ kind: 'apply', ops: [{ op: 'add', path: '/screens/journal/footer/-', value: { block: 'example', props: {} } }] }));
  await answer('/ai/delivered', () => { waiting = []; return { ok: true }; });
  await openApp(page, url);
  await page.waitForTimeout(1000); // the old version shows nothing to wait for
}

const dark = { context: { colorScheme: 'dark' } };

export default {
  viewport: { width: 390, height: 844 },
  // The dev server (the production build only runs inside the phone app), signed out, with no API behind it.
  serve: (dir, port) => ({
    cwd: dir,
    command: `exec npx vite --port ${port} --strictPort`,
    env: { VITE_AUTH_MODE: 'test', VITE_AI_MODE: 'recorded', VITE_API_URL: 'http://localhost:9' },
  }),
  screens: [
    { name: 'journal-empty', title: 'Journal, first start', open: (p, u) => openApp(p, u) },
    { name: 'journal', title: 'Journal', open: usedApp },
    { name: 'journal-calendar', title: 'Journal, calendar', open: async (p, u) => { await usedApp(p, u); await id(p, 'journal-toggle').click(); } },
    { name: 'start', title: 'Start a workout', open: async (p, u) => { await usedApp(p, u); await id(p, 'start-workout').click(); await id(p, 'template-start-Push Day').waitFor(); } },
    { name: 'program', title: 'Program', open: async (p, u) => { await openApp(p, u); await createProgram(p); await id(p, 'template-item-Push Day').click(); await text(p, 'Bench Press').waitFor(); } },
    { name: 'program-edit', title: 'Edit a program', open: async (p, u) => { await openApp(p, u); await createProgram(p); await id(p, 'template-menu-Push Day').click(); await text(p, 'Edit').click(); await id(p, 'template-name-input').waitFor(); } },
    { name: 'exercise-picker', title: 'Add an exercise', open: async (p, u) => { await openApp(p, u); await id(p, 'start-workout').click(); await text(p, 'New template').click(); await id(p, 'add-exercise').click(); await p.keyboard.type('Bench'); } },
    { name: 'workout', title: 'Workout', open: workout },
    { name: 'workout-repeated-exercise', title: 'Adding an exercise done before', open: repeatedExercise },
    { name: 'workout-finish', title: 'Finishing a changed workout', open: async (p, u) => {
      await workout(p, u);
      await id(p, 'add-exercise').click(); await p.keyboard.type('Curl'); await text(p, 'Dumbbell / machine').click();
      await id(p, 'finish-workout').click(); await text(p, 'Update template?').waitFor();
    } },
    { name: 'exercise-picker-rest', title: 'Add an exercise, muscle trained lately', open: (p, u) => restMarks(p, u) },
    { name: 'exercise-picker-rest-server', title: 'Add an exercise after one the app did not know', open: restMarksFromServer },
    { name: 'past-workout', title: 'Past workout', open: async (p, u) => { await usedApp(p, u); await id(p, 'journal-item-0').click(); await id(p, 'workout-edit').waitFor(); } },
    { name: 'analytics', title: 'Analytics', open: async (p, u) => { await usedApp(p, u); await id(p, 'nav-analytics').click(); await id(p, 'chart-card-0').waitFor(); } },
    { name: 'exercise-history', title: 'Exercise history', open: async (p, u) => { await usedApp(p, u); await id(p, 'nav-analytics').click(); await id(p, 'chart-card-0').getByRole('link').click(); await id(p, 'chart-card-0').waitFor({ state: 'detached' }); } },
    { name: 'profile', title: 'Profile', open: profile },
    { name: 'account-signin', title: 'Sign in', open: (p, u) => account(p, u, { signedIn: false }) },
    { name: 'account', title: 'Account', open: (p, u) => account(p, u) },
    { name: 'account-synced', title: 'Account, after Sync now', open: (p, u) => syncNow(p, u, 'ok') },
    { name: 'account-sync-offline', title: 'Account, Sync now without internet', open: (p, u) => syncNow(p, u, 'offline') },
    { name: 'account-signed-out-unsaved', title: 'Signed out without internet, some changes lost', open: signOutUnsaved },
    { name: 'assistant', title: 'Assistant', open: async (p, u) => { await openApp(p, u); await id(p, 'assistant-open').click(); await id(p, 'assistant-input').waitFor(); } },
    { name: 'journal-request-delivered', title: 'Journal, a requested change has arrived (example block)', open: requestDelivered },
    { name: 'journal-dark', title: 'Journal, dark theme', open: usedApp, ...dark },
    { name: 'workout-dark', title: 'Workout, dark theme', open: workout, ...dark },
  ],
};
