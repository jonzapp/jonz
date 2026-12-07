import {
  livedIn,
  oneRowPerJob,
  recordWeekItems,
  recordWeekLabel,
  recordWeekLine,
  weekList,
  weekWho,
  whoseJohns,
  undealtJohns,
  type BoardItem,
  type JohnDef,
  type RecordInput,
  type RecordWeek,
} from '@app/core';
import { StyleSheet, View } from 'react-native';

import { Alert } from '@/components/alert';
import { Avatar } from '@/components/avatar';
import { GroupItem } from '@/components/group';
import { DoneFold, useJohnRow, type JohnRowContext } from '@/components/john-row';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Select } from '@/components/select';
import { Body, Meta } from '@/components/text';
import { TourSpot } from '@/components/tour/tour-spot';
import { UndealtFold } from '@/components/week/undealt-fold';
import { WeekTable } from '@/components/week/week-table';
import type { HouseView } from '@/hooks/use-house';
import { useJohnList } from '@/hooks/use-john-list';
import { useShownZone } from '@/hooks/use-shown-zone';
import { useWords } from '@/hooks/use-words';
import { INSET, SECTION_GAP, SPACE } from '@/theme';

/** What the Johns under the grid are drawn for: the house, the span's weeks, whose, and how wide. */
export interface RecordJohnsOf {
  view: HouseView;
  /** The record at the real now, so each John says where it has got to today. */
  input: RecordInput;
  /** The span's weeks, earliest first. */
  weeks: readonly RecordWeek[];
  /** "Johns this week", "Johns in November 2026". */
  heading: string;
  /** Whose Johns, or null for everyone's. */
  who: string | null;
  pick: (who: string | null) => void;
  /** Week's table, where its columns fit; otherwise a row each, as on a phone. */
  table: boolean;
}

/**
 * The span's Johns under the Track record's grid (Glyn, 7 Dec 2026: the
 * one switch goes through the record and its Johns together): a line
 * naming the span with whose Johns beside it, then a section a week,
 * newest first, its Johns in a line at its right ("5 done, 2 missed").
 * Each John opens its sheet, where anything about it is done; the finished
 * ones fold away, as on Week. With nobody picked, the Johns on the list
 * nobody was dealt that week fold at its foot, for a week you lived here.
 */
export function RecordJohns({ of }: { of: RecordJohnsOf }) {
  const words = useWords();
  const { view, input, who } = of;
  const userId = view.me?.userId ?? '';
  const viewer = { userId, disputeHours: view.snapshot.rules.disputeHours };
  const list = useJohnList(view.snapshot.house.id).data;
  const sections = [...of.weeks].reverse().flatMap((week) => {
    const all = recordWeekItems(input, week, { board: view.board, viewer });
    const items = oneRowPerJob(who ? whoseJohns(all, who) : all, userId);
    const undealt =
      !who && list && livedIn(week, input, userId) ? undealtJohns(list.johns, { week, johns: input.johns, groups: list.groups, viewerId: userId }) : [];
    return items.length > 0 || undealt.length > 0 ? [{ week, items, undealt }] : [];
  });
  const people = [
    { value: '', label: words('week.record.everyone') },
    ...view.snapshot.members.map((m) => ({ value: m.userId, label: weekWho(m.userId, userId, () => m.name, words) })),
  ];
  const whoName = who ? view.snapshot.members.find((m) => m.userId === who)?.name : undefined;
  return (
    <TourSpot id="record.johns">
      <View style={styles.stack} testID="record-johns">
        <View style={styles.top}>
          <Meta numberOfLines={2} style={styles.grow}>
            {of.heading}
          </Meta>
          <Select small options={people} value={who ?? ''} onChange={(v) => of.pick(v || null)} label={words('week.record.whose')} testID="record-who" />
        </View>
        {sections.map(({ week, items, undealt }) => (
          <WeekSection key={week.id} week={week} items={items} undealt={undealt} of={of} />
        ))}
        {sections.length === 0 ? (
          <View style={styles.top}>
            <Body>{who ? words('week.record.noneOf', { you: who === userId, name: whoName ?? words('week.record.someoneGone') }) : words('week.record.noJohns')}</Body>
          </View>
        ) : null}
      </View>
    </TourSpot>
  );
}

/** One week of the span: its Johns, what needs seeing first, the finished ones folded, then the ones nobody was dealt. */
function WeekSection({ week, items, undealt, of }: { week: RecordWeek; items: BoardItem[]; undealt: readonly JohnDef[]; of: RecordJohnsOf }) {
  const words = useWords();
  const zone = useShownZone();
  const { view, input } = of;
  const members = view.snapshot.members;
  const context: JohnRowContext = {
    houseId: view.snapshot.house.id,
    userId: view.me?.userId ?? '',
    zone,
    rules: view.snapshot.rules,
    now: view.now,
    nameOf: (id) => members.find((m) => m.userId === id)?.name ?? null,
  };
  const ended = Date.parse(week.ends_at) <= input.now.getTime();
  const list = weekList(items, null);
  const fold = <UndealtFold week={week} johns={undealt} now={input.now} />;
  return (
    <Section label={recordWeekLabel(week, input, words)} right={recordWeekLine(items, ended, words)} testID="record-week">
      {of.table ? (
        <WeekTable rows={list.rows} folded={list.folded} context={context} foot={fold} />
      ) : (
        <>
          {list.rows.map((item) => (
            <RecordJohnRow key={item.id} item={item} context={context} />
          ))}
          <DoneFold items={list.folded}>
            {list.folded.map((item) => (
              <RecordJohnRow key={item.id} item={item} context={context} />
            ))}
          </DoneFold>
          {fold}
        </>
      )}
    </Section>
  );
}

/**
 * A John in the Track record's list on a phone: whose it is (their picture,
 * then their name before its meta line), the John's one trailing item, and
 * its sheet on a tap. No tick box: the John sheet is where it's ticked.
 */
function RecordJohnRow({ item, context }: { item: BoardItem; context: JohnRowContext }) {
  const words = useWords();
  const john = useJohnRow(item, context);
  const name = context.nameOf(item.userId) ?? words('common.shell.formerHousemate');
  const who = weekWho(item.userId, context.userId, context.nameOf, words);
  const meta = [who, john.plan.meta].filter(Boolean).join(', ');
  return (
    <>
      <Row
        title={item.name}
        titleLines={2}
        meta={meta}
        metaLines={2}
        leading={<Avatar name={name} userId={item.userId} me={item.userId === context.userId} />}
        trailing={john.trailing}
        hazardEdge={john.plan.hazardEdge}
        onPress={john.open}
        testID="record-john"
      />
      {john.confirm}
      {john.problem ? (
        <GroupItem>
          <Alert message={john.problem} />
        </GroupItem>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SECTION_GAP },
  // On the leading edge, where the sections' labels start.
  top: { paddingHorizontal: INSET, flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, minHeight: 24 },
  grow: { flexGrow: 1, flexShrink: 1 },
});
