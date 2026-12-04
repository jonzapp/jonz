/**
 * The Track record's heading line, for the weeks a span holds or for none:
 * split from record.ts, which adds the weeks up.
 */

import { dateIn, dayLabel, monthLabel, weekRange } from "./format";
import type { RecordInput, RecordSpan, RecordWeek } from "./record";
import { monthOf } from "./week";
import type { Words } from "./words-for";

/** The weeks that have started, earliest first. */
export function startedWeeks(weeks: readonly RecordWeek[], now: Date): RecordWeek[] {
  return [...weeks].sort((a, b) => a.starts_on.localeCompare(b.starts_on)).filter((w) => new Date(w.starts_at).getTime() <= now.getTime());
}

/**
 * The grid's heading with no week in its span: before week 1 starts, the
 * day it does ("Week 1 starts Mon 7 Dec"); early in a month whose first
 * week began in the last one, "Nothing yet in December"; with nothing dealt
 * at all, "Nothing dealt yet".
 */
export function noWeeksLine(input: Pick<RecordInput, "weeks" | "now" | "zone">, words: Words): string {
  const { weeks, now, zone } = input;
  if (startedWeeks(weeks, now).length > 0) {
    const [y, m] = monthOf(now, zone).split("-").map(Number);
    return words('week.record.nothingInMonth', { month: dateIn(new Date(Date.UTC(y, m - 1, 15)), "month", "UTC", words) });
  }
  const next = [...weeks].sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0];
  return next ? words('week.record.startsOn', { day: dayLabel(new Date(next.starts_at), zone, words) }) : words('week.record.nothingYet');
}

/** The grid's heading for the weeks a span holds: their dates, the month's name, or how many weeks in a year. */
export function spanRange(span: RecordSpan, { weeks, now, zone }: { weeks: readonly RecordWeek[]; now: Date; zone: string }, words: Words): string {
  const first = weeks[0];
  const last = weeks[weeks.length - 1];
  if (!first || !last) return words('week.record.nothingYet');
  if (span === "week") return weekRange(new Date(first.starts_at), new Date(first.ends_at), zone, words);
  if (span === "month") return monthLabel(monthOf(now, zone), words);
  return words('week.record.yearRange', { weeks: weeks.length });
}
