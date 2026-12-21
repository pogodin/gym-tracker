import { describe, expect, it } from 'vitest';
import { deleteAccount, type DeleteAccountSteps } from './account';

function steps(fail: Partial<Record<keyof DeleteAccountSteps, boolean>> = {}) {
  const done: string[] = [];
  const step = (name: keyof DeleteAccountSteps) => async () => {
    if (fail[name]) throw new Error(name);
    done.push(name);
  };
  const s: DeleteAccountSteps = {
    deleteCloudData: step('deleteCloudData'), wipeLocalData: step('wipeLocalData'), deleteLogin: step('deleteLogin'), signOut: step('signOut'),
  };
  return { s, done };
}

describe('AC-6 delete account', () => {
  it('deletes cloud data, then local data, then the sign-in, then signs out', async () => {
    const { s, done } = steps();
    expect(await deleteAccount(s)).toBe('deleted');
    expect(done).toEqual(['deleteCloudData', 'wipeLocalData', 'deleteLogin', 'signOut']);
  });

  it('changes nothing when the cloud copy cannot be deleted (offline)', async () => {
    const { s, done } = steps({ deleteCloudData: true });
    await expect(deleteAccount(s)).rejects.toThrow();
    expect(done).toEqual([]);
  });

  it('never leaves data on the phone after the cloud copy is gone, even if the sign-in cannot be removed', async () => {
    const { s, done } = steps({ deleteLogin: true });
    expect(await deleteAccount(s)).toBe('login_left');
    expect(done).toEqual(['deleteCloudData', 'wipeLocalData']);
  });
});
