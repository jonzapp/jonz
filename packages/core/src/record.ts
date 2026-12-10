/**
 * The track record: who does their Johns, week by week, and where each
 * person's points come from. Opened from Week.
 *
 * The grid has one square per week per person (on Week, one per John that
 * week), coloured by the worst thing in it: missed, then late; then covering
 * for someone, a good thing worth seeing; then all on time. A week with
 * nothing handed to someone is away if they were, blank if not.
 *
 * The breakdown adds up one person's lines of the house's ledger over the
 * span (house_record's points, from house_ledger_points: one ledger, part
 * 2), never working them out again: their share comes off, then each John
 * counts for whoever did it. A miss counts for nobody, a cover for the
 * coverer, an open John for its holder. A skip counts for nobody, and the
 * share comes off smaller by its part. A John ticked by roll call (crew.ts)
 * counts for everyone on it, their share each, helpers included (a "Helped"
 * line); a holder it left off has a miss.
 */

import { awayDays, type AwayPeriod } from "./away";
import { andNames } from "./crew";
import { dayLabel } from "./format";
import { noWeeksLine, recordMonth, spanRange, startedWeeks } from "./record-range";
import { IMMUNITY_CAP, IMMUNITY_EVERY } from "./streak";
import { localDate, monthOf } from "./week";
import type { Words } from "./words-for";

export { noWeeksLine, recordMonth, startedWeeks } from "./record-range";

/** A week or a month, back to the house's first week (Year went on 7 Dec 2026: Glyn scans month by month). */
export const RECORD_SPANS = ["week", "month"] as const;
export type RecordSpan = (typeof RECORD_SPANS)[number];

/** A span from a link's `?span=`, or this month (an old link's `all` and `year` too). */
export function readSpan(param: unknown): RecordSpan {
  return (RECORD_SPANS as readonly unknown[]).includes(param) ? (param as RecordSpan) : "month";
}

/** A square's colour, by the worst thing in it. */
/** `letOff`: an admin let them off it (a reset); `skipped`: a skip used, a week an admin skipped, or away with nobody home to take it. */
export type RecordMark = "missed" | "late" | "covered" | "clean" | "letOff" | "skipped" | "open" | "away" | "none";

export interface RecordWeek {
  id: string;
  starts_on: string;
  starts_at: string;
  ends_at: string;
  /** An admin skipped it: it counts for nothing, and shows grey. */
  skipped_at?: string | null;
}

export interface RecordJohn {
  id: string;
  week_id: string;
  user_id: string;
  name: string;
  points: number;
  due_at: string;
  done_at: string | null;
  outcome: string | null;
  excused: boolean;
  covered_by: string | null;
  /** covered_by did it before its cover opened (a claim): it doesn't count against its holder. */
  claimed?: boolean;
  /** The John on the list it was dealt from, when read. */
  john_id?: string | null;
  /** Done before any deal handed it out, as its John's next turn (claims.md, part 4), when read. */
  done_early?: boolean;
  /** A John done together's job, when read (crew.ts). */
  job_id?: string | null;
  /** When its roll call left its holder off, when read. */
  absent_at?: string | null;
  /** Its photo receipt, and the group it was dealt to, when read. */
  photo_path?: string | null;
  group_name?: string | null;
  /** An admin changed its result (a reset): its bar is drawn paler. */
  changed_by?: string | null;
  /** When an on-call John was flagged: set on every one of its turns, when read. */
  flagged_at?: string | null;
}

/** Who was on call for an on-call John in a week: `on_call_picks`, with the John's name. */
export interface RecordOnCall {
  week_id: string;
  john_id: string;
  user_id: string;
  name: string;
}

/** A line of the ledger's points for one person: a week's share (assignment_id null) or a John's work. */
export interface RecordPoints {
  week_id: string;
  assignment_id: string | null;
  user_id: string;
  points: number | string;
}

/** Who did a John by roll call: `crew` rows, when read. */
export interface RecordCrew {
  job_id: string;
  assignment_id: string;
  user_id: string;
  is_helper: boolean;
  points: number | string;
}

export interface RecordInput {
  weeks: readonly RecordWeek[];
  shares: readonly { week_id: string; user_id: string; share: number | string }[];
  johns: readonly RecordJohn[];
  /** Roll calls; absent when not read. */
  crew?: readonly RecordCrew[];
  /** Who was on call for each on-call John each week (record-on-call.ts); absent when not read. */
  onCall?: readonly RecordOnCall[];
  /**
   * The ledger's points lines for each person they moved: a week's share,
   * less the part let off (no John), or a John's work. Absent when read
   * from an API from before it (8 Dec 2026), when they all count as 0.
   */
  points?: readonly RecordPoints[];
  away: readonly AwayPeriod[];
  memberIds: readonly string[];
  now: Date;
  zone: string;
}

/**
 * How one John went for whoever held it: a cover by someone else is the
 * holder's miss; a claim by someone else doesn't count for them either way.
 */
export type HeldMark = "clean" | "late" | "missed" | "letOff" | "skipped" | "open";

export function heldMark(j: Pick<RecordJohn, "outcome" | "excused" | "covered_by" | "done_at" | "absent_at" | "changed_by"> & Partial<Pick<RecordJohn, "due_at" | "claimed">>): HeldMark {
  if (j.outcome === "claimed" || (j.claimed && j.covered_by)) return "letOff";
  if (j.outcome === "missed" || j.outcome === "covered" || j.covered_by || j.absent_at) return "missed";
  if (j.outcome === "late") return "late";
  if (j.outcome === "excused" || j.excused) return j.changed_by ? "letOff" : "skipped";
  if (j.outcome === "done") return "clean";
  // A tick counts as done at once (4 Dec), before its questions close: on time, or late if it came after the due time.
  if (j.done_at) return j.due_at && Date.parse(j.done_at) > Date.parse(j.due_at) ? "late" : "clean";
  return "open";
}

const WORST: readonly RecordMark[] = ["missed", "late", "covered", "clean", "letOff", "skipped", "open"];
const SLIPPED: readonly RecordMark[] = ["late", "missed"];

export interface RecordCell {
  key: string;
  mark: RecordMark;
  /** An admin changed something in it. */
  changed?: boolean;
}

export interface RecordCounts {
  onTime: number;
  late: number;
  missed: number;
  /** An admin let them off. */
  letOff: number;
  skipped: number;
  /** Housemates' Johns they covered. */
  covered: number;
  /** Johns they helped with, holding no place in them. */
  helped: number;
}

export interface RecordRow {
  userId: string;
  /** One per week (on Week, per John). */
  cells: RecordCell[];
  counts: RecordCounts;
  /** Of their settled Johns (skips aside), how many were on time, 0 to 100; null with none settled. */
  onTimePct: number | null;
}

/** The key's marks, in the order they read. */
const KEY: readonly RecordMark[] = ["clean", "late", "missed", "covered", "letOff", "skipped", "away", "open"];

/** The marks a grid's rows show, for its key: "Not done yet" only on Week, whose sentence doesn't say it. */
export function keyMarks(rows: readonly Pick<RecordRow, "cells">[], span: RecordSpan): RecordMark[] {
  return KEY.filter((mark) => (span === "week" || mark !== "open") && rows.some((r) => r.cells.some((c) => c.mark === mark)));
}

/** A colour's word in the key: "Late", rather than "Something late", as the sentence above says a bar is its worst. */
export function keyWord(mark: RecordMark, words: Words): string {
  return mark === "open" || mark === "none" ? words(`week.record.marks.${mark}` as const) : words(`week.record.parts.${mark}` as const);
}

export interface TrackRecord {
  span: RecordSpan;
  /** "19–25 Oct", "October 2026". */
  range: string;
  /** The weeks in the span, earliest first. */
  weeks: RecordWeek[];
  /** Best on-time record first; nobody settled yet last. */
  rows: RecordRow[];
}

const weekMonth = (w: RecordWeek, zone: string) => monthOf(new Date(w.starts_at), zone);

/** The weeks a span covers, earliest first: this week, or this month's (as recordMonth counts it). */
export function spanWeeks(weeks: readonly RecordWeek[], span: RecordSpan, now: Date, zone: string): RecordWeek[] {
  const started = startedWeeks(weeks, now);
  if (span === "week") return started.slice(-1);
  const month = recordMonth(weeks, now, zone);
  return started.filter((w) => weekMonth(w, zone) === month);
}

function worst(marks: readonly RecordMark[]): RecordMark {
  for (const m of WORST) if (marks.includes(m)) return m;
  return "none";
}

/**
 * Someone's mark for a week: the worst of their Johns, covering for someone, or away when they had none. The
 * week that's running is an outline, on Today and every record alike, until something in it slips.
 */
function weekMark(input: RecordInput, week: RecordWeek, userId: string): RecordMark {
  const theirs = input.johns.filter((j) => j.week_id === week.id && j.user_id === userId).map((j) => heldMark(j) as RecordMark);
  const running = new Date(week.ends_at).getTime() > input.now.getTime();
  if (week.skipped_at && theirs.length > 0) return running ? "open" : "skipped";
  const covered = input.johns.some((j) => j.week_id === week.id && j.covered_by === userId && j.user_id !== userId);
  const marks: RecordMark[] = covered ? [...theirs, "covered"] : theirs;
  if (marks.length > 0) return running && !marks.some((m) => SLIPPED.includes(m)) ? "open" : worst(marks);
  const lastDay = localDate(new Date(new Date(week.ends_at).getTime() - 1), input.zone);
  return awayDays(input.away, userId, week.starts_on, lastDay).length > 0 ? "away" : "none";
}

export function trackRecord(input: RecordInput, span: RecordSpan, words: Words): TrackRecord {
  const weeks = spanWeeks(input.weeks, span, input.now, input.zone);
  const range = weeks.length > 0 ? spanRange(span, { weeks, zone: input.zone }, words) : noWeeksLine(input, words);
  return { span, range, weeks, rows: recordRows(input, weeks, span) };
}

/** One row per person over `weeks`: a bar per week (per John on Week), their counts and on-time figure. */
export function recordRows(input: RecordInput, weeks: readonly RecordWeek[], span: RecordSpan): RecordRow[] {
  const ids = new Set(weeks.map((w) => w.id));
  const johns = input.johns.filter((j) => ids.has(j.week_id));

  const rows = input.memberIds.map((userId): RecordRow => {
    const held = johns.filter((j) => j.user_id === userId).sort((a, b) => a.due_at.localeCompare(b.due_at));
    const counts: RecordCounts = { onTime: 0, late: 0, missed: 0, letOff: 0, skipped: 0, covered: 0, helped: 0 };
    for (const j of held) {
      const m = heldMark(j);
      if (m === "clean") counts.onTime += 1;
      else if (m !== "open") counts[m] += 1;
    }
    const coveredFor = johns.filter((j) => j.covered_by === userId && j.user_id !== userId);
    counts.covered = coveredFor.length;
    counts.helped = (input.crew ?? []).filter((c) => c.is_helper && c.user_id === userId && johns.some((j) => j.id === c.assignment_id)).length;
    const settled = counts.onTime + counts.late + counts.missed;

    const cells: RecordCell[] =
      span === "week"
        ? [
            ...held.map((j) => ({ key: j.id, mark: heldMark(j) as RecordMark, changed: Boolean(j.changed_by) })),
            ...coveredFor.map((j) => ({ key: `covered:${j.id}`, mark: "covered" as const })),
          ]
        : weeks.map((w) => ({
            key: w.id,
            mark: weekMark(input, w, userId),
            changed: johns.some((j) => j.week_id === w.id && j.user_id === userId && Boolean(j.changed_by)),
          }));

    return { userId, cells, counts, onTimePct: settled > 0 ? Math.round((counts.onTime / settled) * 100) : null };
  });
  rows.sort((a, b) => (b.onTimePct ?? -1) - (a.onTimePct ?? -1));
  return rows;
}

// --- Your weeks, on Today ------------------------------------------------------------------

/** How many weeks Today's Your weeks card shows. */
export const YOUR_WEEKS = 8;

export interface YourWeeks {
  /** Up to YOUR_WEEKS, earliest first, this week last ("open" until something in it slips). */
  marks: RecordMark[];
  /** On time, of the Johns settled in those weeks, 0 to 100; null with none settled. */
  onTimePct: number | null;
  /** A kind word on how it's going: never a telling off. */
  cheer: string;
  /** What the streak earns next. */
  meta: string;
}

const SETTLED: readonly RecordMark[] = ["clean", "covered", "late", "missed"];

/**
 * How your recent weeks went, for Today: a bar per week from the week you
 * started (the last YOUR_WEEKS of them), how many of their Johns were on
 * time, and a kind line. A run of good weeks is cheered; a slip is met with
 * a fresh start, never a scolding. `member` is whose weeks, with their
 * streak and skips as the House page counts them (streak.ts). Null before
 * anything is dealt to them.
 */
export function yourWeeks(
  input: RecordInput,
  member: { userId: string; streak: number; immunityTokenCount: number },
  words: Words,
): YourWeeks | null {
  const { userId } = member;
  const started = startedWeeks(input.weeks, input.now);
  const marks = started.map((w) => weekMark(input, w, userId));
  // From the first week with something in it for you: the weeks before you joined aren't yours.
  const from = marks.findIndex((m) => m !== "none" && m !== "away");
  if (from < 0) return null;
  const mine = started.slice(from).slice(-YOUR_WEEKS);
  const shown = marks.slice(from).slice(-YOUR_WEEKS);
  const last = mine[mine.length - 1];
  const running = new Date(last.ends_at).getTime() > input.now.getTime();

  const ids = new Set(mine.map((w) => w.id));
  const held = input.johns.filter((j) => ids.has(j.week_id) && j.user_id === userId).map(heldMark);
  const onTime = held.filter((m) => m === "clean").length;
  const settled = held.filter((m) => m === "clean" || m === "late" || m === "missed").length;

  const finished = (running ? shown.slice(0, -1) : shown).filter((m) => SETTLED.includes(m));
  const lastFour = finished.slice(-4);
  const cheer =
    finished.length === 0
      ? words('today.weeks.first')
      : SLIPPED.includes(finished[finished.length - 1])
        ? lastFour.filter((m) => SLIPPED.includes(m)).length > 1
          ? words('today.weeks.slipping')
          : words('today.weeks.slipped')
        : member.streak > 0 && member.streak >= finished.length && finished.length <= 3
          ? words('today.weeks.goodStart', { weeks: member.streak })
          : words('today.weeks.going', { weeks: Math.max(member.streak, 1) });
  const meta =
    member.immunityTokenCount >= IMMUNITY_CAP
      ? words('people.person.fullImmunity', { n: IMMUNITY_CAP })
      : member.streak > 0
        ? words('people.person.nextImmunity', { weeks: IMMUNITY_EVERY - (member.streak % IMMUNITY_EVERY) })
        : words('today.weeks.earnSkip', { weeks: IMMUNITY_EVERY });
  return { marks: shown, onTimePct: settled > 0 ? Math.round((onTime / settled) * 100) : null, cheer, meta };
}

// --- One person's breakdown ---------------------------------------------------------------

export interface BreakdownJohn {
  id: string;
  name: string;
  /** "Tue 6 Oct". */
  day: string;
  points: number;
  /** "Ana covered it", "for Ben", "5h late"; null when there's nothing to add. */
  note: string | null;
}

export type BreakdownKey = "share" | "onTime" | "late" | "letOff" | "skipped" | "open" | "missed" | "covered" | "helped";

export interface BreakdownLine {
  key: BreakdownKey;
  /** What it adds to their balance (the share is below zero; a miss adds nothing). */
  points: number;
  johns: BreakdownJohn[];
}

export interface Breakdown {
  userId: string;
  range: string;
  /** How many weeks the span holds. */
  weeks: number;
  /** Only the lines with something in them, in the order they add up. */
  lines: BreakdownLine[];
  /** The lines added up: work done minus share, over the span. */
  total: number;
}

const BREAKDOWN_ORDER: readonly BreakdownKey[] = ["share", "onTime", "late", "letOff", "skipped", "open", "missed", "covered", "helped"];

/** What one person's share of the span's weeks came to (below zero), as the ledger's share lines say. */
function spanShare(input: RecordInput, weeks: ReturnType<typeof spanWeeks>, userId: string): number {
  const ids = new Set(weeks.map((w) => w.id));
  return (input.points ?? [])
    .filter((p) => p.assignment_id === null && p.user_id === userId && ids.has(p.week_id))
    .reduce((sum, p) => sum + Number(p.points), 0);
}

/** What each person's work came to on each job (a John, or the places of one done together), as the ledger's lines say. */
function workByJob(input: RecordInput): Map<string, number> {
  const jobOf = new Map(input.johns.map((j) => [j.id, j.job_id ?? j.id]));
  const out = new Map<string, number>();
  for (const p of input.points ?? []) {
    const job = p.assignment_id === null ? undefined : jobOf.get(p.assignment_id);
    if (job === undefined) continue;
    const key = `${job}|${p.user_id}`;
    out.set(key, (out.get(key) ?? 0) + Number(p.points));
  }
  return out;
}

/** One person's breakdown as it's added up. */
interface Tally {
  input: RecordInput;
  userId: string;
  /** The ledger's work by job and person (workByJob). */
  work: Map<string, number>;
  lines: Map<BreakdownKey, BreakdownLine>;
  nameOf: (userId: string) => string;
  words: Words;
}

/** Who did a John ticked by roll call. */
const crewOf = (tally: Tally, j: RecordJohn) => (tally.input.crew ?? []).filter((c) => c.job_id === (j.job_id ?? j.id));

/** Who else did it: "with Sam and Mo", or null. */
function doneWith(tally: Tally, j: RecordJohn): string | null {
  const others = crewOf(tally, j).filter((c) => c.user_id !== tally.userId).map((c) => tally.nameOf(c.user_id));
  return others.length ? tally.words('week.record.doneWith', { names: andNames(others, tally.words) }) : null;
}

/** Adds a John to one of the breakdown's lines, with what it says beside it. */
function addJohn(tally: Tally, j: RecordJohn, to: { key: BreakdownKey; note: string | null }) {
  const { userId, input } = tally;
  const line = tally.lines.get(to.key)!;
  // What it adds is what the ledger says their work on it came to: nothing
  // for a miss or in a skipped week, their share of a John ticked by roll
  // call they were on.
  const earned = tally.work.get(`${j.job_id ?? j.id}|${userId}`) ?? 0;
  const mine = crewOf(tally, j).some((c) => c.user_id === userId);
  line.points += earned;
  line.johns.push({ id: j.id, name: j.name, day: dayLabel(new Date(j.due_at), input.zone, tally.words), points: mine ? round(earned) : j.points, note: to.note });
}

/** A John they held: onto the line for how it went. */
function addHeld(tally: Tally, j: RecordJohn) {
  const { nameOf, words } = tally;
  const m = heldMark(j);
  if (m === "missed") {
    const note = j.covered_by ? words('week.record.coveredIt', { name: nameOf(j.covered_by) }) : j.absent_at ? words('week.record.leftOff') : null;
    addJohn(tally, j, { key: "missed", note });
  } else if (m === "clean") addJohn(tally, j, { key: "onTime", note: doneWith(tally, j) });
  else if (m === "late") addJohn(tally, j, { key: "late", note: doneWith(tally, j) });
  else if (m === "letOff") addJohn(tally, j, { key: "letOff", note: letOffWhy(tally, j) });
  else if (m === "skipped") addJohn(tally, j, { key: "skipped", note: skippedWhy(tally, j) });
  else addJohn(tally, j, { key: "open", note: doneWith(tally, j) });
}

/** Why a John they held doesn't count: someone else did it in time (a claim), or an admin let them off. */
function letOffWhy({ nameOf, words }: Tally, j: RecordJohn): string | null {
  if (j.covered_by) return words('week.record.claimedIt', { name: nameOf(j.covered_by) });
  return j.changed_by ? words('week.record.letOffBy', { name: nameOf(j.changed_by) }) : null;
}

/** Why a John counts for nothing: away with nobody home to take it, or a skip used. */
function skippedWhy({ input, userId, words }: Tally, j: RecordJohn): string | null {
  const day = localDate(new Date(j.due_at), input.zone);
  if (awayDays(input.away, userId, day, day).length > 0) return words('week.record.skippedAway');
  return j.outcome === "excused" ? words('week.record.skippedSkip') : null;
}

/** A line's points with its sign: "+10", "−15", "0"; to a tenth, since shares come in thirds. */
export function signedPoints(points: number): string {
  const rounded = Math.round(points * 10) / 10;
  if (rounded === 0) return "0";
  return rounded > 0 ? `+${rounded}` : `−${Math.abs(rounded)}`;
}

function round(points: number): number {
  return Math.round(points * 100) / 100;
}

export function recordBreakdown(
  input: RecordInput,
  span: RecordSpan,
  userId: string,
  nameOf: (userId: string) => string, words: Words,
): Breakdown {
  const weeks = spanWeeks(input.weeks, span, input.now, input.zone);
  const ids = new Set(weeks.map((w) => w.id));
  const johns = input.johns.filter((j) => ids.has(j.week_id)).sort((a, b) => a.due_at.localeCompare(b.due_at));
  const lines = new Map<BreakdownKey, BreakdownLine>(BREAKDOWN_ORDER.map((key) => [key, { key, points: 0, johns: [] }]));
  lines.get("share")!.points = round(spanShare(input, weeks, userId));
  const tally: Tally = { input, userId, work: workByJob(input), lines, nameOf, words };

  for (const j of johns) {
    if (j.user_id === userId) addHeld(tally, j);
    else if (j.covered_by === userId) addJohn(tally, j, { key: "covered", note: words('week.record.coveredFor', { name: nameOf(j.user_id) }) });
  }
  // Helping: a John ticked from a place they didn't hold.
  for (const c of input.crew ?? []) {
    if (!c.is_helper || c.user_id !== userId) continue;
    const j = johns.find((x) => x.id === c.assignment_id);
    if (j) addJohn(tally, j, { key: "helped", note: doneWith(tally, j) });
  }

  const kept = BREAKDOWN_ORDER.map((key) => lines.get(key)!).filter((l) => l.key === "share" || l.johns.length > 0);
  return {
    userId,
    range: weeks.length > 0 ? spanRange(span, { weeks, zone: input.zone }, words) : noWeeksLine(input, words),
    weeks: weeks.length,
    lines: kept,
    total: round(kept.reduce((sum, l) => sum + l.points, 0)),
  };
}
