import { MinusIcon, PlusIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/icon-button';
import { useWords } from '@/hooks/use-words';
import { FONT, SPACE, TABULAR, useTheme } from '@/theme';

/**
 * − n + for a count, with its value spoken: how often a John comes round,
 * how many times an on-call John was done. Its buttons go no further than
 * `min` and `max`.
 */
export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const words = useWords();
  const { type } = useTheme();
  const step = (by: number) => onChange(Math.min(max, Math.max(min, value + by)));
  return (
    <View style={styles.stepper} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ now: value, min, max }}>
      <IconButton outline icon={MinusIcon} label={`${words('house.repeat.fewer')}: ${label}`} disabled={value <= min} onPress={() => step(-1)} />
      <Text style={[type.lead, styles.count]} testID="stepper-value">
        {value}
      </Text>
      <IconButton outline icon={PlusIcon} label={`${words('house.repeat.more')}: ${label}`} disabled={value >= max} onPress={() => step(1)} />
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, paddingVertical: SPACE.sm },
  count: { minWidth: 32, textAlign: 'center', ...TABULAR, fontFamily: FONT.extrabold },
});
