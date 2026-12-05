/**
 * The Track record's heading line, for the weeks a span holds or for none:
 * split from record.ts, which adds the weeks up.
 */

import { dayLabel, monthLabel, weekRange } from "./format";
import type { RecordInput, RecordSpan, RecordWeek } from "./record";
import { monthOf } from "./week";
import type { Words } from "./words-for";

/** The weeks that have started, earliest first. */
export function startedWeeks(weeks: readonly RecordWeek[], now: Date): RecordWeek[] {
  return [...weeks].sort((a, b) => a.starts_on.localeCompare(b.starts_on)).filter((w) => new Date(w.starts_at).getTime() <= now.getTime());
}

/**
 * The month the record calls this one: the month the week going on started
 * in, as a week counts in the month it starts in (Money by month counts it
 * there too). So on 5 December, with this week started on 30 November,
 * Month shows November with this week in it, never an empty December.
 * With no week going on, the calendar month.
 */
export function recordMonth(weeks: readonly RecordWeek[], now: Date, zone: string): string {
  const going = startedWeeks(weeks, now).find((w) => new Date(w.ends_at).getTime() > now.getTime());
  return monthOf(going ? new Date(going.starts_at) : now, zone);
}

/**
 * The grid's heading with no week in its span, which is only before any
 * has started: before week 1 starts, the day it does ("Week 1 starts Mon 7
 * Dec"); with nothing dealt at all, "Nothing dealt yet".
 */
export function noWeeksLine(input: Pick<RecordInput, "weeks" | "now" | "zone">, words: Words): string {
  const { weeks, zone } = input;
  const next = [...weeks].sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0];
  return next ? words('week.record.startsOn', { day: dayLabel(new Date(next.starts_at), zone, words) }) : words('week.record.nothingYet');
}

/** The grid's heading for the weeks a span holds: their dates, the month's name, or how many weeks in a year. */
export function spanRange(span: RecordSpan, { weeks, zone }: { weeks: readonly RecordWeek[]; zone: string }, words: Words): string {
  const first = weeks[0];
  const last = weeks[weeks.length - 1];
  if (!first || !last) return words('week.record.nothingYet');
  if (span === "week") return weekRange(new Date(first.starts_at), new Date(first.ends_at), zone, words);
  if (span === "month") return monthLabel(monthOf(new Date(first.starts_at), zone), words);
  return words('week.record.yearRange', { weeks: weeks.length });
}
