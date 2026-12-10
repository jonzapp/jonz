import { hasPass, type HouseKind, type NotificationPrefs } from '@app/core';
import { LockIcon, MailIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';

import { loadPrefs, savePrefs } from '@/api/notification-prefs';
import { Row, RowIcon } from '@/components/row';
import { Switch, SwitchOutline } from '@/components/switch';
import { useToastIfAny } from '@/components/toast';
import type { HouseView } from '@/hooks/use-house';
import { useWords } from '@/hooks/use-words';

/**
 * The monthly report on Settings (docs/specs/month-report.md): with the
 * Pass, a switch for whether it's emailed to you, saved at once with the
 * rest of your notifications (one that can't be saved goes back, and says
 * so, as the language does). Without the Pass, the row has a lock, says it
 * comes with the Pass and opens the Pass page. In a family only the
 * parents get it, so a kid has no row.
 */
export function MonthReportRow({ userId, view }: { userId: string; view: HouseView }) {
  const { house } = view.snapshot;
  const words = useWords(house.kind);
  if (house.kind === 'family' && view.me?.role !== 'admin') return null;
  if (!hasPass(house.pass, view.now)) {
    return (
      <Row
        leading={<RowIcon icon={LockIcon} />}
        title={words('house.lower.monthReport')}
        meta={words('house.lower.monthReportLocked')}
        href="/house/pass"
        chevron
        testID="month-report-locked"
      />
    );
  }
  return <MonthReportSwitch userId={userId} kind={house.kind} />;
}

function MonthReportSwitch({ userId, kind }: { userId: string; kind: HouseKind }) {
  const words = useWords(kind);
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

  function change(on: boolean) {
    if (!prefs) return;
    const before = prefs;
    const next = { ...prefs, monthReport: on };
    setPrefs(next);
    savePrefs(userId, next).catch((reason: unknown) => {
      console.warn('Saving the monthly report failed', reason);
      setPrefs(before);
      toasts?.show(words('house.notify.failed'));
    });
  }

  const label = words('house.lower.monthReport');
  return (
    <Row
      leading={<RowIcon icon={MailIcon} />}
      title={label}
      meta={words('house.lower.monthReportMeta')}
      metaLines={3}
      trailing={prefs ? <Switch value={prefs.monthReport} onChange={change} label={label} testID="month-report" /> : <SwitchOutline />}
      trailingControl
      testID="month-report-row"
    />
  );
}
