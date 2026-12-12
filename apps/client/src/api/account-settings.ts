import { readSettings, type AccountSettings } from '@app/core';

import { callV1 } from './v1';

// Your settings on your account (account_settings, packages/core
// account-settings.ts): the same on every device you sign in on.

/** Your settings as your account keeps them, or null before you've set any. */
export async function mySettings(): Promise<AccountSettings | null> {
  const saved: unknown = await callV1('my_settings', {});
  return saved === null ? null : readSettings(saved);
}

/** Change the settings given, on every device; the rest stay as they are. */
export async function saveSettings(settings: AccountSettings): Promise<void> {
  await callV1('save_settings', { settings });
}
