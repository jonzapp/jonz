import { describe, expect, it } from "vitest";

import {
  heldMark,
  readSpan,
  lastTwelveMonths,
  yourWeeks,
  recordBreakdown,
  signedPoints,
  spanWeeks,
  trackRecord,
  type RecordInput,
  type RecordJohn,
  type RecordWeek,
} from "./record";
import { recentRecord } from "./recent-record";
import { recordCounts } from "./word-keys";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");

const ZONE = "Europe/London";
// Wednesday 14 Oct 2026, noon in London.
const now = new Date("2026-10-14T11:00:00Z");

/** A Monday-start week, by its Monday. */
function week(startsOn: string): RecordWeek {
  const start = new Date(`${startsOn}T00:00:00+01:00`);
  return {
    id: `w-${startsOn}`,
    starts_on: startsOn,
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + 7 * 86_400_000).toISOString(),
  };
}

const W1 = week("2026-09-28"); // September's last week, starting in September
const W2 = week("2026-10-05");
const W3 = week("2026-10-12"); // this week
const NEXT = week("2026-10-19"); // not started yet

let n = 0;
function john(w: RecordWeek, userId: string, extra: Partial<RecordJohn> = {}): RecordJohn {
  n += 1;
  return {
    id: `a${n}`,
    week_id: w.id,
    user_id: userId,
    name: "Bins",
    points: 2,
    due_at: new Date(new Date(w.starts_at).getTime() + 86_400_000).toISOString(),
    done_at: null,
    outcome: "done",
    excused: false,
    covered_by: null,
    ...extra,
  };
}

function input(johns: RecordJohn[], extra: Partial<RecordInput> = {}): RecordInput {
  return {
    weeks: [W1, W2, W3, NEXT],
    shares: [W1, W2, W3].flatMap((w) => [
      { week_id: w.id, user_id: "ana", share: 2 },
      { week_id: w.id, user_id: "sam", share: "2" },
    ]),
    johns,
    away: [],
    memberIds: ["ana", "sam"],
    now,
    zone: ZONE,
    ...extra,
  };
}

const NAMES: Record<string, string> = { ana: "Ana", sam: "Sam" };
const nameOf = (id: string) => NAMES[id] ?? "?";

describe("spanWeeks", () => {
  it("takes this week, this month's, or the last 12 months' weeks that have started", () => {
    const all = [NEXT, W2, W1, W3];
    expect(spanWeeks(all, "week", now, ZONE)).toEqual([W3]);
    expect(spanWeeks(all, "month", now, ZONE)).toEqual([W2, W3]);
    expect(spanWeeks(all, "year", now, ZONE)).toEqual([W1, W2, W3]);
    // A year back runs to last November, across new year; October last year is too far.
    const old = [week("2025-10-27"), week("2025-11-03"), week("2026-01-05")];
    expect(spanWeeks([...old, ...all], "year", now, ZONE).map((w) => w.starts_on)).toEqual(["2025-11-03", "2026-01-05", "2026-09-28", "2026-10-05", "2026-10-12"]);
  });

  it("reads an old link's All as this month", () => {
    expect(readSpan("all")).toBe("month");
    expect(readSpan("year")).toBe("year");
  });
});

describe("heldMark", () => {
  it("reads a cover by someone else as the holder's miss", () => {
    expect(heldMark({ outcome: "covered", covered_by: "ana", excused: false, done_at: "x" })).toBe("missed");
    expect(heldMark({ outcome: null, covered_by: "ana", excused: false, done_at: "x" })).toBe("missed");
    expect(heldMark({ outcome: "late", covered_by: null, excused: false, done_at: "x" })).toBe("late");
    expect(heldMark({ outcome: "excused", covered_by: null, excused: true, done_at: null })).toBe("skipped");
    expect(heldMark({ outcome: "excused", covered_by: null, excused: true, done_at: null, changed_by: "ana" })).toBe("letOff");
    expect(heldMark({ outcome: null, covered_by: null, excused: false, done_at: null })).toBe("open");
  });

  it("counts a tick as done at once, before its questions close: on time, or late after the due time", () => {
    const due = "2026-10-13T18:00:00Z";
    expect(heldMark({ outcome: null, covered_by: null, excused: false, done_at: "2026-10-13T17:00:00Z", due_at: due })).toBe("clean");
    expect(heldMark({ outcome: null, covered_by: null, excused: false, done_at: "2026-10-13T19:00:00Z", due_at: due })).toBe("late");
  });
});

describe("recentRecord", () => {
  it("gives everyone's last 8 started weeks, a bar a week, counting only those weeks", () => {
    // Ten Mondays back to this week: the first two fall off, next week hasn't started.
    const weeks = Array.from({ length: 10 }, (_, i) => week(new Date(Date.UTC(2026, 7, 10 + i * 7)).toISOString().slice(0, 10)));
    const record = recentRecord(
      input([john(weeks[0], "sam", { outcome: "late" }), john(weeks[2], "sam"), john(weeks[9], "ana", { outcome: null })], { weeks: [...weeks, NEXT] }),
     words);
    expect(record.range).toBe("Last 8 weeks");
    expect(record.weeks.map((w) => w.starts_on)).toEqual(weeks.slice(2).map((w) => w.starts_on));
    const sam = record.rows.find((r) => r.userId === "sam")!;
    expect(sam.cells).toHaveLength(8);
    expect(sam.cells[0].mark).toBe("clean");
    // The late John in the first week is too old to count.
    expect(sam.counts.late).toBe(0);
    expect(sam.onTimePct).toBe(100);
    expect(record.rows.find((r) => r.userId === "ana")!.cells.at(-1)!.mark).toBe("open");
  });

  it("says when week 1 starts, before it does, and nothing's dealt yet before a deal", () => {
    expect(recentRecord(input([], { weeks: [NEXT] }), words).range).toBe("Week 1 starts Mon 19 Oct");
    expect(recentRecord(input([], { weeks: [] }), words).range).toBe("Nothing dealt yet");
  });
});

describe("trackRecord", () => {
  it("gives each person a square per week, the worst thing in it, best on time first", () => {
    const record = trackRecord(
      input([
        john(W1, "sam"),
        john(W2, "sam", { outcome: "late" }),
        john(W2, "sam"),
        john(W3, "sam", { outcome: "covered", covered_by: "ana" }),
        john(W1, "ana"),
        john(W2, "ana"),
        john(W3, "ana", { outcome: null }),
      ]),
      "year",
     words);
    expect(record.range).toBe("Last 12 months, 3 weeks");
    expect(record.rows.map((r) => [r.userId, r.cells.map((c) => c.mark), r.onTimePct])).toEqual([
      // This week is still going and nothing of Ana's has slipped, so it's an outline, as on Today, though she covered Sam's.
      ["ana", ["clean", "clean", "open"], 100],
      ["sam", ["clean", "late", "missed"], 50],
    ]);
    expect(record.rows[1].counts).toEqual({ onTime: 2, late: 1, missed: 1, letOff: 0, skipped: 0, covered: 0, helped: 0 });
    expect(record.rows[0].counts.covered).toBe(1);
  });

  it("says when week 1 starts rather than nothing dealt, and never opens on an empty month", () => {
    // Week 1 dealt to start on the 19th: it says so.
    expect(trackRecord(input([], { weeks: [NEXT] }), "month", words).range).toBe("Week 1 starts Mon 19 Oct");
    // Nothing dealt at all.
    expect(trackRecord(input([], { weeks: [] }), "year", words).range).toBe("Nothing dealt yet");
    // On 2 October the week going on started in September, so it counts there: Month is September, with this week in it.
    const early = trackRecord(input([], { now: new Date("2026-10-02T09:00:00Z") }), "month", words);
    expect(early.weeks).toEqual([W1]);
    expect(early.range).toBe("September 2026");
    expect(trackRecord(input([], { now: new Date("2026-10-02T09:00:00Z") }), "week", words).weeks).toEqual([W1]);
    // Its year ends with September too.
    const year = trackRecord(input([john(W1, "sam")], { now: new Date("2026-10-02T09:00:00Z") }), "year", words);
    expect(year.rows.find((r) => r.userId === "sam")!.months!.at(-1)!.month).toBe("2026-09");
  });

  it("keeps this week an outline while it runs, as Today does, unless something in it has slipped", () => {
    const due = new Date(new Date(W3.starts_at).getTime() + 86_400_000);
    const record = trackRecord(
      input([
        john(W2, "sam"),
        // Sam's fresh tick, its questions still open: done, so the week stays an outline.
        john(W3, "sam", { outcome: null, done_at: new Date(due.getTime() - 3_600_000).toISOString() }),
        john(W2, "ana"),
        // Ana ticked hers an hour late: it has slipped, so the week shows it now.
        john(W3, "ana", { outcome: null, done_at: new Date(due.getTime() + 3_600_000).toISOString() }),
      ]),
      "month",
      words);
    expect(record.rows.find((r) => r.userId === "sam")!.cells.map((c) => c.mark)).toEqual(["clean", "open"]);
    expect(record.rows.find((r) => r.userId === "sam")!.counts.onTime).toBe(2);
    expect(record.rows.find((r) => r.userId === "ana")!.cells.map((c) => c.mark)).toEqual(["clean", "late"]);
  });

  it("marks a week with nothing handed as away when they were, blank when not", () => {
    const record = trackRecord(
      input([john(W2, "ana")], { away: [{ id: "x", userId: "sam", startsOn: "2026-10-06", endsOn: "2026-10-08", note: null }] }),
      "month",
     words);
    expect(record.rows.find((r) => r.userId === "sam")!.cells.map((c) => c.mark)).toEqual(["away", "none"]);
    expect(record.rows.find((r) => r.userId === "sam")!.onTimePct).toBeNull();
  });

  it("on Week, gives a square per John, and one for each cover", () => {
    const record = trackRecord(
      input([john(W3, "sam", { outcome: null }), john(W3, "sam", { outcome: "late" }), john(W3, "ana", { covered_by: "sam", outcome: "covered" })]),
      "week",
     words);
    expect(record.range).toBe("12–18 Oct");
    expect(record.rows.find((r) => r.userId === "sam")!.cells.map((c) => c.mark)).toEqual(["open", "late", "covered"]);
  });

  it("on Week, gives a John an admin let off its own square, apart from a skip used", () => {
    const record = trackRecord(
      input([
        john(W3, "sam", { outcome: "missed" }),
        john(W3, "sam", { outcome: "excused", excused: true, changed_by: "ana" }),
        john(W3, "sam", { outcome: "excused", excused: true }),
      ]),
      "week",
      words,
    );
    const sam = record.rows.find((r) => r.userId === "sam")!;
    expect(sam.cells.map((c) => [c.mark, c.changed])).toEqual([
      ["missed", false],
      ["letOff", true],
      ["skipped", false],
    ]);
    expect(sam.counts).toMatchObject({ missed: 1, letOff: 1, skipped: 1 });
    expect(recordCounts(sam.counts, words)).toBe("0 on time, 1 missed, 1 doesn’t count, 1 skipped");
  });
});

describe("recordBreakdown", () => {
  it("adds up as the deal does: share off, each John for whoever did it, a miss for nobody", () => {
    const b = recordBreakdown(
      input([
        john(W2, "sam", { points: 3 }),
        john(W2, "sam", { outcome: "late", points: 1 }),
        john(W3, "sam", { outcome: "covered", covered_by: "ana", points: 2 }),
        john(W3, "sam", { outcome: "missed", points: 2 }),
        john(W3, "ana", { outcome: "covered", covered_by: "sam", points: 4 }),
        john(W3, "sam", { outcome: null, points: 1 }),
      ]),
      "month",
      "sam",
      nameOf,
     words);
    expect(b.weeks).toBe(2);
    expect(b.lines.map((l) => [l.key, l.points, l.johns.length])).toEqual([
      ["share", -4, 0],
      ["onTime", 3, 1],
      ["late", 1, 1],
      ["open", 1, 1],
      ["missed", 0, 2],
      ["covered", 4, 1],
    ]);
    expect(b.total).toBe(5);
    expect(b.lines.find((l) => l.key === "missed")!.johns.map((j) => j.note)).toEqual([words('week.record.coveredIt', { name: "Ana" }), null]);
    expect(b.lines.find((l) => l.key === "covered")!.johns[0].note).toBe(words('week.record.coveredFor', { name: "Ana" }));
  });

  it("says who let a John off, and why one was skipped", () => {
    const b = recordBreakdown(
      input(
        [
          john(W3, "sam", { outcome: "excused", excused: true, changed_by: "ana" }),
          john(W3, "sam", { outcome: "excused", excused: true }),
          john(W2, "sam", { outcome: null, excused: true }),
        ],
        { away: [{ id: "a", userId: "sam", startsOn: "2026-10-05", endsOn: "2026-10-11", note: null }] },
      ),
      "month",
      "sam",
      nameOf,
      words,
    );
    expect(b.lines.find((l) => l.key === "letOff")!.johns.map((j) => j.note)).toEqual([words('week.record.letOffBy', { name: "Ana" })]);
    expect(b.lines.find((l) => l.key === "skipped")!.johns.map((j) => j.note)).toEqual([words('week.record.skippedAway'), words('week.record.skippedSkip')]);
  });

  it("is just the share, with nothing handed", () => {
    const b = recordBreakdown(input([]), "year", "ana", nameOf, words);
    expect(b.lines).toEqual([{ key: "share", points: -6, johns: [] }]);
    expect(b.total).toBe(-6);
  });
});

describe("after an admin's resets", () => {
  it("dots a changed result, greys a skipped week, and counts the skipped week for nothing", () => {
    const skipped = { ...W2, skipped_at: "2026-10-10T00:00:00Z" };
    const data = input(
      [john(W2, "sam", { outcome: "done", points: 3 }), john(W3, "sam", { outcome: "missed", changed_by: "ana" })],
      { weeks: [W1, skipped, W3, NEXT] },
    );
    const sam = trackRecord(data, "month", words).rows.find((r) => r.userId === "sam")!;
    expect(sam.cells.map((c) => [c.mark, c.changed])).toEqual([
      ["skipped", false],
      ["missed", true],
    ]);
    // W3's share only: W2's share and its 3 points count for nothing.
    expect(recordBreakdown(data, "month", "sam", nameOf, words).total).toBe(-2);
  });
});

describe("readSpan and signedPoints", () => {
  it("reads a span from a link, this month otherwise", () => {
    expect(readSpan("year")).toBe("year");
    expect(readSpan("nonsense")).toBe("month");
    expect(readSpan(undefined)).toBe("month");
  });

  it("signs points to a tenth", () => {
    expect([signedPoints(10), signedPoints(-15), signedPoints(0), signedPoints(-1.3333), signedPoints(0.01)]).toEqual([
      "+10",
      "−15",
      "0",
      "−1.3",
      "0",
    ]);
  });
});

describe("the Year view's month bars", () => {
  it("splits each of the last 12 months by how its weeks went, every week weighing the same", () => {
    const record = trackRecord(
      input([
        john(W1, "sam"),
        john(W2, "sam", { outcome: "late" }),
        john(W2, "sam"),
        john(W3, "sam", { outcome: null }),
        john(W3, "ana", { outcome: "covered", covered_by: "sam" }),
      ]),
      "year",
      words,
    );
    const sam = record.rows.find((r) => r.userId === "sam")!;
    expect(sam.months!.map((m) => m.month)).toEqual(lastTwelveMonths("2026-10"));
    expect(sam.months![0].month).toBe("2025-11");
    // September: one week, all on time.
    expect(sam.months![10].parts).toEqual({ clean: 1 });
    // October: a half-late week, and this week's cover (its open John adds nothing yet).
    expect(sam.months![11].parts).toEqual({ clean: 0.5, late: 0.5, covered: 1 });
    // Before anything was dealt: no parts.
    expect(sam.months![0].parts).toEqual({});
    // Only Year has months.
    expect(trackRecord(input([]), "month", words).rows[0].months).toBeUndefined();
  });

  it("makes a week away all away, and a skipped week all skipped", () => {
    const record = trackRecord(
      input([john(W2, "sam"), john(W1, "ana")], {
        weeks: [W1, { ...W2, skipped_at: "2026-10-09T00:00:00Z" }, W3, NEXT],
        away: [{ id: "a", userId: "ana", startsOn: "2026-10-05", endsOn: "2026-10-11", note: null }],
      }),
      "year",
      words,
    );
    expect(record.rows.find((r) => r.userId === "sam")!.months![11].parts).toEqual({ skipped: 1 });
    expect(record.rows.find((r) => r.userId === "ana")!.months![11].parts).toEqual({ away: 1 });
  });
});

describe("yourWeeks", () => {
  /** Monday weeks back from this one, earliest first. */
  const back = (n: number) => Array.from({ length: n }, (_, i) => week(new Date(Date.UTC(2026, 9, 12 - 7 * (n - 1 - i))).toISOString().slice(0, 10)));
  const run = (outcomes: (string | null)[], member = { streak: 0, immunityTokens: 0 }) => {
    const weeks = back(outcomes.length);
    return yourWeeks(
      input(
        outcomes.flatMap((o, i) => (o === "-" ? [] : [john(weeks[i], "sam", { outcome: o })])),
        { weeks, memberIds: ["sam"] },
      ),
      { userId: "sam", ...member },
      words,
    );
  };

  it("is nothing before anything is dealt to you", () => {
    expect(run(["-", "-"])).toBeNull();
  });

  it("starts someone new on their first week, an outline still to fill", () => {
    const w = run(["-", "-", null])!;
    expect(w.marks).toEqual(["open"]);
    expect(w.onTimePct).toBeNull();
    expect(w.cheer).toBe("Your first week. Each week you finish fills a bar.");
    expect(w.meta).toBe("4 weeks on time in a row earns a skip");
  });

  it("cheers a good start, and a good run", () => {
    expect(run(["done", "done", null], { streak: 2, immunityTokens: 0 })!.cheer).toBe("2 weeks on time so far. Good start.");
    const good = run(["late", "done", "done", "done", "done", "done", "done", "done", "done", null], { streak: 8, immunityTokens: 1 })!;
    // Only the last 8 weeks, this week last.
    expect(good.marks).toEqual(["clean", "clean", "clean", "clean", "clean", "clean", "clean", "open"]);
    expect(good.onTimePct).toBe(100);
    expect(good.cheer).toBe("8 weeks on time in a row. Good going.");
    expect(good.meta).toBe("Next skip in 4 weeks");
    expect(run(["late", "done", null], { streak: 1, immunityTokens: 0 })!.cheer).toBe("On time last week. Keep it going.");
    expect(run(["done", null], { streak: 9, immunityTokens: 2 })!.meta).toBe("2 skips, the most anyone can hold");
  });

  it("meets a slip with a fresh start, never a telling off", () => {
    const one = run(["done", "done", "late", null])!;
    expect(one.cheer).toBe("One week slipped. This week is a fresh start.");
    expect(one.onTimePct).toBe(67);
    expect(run(["done", "missed", "late", null])!.cheer).toBe("A few slipped lately. This week is a fresh start.");
    // Something late this week already shows, not as an outline.
    expect(run(["done", "late"])!.marks).toEqual(["clean", "late"]);
  });
});
