import { dayName, lateMissedLine, monthLabel, type IsoDow, type MoneyMark, type MoneyMonth } from '@app/core';
import { ClockIcon, XIcon } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Group, GroupItem } from '@/components/group';
import { Money } from '@/components/house-page/money';
import { CalendarKey, DayWalk, MonthGrid } from '@/components/month-grid';
import { Pair } from '@/components/page-columns';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Sheet } from '@/components/sheet';
import { Body } from '@/components/text';
import { useWords } from '@/hooks/use-words';
import { MARK_RADIUS, type Theme, useTheme } from '@/theme';

/** How many marks a day shows before it says "+2". */
const MARKS_SHOWN = 3;

/** A late John in hi-vis, a missed one in hazard, as Week's marks are. */
function markColour(colors: Theme['colors'], kind: MoneyMark['kind']): string {
  return kind === 'late' ? colors.hivis : colors.hazard;
}

/**
 * Money by month as the house's month calendar, the one Who's away draws
 * (MonthGrid): it opens on this month and pages back to the first month
 * with money in it. Each day has a mark under its date for every John done
 * late (hi-vis) or missed (hazard) that day, its key is the card's last
 * lines, and tapping a day opens its sheet, as Who's away's does: whose
 * they were and what each cost, with the day before and after. Beside it
 * on a laptop (under it on a phone), the month in words: who lost what,
 * the shares on one line, payments, and `footOf`'s rows (an admin's Let
 * everyone off).
 */
export function MoneyCalendar({
  months,
  weekStarts,
  today,
  me,
  footOf,
}: {
  /** Newest first, as moneyMonths gives them. */
  months: readonly MoneyMonth[];
  weekStarts: IsoDow;
  today: string;
  /** Who's looking: their picture is filled, as on Time away. */
  me: string;
  footOf?: (month: string) => ReactNode;
}) {
  const words = useWords();
  const { colors } = useTheme();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<string | null>(null);
  const first = months.length > 0 ? months[months.length - 1].month : month;
  const shown = months.find((m) => m.month === month);
  // Every month's days in one map: a forfeit is marked on the day it happened, even where the
  // ledger books it to the month before (a John due on the 31st, settled on the 1st).
  const days = useMemo(() => {
    const all: Record<string, MoneyMark[]> = {};
    for (const m of months) for (const [date, marks] of Object.entries(m.days)) all[date] = [...(all[date] ?? []), ...marks];
    return all;
  }, [months]);
  const marksOn = (date: string) => days[date] ?? [];
  const lost = (shown?.people.length ?? 0) > 0;

  function open(date: string) {
    setDay(date);
    setMonth(date.slice(0, 7));
  }

  const calendar = (
    <Section label={words('house.stake.calendar')} testID="money-calendar">
      <GroupItem>
        <MonthGrid
          month={month}
          onMonth={setMonth}
          first={first < month ? first : month}
          last={today.slice(0, 7)}
          today={today}
          weekStarts={weekStarts}
          dayOf={(date) => {
            const marks = marksOn(date);
            return {
              label: words('house.stake.dayLabel', { day: dayName(date, words), count: marks.length }),
              under: marks.length > 0 ? <Marks marks={marks} /> : undefined,
            };
          }}
          onDay={open}
          testID="money"
        />
        <CalendarKey
          // The key says what a dot is, as every calendar key does; a clean month is the panel's to say, once (5 Dec).
          intro={words('house.stake.keyIntro')}
          swatches={(['late', 'missed'] as const).map((kind) => ({ colour: markColour(colors, kind), label: words(`house.stake.${kind}`) }))}
          testID="money-key"
        />
      </GroupItem>
    </Section>
  );

  const foot = footOf?.(month);
  const inWords = (
    <Section label={words('house.stake.inMonth', { month: monthLabel(month, words) })} testID="money-people">
      {shown?.people.map((p) => (
        <Row
          key={p.userId}
          leading={<Avatar name={p.fullName} userId={p.userId} me={p.userId === me} />}
          title={p.name}
          meta={lateMissedLine(p.late, p.missed, words)}
          trailing={p.lost ? <Money value={p.lost} losing /> : undefined}
          testID="money-person"
        />
      ))}
      {shown?.others.map((line) => (
        <Row
          key={line.id}
          title={line.title}
          titleLines={2}
          meta={line.meta}
          trailing={line.amount != null ? <Money value={line.amount} losing={line.losing} marked /> : undefined}
          testID="ledger-entry"
        />
      ))}
      {lost ? null : <Row title={words('house.stake.cleanMonth')} titleLines={2} testID="money-clean" />}
      {foot}
    </Section>
  );

  return (
    <>
      <Pair testID="money-pair" start={calendar} end={inWords} />
      <MoneyDaySheet day={day} marks={day ? marksOn(day) : []} onDay={open} onClose={() => setDay(null)} />
    </>
  );
}

/** A day's marks under its date: a dot for each, up to three, then "+2". */
function Marks({ marks }: { marks: readonly MoneyMark[] }) {
  const words = useWords();
  const { colors, type } = useTheme();
  return (
    <>
      {marks.slice(0, MARKS_SHOWN).map((m) => (
        <View key={m.line.id} style={[styles.mark, { backgroundColor: markColour(colors, m.kind) }]} />
      ))}
      {marks.length > MARKS_SHOWN ? <Text style={[type.initials, { color: colors.foreground }]}>{words('house.stake.moreMarks', { n: marks.length - MARKS_SHOWN })}</Text> : null}
    </>
  );
}

/**
 * One day of the money calendar, as Who's away's day sheet is: its late and
 * missed Johns (whose, and what each cost), then the day before and after,
 * so you can walk through a week without closing it.
 */
function MoneyDaySheet({
  day,
  marks,
  onDay,
  onClose,
}: {
  day: string | null;
  marks: readonly MoneyMark[];
  onDay: (date: string) => void;
  onClose: () => void;
}) {
  const words = useWords();
  const { colors } = useTheme();
  return (
    <Sheet
      visible={day !== null}
      title={day ? dayName(day, words) : undefined}
      description={words('house.stake.dayCount', { count: marks.length })}
      flush
      onClose={onClose}
      testID="money-day-sheet"
    >
      <Section label={words('house.stake.calendar')}>
        <Group>
          {marks.length === 0 ? (
            <GroupItem>
              <Body>{words('house.stake.cleanDay')}</Body>
            </GroupItem>
          ) : (
            marks.map((m) => {
              const Icon = m.kind === 'late' ? ClockIcon : XIcon;
              return (
                <Row
                  key={m.line.id}
                  leading={<Icon size={24} color={m.kind === 'late' ? colors.foreground : colors.hazard} aria-hidden />}
                  title={m.line.title}
                  titleLines={2}
                  meta={m.meta}
                  trailing={m.line.amount ? <Money value={m.line.amount} losing /> : undefined}
                  testID="money-day-entry"
                />
              );
            })
          )}
        </Group>
      </Section>
      {day ? (
        <DayWalk day={day} onDay={onDay} />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  mark: { width: 8, height: 8, borderRadius: MARK_RADIUS * 2 },
});
