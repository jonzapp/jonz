import { useState } from 'react';

import { appleDevice } from '@/api/push';
import { HomeScreenSheet } from '@/components/house/home-screen-steps';
import type { useReminderStep } from '@/components/house/reminder-offer';
import { Row } from '@/components/row';
import { TickBox } from '@/components/tick-box';
import { useWords } from '@/hooks/use-words';

// The rows Today's two cards of steps share: setting a house up (SetupCard)
// and someone new's first days (FirstJohnsCard).

/** A checklist step's tick box: ticked once it's done. A picture, not a control: the row is the way in. */
export function Step({ done }: { done: boolean }) {
  const words = useWords();
  return <TickBox state={done ? 'done' : 'open'} label={done ? words('today.nextUp.stateLabel.done') : words('today.nextUp.stateLabel.open')} />;
}

/** Turn on reminders, as a step: ticked once they're on; a tap asks the browser, or in an iPhone's opens the home screen's steps. */
export function ReminderStep({ reminders }: { reminders: ReturnType<typeof useReminderStep> }) {
  const words = useWords();
  const { support, on, busy, problem, turnOn } = reminders;
  const [showing, setShowing] = useState(false);
  const homeScreen = support === 'homeScreen';
  const meta = homeScreen
    ? words('house.reminders.homeBody', { device: appleDevice() })
    : support === 'unsupported'
      ? words('house.reminders.unsupported')
      : on
        ? words('house.reminders.turnedOn')
        : problem
          ? words(problem === 'blocked' ? 'house.reminders.blocked' : 'house.reminders.failed')
          : words('today.nextUp.remindersMeta');
  const can = homeScreen || (support === 'ready' && on === false && !busy);
  return (
    <>
      <Row
        leading={<Step done={on === true} />}
        title={words('today.nextUp.reminders')}
        meta={meta}
        metaLines={3}
        onPress={can ? () => (homeScreen ? setShowing(true) : void turnOn()) : undefined}
        chevron={can}
        testID="setup-reminders"
      />
      {homeScreen ? <HomeScreenSheet visible={showing} onClose={() => setShowing(false)} /> : null}
    </>
  );
}
