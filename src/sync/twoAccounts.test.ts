// AC-1: after a sign-out "the next person on this phone does not see it". The other half, which the rule
// implies: nothing of the first person may travel into the second person's account either.
import { describe, expect, it } from 'vitest';
import { testContext } from '../data/testing/testContext';
import { syncOnce } from './engine';
import { createTemplate, listTemplates } from '../data/repos/templates';
import { addSet, finishWorkout, startWorkout, updateSet } from '../data/repos/workouts';
import { listJournal } from '../data/repos/history';
import { wipeLocalData } from '../data/repos/account';
import { getSettings, setSetting } from '../data/repos/settings';
import { server } from './testing/twoPhones';

describe('two people, one phone (AC-1, AC-2)', () => {
  it('"Sign out anyway" with unsent changes: the next person gets none of them, on the phone or in the account', async () => {
    const { as } = await server();
    const phone = await testContext();
    const t = await createTemplate(phone, 'Alice Legs', [{ name: 'Squat' }]);
    await syncOnce(phone, as('alice'));
    // Alice goes offline, logs a workout and changes her units; none of it is sent.
    const w = await startWorkout(phone, t);
    await updateSet(phone, await addSet(phone, w.exercises[0].id, 100000), { reps: 5 });
    await finishWorkout(phone, w.id);
    await setSetting(phone, 'unit', 'kg');
    await wipeLocalData(phone); // "Sign out anyway"

    // Bob signs in on the same phone and uses it.
    await syncOnce(phone, as('bob'));
    expect(await listTemplates(phone)).toEqual([]);
    expect(await listJournal(phone)).toEqual([]);
    expect((await getSettings(phone)).unit).toBe('lb');
    await createTemplate(phone, 'Bob Arms', [{ name: 'Curl' }]);
    await syncOnce(phone, as('bob'));

    const bobsOther = await testContext();
    await syncOnce(bobsOther, as('bob'));
    expect((await listTemplates(bobsOther)).map((x) => x.name)).toEqual(['Bob Arms']);
    expect(await listJournal(bobsOther)).toEqual([]);

    // Alice's account still has what she had saved, and nothing of Bob's.
    const alicesOther = await testContext();
    await syncOnce(alicesOther, as('alice'));
    expect((await listTemplates(alicesOther)).map((x) => x.name)).toEqual(['Alice Legs']);
  });

  it('Alice comes back to the phone after Bob: she gets her own data again and none of his', async () => {
    const { as } = await server();
    const phone = await testContext();
    await createTemplate(phone, 'Alice Legs', [{ name: 'Squat' }]);
    await syncOnce(phone, as('alice'));
    await wipeLocalData(phone);
    await syncOnce(phone, as('bob'));
    await createTemplate(phone, 'Bob Arms', [{ name: 'Squat' }]); // the same exercise name as Alice's
    await syncOnce(phone, as('bob'));
    await wipeLocalData(phone);
    await syncOnce(phone, as('alice'));
    expect((await listTemplates(phone)).map((x) => x.name)).toEqual(['Alice Legs']);
    // And she can go on working: the phone keeps its device id across all three sign-ins.
    await createTemplate(phone, 'Alice Push', [{ name: 'Bench Press' }]);
    await syncOnce(phone, as('alice'));
    const other = await testContext();
    await syncOnce(other, as('alice'));
    expect((await listTemplates(other)).map((x) => x.name).sort()).toEqual(['Alice Legs', 'Alice Push']);
  });
});
