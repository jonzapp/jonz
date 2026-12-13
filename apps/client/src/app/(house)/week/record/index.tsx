import { keyMarks, periodChoices, pictureReady, readSpan, recordMonth, trackRecord, type RecordInput, type RecordSpan } from '@app/core';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Pair, useSideBySide } from '@/components/page-columns';
import { PageTitle } from '@/components/page-title';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { TitleBar } from '@/components/title-bar';
import { TourSpot } from '@/components/tour/tour-spot';
import { MonthMoneySection, useMonthMoney } from '@/components/week/month-money';
import { MonthPictureButton } from '@/components/week/month-picture';
import { picturesHere } from '@/components/week/share-picture';
import { keyAbout, personRecord, PersonSections, RecordSpanPicker } from '@/components/week/person-record';
import { RecordJohns } from '@/components/week/record-johns';
import { recordInput, RecordPeriodSelect, recordThen } from '@/components/week/record-period';
import { changedOther, RecordGrid, RecordKey } from '@/components/week/track-record';
import { useHouse, type HouseView } from '@/hooks/use-house';
import { useMembership } from '@/hooks/use-membership';
import { usePull } from '@/hooks/use-refresh';
import { useRecord } from '@/hooks/use-record';
import { INSET, SECTION_GAP, SPACE } from '@/theme';
import { Waiting } from '@/components/waiting';
import { RecordOutline } from '@/components/page-outlines';
import { useWords } from '@/hooks/use-words';

/**
 * The track record, pushed from Week, House's History and Today's Your
 * weeks, as one view (Glyn, 7 Dec 2026): Week or Month, which one beside
 * the grid's heading (`?at=`, back to the house's first week; the one
 * going on now without it), and that one switch goes through everything
 * under it. The grid, a row a person, best on time first, with a bar per
 * week (on Week, per John) coloured by the worst thing in it and the key
 * as its last line; a closed month's money; then the span's Johns, a week
 * at a time, each opening its sheet. A name in the grid picks that person
 * (`?who=`; an old link's `?open=` too): their row is marked, where their
 * points come from shows under the grid (beside it on a laptop, where it
 * shows yours until you pick), and the Johns are only theirs.
 */
export default function RecordScreen() {
  const { session, house } = useMembership();
  const { span, at, who, open } = useLocalSearchParams<{ span?: string; at?: string; who?: string; open?: string }>();
  // The layout's guard only shows the house's screens with a house and a session.
  return <RecordFor houseId={house!.id} userId={session!.user.id} shown={{ span: readSpan(span), at: at ?? null, who: who || open || null }} />;
}

/** What the page's address asks for. */
interface Shown {
  span: RecordSpan;
  at: string | null;
  who: string | null;
}

function RecordFor({ houseId, userId, shown }: { houseId: string; userId: string; shown: Shown }) {
  const words = useWords();
  const { query, view } = useHouse(houseId, userId);
  const rows = useRecord(houseId);
  const { refreshing, pull } = usePull(houseId, () => Promise.all([query.refetch(), rows.refetch()]));
  const input = view && rows.data ? recordInput(rows.data, view) : null;

  return (
    <Screen
      bar={<TitleBar title={words('week.record.title')} back="/week" backLabel={words('common.section.week')} />}
      refreshing={refreshing}
      onRefresh={pull}
      testID="record-screen"
      fills
    >
      <PageTitle page={words('week.record.title')} />
      <View style={styles.top}>
        <TourSpot id="record.span">
          <RecordSpanPicker span={shown.span} />
        </TourSpot>
      </View>
      {view && input ? (
        <OneView view={view} input={input} shown={shown} />
      ) : (
        <Waiting
          ready={false}
          failed={query.isError || rows.isError}
          onRetry={() => void Promise.all([query.refetch(), rows.refetch()])}
          outline={<RecordOutline />}
        />
      )}
    </Screen>
  );
}

/** Picks someone, or everyone (null): the old `?open=` goes with it. */
const pick = (who: string | null) => router.setParams({ who: who ?? undefined, open: undefined });

/**
 * The grid, the month's money and the span's Johns; the picked person's
 * points under the grid on a phone, beside everything on a laptop, sharing
 * a top edge and staying in view as the rest scrolls.
 */
function OneView({ view, input, shown }: { view: HouseView; input: RecordInput; shown: Shown }) {
  const words = useWords();
  const beside = useSideBySide();
  const userId = view.me?.userId ?? '';
  const { span } = shown;
  const then = recordThen(input, { span, param: shown.at }, words);
  const record = trackRecord(then.input, span, words);
  const members = view.snapshot.members;
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.name ?? words('week.record.someoneGone');
  // Someone who has left has no row to pick: everyone, then.
  const who = shown.who !== null && record.rows.some((r) => r.userId === shown.who) ? shown.who : null;
  const month = span === 'month' ? (then.at ?? recordMonth(input.weeks, input.now, input.zone)) : null;
  const money = useMonthMoney(view, month);
  const whose = (personId: string) => <PersonSections record={personRecord(input, { personId, span, at: then.at, userId, nameOf }, words)} />;

  const key = (
    <RecordKey about={words(keyAbout(span, then.at !== null))} marks={keyMarks(record.rows, span)} changed={record.rows.some((r) => r.cells.some(changedOther))} />
  );
  // With a choice of when, the Select beside the heading names it; before there is one, the heading says what's to come.
  const choice = periodChoices(span, input, words).length > 1;
  const grid = (
    <TourSpot id="record.grid">
      <Section
        label={choice ? words('week.record.everyone') : record.range}
        right={choice ? <RecordPeriodSelect span={span} at={then.at} input={input} /> : words('week.record.onTime')}
        testID="record-section"
      >
        <RecordGrid rows={record.rows} foot={key} viewerId={userId} nameOf={nameOf} chosenId={who} onOpen={(id) => pick(id === who ? null : id)} />
      </Section>
    </TourSpot>
  );
  const heading = span === 'week' && then.at === null ? words('week.record.johnsThisWeek') : words('week.record.johnsIn', { period: then.label ?? record.range });
  // A month that's over, as a picture for the group chat, under its bars (Glyn's pick, 13 Dec 2026).
  const ready = month !== null && picturesHere && pictureReady(input.weeks, input.now, input.zone, month);
  const picture = ready ? <MonthPictureButton houseId={view.snapshot.house.id} month={month} /> : null;
  const rest = (
    <>
      {picture}
      {money ? <MonthMoneySection view={view} money={money.money} stake={money.stake} /> : null}
      <RecordJohns of={{ view, input, weeks: record.weeks, heading, who, pick, table: beside }} />
    </>
  );
  if (!beside) {
    return (
      <View style={styles.stack}>
        {grid}
        {who ? whose(who) : null}
        {rest}
      </View>
    );
  }
  return (
    <Pair
      testID="record-pair"
      stays="end"
      showing={who ?? userId}
      start={
        <View style={styles.stack}>
          {grid}
          {rest}
        </View>
      }
      end={whose(who ?? userId)}
    />
  );
}

const styles = StyleSheet.create({
  // On the leading edge, where the sections' labels start; on a laptop as wide as the columns under it.
  top: { paddingHorizontal: INSET, gap: SPACE.md },
  stack: { gap: SECTION_GAP },
});
