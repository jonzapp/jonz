import { offersTour } from '@app/core';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { appleDevice, reminderSupport, remindersOn, turnRemindersOn } from '@/api/push';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Group } from '@/components/group';
import { HomeScreenSheet } from '@/components/house/home-screen-steps';
import { Body, RowTitle } from '@/components/text';
import { useTour } from '@/components/tour/tour-context';
import { changeSettings, useSettings, useSettingsCaughtUp } from '@/hooks/account-settings';
import { useMembership } from '@/hooks/use-membership';
import { INSET, SPACE } from '@/theme';
import { useWords } from '@/hooks/use-words';

/**
 * Reminders on this device, for Today's offer and a new house's setup step:
 * whether they can work here, whether they're on (null until asked), and
 * turning them on. `problem` once the browser said no ('blocked') or it
 * didn't work ('failed').
 */
export function useReminderStep(userId: string) {
  const support = reminderSupport();
  const [on, setOn] = useState<boolean | null>(support === 'ready' ? null : false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'blocked' | 'failed' | null>(null);
  useEffect(() => {
    if (support !== 'ready') return;
    let alive = true;
    void remindersOn().then((now) => {
      if (alive) setOn(now);
    });
    return () => {
      alive = false;
    };
  }, [support]);
  const turnOn = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const said = await turnRemindersOn(userId);
      setOn(said === 'on');
      if (said === 'blocked') setProblem('blocked');
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };
  return { support, on, busy, problem, turnOn };
}

/**
 * Today's one-time offer of reminders (the reminders A, 5 Dec), in the tour
 * offer's place and shape and never beside it: Turn on asks the browser, Not
 * now puts it away for good. Outlined, so Next up keeps Today's one amber
 * button. Only where reminders can work and they're off, and not while a
 * new house's setup has them as a step. In an iPhone's browser, where they
 * work only from the home screen, Show me how opens the steps instead, and
 * the offer stays to be answered: Turn on is there once Jonz opens from there.
 */
export function ReminderOffer({ userId, now, setup = false }: { userId: string; now: Date; setup?: boolean }) {
  const words = useWords();
  const tours = useTour();
  const { session } = useMembership();
  const reminders = useReminderStep(userId);
  // Answered either way, on any of your devices, it never comes back; until your account's settings are in, it waits.
  const settings = useSettings();
  const caughtUp = useSettingsCaughtUp();
  const answered = settings.reminderOfferAnswered === true || !caughtUp;
  const signedUp = session?.user.created_at ? new Date(session.user.created_at) : null;
  const touring = tours != null && (tours.running || offersTour(tours.saved, signedUp, now));
  const [showing, setShowing] = useState(false);
  const homeScreen = reminders.support === 'homeScreen';
  if (answered || setup || touring || !(homeScreen || reminders.support === 'ready') || reminders.on !== false) return null;
  const done = () => changeSettings({ reminderOfferAnswered: true });
  return (
    <Group testID="reminder-offer">
      <View style={styles.offer}>
        <RowTitle>{words('house.reminders.offerTitle')}</RowTitle>
        <Body>{homeScreen ? words('house.reminders.homeBody', { device: appleDevice() }) : words('house.reminders.offerBody')}</Body>
        <ButtonRow>
          {homeScreen ? (
            <Button label={words('house.reminders.homeHow')} variant="outline" onPress={() => setShowing(true)} testID="reminder-offer-how" />
          ) : (
            <Button
              label={words('house.reminders.offerYes')}
              variant="outline"
              busy={reminders.busy}
              busyLabel={words('common.busy.turningOn')}
              onPress={() => void reminders.turnOn().then(done)}
              testID="reminder-offer-yes"
            />
          )}
          <Button label={words('house.reminders.offerNo')} variant="ghost" onPress={done} testID="reminder-offer-no" />
        </ButtonRow>
      </View>
      {homeScreen ? <HomeScreenSheet visible={showing} onClose={() => setShowing(false)} /> : null}
    </Group>
  );
}

const styles = StyleSheet.create({
  offer: { padding: INSET, gap: SPACE.sm },
});
