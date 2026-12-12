import type { AccountSettings } from '@app/core';
import { act } from '@testing-library/react-native';

import { catchUp, linkAccount } from '@/hooks/account-settings';

/**
 * Someone signed in whose account keeps these settings, and this device
 * caught up with it, as the root layout does after sign-in. Returns the
 * account's save, to see what reached it, and the way to sign out.
 */
export async function signedInWithSettings(saved: AccountSettings | null = {}, userId = 'me') {
  const save = jest.fn(async (_change: AccountSettings) => undefined);
  const signOut = linkAccount({ userId, read: async () => saved, save });
  await act(() => catchUp());
  return { save, signOut };
}
