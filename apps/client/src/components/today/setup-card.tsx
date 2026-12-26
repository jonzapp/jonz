import { setupChecklist } from '@app/core';
import { SparklesIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { appleDevice } from '@/api/push';
import { Card, CardRows } from '@/components/card';
import { DealButton } from '@/components/house/deal-button';
import { InviteSheet } from '@/components/house-page/invite-sheet';
import { HomeScreenSheet } from '@/components/house/home-screen-steps';
import { useReminderStep } from '@/components/house/reminder-offer';
import { Row, RowIcon } from '@/components/row';
import { Progress } from '@/components/progress';
import { Lead, SectionLabel } from '@/components/text';
import { TickBox } from '@/components/tick-box';
import { useAskJonz } from '@/hooks/use-ask-jonz';
import { useWords } from '@/hooks/use-words';
import { HAIR, SPACE } from '@/theme';

/** The steps to start a house: the Johns, the housemates, then the first deal; and reminders, where they can work. */
const SETUP_STEPS = 3;

/** A checklist step's tick box: ticked once it's done. A picture, not a control: the row is the way in. */
function Step({ done }: { done: boolean }) {
  const words = useWords();
  return <TickBox state={done ? 'done' : 'open'} label={done ? words('today.nextUp.stateLabel.done') : words('today.nextUp.stateLabel.open')} />;
}

/**
 * An admin's Today before anything is dealt, in Next up's place: the steps
 * to start the house, with a bar of how many are done. While the list is empty, Describe your house (Claude
 * drafts the Johns from a sentence or two). Add the Johns (the John list), invite the housemates
 * (House's invite sheet), then "Deal week 1", across the card, which becomes
 * the screen's amber button once the first two have something. It's there
 * before then too, in outline: the server says what's missing (no Johns
 * yet), and a house of one may deal alone. Where reminders can work on
 * this device, turning them on is a step too (the reminders A, 5 Dec): it
 * asks the browser there and then, and says why when it can't.
 */
export function SetupCard({
  houseId,
  houseName,
  joinCode,
  johns,
  memberCount,
  userId,
}: {
  houseId: string;
  userId: string;
  houseName: string;
  joinCode: string;
  /** The John list; null while it's being read. */
  johns: readonly unknown[] | null;
  memberCount: number;
}) {
  const [inviting, setInviting] = useState(false);
  const words = useWords();
  // Describe your house: the chat's page on a phone, the panel beside Today from WIDE.
  const ask = useAskJonz();
  const steps = setupChecklist(johns, memberCount);
  const reminders = useReminderStep(userId);
  const remind = reminders.support !== 'none';
  // Deal week 1 is the last: this card goes once it's done.
  const all = SETUP_STEPS + Number(remind);
  const done = Number(steps.johns) + Number(steps.housemates) + Number(remind && reminders.on === true);
  return (
    <>
      <Card testID="next-up">
        <SectionLabel style={styles.label}>{words('today.nextUp.label')}</SectionLabel>
        <Lead style={styles.lead}>{words('today.nextUp.setUp', { house: houseName })}</Lead>
        <View style={styles.progress}>
          <Progress value={done} max={all} amount={words('today.nextUp.stepsDone', { done, all })} spoken={words('today.nextUp.setUp', { house: houseName })} testID="setup-progress" />
        </View>
        <CardRows testID="setup-steps">
          {steps.johnCount === 0 ? (
            <Row
              leading={<RowIcon icon={SparklesIcon} />}
              title={words('today.nextUp.describe')}
              meta={words('today.nextUp.describeMeta')}
              {...ask}
              chevron
              testID="setup-describe"
            />
          ) : null}
          <Row
            leading={<Step done={steps.johns} />}
            title={words('today.nextUp.addJohns')}
            meta={steps.johnCount === null ? undefined : words('today.nextUp.onTheList', { count: steps.johnCount })}
            href="/house/johns"
            chevron
            testID="setup-johns"
          />
          <Row
            leading={<Step done={steps.housemates} />}
            title={words('today.nextUp.invite')}
            meta={words('today.nextUp.soFar', { count: memberCount })}
            onPress={() => setInviting(true)}
            chevron
            testID="setup-invite"
          />
          {remind ? <ReminderStep reminders={reminders} /> : null}
        </CardRows>
        <View style={styles.deal}>
          <DealButton houseId={houseId} label={words('today.nextUp.dealWeek1')} variant={steps.ready ? 'primary' : 'outline'} fill />
        </View>
      </Card>
      <InviteSheet visible={inviting} onClose={() => setInviting(false)} code={joinCode} houseName={houseName} />
    </>
  );
}

/** Turn on reminders, as a setup step: ticked once they're on; a tap asks the browser, or in an iPhone's opens the home screen's steps. */
function ReminderStep({ reminders }: { reminders: ReturnType<typeof useReminderStep> }) {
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

const styles = StyleSheet.create({
  // Overpass's caps sit high in their line.
  label: { paddingTop: HAIR },
  lead: { marginTop: SPACE.sm },
  progress: { marginTop: SPACE.md },
  deal: { marginTop: SPACE.lg },
});
