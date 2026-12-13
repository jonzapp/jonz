/**
 * The house's month as a picture for its group chat (docs/specs/month-picture.md),
 * plan B's end-of-month card: Who did what, as the monthly report's email
 * draws it (month-report.ts), a line each with a bar a week, and none of
 * the money. Free for every house; the House Pass keeps the full report.
 * Glyn picked "Who did what" on 13 Dec 2026, offered on Today in the
 * month's first week and under a past month on the Track record.
 *
 * Its words and bars come from here; the API draws them (apps/api
 * lib/month-picture), so the picture and the email never disagree.
 */

import type { EmailBarRow, EmailKey } from "./email-bars";
import { firstName, monthNameOf } from "./format";
import type { Language } from "./locales";
import { reportKey, reportLines, type MonthReport } from "./month-report";
import type { RecordInput } from "./record";
import { recordMonth, startedWeeks } from "./record-range";
import { monthOf, previousMonth } from "./week";
import { wordsFor, type Words } from "./words-for";

/** What the picture says, top to bottom, in the language of whoever made it. */
export interface MonthPicture {
  /** "How November went": the page title, in caps on the picture. */
  heading: string;
  /** "Flat 3: 43 Johns done, 41 on time." */
  lead: string;
  /** A line each, best on time first: first name, how their month went, streak, a bar a week. */
  lines: EmailBarRow[];
  /** The Track record's key, with only the colours the lines use. */
  key: EmailKey;
  /** The picture in words, for someone who can't see it. */
  alt: string;
  /** "jonz-flat-3-2026-11.png". */
  fileName: string;
}

/** The month's picture, in `language`. Housemates go by first name, as in the app's sentences. */
export function monthPicture(report: MonthReport, language: Language): MonthPicture {
  const { house, month } = report.facts;
  const words = wordsFor(language, house.kind);
  const monthName = monthNameOf(Number(month.slice(5)) - 1, words);
  const tally = words("email.month.tally", { done: report.done, onTime: report.onTime });
  const nameOf = shortNames(report, words);
  return {
    heading: words("email.month.headline", { month: monthName }),
    lead: words("week.picture.lead", { house: house.name, tally }),
    lines: reportLines(report, words, nameOf),
    key: reportKey(report, words),
    alt: words("week.picture.alt", { month: monthName, house: house.name, tally }),
    fileName: `jonz-${slug(house.name)}${month}.png`,
  };
}

/**
 * Each person's first name, or their whole name where two on the picture
 * share a first name; someone whose account is gone is "Someone who left".
 */
function shortNames(report: MonthReport, words: Words): (userId: string) => string {
  const full = new Map(report.people.map((p) => [p.userId, report.facts.names.get(p.userId)]));
  const firsts = [...full.values()].filter((n): n is string => !!n).map(firstName);
  return (userId) => {
    const name = full.get(userId);
    if (!name) return words("common.shell.formerHousemate");
    const first = firstName(name);
    return firsts.filter((f) => f === first).length > 1 ? name.trim() : first;
  };
}

/** "Flat 3" as "flat-3-", plain letters and digits only; nothing for a name with none. */
function slug(name: string): string {
  const plain = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return plain ? `${plain.slice(0, 40).replace(/-+$/, "")}-` : "";
}

/** The house's weeks, the time and its zone: what says whether a month is over. */
type Dated = Pick<RecordInput, "weeks" | "now" | "zone">;

/**
 * Whether `month`'s picture can be made at `now`: a month before the one
 * the Track record calls this one (record-range.ts), so every week that
 * started in it has ended, with at least one week in it.
 */
export function pictureReady({ weeks, now, zone }: Dated, month: string): boolean {
  if (month >= recordMonth(weeks, now, zone)) return false;
  return startedWeeks(weeks, now).some((w) => monthOf(new Date(w.starts_at), zone) === month);
}

/**
 * The month Today offers a picture of: last month, while this month's first
 * week is going on (the week after last month's own last week ended, which
 * may run into this month). Null at any other time, before any week, or
 * when last month had none.
 */
export function pictureMonth(dated: Dated): string | null {
  const { weeks, now, zone } = dated;
  const started = startedWeeks(weeks, now);
  const going = started.find((w) => new Date(w.ends_at).getTime() > now.getTime());
  if (!going) return null;
  const month = monthOf(new Date(going.starts_at), zone);
  const first = started.find((w) => monthOf(new Date(w.starts_at), zone) === month);
  if (first?.id !== going.id) return null;
  const last = previousMonth(month);
  return pictureReady(dated, last) ? last : null;
}
