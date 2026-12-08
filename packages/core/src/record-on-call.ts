/**
 * On-call Johns on the Track record (Glyn, 8 Dec 2026: "In call johns don't
 * show up here", "We should be able to add those as a quantity", "Because
 * multiple can happen in a week"; he picked one row a week whose sheet adds
 * times). Each week has one row for each on-call John, saying who was on
 * call and how its turns went ("You’re on call, 2 done"), with that week's
 * turns at it (its flags) gathered under it rather than a row each. The row
 * opens its own sheet, which lists each turn and adds the times it was done
 * that nobody marked (add_on_call_times).
 */

import type { BoardItem, GroupDef, JohnDef } from "./board";
import { weekRange } from "./format";
import type { KindDef } from "./kinds";
import type { RecordOnCall, RecordWeek } from "./record";
import { recordWeekLine, whoseJohns } from "./record-johns";
import { weekWho } from "./week-summary";
import type { Words } from "./words-for";

const PREFIX = "oncall:";

/** The John sheet's id for an on-call John's week. */
export const onCallSheetId = (weekId: string, johnId: string): string => `${PREFIX}${weekId}:${johnId}`;

/** The week and John an on-call sheet's id names; null for any other id. */
export function readOnCallSheetId(id: string): { weekId: string; johnId: string } | null {
  if (!id.startsWith(PREFIX)) return null;
  const [weekId, johnId] = id.slice(PREFIX.length).split(":");
  return weekId && johnId ? { weekId, johnId } : null;
}

/** One on-call John's week: who was on call, and its turns. */
export interface OnCallWeek {
  johnId: string;
  name: string;
  /** Whoever the deal put on call that week. */
  holderId: string;
  /** The week's turns at it (its flags), earliest flagged first. */
  turns: BoardItem[];
}

/**
 * A week's Johns split in two: a row for each on-call John (by name), with
 * its turns, and every other John. A flag whose John nobody was put on call
 * for that week (or an answer from before the record said who was) stays a
 * row of its own, as it was.
 */
export function onCallWeeks(
  onCall: readonly RecordOnCall[] | undefined,
  weekId: string,
  items: readonly BoardItem[],
): { rows: OnCallWeek[]; rest: BoardItem[] } {
  const picks = (onCall ?? []).filter((p) => p.week_id === weekId);
  const held = new Set(picks.map((p) => p.john_id));
  const isTurn = (i: BoardItem) => i.flaggedAt !== null && i.johnId !== null && held.has(i.johnId);
  const rows = picks
    .map((p) => ({
      johnId: p.john_id,
      name: p.name,
      holderId: p.user_id,
      turns: items.filter((i) => isTurn(i) && i.johnId === p.john_id).sort((a, b) => a.flaggedAt!.getTime() - b.flaggedAt!.getTime()),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { rows, rest: items.filter((i) => !isTurn(i)) };
}

/** Someone's on-call rows: on call that week, or did one of its turns. */
export function whoseOnCall(rows: readonly OnCallWeek[], who: string): OnCallWeek[] {
  return rows.filter((r) => r.holderId === who || whoseJohns(r.turns, who).length > 0);
}

/** How a row's turns went: "2 done, 1 missed", or "not needed (yet)" with none. */
function turnsLine(row: OnCallWeek, thisWeek: boolean, words: Words): string {
  return row.turns.length ? recordWeekLine(row.turns, !thisWeek, words) : words("week.record.onCall.none", { now: thisWeek });
}

/** Who's looking, and when: what an on-call row is said against. */
export interface OnCallViewing {
  viewerId: string;
  nameOf: (userId: string) => string | null;
  now: Date;
  words: Words;
}

const isThisWeek = (week: Pick<RecordWeek, "ends_at">, now: Date) => Date.parse(week.ends_at) > now.getTime();

/** Who was on call, as the row and the sheet say it: "You’re on call", "Sam was on call". */
function heldBy(row: OnCallWeek, thisWeek: boolean, { viewerId, nameOf, words }: OnCallViewing): { you: boolean; now: boolean; name: string } {
  return { you: row.holderId === viewerId, now: thisWeek, name: weekWho(row.holderId, viewerId, nameOf, words) };
}

/** The row's meta line: who was on call, then how its turns went ("You’re on call, 2 done, 1 to go"). */
export function onCallLine(row: OnCallWeek, week: Pick<RecordWeek, "ends_at">, viewing: OnCallViewing): string {
  const thisWeek = isThisWeek(week, viewing.now);
  return viewing.words("common.join.comma", {
    first: viewing.words("week.record.onCall.who", heldBy(row, thisWeek, viewing)),
    second: turnsLine(row, thisWeek, viewing.words),
  });
}

/** The sheet's line under the John's name: "You’re on call this week", "Sam was on call 23–29 Nov". */
export function onCallSaid(row: OnCallWeek, week: Pick<RecordWeek, "starts_at" | "ends_at">, viewing: OnCallViewing & { zone: string }): string {
  const thisWeek = isThisWeek(week, viewing.now);
  const when = weekRange(new Date(week.starts_at), new Date(week.ends_at), viewing.zone, viewing.words);
  return viewing.words("week.record.onCall.whoWeek", { ...heldBy(row, thisWeek, viewing), week: when });
}

/** Whether a row draws the hazard edge: one of its turns is overdue or was missed. */
export function onCallHazard(row: OnCallWeek): boolean {
  return row.turns.some((t) => t.status === "overdue" || t.status === "missed");
}

/**
 * A turn added afterwards (add_on_call_times) is marked done the moment it
 * was flagged, which a turn flagged and then done never is.
 */
export function addedAfterwards(turn: Pick<BoardItem, "flaggedAt" | "doneAt">): boolean {
  return turn.flaggedAt !== null && turn.doneAt !== null && turn.doneAt.getTime() === turn.flaggedAt.getTime();
}

/**
 * The on-call John as its sheet's head reads it: from the John list when
 * it's still on it, else from its first turn. Held by whoever was on call,
 * and said as on call, as each turn's own sheet says.
 */
export function onCallHead(
  row: OnCallWeek,
  week: Pick<RecordWeek, "id" | "starts_at" | "ends_at">,
  { john, kinds, groups }: { john?: JohnDef; kinds: readonly KindDef[]; groups: readonly GroupDef[] },
): BoardItem {
  const first = row.turns[0];
  const kind = john ? kinds.find((k) => k.id === john.kindId) : undefined;
  const ends = new Date(week.ends_at);
  return {
    id: onCallSheetId(week.id, row.johnId),
    johnId: row.johnId,
    everyWeeks: null,
    everyMonths: null,
    userId: row.holderId,
    name: john?.name ?? row.name,
    kindName: john ? (kind?.name ?? "") : (first?.kindName ?? ""),
    kindColour: john ? (kind?.colour ?? null) : (first?.kindColour ?? null),
    points: john?.points ?? first?.points ?? 0,
    needsPhoto: false,
    dueAt: ends,
    movedFrom: null,
    groupName: john ? (groups.find((g) => g.id === john.groupId)?.name ?? null) : (first?.groupName ?? null),
    doneAt: null,
    photoPath: null,
    coveredBy: null,
    outcome: null,
    status: "upcoming",
    standsAt: null,
    dispute: null,
    // Its week's start: what makes the kind line say "on call".
    flaggedAt: new Date(week.starts_at),
    flaggedBy: null,
    closesAt: ends,
    carried: false,
    dealt: null,
  };
}
