import { addedAfterwards, dueLabel, johnRow, memberCan, onCallSaid, weekWho, type BoardItem, type OnCallWeek, type RecordWeek } from '@app/core';
import { PlusIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addOnCallTimes } from '@/api/flags';
import { Alert } from '@/components/alert';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { ButtonRow } from '@/components/button-row';
import { GroupItem } from '@/components/group';
import { Row } from '@/components/row';
import { Section } from '@/components/section';
import { Stepper } from '@/components/stepper';
import { Body } from '@/components/text';
import { useMove } from '@/hooks/use-move';
import { useWords } from '@/hooks/use-words';
import { SPACE } from '@/theme';

import { JohnSheetHeader, type JohnSheetContext } from './body';
import { SheetSection } from './parts';

/** An on-call John's week, as its sheet opens it: the John as its head reads it, its row, and the week. */
export interface OnCallJohn {
  /** The John for the sheet's head (core onCallHead). */
  item: BoardItem;
  row: OnCallWeek;
  week: RecordWeek;
}

/** The most times added at once, as the database allows. */
const MOST_TIMES = 14;

/**
 * The sheet an on-call John's row on the Track record opens (Glyn, 8 Dec
 * 2026, option A: one row a week, its sheet lists each time and adds
 * times). Its head says who was on call that week; then each time it was
 * needed, each opening its own John sheet, where Undo and Dispute are; then,
 * for whoever was on call or an admin, how many more times it was done that
 * nobody marked, and Add, the sheet's one amber button.
 */
export function OnCallSheetBody({ of, context, open }: { of: OnCallJohn; context: JohnSheetContext; open: (id: string) => void }) {
  const words = useWords();
  const { row, week } = of;
  const thisWeek = Date.parse(week.ends_at) > context.now.getTime();
  const said = onCallSaid(row, week, { viewerId: context.userId, nameOf: context.nameOf, now: context.now, words, zone: context.zone });
  // Whoever was on call adds their own times, an admin anyone's; while they still live here, as the database asks.
  const mine = row.holderId === context.userId;
  const canAdd =
    context.members.some((m) => m.userId === row.holderId) && (mine ? memberCan(context.me, 'flags:write_own') : memberCan(context.me, 'history:write'));
  return (
    <View testID="john-sheet-body">
      <JohnSheetHeader item={of.item} context={context} said={said} />
      <SheetSection>
        <Section label={words('week.record.onCall.turns', { n: row.turns.length })} testID="on-call-turns">
          {row.turns.length === 0 ? (
            <GroupItem>
              <Body>{words('week.record.onCall.noTurns', { now: thisWeek })}</Body>
            </GroupItem>
          ) : (
            row.turns.map((turn) => <TurnRow key={turn.id} turn={turn} context={context} open={open} />)
          )}
        </Section>
      </SheetSection>
      {canAdd ? <AddTimes of={of} context={context} thisWeek={thisWeek} /> : null}
    </View>
  );
}

/**
 * One time it was needed: when it was flagged, then whose it was and where
 * it got to, as a John's row on the Track record says it ("Sam, done Tue
 * 21:00"), or that it was added afterwards. Opens its own John sheet.
 */
function TurnRow({ turn, context, open }: { turn: BoardItem; context: JohnSheetContext; open: (id: string) => void }) {
  const words = useWords();
  // Every time is the same John: the kind is said once, in the head.
  const plan = johnRow({ ...turn, kindName: null }, { viewerId: context.userId, now: context.now, zone: context.zone, nameOf: context.nameOf, words });
  const who = weekWho(turn.userId, context.userId, context.nameOf, words);
  const meta = [who, addedAfterwards(turn) ? words('week.record.onCall.added') : plan.meta].filter(Boolean).join(', ');
  return (
    <Row
      title={dueLabel(turn.flaggedAt ?? turn.dueAt, context.now, context.zone, words)}
      meta={meta}
      metaLines={2}
      leading={<Avatar name={context.nameOf(turn.userId)} userId={turn.userId} me={turn.userId === context.userId} />}
      hazardEdge={plan.hazardEdge}
      onPress={() => open(turn.id)}
      testID="on-call-turn"
    />
  );
}

/** "Did it more times?": how many, then Add, each time counting in that week, done on time. */
function AddTimes({ of, context, thisWeek }: { of: OnCallJohn; context: JohnSheetContext; thisWeek: boolean }) {
  const words = useWords();
  const move = useMove(context.houseId);
  const [count, setCount] = useState(1);
  const { row, week } = of;
  const holder = { you: row.holderId === context.userId, name: weekWho(row.holderId, context.userId, context.nameOf, words) };
  async function add() {
    if (await move.run(() => addOnCallTimes(row.johnId, week.id, count))) setCount(1);
  }
  return (
    <SheetSection>
      <Section label={words('week.record.onCall.more', holder)} testID="on-call-add">
        <GroupItem>
          <View style={styles.add}>
            <Body>{words('week.record.onCall.moreBody', { ...holder, now: thisWeek })}</Body>
            <Stepper label={words('week.record.onCall.howMany')} value={count} min={1} max={MOST_TIMES} onChange={setCount} />
            <ButtonRow>
              <Button
                icon={PlusIcon}
                label={words('week.record.onCall.add', { n: count })}
                busy={move.pending}
                busyLabel={words('common.busy.adding')}
                onPress={() => void add()}
                testID="on-call-add-times"
              />
            </ButtonRow>
            {move.problem ? <Alert message={move.problem} /> : null}
          </View>
        </GroupItem>
      </Section>
    </SheetSection>
  );
}

const styles = StyleSheet.create({
  add: { gap: SPACE.md, paddingVertical: SPACE.sm },
});
