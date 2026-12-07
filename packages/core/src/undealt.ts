/**
 * Johns nobody was dealt in a week, on the Track record (claims.md, part 4;
 * Glyn, 7 Dec 2026). Each sits in a fold at the foot of its week and opens
 * the John sheet, where saying you did it counts as its next turn: a
 * housemate's turn still open or missed becomes yours and they aren't
 * blamed; one already done can't count, as the house only needed it once;
 * with none dealt since, it's done early and the next deal leaves it out.
 * The database decides (claim_next_turn); these only say so.
 */

import type { BoardItem, GroupDef, JohnDef } from "./board";
import { dateIn, pointsLabel, weekRange } from "./format";
import type { KindDef } from "./kinds";
import type { RecordJohn, RecordWeek } from "./record";
import { called } from "./today-parts";
import type { Viewing } from "./viewing";
import { upperFirst } from "./wall-sentence";

/** A John on the list with when it went on it (john_list): a week that ended before then never had it. */
export type ListedJohn = JohnDef & { createdAt?: string };

const PREFIX = "undealt:";

/** The John sheet's id for a John nobody was dealt in a week. */
export const undealtId = (weekId: string, johnId: string): string => `${PREFIX}${weekId}:${johnId}`;

/** The week and John an undealt id names; null for any other id (an assignment's). */
export function readUndealtId(id: string): { weekId: string; johnId: string } | null {
  if (!id.startsWith(PREFIX)) return null;
  const [weekId, johnId] = id.slice(PREFIX.length).split(":");
  return weekId && johnId ? { weekId, johnId } : null;
}

/** Whether someone shares a John: the house's, or its group's when anyone is in it. */
function shares(john: Pick<JohnDef, "groupId">, groups: readonly GroupDef[], userId: string): boolean {
  const sharers = undealtSharers(john, groups);
  return !sharers || sharers.includes(userId);
}

/**
 * The Johns on the list in a week that nobody was dealt, that the viewer
 * could say they did: on the list before the week ended, not on call or
 * done together, and theirs to share. In the list's own order. None in a
 * skipped week, which counts for nothing.
 */
export function undealtJohns(
  list: readonly ListedJohn[],
  { week, johns, groups, viewerId }: { week: RecordWeek; johns: readonly Pick<RecordJohn, "week_id" | "john_id">[]; groups: readonly GroupDef[]; viewerId: string },
): ListedJohn[] {
  if (week.skipped_at) return [];
  const dealt = new Set(johns.filter((j) => j.week_id === week.id && j.john_id).map((j) => j.john_id));
  return list.filter(
    (j) =>
      j.when !== "on_call" &&
      j.crewCount === 1 &&
      (!j.createdAt || Date.parse(j.createdAt) < Date.parse(week.ends_at)) &&
      !dealt.has(j.id) &&
      shares(j, groups, viewerId),
  );
}

/**
 * A John nobody was dealt in a week, as the John sheet's parts read one:
 * the viewer's to say they did, open, under its undealt id. Its photo is
 * asked for only while the house has photos (a House Pass extra).
 */
export function undealtItem(
  john: JohnDef,
  week: RecordWeek,
  { viewerId, kinds, groups, photos }: { viewerId: string; kinds: readonly KindDef[]; groups: readonly GroupDef[]; photos: boolean },
): BoardItem {
  const kind = kinds.find((k) => k.id === john.kindId);
  const ends = new Date(week.ends_at);
  return {
    id: undealtId(week.id, john.id),
    johnId: john.id,
    everyWeeks: john.everyWeeks,
    everyMonths: john.everyMonths,
    userId: viewerId,
    name: john.name,
    kindName: kind?.name ?? "",
    kindColour: kind?.colour ?? null,
    points: john.points,
    needsPhoto: john.needsPhoto && photos,
    dueAt: ends,
    movedFrom: null,
    groupName: groups.find((g) => g.id === john.groupId)?.name ?? null,
    doneAt: null,
    photoPath: null,
    coveredBy: null,
    outcome: null,
    status: "upcoming",
    standsAt: null,
    dispute: null,
    flaggedAt: null,
    flaggedBy: null,
    closesAt: ends,
    carried: false,
    dealt: null,
  };
}

/** Who may help with a John nobody was dealt: its group, when anyone is in it; null for the whole house. */
export function undealtSharers(john: Pick<JohnDef, "groupId">, groups: readonly GroupDef[]): string[] | null {
  const group = john.groupId ? groups.find((g) => g.id === john.groupId) : undefined;
  return group && group.memberIds.length > 0 ? [...group.memberIds] : null;
}

/** A John's next turn after a week, and when that turn's own week ends. */
export interface NextTurn {
  turn: RecordJohn;
  weekEndsAt: string;
}

/** The first turn of a John dealt in a week after `week`: what saying you did it that week counts as. Null when none has been. */
export function nextTurnAfter(johnId: string, week: RecordWeek, rows: { weeks: readonly RecordWeek[]; johns: readonly RecordJohn[] }): NextTurn | null {
  const weekOf = new Map(rows.weeks.map((w) => [w.id, w]));
  const later = rows.johns
    .filter((j) => j.john_id === johnId && (weekOf.get(j.week_id)?.starts_on ?? "") > week.starts_on)
    .sort((a, b) => weekOf.get(a.week_id)!.starts_on.localeCompare(weekOf.get(b.week_id)!.starts_on) || a.due_at.localeCompare(b.due_at) || a.id.localeCompare(b.id));
  return later[0] ? { turn: later[0], weekEndsAt: weekOf.get(later[0].week_id)!.ends_at } : null;
}

/** What the sheet of a John nobody was dealt says, and whether it offers I did this and Done with help ("claim"). */
export interface NextTurnOffer {
  kind: "claim" | "early" | "cap" | "done" | "yours" | "away";
  text: string;
}

/** Whether a turn needs nothing more: done, covered, claimed, let off, or settled any way but missed. */
const settled = (t: RecordJohn) => !!(t.done_at || t.covered_by || t.excused || t.absent_at || (t.outcome && t.outcome !== "missed"));

/**
 * What the sheet of a John nobody was dealt in `week` says (Glyn's rule,
 * 7 Dec 2026): "Did it that week? It counts as its next turn, Sam’s on Wed
 * 2 Dec, which was missed. Its 2 pts are yours, and Sam isn’t blamed for
 * it." With none dealt since, it's done early. Nothing to offer when that
 * turn is done or yours, when the viewer didn't live here that week
 * (`lived`), or past the cap (`room` 0 or less, from claim_room).
 */
export function nextTurnOffer(
  john: Pick<JohnDef, "points">,
  { week, next, lived, room }: { week: RecordWeek; next: NextTurn | null; lived: boolean; room: number | null },
  { people, viewerId, now, zone, words }: Viewing,
): NextTurnOffer {
  if (!lived) return { kind: "away", text: words("john.undealt.notHere") };
  const thisWeek = Date.parse(week.ends_at) > now.getTime();
  const points = pointsLabel(john.points, words);
  if (next) {
    const { turn } = next;
    const day = dateIn(new Date(turn.due_at), "weekdayDayMonth", zone, words);
    const missed = turn.outcome === "missed" || (!settled(turn) && Date.parse(next.weekEndsAt) <= now.getTime());
    if (settled(turn)) return { kind: "done", text: words("john.undealt.done", { day }) };
    if (turn.user_id === viewerId) return { kind: "yours", text: words("john.undealt.yours", { day, missed }) };
    if (room !== null && room <= 0) return { kind: "cap", text: words("john.undealt.cap") };
    const holder = upperFirst(called(people, turn.user_id, words));
    return { kind: "claim", text: words("john.undealt.claim", { thisWeek, holder, day, missed, points }) };
  }
  if (room !== null && room <= 0) return { kind: "cap", text: words("john.undealt.cap") };
  return { kind: "early", text: words("john.undealt.early", { thisWeek, points }) };
}

/** The sheet's line under the John's name: "Nobody was dealt it in 23–29 Nov", or "this week". */
export function undealtWhen(week: RecordWeek, { now, zone, words }: Pick<Viewing, "now" | "zone" | "words">): string {
  const range = weekRange(new Date(week.starts_at), new Date(week.ends_at), zone, words);
  return words("john.undealt.when", { thisWeek: Date.parse(week.ends_at) > now.getTime(), range });
}

/**
 * Whether someone lived here by a week: they had a share in it or in one
 * before (away all of it, they still lived here). Saying you did a John
 * nobody was dealt is only for a week you lived here.
 */
export function livedIn(week: RecordWeek, rows: { weeks: readonly RecordWeek[]; shares: readonly { week_id: string; user_id: string }[] }, userId: string): boolean {
  const startsOn = new Map(rows.weeks.map((w) => [w.id, w.starts_on]));
  return rows.shares.some((s) => s.user_id === userId && (startsOn.get(s.week_id) ?? "9999") <= week.starts_on);
}
