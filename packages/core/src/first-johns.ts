import { dateIn } from "./format";
import type { RecordInput } from "./record";
import type { MyPrefs } from "./steady-prefs";
import type { NextUpState } from "./today";
import type { Words } from "./words-for";

// Someone's first days in a house, before their first Johns: what Today
// says in Next up's place, so whoever takes an invite knows when it starts
// and what's worth doing until then (docs/style/states.md, Tours). Pure:
// the Track record's rows and the week's own state come in.

/**
 * Whether someone has never had a John here. The Track record's rows reach
 * back to the house's first week, so nothing in them is nothing ever. No
 * weeks at all says nothing either way (they weren't read, or don't agree
 * with a week that's running).
 */
export function neverHadJohn(record: Pick<RecordInput, "weeks" | "johns">, userId: string): boolean {
  return record.weeks.length > 0 && !record.johns.some((j) => j.user_id === userId);
}

/** What someone new is waiting for: the house's first deal, or its next one. */
export type FirstJohns = Extract<NextUpState, { kind: "waiting" | "clear" }>;

/**
 * Whether Today is waiting for someone's first Johns: before the house's
 * first deal, or in a week with nothing in it for someone who has never had
 * one. "reading" while only the record can say which. A week off for
 * someone who has had Johns isn't it.
 */
export function firstJohns(
  state: NextUpState,
  record: { rows: Pick<RecordInput, "weeks" | "johns"> | null; reading: boolean },
  userId: string,
): FirstJohns | "reading" | null {
  if (state.kind === "waiting") return state;
  if (state.kind !== "clear" || !state.nothingYours) return null;
  if (record.rows) return neverHadJohn(record.rows, userId) ? state : null;
  return record.reading ? "reading" : null;
}

/** "Your first Johns come Mon 28 Dec", or "… once Sam deals them" before the house's first deal. */
export function firstJohnsLead(state: FirstJohns, zone: string, words: Words): string {
  if (state.kind === "waiting") return state.admin ? words("today.first.waiting", { admin: state.admin }) : words("today.first.waitingAdmin");
  return words("today.first.come", { day: dateIn(state.until, "weekdayDayMonth", zone, words) });
}

/** Whether someone has said anything about what suits them: a day, a time, or a John either way. */
export function saidPrefs(prefs: MyPrefs): boolean {
  return prefs.days.length > 0 || prefs.bestTime !== null || Object.keys(prefs.rather).length > 0;
}
