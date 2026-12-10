import { pointsLabel, SPLIT_PEOPLE_MIN, SPLIT_WEEKS, splitChores, type SplitList } from '@app/core';
import { UsersIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Lead } from '@/components/text';
import { useWords } from '@/hooks/use-words';
import { INSET, SECTION_GAP } from '@/theme';

/**
 * Who does what, under its own heading: a section each, their points over
 * the month beside their name, and a row a week with that week's chores
 * and points. Worked out by
 * core's splitChores as the list changes; with fewer than two people, or no
 * chores, it says what's missing instead.
 */
export function SplitResult({ list }: { list: SplitList }) {
  const words = useWords();
  if (list.people.length < SPLIT_PEOPLE_MIN || list.chores.length === 0) {
    const body = list.people.length < SPLIT_PEOPLE_MIN ? words('door.split.needPeople') : words('door.split.needChores');
    return <EmptyState icon={UsersIcon} title={words('door.split.nothingYet')} body={body} testID="split-empty" />;
  }
  return (
    <View style={styles.result} testID="split-result">
      <Lead header style={styles.heading}>
        {words('door.split.whoDoesWhat')}
      </Lead>
      {splitChores(list, words).map((share) => (
        <Section key={share.id} label={share.name} right={words('door.split.total', { points: share.total, weeks: SPLIT_WEEKS })} testID={`share-${share.id}`}>
          {share.weeks.map((week, i) => (
            <Row
              key={i}
              title={words('door.split.week', { n: i + 1 })}
              meta={week.johns.length ? week.johns.map((j) => j.name).join(', ') : words('door.split.weekFree')}
              metaLines={6}
              trailing={pointsLabel(week.points, words)}
            />
          ))}
        </Section>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  result: { gap: SECTION_GAP },
  heading: { paddingHorizontal: INSET },
});
