import { firstJohnsLead, saidPrefs, type FirstJohns, type MyPrefs } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { Card, CardRows } from '@/components/card';
import { useReminderStep } from '@/components/house/reminder-offer';
import { Row } from '@/components/row';
import { Lead, Meta, SectionLabel } from '@/components/text';
import { ReminderStep, Step } from '@/components/today/setup-steps';
import { useTour } from '@/components/tour/tour-context';
import { useShownZone } from '@/hooks/use-shown-zone';
import { useWords } from '@/hooks/use-words';
import { HAIR, SPACE } from '@/theme';

/**
 * Someone new's Today before their first Johns, in Next up's place: the day
 * they come (or who deals them), then up to three quick things worth doing
 * until then, each with a box ticked once it's done: look round Jonz (Today's
 * tour), say what suits you (Preferences), and reminders, where this device
 * can have them. The tour's and the reminders' own offers wait while it
 * shows: they're steps here. The rows stay open once ticked, and the card
 * goes with the first deal.
 */
export function FirstJohnsCard({ state, userId, prefs }: { state: FirstJohns; userId: string; prefs: MyPrefs }) {
  const words = useWords();
  const zone = useShownZone();
  const tours = useTour();
  const reminders = useReminderStep(userId);
  const steps = {
    look: tours ? tours.saved.seen.includes('today') : null,
    prefs: saidPrefs(prefs),
    // Where this browser can't have them there's nothing to do: Settings says so, and the Johns come by email.
    reminders: reminders.support === 'ready' || reminders.support === 'homeScreen' ? reminders.on === true : null,
  };
  // Null is a step that isn't here, so neither done nor left to do.
  const left = Object.values(steps).filter((done) => done === false).length;
  return (
    <Card testID="next-up">
      <SectionLabel style={styles.label}>{words('today.nextUp.label')}</SectionLabel>
      <Lead style={styles.lead}>{firstJohnsLead(state, zone, words)}</Lead>
      <Meta>{words('today.first.left', { left })}</Meta>
      <View style={styles.steps}>
        <CardRows testID="first-steps">
          {tours && steps.look !== null ? (
            <Row
              leading={<Step done={steps.look} />}
              title={words('today.first.look')}
              meta={words('today.first.lookMeta')}
              onPress={() => tours.start('today')}
              chevron
              testID="first-look"
            />
          ) : null}
          <Row
            leading={<Step done={steps.prefs} />}
            title={words('today.first.prefs')}
            meta={words('today.first.prefsMeta')}
            href="/you/prefs"
            chevron
            testID="first-prefs"
          />
          {steps.reminders !== null ? <ReminderStep reminders={reminders} /> : null}
        </CardRows>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  // Overpass's caps sit high in their line.
  label: { paddingTop: HAIR },
  lead: { marginTop: SPACE.sm },
  steps: { marginTop: SPACE.sm },
});
