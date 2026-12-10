import { DOOR, signInPath, type SplitChore } from '@app/core';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { Body } from '@/components/text';
import { useMembership } from '@/hooks/use-membership';
import { useWords } from '@/hooks/use-words';
import { carrySplit, dropSplit, type CarriedFrom } from '@/split-carry';
import { INSET, SPACE } from '@/theme';

/** What each free tool says a house does with its chores. */
const START_BODY = { split: 'door.split.startBody', rules: 'door.rules.startBody' } as const;

/**
 * A free tool's way on (the chore split's, the house rules maker's): what a
 * house does with these chores, and "Start this house", the page's one amber
 * button. It leaves the chores on this device, saying which tool they came
 * from, and goes to naming the house, through sign-in for someone signed
 * out, as the front door's Start a house does; naming the house picks them
 * up. Someone already in a house is taken to their Johns instead.
 */
export function SplitStart({ chores, from }: { chores: readonly SplitChore[]; from: CarriedFrom }) {
  const words = useWords();
  const { session, house } = useMembership();

  function start() {
    if (chores.length > 0) carrySplit(chores, new Date(), from);
    else dropSplit();
    router.push(session ? DOOR.start : signInPath(DOOR.start));
  }

  return (
    <View style={styles.start} testID="split-start">
      <Body>{words(START_BODY[from])}</Body>
      <ButtonRow atEdge>
        {house ? (
          <Button href="/today" label={words('door.join.goToJohns')} testID="go-to-johns" />
        ) : (
          <Button label={words('door.split.start')} onPress={start} testID="start-split" />
        )}
      </ButtonRow>
    </View>
  );
}

const styles = StyleSheet.create({
  start: { paddingHorizontal: INSET, gap: SPACE.lg },
});
