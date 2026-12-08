import {
  hasPass,
  onCallHead,
  onCallWeeks,
  readOnCallSheetId,
  readUndealtId,
  recordBoard,
  recordWeekItems,
  rulesAsStaked,
  undealtItem,
  type BoardItem,
  type StakeView,
  type WeekBoard,
} from '@app/core';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { RecordRows } from '@/api/record';
import type { JohnList } from '@/api/settings';
import { Sheet } from '@/components/sheet';
import { listKey, recordKey, stakeKey } from '@/hooks/keys';
import { useHouse, type HouseView } from '@/hooks/use-house';
import { useShownZone } from '@/hooks/use-shown-zone';

import { JohnSheetBody, type JohnSheetContext, type JohnSheetFocus } from './body';
import { useCached } from './cached';
import { OnCallSheetBody, type OnCallJohn } from './on-call';
import { UndealtSheetBody, type UndealtJohn } from './undealt';
import { useWords } from '@/hooks/use-words';

export type { JohnSheetFocus } from './body';

interface JohnSheetApi {
  /**
   * Open the sheet on one John (an assignment's id), optionally at what it
   * was opened for, and from which Wall post (an event's id), whose
   * reactions it then shows.
   */
  open: (assignmentId: string, focus?: JohnSheetFocus, post?: string) => void;
  close: () => void;
}

const JohnSheetApiContext = createContext<JohnSheetApi | null>(null);

/** Open any John's sheet from anywhere in the house: `useJohnSheet().open(item.id)`. */
export function useJohnSheet(): JohnSheetApi {
  const api = useContext(JohnSheetApiContext);
  if (!api) throw new Error('useJohnSheet needs a JohnSheetProvider above it (the house layout has one).');
  return api;
}

/** The John sheet's opener where there may be none above (a chat reply drawn outside the house): null then. */
export function useJohnSheetIfAny(): JohnSheetApi | null {
  return useContext(JohnSheetApiContext);
}

/**
 * A John from an earlier week, as the Track record lists it, with its own
 * week's board (when that week began, the places of a John done together):
 * from the record already read (the cache alone, so the sheet never reads
 * the whole record itself), built as the board builds this week's. Null
 * when it isn't there.
 */
function pastJohn(record: RecordRows | undefined, id: string, view: HouseView): { item: BoardItem; board: WeekBoard } | null {
  const john = record?.johns.find((j) => j.id === id);
  const week = john && record?.weeks.find((w) => w.id === john.week_id);
  if (!record || !week) return null;
  const input = { ...record, memberIds: view.snapshot.members.map((m) => m.userId), now: view.now };
  const board = recordBoard(input, week, { userId: view.me?.userId ?? '', disputeHours: view.snapshot.rules.disputeHours });
  const item = board.items.find((i) => i.id === id);
  // Whether photos are open is the house's now, not the week's.
  return item ? { item, board: { ...board, photos: view.board.photos } } : null;
}

/**
 * A John nobody was dealt in an earlier week (or this one), as the Track
 * record's fold lists it: from the record and the John list already read.
 * Null when either isn't there, or the John has gone from the list.
 */
function undealtJohn(id: string, view: HouseView, { record, list }: { record?: RecordRows; list?: JohnList }): UndealtJohn | null {
  const named = readUndealtId(id);
  const week = named && record?.weeks.find((w) => w.id === named.weekId);
  const john = named && list?.johns.find((j) => j.id === named.johnId);
  if (!record || !list || !week || !john) return null;
  const item = undealtItem(john, week, { viewerId: view.me?.userId ?? '', kinds: list.kinds, groups: list.groups, photos: view.board.photos !== false });
  return { item, john, week, record, groups: list.groups };
}

/**
 * An on-call John's week, as its row on the Track record opens it: the
 * week's turns at it from the board or the record already read, and the
 * John from the list when it's still on it. Null when the record isn't
 * there, or nobody was on call for it that week.
 */
function onCallJohn(id: string, view: HouseView, { record, list }: { record?: RecordRows; list?: JohnList }): OnCallJohn | null {
  const named = readOnCallSheetId(id);
  const week = named && record?.weeks.find((w) => w.id === named.weekId);
  if (!named || !record || !week) return null;
  const input = { ...record, memberIds: view.snapshot.members.map((m) => m.userId), now: view.now };
  const viewer = { userId: view.me?.userId ?? '', disputeHours: view.snapshot.rules.disputeHours };
  const items = recordWeekItems(input, week, { board: view.board, viewer });
  const row = onCallWeeks(record.onCall, week.id, items).rows.find((r) => r.johnId === named.johnId);
  if (!row) return null;
  const john = list?.johns.find((j) => j.id === named.johnId);
  return { item: onCallHead(row, week, { john, kinds: list?.kinds ?? [], groups: list?.groups ?? [] }), row, week };
}

/**
 * The one John sheet: every John action lives in it, opened by tapping a
 * John anywhere (Today, Week, House, the Track record). Mounted once, in the
 * house layout. It reads the John live from the house's board by id, so it
 * follows ticks and votes as they land, and puts itself away if the John
 * goes (a re-deal). An earlier week's John comes from the record instead.
 * A John nobody was dealt, and an on-call John's week, open by ids of
 * their own (core's undealtId and onCallSheetId).
 */
export function JohnSheetProvider({ houseId, userId, children }: { houseId: string; userId: string; children: ReactNode }) {
  const words = useWords();
  const { view } = useHouse(houseId, userId);
  // Times on the reader's own clock.
  const zone = useShownZone();
  // What lateness costs is capped at the stake: the sheet knows how near once a screen has read the Stake.
  const stake = useCached<StakeView>(stakeKey(houseId)) ?? null;
  const record = useCached<RecordRows>(recordKey(houseId));
  const list = useCached<JohnList>(listKey(houseId));
  const [shown, setShown] = useState<{ id: string; focus: JohnSheetFocus | null; post: string | null } | null>(null);

  const open = useCallback(
    (id: string, focus?: JohnSheetFocus, post?: string) => setShown({ id, focus: focus ?? null, post: post ?? null }),
    [],
  );
  const close = useCallback(() => setShown(null), []);
  const api = useMemo(() => ({ open, close }), [open, close]);

  const undealt = shown && view ? undealtJohn(shown.id, view, { record, list }) : null;
  const onCall = shown && view && !undealt ? onCallJohn(shown.id, view, { record, list }) : null;
  const live = shown && view && !undealt && !onCall ? view.board.items.find((i) => i.id === shown.id) : undefined;
  const past = shown && view && !undealt && !onCall && !live ? pastJohn(record, shown.id, view) : null;
  const item = shown && view ? (undealt?.item ?? onCall?.item ?? live ?? past?.item ?? null) : null;
  // Asked for a John the board doesn't have (any more, after a re-deal):
  // put the sheet away, so it stays shut should that id come back. (Set
  // while rendering, as React suggests for state that follows other state.)
  if (shown !== null && view !== null && item === null) setShown(null);

  let body: ReactNode = null;
  if (item && view && shown) {
    const members = view.snapshot.members;
    const context: JohnSheetContext = {
      houseId,
      userId,
      zone,
      // Without the Stake (a House Pass extra), nothing late costs anything.
      rules: rulesAsStaked(view.snapshot.rules, hasPass(view.snapshot.house.pass, view.now)),
      now: view.now,
      nameOf: (id) => members.find((m) => m.userId === id)?.name ?? words('common.shell.formerHousemate'),
      members,
      me: view.me,
      board: past?.board ?? view.board,
      stake,
      focus: shown.focus,
      post: shown.post,
      close,
    };
    // Keyed by the John and what it was opened for, so what one John's sheet
    // had under way (a swap, a dispute's words) never carries to the next.
    body = undealt ? (
      // Once said, the sheet moves on to the turn it counted as.
      <UndealtSheetBody key={item.id} of={undealt} context={context} open={open} />
    ) : onCall ? (
      // Each time it was needed opens its own sheet in its place.
      <OnCallSheetBody key={item.id} of={onCall} context={context} open={open} />
    ) : (
      <JohnSheetBody key={`${item.id}:${shown.focus ?? ''}:${shown.post ?? ''}`} item={item} context={context} />
    );
  }

  return (
    <JohnSheetApiContext.Provider value={api}>
      {children}
      {/* Opened for something with a part of its own (If you can't), it opens scrolled to that part. Named after the John. */}
      <Sheet visible={item !== null} label={item?.name} onClose={close} flush openAt={shown?.focus ?? undefined} testID="john-sheet">
        {body}
      </Sheet>
    </JohnSheetApiContext.Provider>
  );
}
