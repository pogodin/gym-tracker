// AC-6: delete the account and all data, in an order that never leaves the data half-deleted.
// AC-1/AC-2: sign out without leaving one person's data on the phone for the next account.

export interface DeleteAccountSteps {
  /** Deletes the cloud copy. Throws when offline or the server refuses: then nothing has changed. */
  deleteCloudData: () => Promise<void>;
  wipeLocalData: () => Promise<void>;
  /** Removes the sign-in account. Firebase often refuses this until the user has signed in again recently. */
  deleteLogin: () => Promise<void>;
  signOut: () => Promise<unknown>;
}

export type DeleteAccountResult = 'deleted' | 'login_left';

export const DELETE_ACCOUNT_MESSAGE: Record<DeleteAccountResult, string> = {
  deleted: 'Your account and all data were deleted.',
  login_left: 'All your data was deleted, here and in the cloud. The sign-in itself could not be removed yet: sign out, sign in again and tap Delete account once more.',
};

/**
 * Data first, sign-in last. If the cloud step fails, nothing is deleted and the error is shown. Once the cloud
 * copy is gone the phone's copy is removed too, so the two never disagree; if only the last step fails the
 * user is told exactly what is left and how to finish.
 */
export async function deleteAccount(steps: DeleteAccountSteps): Promise<DeleteAccountResult> {
  await steps.deleteCloudData();
  await steps.wipeLocalData();
  try {
    await steps.deleteLogin();
  } catch {
    return 'login_left';
  }
  await steps.signOut();
  return 'deleted';
}

export interface SignOutSteps {
  /** One sync attempt. Must not throw when offline. */
  sync: () => Promise<unknown>;
  /** Local changes the server has not accepted yet. */
  pendingChanges: () => Promise<number>;
  signOut: () => Promise<unknown>;
  wipeLocalData: () => Promise<void>;
}

/** `lost`: changes that were never saved to the account, because the user signed out anyway. */
export type SignOutResult = { kind: 'signed_out'; lost: number } | { kind: 'unsynced'; pending: number };

export const SIGNED_OUT_MESSAGE = 'Signed out. Your data is saved in your account and was removed from this phone.';
export const SIGNED_OUT_LOST_MESSAGE = 'Signed out. The changes that could not be saved are lost. Everything saved earlier is still in your account.';

/**
 * Sign-out saves everything to the account, then removes it from the phone, so whoever signs in next
 * (or uses the phone signed out) never sees this person's workouts, and the next account starts its sync
 * from the beginning. If some changes could not be saved (offline), nothing happens and the caller asks
 * the user; `force` signs out anyway and those changes are lost.
 */
export async function signOutAccount(steps: SignOutSteps, force = false): Promise<SignOutResult> {
  if (!force) await steps.sync();
  const pending = await steps.pendingChanges();
  if (pending > 0 && !force) return { kind: 'unsynced', pending };
  await steps.signOut();
  await steps.wipeLocalData();
  return { kind: 'signed_out', lost: pending };
}
