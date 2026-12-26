// Reminders on a phone come with native push (Phase 12 of
// docs/specs/native-migration.md). Until then there's nothing to offer here;
// the web build has push.web.ts.

/**
 * Whether reminders can be offered here: 'ready', 'homeScreen' (an iPhone or
 * iPad's browser, where they come once Jonz is on the home screen),
 * 'unsupported' (a browser that can't take them) or 'none' (nothing to offer).
 */
export type ReminderSupport = 'none' | 'unsupported' | 'homeScreen' | 'ready';

export function reminderSupport(): ReminderSupport {
  return 'none';
}

/** Which Apple device this is, for the words of the home screen's steps. */
export function appleDevice(): 'iPhone' | 'iPad' {
  return 'iPhone';
}

export async function remindersOn(): Promise<boolean> {
  return false;
}

export async function turnRemindersOn(_userId: string): Promise<'on' | 'blocked'> {
  return 'blocked';
}

export async function turnRemindersOff(): Promise<void> {}
