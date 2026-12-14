import { guideWords, type GuidePage, type HowFacts } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { Reply } from '@/components/reply/reply';
import type { HouseView } from '@/hooks/use-house';
import { INSET } from '@/theme';
import { useWords } from '@/hooks/use-words';

/** What a house's guide is told from: its rules, its kind and how much time away it makes up. */
export function houseFacts({ snapshot }: HouseView): HowFacts {
  return { rules: snapshot.rules, family: snapshot.house.kind === 'family', awayMakeup: snapshot.house.awayMakeup };
}

/**
 * A guide page in a house's own words and numbers (its Stake, its hours,
 * its prices), the same text Jonz reads, drawn as Jonz's replies are: on its
 * own page on a phone, beside the list of pages on a laptop.
 */
export function TopicWords({ page, facts }: { page: GuidePage; facts: HowFacts }) {
  const words = useWords();
  return (
    <View style={styles.words}>
      <Reply source={guideWords(page, facts, words)} testID="guide-words" />
    </View>
  );
}

const styles = StyleSheet.create({
  words: { paddingHorizontal: INSET },
});
