import { awayMovedLine, awayShade, backOn, dateRange, dayName, firstName, nameList, tripMeta, tripStarted, tripsOn, upcomingTrips, withAlpha, type AwayPeriod, type IsoDow } from '@app/core';
import { PlaneIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { cancelAway, setAway, type Booked } from '@/api/away';
import type { Housemate } from '@/api/board';
import { Alert } from '@/components/alert';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { Field } from '@/components/field';
import { Group, GroupItem } from '@/components/group';
import { HouseTimeNote, type HouseClock } from '@/components/house-time-note';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Calendar, type DateRange } from '@/components/calendar';
import { CalendarKey, DayWalk, MonthGrid } from '@/components/month-grid';
import { Sheet } from '@/components/sheet';
import { Body, Meta } from '@/components/text';
import { TextButton } from '@/components/text-button';
import { ButtonRow } from '@/components/button-row';
import { useMove } from '@/hooks/use-move';
import { useUndoOffer } from '@/hooks/use-undo-offer';
import { SPACE, type Theme, useTheme } from '@/theme';
import { useWords } from '@/hooks/use-words';

/**
 * Who's away, on a month calendar for a group: weeks from the house's first
 * day, each day as dark as how many are away (one, two, three or more), with
 * how many under its date and today outlined, then a key to the shades. It
 * opens on this month; the months before it are gone from what's read, so
 * it goes no further back. Tapping a day opens its sheet: who's away and
 * who's home. Each day is a button that says the same in words. Under it,
 * Book time away opens the booking sheet: one calendar on the page.
 */
export function AwayMonth({
  houseId,
  periods,
  people,
  me,
  today,
  weekStarts,
  clock,
}: {
  houseId: string;
  periods: AwayPeriod[];
  people: Housemate[];
  me: string;
  today: string;
  weekStarts: IsoDow;
  /** The house's zone and the time now: days are booked on the house's calendar. */
  clock: HouseClock;
}) {
  const words = useWords();
  const { colors } = useTheme();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<string | null>(null);
  const nobody = upcomingTrips(periods, today).length === 0;

  function open(date: string) {
    setDay(date);
    setMonth(date.slice(0, 7));
  }

  return (
    <>
      <GroupItem testID="away-month">
        <MonthGrid
          month={month}
          onMonth={setMonth}
          first={today.slice(0, 7)}
          today={today}
          weekStarts={weekStarts}
          pastFaint
          dayOf={(date) => {
            const away = tripsOn(periods, date).length;
            return {
              label: words('house.away.dayLabel', { day: dayName(date, words), away }),
              shade: away > 0 ? shadeOf(colors, away) : undefined,
              solid: away >= 3,
              under: away > 0 ? away : undefined,
            };
          }}
          onDay={open}
          testID="away"
        />
        {/* The key is the card's last words before Book: what the shades mean, then the shades on one line. */}
        <CalendarKey
          intro={nobody ? words('house.away.nobody') : words('house.away.keyIntro')}
          swatches={[1, 2, 3].map((n) => ({ colour: shadeOf(colors, n), label: awayShade(n, words) }))}
          testID="away-key"
        />
        <BookAway houseId={houseId} today={today} weekStarts={weekStarts} periods={periods} people={people} me={me} clock={clock} />
      </GroupItem>
      <DaySheet day={day} periods={periods} people={people} me={me} onDay={open} onClose={() => setDay(null)} />
    </>
  );
}

/** A day's shade: none with nobody away, ink faintly for one, more for two, solid ink for three or more. */
function shadeOf(colors: Theme['colors'], away: number): string {
  if (away <= 0) return 'transparent';
  if (away >= 3) return colors.foreground;
  return withAlpha(colors.foreground, away === 1 ? 0.12 : 0.3);
}

/**
 * One day of the month calendar: who's away (back when, and where), then
 * who's home, and the day before and after it, so you can walk through a
 * trip without closing the sheet.
 */
function DaySheet({
  day,
  periods,
  people,
  me,
  onDay,
  onClose,
}: {
  day: string | null;
  periods: AwayPeriod[];
  people: Housemate[];
  me: string;
  onDay: (date: string) => void;
  onClose: () => void;
}) {
  const words = useWords();
  const trips = day ? tripsOn(periods, day) : [];
  const home = people.filter((p) => !trips.some((t) => t.userId === p.userId));
  const name = (p: Housemate) => (p.userId === me ? words('house.setup.you') : firstName(p.name));
  const person = (id: string) => people.find((p) => p.userId === id);
  return (
    <Sheet
      visible={day !== null}
      title={day ? dayName(day, words) : undefined}
      description={words('house.away.dayCount', { away: trips.length, home: home.length })}
      flush
      onClose={onClose}
      testID="away-day-sheet"
    >
      <Section label={words('house.away.awayLabel')}>
        <Group>
          {trips.length === 0 ? (
            <GroupItem>
              <Body>{words('house.away.everyoneHome')}</Body>
            </GroupItem>
          ) : (
            trips.map((t) => {
              const who = person(t.userId);
              const back = backOn(t);
              return (
                <Row
                  key={t.id}
                  leading={<Avatar name={who?.name ?? words('common.shell.formerHousemate')} userId={t.userId} me={t.userId === me} />}
                  title={who ? name(who) : words('common.shell.formerHousemate')}
                  meta={[words('house.away.backOn', { day: dateRange(back, back, words) }), t.note || null].filter(Boolean).join(', ')}
                  testID="day-away"
                />
              );
            })
          )}
        </Group>
      </Section>
      <Section label={words('house.away.homeLabel')}>
        <Group>
          <GroupItem testID="day-home">
            {home.length === 0 ? (
              <Body>{words('house.away.nobodyHome')}</Body>
            ) : (
              <View style={styles.home}>
                {home.map((p) => (
                  <View key={p.userId} style={styles.homeItem}>
                    <Avatar name={p.name} userId={p.userId} me={p.userId === me} size={24} />
                    <Body>{name(p)}</Body>
                  </View>
                ))}
              </View>
            )}
          </GroupItem>
        </Group>
      </Section>
      {day ? (
        <DayWalk day={day} onDay={onDay} />
      ) : null}
    </Sheet>
  );
}

/**
 * Everyone's time away still to come, soonest first, as rows for a group:
 * who, when and where, and whether they're away now. Your own have Cancel
 * (or I'm back, once you've gone) at the end of the row. With nobody away
 * ahead, one line says so.
 */
export function HouseTrips({
  houseId,
  periods,
  people,
  me,
  today,
}: {
  houseId: string;
  periods: AwayPeriod[];
  people: Housemate[];
  me: string;
  today: string;
}) {
  const words = useWords();
  const trips = upcomingTrips(periods, today);
  if (trips.length === 0) return <Row title={words('house.away.nobodyAhead')} testID="no-trips" />;
  return (
    <>
      {trips.map((p) => (
        <TripRow key={p.id} houseId={houseId} period={p} today={today} me={me} people={people} />
      ))}
    </>
  );
}

function TripRow({ houseId, period, today, me, people }: { houseId: string; period: AwayPeriod; today: string; me: string; people: Housemate[] }) {
  const words = useWords();
  const move = useMove(houseId);
  const mine = period.userId === me;
  const range = dateRange(period.startsOn, period.endsOn, words);
  const label = tripStarted(period, today) ? words('house.away.back') : words('house.away.cancel');
  const name = people.find((p) => p.userId === period.userId)?.name ?? words('common.shell.formerHousemate');
  return (
    <>
      <Row
        leading={<Avatar name={name} userId={period.userId} me={mine} />}
        title={mine ? words('house.away.you') : name}
        meta={[range, tripMeta(period, today, words)].filter(Boolean).join(', ')}
        trailing={
          mine ? (
            <TextButton
              label={label}
              align="end"
              accessibilityLabel={`${label}, ${range}`}
              disabled={move.pending}
              onPress={() => void move.run(() => cancelAway(period.id))}
            />
          ) : undefined
        }
        testID={mine ? 'my-trip' : 'house-trip'}
      />
      {move.problem ? (
        <GroupItem>
          <Alert message={move.problem} />
        </GroupItem>
      ) : null}
    </>
  );
}

/**
 * Booking, under Who's away: what the last booking moved, then Book time
 * away, the page's one amber button, which opens the booking sheet. Booking
 * closes it.
 */
function BookAway({
  houseId,
  today,
  weekStarts,
  periods,
  people,
  me,
  clock,
}: {
  houseId: string;
  today: string;
  weekStarts: IsoDow;
  periods: AwayPeriod[];
  people: Housemate[];
  me: string;
  clock: HouseClock;
}) {
  const words = useWords();
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState<Booked | null>(null);
  return (
    <>
      {moved && moved.before + moved.handed + moved.skipped > 0 ? (
        <View accessibilityLiveRegion="polite" testID="away-moved">
          <Meta>{awayMovedLine(moved.before, moved.handed, moved.skipped, words)}</Meta>
        </View>
      ) : null}
      <ButtonRow>
        <Button
          icon={PlaneIcon}
          label={words('house.away.book')}
          onPress={() => {
            setMoved(null);
            setOpen(true);
          }}
          testID="open-book-away"
        />
      </ButtonRow>
      <Sheet
        visible={open}
        title={words('house.away.book')}
        description={words('house.away.howItWorks')}
        onClose={() => setOpen(false)}
        testID="away-form"
      >
        <AwayForm
          houseId={houseId}
          today={today}
          weekStarts={weekStarts}
          periods={periods}
          people={people}
          me={me}
          clock={clock}
          onBooked={(count) => {
            setMoved(count);
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}

/**
 * The booking sheet's form: the days from a month calendar that opens on
 * this month, who else is away on them, where, and Book.
 */
function AwayForm({
  houseId,
  today,
  weekStarts,
  periods,
  people,
  me,
  clock,
  onBooked,
}: {
  houseId: string;
  today: string;
  weekStarts: IsoDow;
  periods: AwayPeriod[];
  people: Housemate[];
  me: string;
  clock: HouseClock;
  onBooked: (moved: Booked) => void;
}) {
  const words = useWords();
  const move = useMove(houseId);
  const offer = useUndoOffer(houseId);
  const [range, setRange] = useState<DateRange>({ from: null, to: null });
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState('');

  async function book() {
    if (!range.from || !range.to) return;
    let count: Booked = { before: 0, handed: 0, skipped: 0 };
    const ok = await move.run(async () => {
      count = await setAway({ from: range.from!, to: range.to!, note });
    });
    if (!ok) return;
    offer(words('wall.history.away'), 'away');
    onBooked(count);
  }

  const status = picking ? words('house.away.pickTo') : range.from && range.to ? words('house.away.picked', { range: dateRange(range.from, range.to, words) }) : words('house.away.pickFrom');
  const others = !picking && range.from && range.to ? awayAlongside({ periods, people, me }, range.from, range.to) : [];

  return (
    <>
      <Calendar
        today={today}
        weekStarts={weekStarts}
        value={range}
        testID="date-range"
        onChange={(next, stillPicking) => {
          setRange(next);
          setPicking(stillPicking);
        }}
      />
      <View accessibilityLiveRegion="polite" testID="away-picked">
        <Body>{status}</Body>
        {others.length > 0 ? <Meta>{words('house.away.alsoAway', { count: others.length, names: nameList(words, others) })}</Meta> : null}
        <HouseTimeNote house={clock.zone} now={clock.now} />
      </View>
      <Field
        label={words('house.away.note')}
        placeholder={words('house.away.notePlaceholder')}
        value={note}
        onChangeText={setNote}
        maxLength={60}
        testID="away-note"
      />
      {move.problem ? <Alert message={move.problem} /> : null}
      <ButtonRow>
        <Button
          icon={PlaneIcon}
          label={words('house.setup.book')}
          busyLabel={words('house.away.booking')}
          busy={move.pending}
          disabled={!range.from || !range.to}
          onPress={() => void book()}
          testID="book-away"
        />
      </ButtonRow>
    </>
  );
}

/** The first names of the others away on any of the days from `from` to `to`, in the house's order. */
function awayAlongside({ periods, people, me }: { periods: AwayPeriod[]; people: Housemate[]; me: string }, from: string, to: string): string[] {
  const away = new Set(periods.filter((p) => p.userId !== me && p.startsOn <= to && p.endsOn >= from).map((p) => p.userId));
  return people.filter((p) => away.has(p.userId)).map((p) => firstName(p.name));
}

const styles = StyleSheet.create({
  home: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.md },
  homeItem: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
});
