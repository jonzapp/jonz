/**
 * Your Johns this week, by email (docs/specs/week-email.md): each week, once
 * it's dealt, everyone whose reminders are off on every device gets the
 * Johns they were dealt, when each is due and what they're on call for. The
 * same week Today shows, for someone who doesn't open the app to look
 * (improvement 2 of the review by the app's goals, which Glyn picked on
 * 26 Dec 2026).
 */

import type { HouseKind } from "./domain";
import { renderEmail, type EmailMessage } from "./email";
import { dateIn, firstName, weekdayName } from "./format";
import { LEGAL } from "./legal";
import type { Language } from "./locales";
import { wordsFor } from "./words-for";

/** Settings, asked to stop this email: the page turns it off as it opens (the app's email-rows.tsx). */
export const STOP_WEEK_EMAIL = "week-email";
const STOP_URL = `${LEGAL.site}/you?stop=${STOP_WEEK_EMAIL}`;

/** What someone was dealt this week. */
export interface WeekEmailFacts {
  house: { name: string; kind: HouseKind };
  /** The day the house's week starts on, 1 (Monday) to 7: the day this comes. */
  weekStarts: number;
  /** Their Johns still to do, in the order they fall due. */
  johns: readonly { name: string; dueAt: Date }[];
  /** The Johns they're on call for. */
  onCall: readonly string[];
}

/** Who it's to: their name, their language and the zone their times are said in. */
export interface WeekEmailReader {
  name: string | null;
  language?: Language;
  zone: string;
}

/** One person's week, or null with nothing to say: no Johns and not on call. */
export function weekEmail({ house, weekStarts, johns, onCall }: WeekEmailFacts, reader: WeekEmailReader): EmailMessage | null {
  if (johns.length === 0 && onCall.length === 0) return null;
  const words = wordsFor(reader.language ?? "en", house.kind);
  const name = reader.name?.trim() ? firstName(reader.name) : null;
  const lead = words("email.week.lead", { named: name !== null, name: name ?? "", n: johns.length, house: house.name });
  const due = (at: Date) => words("common.date.weekdayTime", { day: dateIn(at, "weekday", reader.zone, words), time: dateIn(at, "time", reader.zone, words) });
  return renderEmail({
    language: reader.language,
    subject: words("email.week.subject", { house: house.name }),
    preheader: johns.length > 0 ? johns.map((j) => `${j.name} ${due(j.dueAt)}`).join(", ") : lead,
    headline: words("email.week.headline"),
    lead,
    blocks: [
      {
        type: "rows",
        rows: [...johns.map((j) => [j.name, due(j.dueAt)] as const), ...onCall.map((john) => [words("today.onCall.section"), john] as const)],
      },
      { type: "button", label: words("email.message.open"), url: `${LEGAL.site}/today` },
    ],
    why: words("email.week.why", { day: weekdayName(weekStarts, words) }),
    unsubscribe: { label: words("email.week.stop"), url: STOP_URL },
  });
}
