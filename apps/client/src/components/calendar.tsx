import { dayName, monthWeeks, type IsoDow } from '@app/core';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { DAY_HEIGHT, MonthHead } from '@/components/month-grid';
import { FONT, HAIR, RADIUS, useTheme } from '@/theme';
import { useWords } from '@/hooks/use-words';

/** A run of days being picked: neither end yet, the first, or both. */
export interface DateRange {
  from: string | null;
  to: string | null;
}

/**
 * A month calendar (shadcn's Calendar), the same shape as Who's away's:
 * weeks from the house's first day, opening on the month of the day picked
 * (this month when there's none), with the days either side from the
 * months around it, lighter. It picks a run of days, or one with `single`.
 * For a run the first tap is the first day (and the last, for a single
 * day), the next the last day; the two ends are filled in hi-vis amber
 * (what you picked) and the days between grey. Today is outlined. Nothing before `today` can be picked,
 * nor a month before this one shown. Time away picks a run in it, moving
 * out one day, and a DateField opens one.
 */
export function Calendar({
  today,
  weekStarts,
  value,
  onChange,
  single = false,
  testID = 'calendar',
}: {
  today: string;
  weekStarts: IsoDow;
  value: DateRange;
  onChange: (range: DateRange, picking: boolean) => void;
  single?: boolean;
  testID?: string;
}) {
  const words = useWords();
  const { colors, type } = useTheme();
  const [month, setMonth] = useState((value.from && value.from > today ? value.from : today).slice(0, 7));
  const [picking, setPicking] = useState(false);
  const weeks = monthWeeks(month, weekStarts);

  function tap(date: string) {
    if (single) {
      onChange({ from: date, to: date }, false);
    } else if (picking && value.from && date >= value.from) {
      setPicking(false);
      onChange({ from: value.from, to: date }, false);
    } else {
      setPicking(true);
      onChange({ from: date, to: date }, true);
    }
  }

  return (
    <View style={styles.calendar} testID={testID}>
      <MonthHead month={month} onMonth={setMonth} canBack={month > today.slice(0, 7)} canOn weekStarts={weekStarts} testID={testID} />
      {weeks.map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((date) => {
            const past = date < today;
            // Another month's days are lighter, as the days gone by are, and as Who's away's are.
            const faint = past || date.slice(0, 7) !== month;
            const end = date === value.from || date === value.to;
            const inside = value.from !== null && value.to !== null && date > value.from && date < value.to;
            const ink = end ? colors.onHivis : faint ? colors.mutedForeground : colors.foreground;
            // A picked day says so: the web hears aria-pressed, which React Native lacks.
            const picked = Platform.OS === 'web' ? ({ 'aria-pressed': end || inside } as object) : { 'aria-selected': end || inside };
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={dayName(date, words)}
                {...picked}
                aria-disabled={past}
                disabled={past}
                onPress={() => tap(date)}
                style={[
                  styles.day,
                  end && { backgroundColor: colors.hivis },
                  inside && { backgroundColor: colors.secondary },
                  date === today && !end && { borderColor: colors.foreground, borderWidth: 2 },
                ]}
              >
                {/* A faint day stays readable, muted and in a lighter weight, not faded. */}
                <Text style={[type.body, styles.date, faint && styles.pastDate, { color: ink }]}>{Number(date.slice(8))}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: HAIR },
  week: { flexDirection: 'row', gap: HAIR },
  day: { flex: 1, minHeight: DAY_HEIGHT, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS },
  date: { fontFamily: FONT.bold },
  pastDate: { fontFamily: FONT.regular },
});
