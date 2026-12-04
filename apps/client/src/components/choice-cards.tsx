import { CircleDotIcon, CircleIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Meta, RowTitle } from '@/components/text';
import { ICON_ONLY, RADIUS, ROW_GAP, SPACE, TAP, useTheme } from '@/theme';

/** One card to pick: what it's called, a line on what it means, and its test id. */
export interface ChoiceCard<T> {
  value: T;
  title: string;
  body: string;
  testID?: string;
}

/**
 * A choice between a few things that each need a line of explaining (who
 * lives here, whether the house plays for money): a card each, a radio with
 * its line under its name, the chosen one edged in ink like a focused field.
 * A radio group to a screen reader, named by `label`.
 */
export function ChoiceCards<T extends string | boolean>({
  options,
  value,
  onChange,
  label,
  testID,
}: {
  options: readonly ChoiceCard<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.stack} testID={testID}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="radio"
            accessibilityLabel={`${option.title}, ${option.body}`}
            aria-checked={chosen}
            onPress={() => onChange(option.value)}
            testID={option.testID}
            style={[
              styles.card,
              { borderColor: chosen ? colors.foreground : colors.input, borderWidth: chosen ? 2 : 1, padding: chosen ? SPACE.lg - 1 : SPACE.lg },
            ]}
          >
            {chosen ? (
              <CircleDotIcon size={ICON_ONLY} color={colors.foreground} aria-hidden />
            ) : (
              <CircleIcon size={ICON_ONLY} color={colors.mutedForeground} aria-hidden />
            )}
            <View style={styles.words}>
              <RowTitle>{option.title}</RowTitle>
              <Meta>{option.body}</Meta>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACE.md },
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: ROW_GAP, borderRadius: RADIUS, minHeight: TAP },
  words: { flex: 1, minWidth: 0, gap: SPACE.xs },
});
