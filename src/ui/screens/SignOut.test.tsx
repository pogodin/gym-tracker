// @vitest-environment happy-dom
// AC-1: signing out while offline, on a real (in-memory) database. Only the login and the network are stand-ins.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DataContext } from '../../data/context';
import { finishWorkout, startWorkout } from '../../data/repos/workouts';
import { testContext } from '../../data/testing/testContext';

const phone = vi.hoisted(() => ({
  ctx: null as DataContext | null,
  signOut: vi.fn(async () => null),
  message: vi.fn(),
}));
vi.mock('../../features/identity', () => ({
  accountsAvailable: () => true,
  useAccount: () => ({ uid: 'u1', anonymous: false, email: 'a@example.com', provider: 'google' }),
  requestSync: async () => false, // offline
  signOut: phone.signOut,
  authErrorText: (e: Error) => e.message,
  continueWithGoogle: vi.fn(), signUpWithEmail: vi.fn(), signInWithEmail: vi.fn(), sendPasswordReset: vi.fn(), deleteFirebaseUser: vi.fn(),
}));
vi.mock('../../features/data', () => ({ useAction: () => (fn: (ctx: DataContext) => unknown) => fn(phone.ctx!) }));

import { AccountSection } from './AccountSection';

let host: HTMLElement;
let root: Root;

const text = () => document.body.textContent ?? '';
const workouts = async () => (await phone.ctx!.db.all('SELECT id FROM workout')).length;
async function press(label: string) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!button) throw new Error(`No button "${label}"`);
  await act(async () => { button.click(); });
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  phone.signOut.mockClear();
  phone.message.mockClear();
  phone.ctx = await testContext();
  await finishWorkout(phone.ctx, (await startWorkout(phone.ctx, null)).id);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => { root.render(<AccountSection onMessage={phone.message} />); });
  await act(async () => { document.getElementById('account')!.click(); });
  await press('Sign out');
  await vi.waitFor(async () => { await act(async () => {}); expect(text()).toContain('Some changes are not saved yet'); });
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
  vi.unstubAllGlobals();
});

it('AC-1: "Sign out anyway" signs out offline and clears the phone', async () => {
  expect([phone.signOut.mock.calls.length, await workouts()]).toEqual([0, 1]); // asked first, nothing done yet
  await press('Sign out anyway');
  await vi.waitFor(async () => {
    await act(async () => {});
    expect([phone.signOut.mock.calls.length, await workouts()]).toEqual([1, 0]);
  });
  expect(text()).not.toContain('Some changes are not saved yet');
});

it('AC-1: after "Sign out anyway" the app says that changes were lost, not that all is saved', async () => {
  await press('Sign out anyway');
  await vi.waitFor(async () => { await act(async () => {}); expect(phone.message).toHaveBeenCalledOnce(); });
  expect(phone.message.mock.calls[0][0]).toMatch(/could not be saved are lost/);
});

it('AC-1: "Stay signed in" keeps the login and the data', async () => {
  await press('Stay signed in');
  await act(async () => {});
  expect(text()).not.toContain('Some changes are not saved yet');
  expect([phone.signOut.mock.calls.length, await workouts()]).toEqual([0, 1]);
});
