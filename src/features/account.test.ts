import { describe, expect, it } from 'vitest';
import { deleteAccount, signOutAccount, type DeleteAccountSteps } from './account';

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

describe('AC-1/AC-2 sign out', () => {
  function steps(pending: number) {
    const done: string[] = [];
    const s = {
      sync: async () => { done.push('sync'); },
      pendingChanges: async () => pending,
      signOut: async () => { done.push('signOut'); },
      wipeLocalData: async () => { done.push('wipeLocalData'); },
    };
    return { s, done };
  }

  it('saves to the account, signs out, then removes the data from the phone', async () => {
    const { s, done } = steps(0);
    expect(await signOutAccount(s)).toEqual({ kind: 'signed_out', lost: 0 });
    expect(done).toEqual(['sync', 'signOut', 'wipeLocalData']);
  });

  it('does nothing when changes could not be saved, and says how many', async () => {
    const { s, done } = steps(3);
    expect(await signOutAccount(s)).toEqual({ kind: 'unsynced', pending: 3 });
    expect(done).toEqual(['sync']);
  });

  it('signs out anyway only when the user insists', async () => {
    const { s, done } = steps(3);
    expect(await signOutAccount(s, true)).toEqual({ kind: 'signed_out', lost: 3 });
    expect(done).toEqual(['signOut', 'wipeLocalData']);
  });
});
