/**
 * Each week's Johns on the Track record (Glyn, 7 Dec 2026: Track record as
 * one view). Its Week or Month switch drives the bars and the Johns under
 * them alike: a section for each week of the span, newest first, with every
 * John handed out in it, each opening its sheet. This week's come from the
 * board, live; an earlier week's are built from the record's rows the way
 * the board builds its own (buildWeekBoard), so a past John reads as it did
 * on Week and Today.
 */

import { buildWeekBoard, type AssignmentRow, type BoardItem, type WeekBoard } from "./board";
import { weekRange } from "./format";
import type { LiveStatus } from "./outcome";
import type { RecordInput, RecordWeek } from "./record";
import { weekSummary } from "./week-summary";
import type { Words } from "./words-for";

/** Who's looking, and how long a tick stays open to questions: what a week's Johns are read against. */
export interface RecordViewer {
  userId: string;
  disputeHours: number;
}

/** A week of the record as the board would have it: its Johns, each with its live status, and its table. */
export function recordBoard(
  input: Pick<RecordInput, "johns" | "crew" | "memberIds" | "now">,
  week: RecordWeek,
  viewer: RecordViewer,
): WeekBoard {
  const crew = input.crew ?? [];
  const assignments: AssignmentRow[] = input.johns
    .filter((j) => j.week_id === week.id)
    .map((j) => ({
      id: j.id,
      week_id: j.week_id,
      // The John it was dealt from, and when an on-call one was flagged, as this week's say.
      john_id: j.john_id ?? null,
      flagged_at: j.flagged_at ?? null,
      user_id: j.user_id,
      name: j.name,
      points: j.points,
      needs_photo: false,
      due_at: j.due_at,
      original_due_at: null,
      group_name: j.group_name ?? null,
      done_at: j.done_at,
      photo_path: j.photo_path ?? null,
      outcome: j.outcome as AssignmentRow["outcome"],
      excused: j.excused,
      covered_by: j.covered_by,
      job_id: j.job_id ?? null,
      absent_at: j.absent_at ?? null,
      // Said as this week's are: done for its holder, or done early as its next turn.
      claimed: j.claimed,
      done_early: j.done_early,
      // A roll call sits on the place it was ticked from.
      crew: crew.filter((c) => c.assignment_id === j.id).map(({ user_id, is_helper, points }) => ({ user_id, is_helper, points })),
    }));
  return buildWeekBoard({
    week,
    assignments,
    disputes: [],
    memberIds: input.memberIds,
    userId: viewer.userId,
    everDealt: true,
    disputeHours: viewer.disputeHours,
    now: input.now,
  });
}

/**
 * A week's Johns, earliest due first: this week's from the board, as Week
 * shows them (open questions, votes and all), any other from the record.
 */
export function recordWeekItems(
  input: Pick<RecordInput, "johns" | "crew" | "memberIds" | "now">,
  week: RecordWeek,
  { board, viewer }: { board: WeekBoard | null; viewer: RecordViewer },
): BoardItem[] {
  if (board?.week?.id === week.id) return board.items.filter((i) => !i.carried);
  return recordBoard(input, week, viewer).items;
}

/** Someone's Johns among a week's: dealt to them, covered by them, or done with them by roll call. */
export function whoseJohns<T extends Pick<BoardItem, "userId" | "coveredBy" | "crew">>(items: readonly T[], who: string): T[] {
  return items.filter((i) => i.userId === who || i.coveredBy === who || (i.crew?.people.some((p) => p.userId === who) ?? false));
}

/**
 * A week's Johns in a line, beside its heading: "5 done, 2 missed". While
 * the week runs it says what Week's bar does ("3 done, 1 overdue, 4 to go");
 * once it has ended, nothing in it can still be done on time, so overdue
 * reads missed.
 */
export function recordWeekLine(items: readonly { status: LiveStatus }[], ended: boolean, words: Words): string {
  return weekSummary(items, words)
    .parts.filter((p) => p.count > 0)
    .map((p) => words("week.summary.part", { count: p.count, label: ended && p.part === "overdue" ? words("week.record.missedPart") : p.label }))
    .join(", ");
}

/** A week's heading on the Track record: "This week" while it runs, otherwise its days ("23–29 Nov"). */
export function recordWeekLabel(week: RecordWeek, input: Pick<RecordInput, "now" | "zone">, words: Words): string {
  if (Date.parse(week.ends_at) > input.now.getTime()) return words("week.record.thisWeek");
  return weekRange(new Date(week.starts_at), new Date(week.ends_at), input.zone, words);
}
