/**
 * Going back in time on the Track record: a span (week, month, year) and
 * where it ends, `at`, back to the house's first week. A past span is read
 * as if it were then: the record's own sums run with `now` moved to the
 * span's last moment, so how a span adds up never changes.
 */

import { monthLabel, weekRange } from "./format";
import { recordMonth, startedWeeks } from "./record-range";
import type { RecordInput, RecordSpan } from "./record";
import { monthOf, monthWindow, previousMonth } from "./week";
import type { Words } from "./words-for";

type Dated = Pick<RecordInput, "weeks" | "now" | "zone">;

/**
 * Where a span ends, from a link's `?at=`: a week's first day (`yyyy-MM-dd`)
 * on Week, a month (`yyyy-MM`) on Month, and on Year the last month of the
 * twelve (`yyyy-12` for a calendar year). Anything else, the span going on
 * now, or a time still to come is now: null.
 */
export function readAt(span: RecordSpan, param: unknown, input: Dated): string | null {
  if (typeof param !== "string") return null;
  if (span === "week") {
    const started = startedWeeks(input.weeks, input.now);
    const i = started.findIndex((w) => w.starts_on === param);
    return i >= 0 && i < started.length - 1 ? param : null;
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(param)) return null;
  return param < recordMonth(input.weeks, input.now, input.zone) ? param : null;
}

/** The record's input as it stood at the end of the span `at` names: as it is, with none. */
export function recordAt<T extends Dated>(input: T, span: RecordSpan, at: string | null): T {
  if (at === null) return input;
  if (span === "week") {
    const week = input.weeks.find((w) => w.starts_on === at);
    return week ? { ...input, now: new Date(week.starts_at) } : input;
  }
  return { ...input, now: new Date(monthWindow(at, input.zone).endsAt.getTime() - 1) };
}

/** One span the record can show, for the Select beside its heading: `at` "" is the one going on now. */
export interface PeriodChoice {
  at: string;
  label: string;
}

/**
 * Every span of one size the house has had, newest first, back to its first
 * week: each week ("This week", then "23–29 Nov"), each month ("December
 * 2026"), or the last 12 months, then each whole year before ("2025").
 */
export function periodChoices(span: RecordSpan, input: Dated, words: Words): PeriodChoice[] {
  const started = startedWeeks(input.weeks, input.now);
  if (started.length === 0) return [];
  if (span === "week") {
    return [...started].reverse().map((w, i) => ({
      at: i === 0 ? "" : w.starts_on,
      label: i === 0 ? words("week.record.thisWeek") : weekRange(new Date(w.starts_at), new Date(w.ends_at), input.zone, words),
    }));
  }
  const nowMonth = recordMonth(input.weeks, input.now, input.zone);
  const firstMonth = monthOf(new Date(started[0].starts_at), input.zone);
  const choices: PeriodChoice[] = [];
  if (span === "month") {
    for (let m = nowMonth; m >= firstMonth; m = previousMonth(m)) choices.push({ at: m === nowMonth ? "" : m, label: monthLabel(m, words) });
    return choices;
  }
  choices.push({ at: "", label: words("week.record.lastYear") });
  for (let y = Number(nowMonth.slice(0, 4)) - 1; y >= Number(firstMonth.slice(0, 4)); y--) choices.push({ at: `${y}-12`, label: String(y) });
  return choices;
}

/** What a past span is called, as its Select names it ("November 2026", "2025"); null for now, which names itself. */
export function periodLabel(choices: PeriodChoice[], at: string | null): string | null {
  if (at === null) return null;
  return choices.find((c) => c.at === at)?.label ?? null;
}
