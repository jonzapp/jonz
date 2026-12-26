import { hasPass, STOP_WEEK_EMAIL, type NotificationPrefs } from '@app/core';
import { router, useLocalSearchParams } from 'expo-router';
import { LockIcon, MailIcon } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';

import { loadPrefs, savePrefs } from '@/api/notification-prefs';
import { Row, RowIcon } from '@/components/row';
import { Switch, SwitchOutline } from '@/components/switch';
import { useToastIfAny } from '@/components/toast';
import type { HouseView } from '@/hooks/use-house';
import { useWords } from '@/hooks/use-words';

/** The emails you can turn off, as your notification settings keep them. */
type EmailPref = 'weekEmail' | 'monthReport';

/**
 * The emails Jonz sends you, on Settings: your Johns each week while
 * reminders are off (docs/specs/week-email.md), and the monthly report
 * (docs/specs/month-report.md). Each is a switch, saved at once; one that
 * can't be saved goes back, and says so, as the language does. Without the
 * Pass the report's row has a lock, says it comes with the Pass and opens
 * the Pass page. In a family the report goes to the parents, so a kid has
 * no row for it.
 */
export function EmailRows({ userId, view }: { userId: string; view: HouseView }) {
  const { house } = view.snapshot;
  const words = useWords(house.kind);
  const { prefs, change } = useEmailPrefs(userId);
  const kid = house.kind === 'family' && view.me?.role !== 'admin';
  useStopWeekEmail(prefs, change);
  return (
    <>
      <EmailRow label={words('house.lower.weekEmail')} meta={words('house.lower.weekEmailMeta')} on={prefs?.weekEmail} onChange={(on) => void change('weekEmail', on)} testID="week-email" />
      {kid ? null : hasPass(house.pass, view.now) ? (
        <EmailRow label={words('house.lower.monthReport')} meta={words('house.lower.monthReportMeta')} on={prefs?.monthReport} onChange={(on) => void change('monthReport', on)} testID="month-report" />
      ) : (
        <Row
          leading={<RowIcon icon={LockIcon} />}
          title={words('house.lower.monthReport')}
          meta={words('house.lower.monthReportLocked')}
          href="/house/pass"
          chevron
          testID="month-report-locked"
        />
      )}
    </>
  );
}

/** One email's switch; its place is held until your settings are in. */
function EmailRow({ label, meta, on, onChange, testID }: { label: string; meta: string; on: boolean | undefined; onChange: (on: boolean) => void; testID: string }) {
  return (
    <Row
      leading={<RowIcon icon={MailIcon} />}
      title={label}
      meta={meta}
      metaLines={3}
      trailing={on === undefined ? <SwitchOutline /> : <Switch value={on} onChange={onChange} label={label} testID={testID} />}
      trailingControl
      testID={`${testID}-row`}
    />
  );
}

/** Your notification settings, and changing one email's. They're read again before saving, so the rest, changed elsewhere since, stay as they are. */
function useEmailPrefs(userId: string) {
  const words = useWords();
  const toasts = useToastIfAny();
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);

  useEffect(() => {
    let alive = true;
    loadPrefs(userId)
      .then((p) => alive && setPrefs(p))
      .catch((reason: unknown) => console.warn('Reading your notifications failed', reason));
    return () => {
      alive = false;
    };
  }, [userId]);

  const change = useCallback(
    async (email: EmailPref, on: boolean): Promise<boolean> => {
      setPrefs((p) => p && { ...p, [email]: on });
      try {
        await savePrefs(userId, { ...(await loadPrefs(userId)), [email]: on });
        return true;
      } catch (reason) {
        console.warn('Saving an email setting failed', reason);
        setPrefs((p) => p && { ...p, [email]: !on });
        toasts?.show(words('house.notify.failed'));
        return false;
      }
    },
    [toasts, userId, words],
  );
  return { prefs, change };
}

/** The weekly email's "Stop this email" opens Settings with `?stop=week-email`: it's turned off as the page opens, once, and the page says so. */
function useStopWeekEmail(prefs: NotificationPrefs | null, change: (email: EmailPref, on: boolean) => Promise<boolean>) {
  const words = useWords();
  const toasts = useToastIfAny();
  const { stop } = useLocalSearchParams<{ stop?: string }>();
  const stopped = useRef(false);
  const ready = prefs !== null;
  useEffect(() => {
    if (!ready || stop !== STOP_WEEK_EMAIL || stopped.current) return;
    stopped.current = true;
    router.setParams({ stop: undefined });
    void change('weekEmail', false).then((saved) => {
      if (saved) toasts?.show(words('house.lower.weekEmailStopped'));
    });
  }, [change, ready, stop, toasts, words]);
}
