import { NotificationPrefsDraft, prefsOf, type NotificationPrefs } from '@app/core';

import { deviceTimeZone } from '@/locale';

import { callV1 } from './v1';

// What to push you and when to keep quiet: your own row in
// notification_prefs, the same on every device. No row reads as everything
// on, so the first save makes it.

/** Your settings, or the defaults if you've never changed them. */
export async function loadPrefs(_userId: string): Promise<NotificationPrefs> {
  const row = await callV1('my_notifications', {});
  return prefsOf(
    row && {
      wants_reminders: row.wantsReminders,
      wants_checks: row.wantsChecks,
      wants_flags: row.wantsFlags,
      wants_deal: row.wantsDeal,
      quiet_from: row.quietFrom,
      quiet_until: row.quietUntil,
      timezone: row.timezone,
      wants_month_report: row.wantsMonthReport,
      wants_week_email: row.wantsWeekEmail,
    },
  );
}

/** Save them all at once. Quiet hours, and the times pushes say, are kept in this device's zone. */
export async function savePrefs(_userId: string, prefs: NotificationPrefs): Promise<void> {
  const parsed = NotificationPrefsDraft.safeParse({
    wantsReminders: prefs.reminders,
    wantsChecks: prefs.checks,
    wantsFlags: prefs.flags,
    wantsDeal: prefs.deal,
    quietFrom: prefs.quietFrom,
    quietUntil: prefs.quietUntil,
    timezone: deviceTimeZone(),
    wantsMonthReport: prefs.monthReport,
    wantsWeekEmail: prefs.weekEmail,
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  await callV1('save_notifications', parsed.data);
}
