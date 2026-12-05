import { addDaysTo, monthLabel, monthWeeks, shiftMonth, weekdayName, type IsoDow } from '@app/core';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { IconButton } from '@/components/icon-button';
import { Meta } from '@/components/text';
import { useWords } from '@/hooks/use-words';
import { FONT, HAIR, MARK_RADIUS, RADIUS, SPACE, useTheme } from '@/theme';

/** A calendar day's height, the same on every month calendar, so they are one shape. */
export const DAY_HEIGHT = 52;

/** Holds a line's height where there's nothing to say; not words. */
const BLANK = ' ';

/** What one day of a MonthGrid shows: its spoken label, its shade, and the line under its date. */
export interface GridDay {
  label: string;
  /** The day's background; none leaves it plain. */
  shade?: string;
  /** Solid days take a card-coloured date, and a card-coloured line inside today's outline. */
  solid?: boolean;
  /** Under the date: a count, marks, or nothing. */
  under?: ReactNode;
}

/**
 * The month calendar the house's pages share (Who's away, Money by month):
 * the month between two arrows, the days of the week from the house's first
 * day, then the weeks, each day DAY_HEIGHT tall with its date over a line of
 * its own (`dayOf` says what), the days of the months either side and the
 * days gone by lighter, and today outlined. Every day is a button that
 * opens it (`onDay`), saying what's on it in words.
 */
export function MonthGrid({
  month,
  onMonth,
  first,
  last,
  today,
  weekStarts,
  pastFaint = false,
  dayOf,
  onDay,
  testID,
}: {
  month: string;
  onMonth: (month: string) => void;
  /** The earliest and latest months it pages to; none is no limit. */
  first?: string;
  last?: string;
  today: string;
  weekStarts: IsoDow;
  /** Days before today lighter too, as on a calendar of what's to come. */
  pastFaint?: boolean;
  dayOf: (date: string) => GridDay;
  onDay: (date: string) => void;
  testID: string;
}) {
  const { colors, type } = useTheme();
  const weeks = monthWeeks(month, weekStarts);
  return (
    <View style={styles.calendar}>
      <MonthHead month={month} onMonth={onMonth} canBack={first === undefined || month > first} canOn={last === undefined || month < last} weekStarts={weekStarts} testID={testID} />
      {weeks.map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((date) => {
            const day = dayOf(date);
            const faint = date.slice(0, 7) !== month || (pastFaint && date < today);
            const ink = day.solid ? colors.card : faint && !day.shade ? colors.mutedForeground : colors.foreground;
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={day.label}
                onPress={() => onDay(date)}
                style={[styles.day, { backgroundColor: day.shade ?? 'transparent' }]}
                testID={`${testID}-day`}
              >
                {date === today ? (
                  <View pointerEvents="none" style={[styles.today, { borderColor: colors.foreground }]} testID={`${testID}-today`}>
                    {day.solid ? <View style={[styles.todayInner, { borderColor: colors.card }]} /> : null}
                  </View>
                ) : null}
                <View style={styles.date}>
                  <Text style={[type.body, styles.number, faint && styles.faint, date === today && styles.todayNumber, { color: ink }]}>
                    {Number(date.slice(8))}
                  </Text>
                </View>
                {typeof day.under === 'string' || typeof day.under === 'number' || day.under == null ? (
                  <Text style={[type.initials, { color: ink }]}>{day.under ?? BLANK}</Text>
                ) : (
                  <View style={styles.under}>{day.under}</View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/**
 * A month calendar's top: the month between its two arrows, then the days
 * of the week from the house's first day. Every month calendar starts so.
 */
export function MonthHead({
  month,
  onMonth,
  canBack,
  canOn,
  weekStarts,
  testID,
}: {
  month: string;
  onMonth: (month: string) => void;
  canBack: boolean;
  canOn: boolean;
  weekStarts: IsoDow;
  testID: string;
}) {
  const words = useWords();
  const { type } = useTheme();
  const days = Array.from({ length: 7 }, (_, i) => (((weekStarts - 1 + i) % 7) + 1) as IsoDow);
  return (
    <>
      <View style={styles.head}>
        <IconButton icon={ChevronLeftIcon} label={words('house.away.earlierMonth')} disabled={!canBack} onPress={() => onMonth(shiftMonth(month, -1))} />
        <Text style={[type.rowTitle, styles.month]} accessibilityLiveRegion="polite" testID={`${testID}-shown`}>
          {monthLabel(month, words)}
        </Text>
        <IconButton icon={ChevronRightIcon} label={words('house.away.laterMonth')} disabled={!canOn} onPress={() => onMonth(shiftMonth(month, 1))} />
      </View>
      <View style={styles.week} aria-hidden>
        {days.map((d) => (
          <Text key={d} style={[type.caps, styles.dow]}>
            {weekdayName(d, words, 'narrow')}
          </Text>
        ))}
      </View>
    </>
  );
}

/** A day sheet's foot: the day before and the day after, to walk through the days without closing it. */
export function DayWalk({ day, onDay }: { day: string; onDay: (date: string) => void }) {
  const words = useWords();
  return (
    <ButtonRow>
      <Button variant="ghost" icon={ChevronLeftIcon} label={words('house.away.dayBefore')} onPress={() => onDay(addDaysTo(day, -1))} />
      <Button variant="ghost" icon={ChevronRightIcon} label={words('house.away.dayAfter')} iconAfter onPress={() => onDay(addDaysTo(day, 1))} />
    </ButtonRow>
  );
}

/**
 * A calendar's key, as its card's last lines: a sentence saying what the
 * days show, then each swatch and its name on one line.
 */
export function CalendarKey({ intro, swatches, testID }: { intro: string; swatches: { colour: string; label: string }[]; testID: string }) {
  return (
    <View style={styles.keyBlock} testID={testID}>
      <Meta>{intro}</Meta>
      <View style={styles.key} aria-hidden>
        {swatches.map((s) => (
          <View key={s.label} style={styles.keyItem}>
            <View style={[styles.swatch, { backgroundColor: s.colour }]} />
            <Meta>{s.label}</Meta>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: HAIR },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { flexShrink: 1, textAlign: 'center' },
  week: { flexDirection: 'row', gap: HAIR },
  dow: { flex: 1, textAlign: 'center', paddingVertical: SPACE.xs },
  day: { flex: 1, minHeight: DAY_HEIGHT, alignItems: 'center', paddingTop: SPACE.xs, borderRadius: RADIUS },
  date: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  number: { fontFamily: FONT.bold, lineHeight: 20 },
  faint: { fontFamily: FONT.regular },
  // Today is outlined, not filled, because a solid day already means something. On a solid day a
  // card-coloured line inside the outline keeps it showing.
  today: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: RADIUS, borderWidth: 2 },
  todayInner: { flex: 1, borderRadius: RADIUS - 2, borderWidth: 2 },
  todayNumber: { fontFamily: FONT.extrabold },
  under: { minHeight: 16, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: HAIR },
  keyBlock: { gap: SPACE.sm },
  key: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.lg },
  keyItem: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs + 2 },
  swatch: { width: 14, height: 14, borderRadius: MARK_RADIUS * 2 },
});
