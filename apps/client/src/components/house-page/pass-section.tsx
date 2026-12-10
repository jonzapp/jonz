import { freeGroups, passUnlockLine, passWords, type PassGroup } from '@app/core';
import { CheckIcon, LockIcon, MinusIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Group } from '@/components/group';
import { Row, RowIcon } from '@/components/row';
import { Section } from '@/components/section';
import { Meta } from '@/components/text';
import type { HouseView } from '@/hooks/use-house';
import { useWords } from '@/hooks/use-words';
import { INSET, LABEL_GAP, TAP, useTheme } from '@/theme';

/**
 * Free and House Pass, on the Pass page (the Family Pass in a family): every
 * group of features once, in plain words, with a Free and a Pass column of
 * ticks, so what the Pass adds shows at a glance. Titles and lines wrap
 * whole, never cut, so a small phone reads every word beside the two tick
 * columns.
 */
export function PassSection({ view }: { view: HouseView }) {
  const words = useWords(view.snapshot.house.kind);
  const { colors, type } = useTheme();
  const sign = passWords(view.snapshot.house.kind, words);
  const free = words('house.pass.card.free');
  const pass = words('house.pass.card.passHead');
  const line = (group: PassGroup, inFree: boolean) => (
    <Row
      key={group.key}
      title={group.title}
      meta={<Meta>{group.meta}</Meta>}
      titleLines={2}
      accessibilityLabel={`${group.title}, ${group.meta} ${free}: ${inFree ? words('house.pass.card.yes') : words('house.pass.card.no')}. ${pass}: ${words('house.pass.card.yes')}.`}
      cells={
        <>
          <View style={styles.cell}>
            {inFree ? <CheckIcon size={20} color={colors.foreground} aria-hidden /> : <MinusIcon size={20} color={colors.mutedForeground} aria-hidden />}
          </View>
          <View style={styles.cell}>
            <CheckIcon size={20} color={colors.foreground} aria-hidden />
          </View>
        </>
      }
      testID={`pass-group-${group.key}`}
    />
  );
  return (
    <View testID="pass-section">
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[type.sectionLabel, styles.label, { color: colors.foreground }]}>
          {words('house.pass.card.label')}
        </Text>
        <Text aria-hidden style={[type.caps, styles.headCell, { color: colors.mutedForeground }]}>
          {free}
        </Text>
        <Text aria-hidden style={[type.caps, styles.headCell, { color: colors.mutedForeground }]}>
          {pass}
        </Text>
      </View>
      <Group>
        {freeGroups(words).map((group) => line(group, true))}
        {sign.extras.map((group) => line(group, false))}
      </Group>
    </View>
  );
}

/**
 * Where an extra was, for a house without the Pass: one row to the Pass
 * page, saying what it comes to each where the house would split it.
 */
export function PassLocked({ label, feature, view, testID }: { label: string; feature: string; view: HouseView; testID?: string }) {
  const words = useWords();
  const { house, rules, members } = view.snapshot;
  return (
    <Section label={label} testID={testID}>
      <Row
        leading={<RowIcon icon={LockIcon} />}
        title={words('house.pass.locked', { feature })}
        // A sentence, so two lines: on a phone the House Pass, its point, would be cut off one.
        titleLines={2}
        meta={passUnlockLine({ currency: rules.currency, kind: house.kind, people: members.length }, words)}
        metaLines={2}
        href="/house/pass"
        chevron
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: INSET, marginBottom: LABEL_GAP },
  label: { flex: 1 },
  cell: { width: TAP, alignItems: 'center', justifyContent: 'center' },
  headCell: { width: TAP, textAlign: 'center' },
});
