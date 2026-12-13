/**
 * The monthly house report (docs/specs/month-report.md): early each month,
 * a house with the House Pass gets an email of the month before. Who did
 * what, as the Track record's Month shows that month; everyone's streak as
 * it stands; and the money: what the month came to for each person and
 * who still owes whom (a family's pocket money instead).
 *
 * Each figure is the one the app shows in its own home, worked out by the
 * same rules (record.ts, stake.ts), so the email and the app never
 * disagree. Glyn said yes to it on 11 Nov 2026, and it is one of the three
 * Pass extras he picked on 10 Dec 2026 ("Tuned House Pass").
 */

import { tz } from "@date-fns/tz";
import { getDate, getHours } from "date-fns";

import type { Currency, HouseKind } from "./domain";
import { hi, renderEmail, type EmailBlock, type EmailMessage } from "./email";
import type { EmailBarRow, EmailBarTone, EmailKey } from "./email-bars";
import { monthLabel, monthNameOf } from "./format";
import { LEGAL } from "./legal";
import type { Language } from "./locales";
import { formatMoney, formatSigned } from "./money";
import { keyMarks, keyWord, recordRows, spanWeeks, type RecordCell, type RecordCounts, type RecordInput, type RecordMark } from "./record";
import { settleUp, type Transfer } from "./stake";
import { monthOf, monthWindow, previousMonth } from "./week";
import { wordsFor, type Words } from "./words-for";

/** The hour on the 1st, in the house's time zone, from which last month's report may go. */
const REPORT_HOUR = 9;

/**
 * The month a house's report is about at `now`: the month before, from
 * 09:00 on the 1st in the house's time zone (never in the night), and for
 * the rest of the month if it couldn't go then. Null before 09:00 on the 1st.
 */
export function reportMonth(now: Date, zone: string): string | null {
  const local = { in: tz(zone) };
  if (getDate(now, local) === 1 && getHours(now, local) < REPORT_HOUR) return null;
  return previousMonth(monthOf(now, zone));
}

/** A house that plays for money: its money as the ledger has it (house_ledger_money). */
export interface ReportMoney {
  /** What the month came to for each person, split: above zero they gained. */
  month: ReadonlyMap<string, number>;
  /** What each person still owes (below zero) or is owed, every split month and payment counted. */
  stillOwed: ReadonlyMap<string, number>;
}

/** What a house's report is made from, read once for everyone it goes to. */
export interface ReportFacts {
  /** `yyyy-MM`. */
  month: string;
  house: { name: string; kind: HouseKind; currency: Currency; zone: string };
  /** The house's record as house_record reads it, with who lives here now (`memberIds`). */
  record: Omit<RecordInput, "now" | "zone">;
  /** Everyone it names, living here or not: their name by id. */
  names: ReadonlyMap<string, string>;
  /** Each person living here's streak now: clean weeks in a row. */
  streaks: ReadonlyMap<string, number>;
  /** Who is a parent, in a family: they hold no Johns, so the report lists only kids. */
  parents: ReadonlySet<string>;
  /** A house playing for money's money; null for one that doesn't. */
  money: ReportMoney | null;
  /** A family's pocket money: what each kid earned in the month; null for housemates. */
  pocket: ReadonlyMap<string, number> | null;
}

/** One person's line: who they are and how their month went, with a mark a week as the Track record draws it. */
export interface ReportPerson {
  userId: string;
  counts: RecordCounts;
  cells: RecordCell[];
}

/** The report, before it's put into anyone's words. */
export interface MonthReport {
  facts: ReportFacts;
  /** Johns done in the month (on time, late or covered for someone), and how many on time. */
  done: number;
  onTime: number;
  /** Best on-time record first, as the Track record lists them. */
  people: ReportPerson[];
  /** Who pays whom to settle up, as Settle up lists it. Empty with nothing owed or no money. */
  settle: Transfer[];
}

/** A month with nothing dealt in it has no report. */
export function monthReport(facts: ReportFacts): MonthReport | null {
  // The Track record's Month, as it stood at the month's end (record-period.ts, recordAt).
  const { zone } = facts.house;
  const input: RecordInput = { ...facts.record, now: new Date(monthWindow(facts.month, zone).endsAt.getTime() - 1), zone };
  const weeks = spanWeeks(input.weeks, "month", input.now, zone);
  if (weeks.length === 0) return null;
  // Each week's bar as it ended, the month's last week too (it may end in the next month), as the app draws it now.
  const ended = new Date(Math.max(input.now.getTime(), ...weeks.map((w) => Date.parse(w.ends_at))));
  const people = recordRows({ ...input, now: ended }, weeks, "month")
    .map(({ userId, counts, cells }) => ({ userId, counts, cells }))
    // A parent holds no Johns: a family's report is its kids'.
    .filter((p) => !(facts.parents.has(p.userId) && heldNothing(p.counts)));
  const done = people.reduce((n, p) => n + p.counts.onTime + p.counts.late + p.counts.covered, 0);
  const onTime = people.reduce((n, p) => n + p.counts.onTime, 0);
  const settle = facts.money ? settleUp(facts.money.stillOwed) : [];
  return { facts, done, onTime, people, settle };
}

const heldNothing = (c: RecordCounts) => c.onTime + c.late + c.missed + c.letOff + c.skipped + c.covered + c.helped === 0;

/** Where the month shows in the app: the Track record's Month, at that month. */
export const monthReportUrl = (month: string) => `${LEGAL.site}/week/record?span=month&at=${month}`;

/** Where the email can be turned off: Settings. */
const SETTINGS_URL = `${LEGAL.site}/you`;

// --- In someone's words ----------------------------------------------------------------------

/** Whoever reads it: their own lines say "You". */
export interface ReportReader {
  userId: string;
  name: string | null;
  language?: Language;
}

/** How someone's month went, in a line: "11 Johns: 10 on time, 1 late. Covered 2 for others." */
function didLine(c: RecordCounts, words: Words): string {
  const held = c.onTime + c.late + c.missed;
  const parts: string[] = [];
  if (held > 0) {
    const how =
      c.late + c.missed === 0
        ? words("email.month.allOnTime")
        : [
            c.onTime > 0 ? words("email.month.onTime", { n: c.onTime }) : null,
            c.late > 0 ? words("email.month.late", { n: c.late }) : null,
            c.missed > 0 ? words("email.month.missed", { n: c.missed }) : null,
          ]
            .filter(Boolean)
            .join(", ");
    parts.push(words("email.month.held", { n: held, how }));
  }
  if (c.covered > 0) parts.push(words("email.month.covered", { n: c.covered }));
  if (c.helped > 0) parts.push(words("email.month.helped", { n: c.helped }));
  return parts.length > 0 ? parts.join(" ") : words("email.month.none");
}

/** The report, the person reading it, and their words. */
interface Telling {
  report: MonthReport;
  reader: ReportReader;
  words: Words;
}

/** "November", in the reader's language. */
const nameOfMonth = (month: string, words: Words) => monthNameOf(Number(month.slice(5)) - 1, words);

/** Someone as the reader sees them: "You", or their name. */
function nameFor(userId: string, { report, reader, words }: Telling): string {
  if (userId === reader.userId) return words("email.month.you");
  return report.facts.names.get(userId) ?? words("common.shell.formerHousemate");
}

/** Someone's streak as it stands, as their page says it; none for someone who has left. */
function streakOf(userId: string, report: MonthReport, words: Words): string | undefined {
  if (!report.facts.streaks.has(userId)) return undefined;
  const weeks = report.facts.streaks.get(userId) ?? 0;
  return weeks > 0 ? words("people.person.streak", { weeks }) : words("people.person.noStreak");
}

/** Each mark's colour, as the app's WeekStrip draws it (week-strip.tsx). */
const TONE_OF: Record<RecordMark, EmailBarTone> = {
  clean: "good",
  late: "hivis",
  missed: "hazard",
  covered: "ink",
  letOff: "grey",
  skipped: "grey",
  away: "grey",
  open: "outline",
  none: "faint",
};

/**
 * Who did what, as the Track record's Month draws it, a line each (best on
 * time first), each named by `nameOf`: the email says "You" for its reader,
 * the month's picture first names (month-picture.ts).
 */
export function reportLines(report: MonthReport, words: Words, nameOf: (userId: string) => string): EmailBarRow[] {
  return report.people.map((p) => ({
    title: nameOf(p.userId),
    meta: didLine(p.counts, words),
    side: streakOf(p.userId, report, words),
    bars: p.cells.map((c) => TONE_OF[c.mark]),
  }));
}

/** The Track record's key under the lines: its sentence, and a word for each colour shown. */
export function reportKey(report: MonthReport, words: Words): EmailKey {
  return {
    about: words("week.record.introPast"),
    items: keyMarks(report.people, "month").map((mark) => ({ tone: TONE_OF[mark], label: keyWord(mark, words) })),
  };
}

/** Who did what, as the Track record's Month draws it: a bar a week each, then the key. */
function recordBlocks(t: Telling): EmailBlock[] {
  const { report, words } = t;
  return [
    { type: "text", text: words("email.month.whoHead"), strong: true },
    { type: "bars", rows: reportLines(report, words, (userId) => nameFor(userId, t)) },
    { type: "key", ...reportKey(report, words) },
  ];
}

/** "You owe Ivy", "Ben owes you", "Ben owes Ivy". */
function owesLabel(transfer: Transfer, { report, reader, words }: Telling): string {
  // Someone who has gone is "Someone who left" to start a line, "someone who left" after it.
  const name = (id: string, first: boolean) =>
    report.facts.names.get(id) ?? words(first ? "common.shell.formerHousemate" : "house.page.formerHousemate");
  if (transfer.from === reader.userId) return words("email.month.youOwe", { name: name(transfer.to, false) });
  if (transfer.to === reader.userId) return words("email.month.owesYou", { name: name(transfer.from, true) });
  return words("email.month.owes", { from: name(transfer.from, true), to: name(transfer.to, false) });
}

/** The money, as a Settle up card: what the month came to for each person, then who still owes whom. */
function moneyBlocks(t: Telling): EmailBlock[] {
  const { report, reader, words } = t;
  const { money, house, month } = report.facts;
  if (!money) return [];
  const monthName = nameOfMonth(month, words);
  const cameTo = [...money.month]
    .filter(([, amount]) => amount !== 0)
    .sort(([, a], [, b]) => b - a)
    .map(([id, amount]) => `${nameFor(id, t)} ${formatSigned(amount, house.currency, words)}`);
  const rows = report.settle.map((transfer) => ({
    label: owesLabel(transfer, t),
    value: formatMoney(transfer.amount, house.currency, words),
    owing: transfer.from === reader.userId,
  }));
  const came = cameTo.length > 0 ? words("email.month.cameTo", { month: monthName, people: cameTo.join(", ") }) : words("email.month.clean", { month: monthName });
  return [{ type: "card", title: words("house.page.settleUp"), text: rows.length > 0 ? came : `${came} ${words("email.month.even")}`, rows }];
}

/** A family's pocket money: what each kid earned in the month. */
function pocketBlocks(t: Telling): EmailBlock[] {
  const { report, words } = t;
  const { pocket, house, month } = report.facts;
  if (!pocket) return [];
  const monthName = nameOfMonth(month, words);
  const rows = [...pocket]
    .filter(([, amount]) => amount > 0)
    .map(([id, amount]) => ({ label: nameFor(id, t), value: formatMoney(amount, house.currency, words) }));
  return [{ type: "card", title: words("email.month.pocketHead", { month: monthName }), text: rows.length > 0 ? undefined : words("email.month.noPocket"), rows }];
}

/** The report as one person's email, in their language. */
export function monthReportEmail(report: MonthReport, reader: ReportReader): EmailMessage {
  const { house, month } = report.facts;
  const words = wordsFor(reader.language ?? "en", house.kind);
  const monthName = nameOfMonth(month, words);
  const tally = words("email.month.tally", { done: report.done, onTime: report.onTime });
  const telling: Telling = { report, reader, words };
  return renderEmail({
    language: reader.language,
    subject: words("email.month.subject", { month: monthName, house: house.name }),
    preheader: tally,
    headline: words("email.month.headline", { month: monthName }),
    lead: tally,
    blocks: [
      { type: "text", text: hi(reader.name, words) },
      { type: "text", text: words("email.month.intro", { house: house.name, month: monthLabel(month, words) }) },
      ...recordBlocks(telling),
      ...moneyBlocks(telling),
      ...pocketBlocks(telling),
      { type: "button", label: words("email.month.open", { month: monthName }), url: monthReportUrl(month) },
    ],
    why: words("email.month.why"),
    unsubscribe: { label: words("email.month.stop"), url: SETTINGS_URL },
  });
}
