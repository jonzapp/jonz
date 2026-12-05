import { periodChoices, readSpan, trackRecord, type RecordInput, type RecordSpan, type TrackRecord } from '@app/core';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Pair, useSideBySide } from '@/components/page-columns';
import { PageTitle } from '@/components/page-title';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { TitleBar } from '@/components/title-bar';
import { TourSpot } from '@/components/tour/tour-spot';
import { keyAbout, keyMarks, PersonSections, RecordSpanPicker, usePersonRecord, type PersonSpan } from '@/components/week/person-record';
import { recordInput, RecordPeriodSelect, recordThen } from '@/components/week/record-period';
import { changedOther, RecordGrid, RecordKey } from '@/components/week/track-record';
import { useHouse } from '@/hooks/use-house';
import { useMembership } from '@/hooks/use-membership';
import { usePull } from '@/hooks/use-refresh';
import { useRecord } from '@/hooks/use-record';
import { INSET, SPACE } from '@/theme';
import { Waiting } from '@/components/waiting';
import { RecordOutline } from '@/components/page-outlines';
import { useWords } from '@/hooks/use-words';

/**
 * The track record, pushed from Week and from House's History: Week, Month
 * or Year, which one beside the grid's heading (`?at=`, back to the house's
 * first week; the one going on now without it), then one row per
 * person, best on time first, with a bar per week (on Week, per John)
 * coloured by the worst thing in it, or on Year a bar per month split by how
 * its Johns went, and the key as the grid's last line. A row
 * opens that person's breakdown, for the same span: on a phone as a page of
 * its own, on a laptop beside the grid (you, to start; ?open= names who).
 */
export default function RecordScreen() {
  const { session, house } = useMembership();
  const { span, open, at } = useLocalSearchParams<{ span?: string; open?: string; at?: string }>();
  // The layout's guard only shows the house's screens with a house and a session.
  return <RecordFor houseId={house!.id} userId={session!.user.id} span={readSpan(span)} open={open ?? null} at={at ?? null} />;
}

function RecordFor({ houseId, userId, span, open, at: param }: { houseId: string; userId: string; span: RecordSpan; open: string | null; at: string | null }) {
  const words = useWords();
  const { query, view } = useHouse(houseId, userId);
  const rows = useRecord(houseId);
  const { refreshing, pull } = usePull(houseId, () => Promise.all([query.refetch(), rows.refetch()]));

  const members = view?.snapshot.members ?? [];
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.name ?? words('week.record.someoneGone');
  const input = view && rows.data ? recordInput(rows.data, view) : null;
  const then = input ? recordThen(input, { span, param }, words) : null;
  const record = then ? trackRecord(then.input, span, words) : null;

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
          <RecordSpanPicker span={span} />
        </TourSpot>
      </View>
      {record ? (
        <RecordBody
          houseId={houseId}
          userId={userId}
          open={open}
          shown={{ record, input: input!, at: then!.at, span }}
          nameOf={nameOf}
        />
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

/** What the grid shows: the record over a span, the house's whole input (for the Select's list), and where the span ends. */
interface Shown {
  record: TrackRecord;
  input: RecordInput;
  at: string | null;
  span: RecordSpan;
}

/**
 * The grid, its key the last line in it; on a laptop, with the chosen person's breakdown
 * beside them, sharing a top edge and staying in view as the grid scrolls,
 * so you can click down the housemates without going back and forth.
 */
function RecordBody({
  houseId,
  userId,
  open,
  shown,
  nameOf,
}: {
  houseId: string;
  userId: string;
  open: string | null;
  shown: Shown;
  nameOf: (id: string) => string;
}) {
  const words = useWords();
  const beside = useSideBySide();
  const { record, input, at, span } = shown;
  // Someone who has left has no row to open: you, then.
  const chosen = open !== null && record.rows.some((r) => r.userId === open) ? open : userId;
  const key = (
    <RecordKey
      about={words(keyAbout(span, at !== null))}
      marks={keyMarks(record.rows, span)}
      changed={span !== 'year' && record.rows.some((r) => r.cells.some(changedOther))}
    />
  );
  // With a choice of when, the Select beside the heading names it; before there is one, the heading says what's to come.
  const choice = periodChoices(span, input, words).length > 1;
  const grid = (
    <TourSpot id="record.grid">
      <Section
        label={choice ? words('week.record.everyone') : record.range}
        right={choice ? <RecordPeriodSelect span={span} at={at} input={input} /> : words('week.record.onTime')}
        testID="record-section"
      >
        <RecordGrid
          rows={record.rows}
          foot={key}
          viewerId={userId}
          nameOf={nameOf}
          chosenId={beside ? chosen : null}
          onOpen={(id) =>
            beside
              ? router.setParams({ open: id })
              : router.push({ pathname: '/week/record/[userId]', params: { userId: id, span, ...(at ? { at } : {}) } })
          }
        />
      </Section>
    </TourSpot>
  );
  if (!beside) return grid;
  return (
    <Pair
      testID="record-pair"
      stays="end"
      showing={chosen}
      start={grid}
      end={<PersonBeside key={chosen} houseId={houseId} userId={userId} of={{ personId: chosen, span, at }} />}
    />
  );
}

/** The chosen person's breakdown beside the grid, on a laptop. */
function PersonBeside({ houseId, userId, of }: { houseId: string; userId: string; of: PersonSpan }) {
  const record = usePersonRecord(houseId, userId, of);
  return <PersonSections record={record} beside />;
}

const styles = StyleSheet.create({
  // On the leading edge, where the sections' labels start; on a laptop as wide as the columns under it.
  top: { paddingHorizontal: INSET, gap: SPACE.md },
});
