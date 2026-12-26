// How your last few weeks went, for Today's Your weeks card: a bar a week, how much was on time, and a kind line.
import { heldMark, SLIPPED, startedWeeks, weekMark, type RecordInput, type RecordMark, type RecordWeek } from "./record";
import { IMMUNITY_CAP, IMMUNITY_EVERY } from "./streak";
import type { Words } from "./words-for";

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

/** Whether someone has done all their Johns in a week: at least one, all on time, bar any they were let off. */
function allDone(input: RecordInput, week: RecordWeek, userId: string): boolean {
  const marks = input.johns.filter((j) => j.week_id === week.id && j.user_id === userId).map(heldMark);
  return marks.includes("clean") && marks.every((m) => m === "clean" || m === "letOff" || m === "skipped");
}

/** The line after a week that slipped: a fresh start to make, or one made once this week is done. */
function afterSlip(finished: readonly RecordMark[], done: boolean, words: Words): string {
  if (done) return words('today.weeks.freshStart');
  const slips = finished.slice(-4).filter((m) => SLIPPED.includes(m)).length;
  return slips > 1 ? words('today.weeks.slipping') : words('today.weeks.slipped');
}

/**
 * How your recent weeks went, for Today: a bar per week from the week you
 * started (the last YOUR_WEEKS of them), how many of their Johns were on
 * time, and a kind line. A run of good weeks is cheered; a slip is met with
 * a fresh start, never a scolding, and once this week's Johns are all done
 * the line says so. `member` is whose weeks, with their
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
  const cheer =
    finished.length === 0
      ? words('today.weeks.first')
      : SLIPPED.includes(finished[finished.length - 1])
        ? afterSlip(finished, running && allDone(input, last, userId), words)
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
