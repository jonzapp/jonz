import { livedIn, nextTurnAfter, nextTurnOffer, undealtSharers, undealtWhen, type BoardItem, type GroupDef, type JohnDef, type RecordWeek } from '@app/core';
import { CheckIcon, UsersIcon } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import type { RecordRows } from '@/api/record';
import { Alert } from '@/components/alert';
import { Button } from '@/components/button';
import { Body } from '@/components/text';
import { useClaimRoom } from '@/hooks/use-claim-room';
import { useTick, type NextTurnTarget } from '@/hooks/use-tick';
import { useWords } from '@/hooks/use-words';

import { JohnSheetHeader, type JohnSheetContext } from './body';
import { SheetLines } from './parts';
import { PhotoTick } from './photo-tick';
import { RollCall } from './roll-call';
import { viewingOf } from './viewing';

/** A John nobody was dealt in a week, as the sheet opens it: the John on the list, the week, and the record around it. */
export interface UndealtJohn {
  /** The John, as the sheet's parts read one (core undealtItem). */
  item: BoardItem;
  john: JohnDef;
  week: RecordWeek;
  record: RecordRows;
  groups: readonly GroupDef[];
}

/**
 * The John sheet for a John nobody was dealt in a week (claims.md, part 4;
 * Glyn, 7 Dec 2026): its head says so ("Nobody was dealt it in 23–29
 * Nov"), then what saying you did it counts as (core nextTurnOffer), with
 * the sheet's one amber, I did this (with a photo, for a photo John), and
 * Done with help, which opens the roll call. Its next turn done or yours,
 * or a week before you lived here, it only says so; once you're two even
 * shares ahead, it says to leave it. Once said, the sheet moves to the
 * turn it counted as.
 */
export function UndealtSheetBody({ of, context, open }: { of: UndealtJohn; context: JohnSheetContext; open: (id: string) => void }) {
  const words = useWords();
  const { item, john, week, record } = of;
  const viewing = viewingOf(context, words);
  const next = nextTurnAfter(john.id, week, record);
  const lived = livedIn(week, record, context.userId);
  // How far ahead you are is read only when it could count; till it's read, nothing holds you back (the database checks).
  const offered = nextTurnOffer(john, { week, next, lived, room: null }, viewing);
  const room = useClaimRoom(context.houseId, offered.kind === 'claim' || offered.kind === 'early');
  const offer = nextTurnOffer(john, { week, next, lived, room: room.data ?? null }, viewing);
  const [rollCalling, setRollCalling] = useState(false);
  const target: NextTurnTarget = { johnId: john.id, weekId: week.id, claims: next !== null, then: open };
  const can = offer.kind === 'claim' || offer.kind === 'early';
  // Helpers lived here by then and share it, as the database asks.
  const shared = undealtSharers(john, of.groups);
  const sharers = context.members.map((m) => m.userId).filter((id) => livedIn(week, record, id) && (!shared || shared.includes(id)));
  return (
    <View testID="john-sheet-body">
      <JohnSheetHeader item={item} context={context} said={undealtWhen(week, viewing)} />
      {rollCalling && can ? (
        <RollCall item={item} context={context} onCancel={() => setRollCalling(false)} nextTurn={{ target, sharers }} />
      ) : (
        <SheetLines>
          <Body testID="undealt-body">{offer.text}</Body>
          {can ? <SayDone item={item} context={context} target={target} onRollCall={() => setRollCalling(true)} /> : null}
        </SheetLines>
      )}
    </View>
  );
}

/** I did this, as ticking your own looks, then Done with help. */
function SayDone({ item, context, target, onRollCall }: { item: BoardItem; context: JohnSheetContext; target: NextTurnTarget; onRollCall: () => void }) {
  const words = useWords();
  const tick = useTick(context.houseId, item.id, { nextTurn: target });
  return (
    <>
      {item.needsPhoto ? (
        <PhotoTick tick={tick} label={words('john.sheet.coverPhoto')} testID="undealt-done" />
      ) : (
        <Button
          icon={CheckIcon}
          label={words('john.sheet.coverIt')}
          busy={tick.waiting === 'tick'}
          busyLabel={tick.busyLabel}
          disabled={tick.held('tick')}
          onPress={() => void tick.tick()}
          testID="undealt-done"
        />
      )}
      <Button variant="ghost" icon={UsersIcon} label={words('john.crew.withHelp')} disabled={tick.waiting !== null} onPress={onRollCall} testID="undealt-with-help" />
      {tick.problem ? <Alert message={tick.problem} /> : null}
    </>
  );
}
