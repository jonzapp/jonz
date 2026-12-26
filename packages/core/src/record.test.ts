import { describe, expect, it } from "vitest";

import {
  heldMark,
  keyMarks,
  keyWord,
  readSpan,
  recordBreakdown,
  signedPoints,
  spanWeeks,
  trackRecord,
  type RecordInput,
  type RecordJohn,
  type RecordMark,
  type RecordPoints,
  type RecordWeek,
} from "./record";
import { creditedTo, excusedJohn, keptOfWeek } from "./deal";
import { recentRecord } from "./recent-record";
import { recordCounts } from "./word-keys";
import { wordsFor } from "./words-for";
import { yourWeeks } from "./your-weeks";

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

/**
 * The ledger's points lines for a made-up house, as the database works them
 * out (house_ledger_points) and the deal's own rules say: in weeks not
 * skipped, each share less the part let off, and each John to whoever did it.
 */
function ledgerPoints(i: Omit<RecordInput, "points">): RecordPoints[] {
  const counted = i.weeks.filter((w) => !w.skipped_at).map((w) => w.id);
  return counted.flatMap((weekId) => {
    const shares = i.shares.filter((s) => s.week_id === weekId);
    const johns = i.johns.filter((j) => j.week_id === weekId);
    const excused = johns.filter((j) => excusedJohn({ outcome: j.outcome, coveredBy: j.covered_by, excused: j.excused }));
    const kept = keptOfWeek(
      shares.reduce((t, s) => t + Number(s.share), 0),
      excused.reduce((t, j) => t + j.points, 0),
    );
    const work = johns.flatMap((j) => {
      const who = creditedTo({ userId: j.user_id, points: j.points, outcome: j.outcome, coveredBy: j.covered_by, excused: j.excused });
      return who ? [{ week_id: weekId, assignment_id: j.id, user_id: who, points: j.points }] : [];
    });
    return [...shares.map((s) => ({ week_id: weekId, assignment_id: null, user_id: s.user_id, points: -Number(s.share) * kept })), ...work];
  });
}

function input(johns: RecordJohn[], extra: Partial<RecordInput> = {}): RecordInput {
  const made = {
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
  return { points: ledgerPoints(made), ...made };
}

const NAMES: Record<string, string> = { ana: "Ana", sam: "Sam" };
const nameOf = (id: string) => NAMES[id] ?? "?";

describe("spanWeeks", () => {
  it("takes this week, or this month's weeks that have started", () => {
    const all = [NEXT, W2, W1, W3];
    expect(spanWeeks(all, "week", now, ZONE)).toEqual([W3]);
    expect(spanWeeks(all, "month", now, ZONE)).toEqual([W2, W3]);
  });

  it("reads an old link's All or Year as this month", () => {
    expect(readSpan("all")).toBe("month");
    expect(readSpan("year")).toBe("month");
  });
});

describe("the key", () => {
  const rows = (...marks: RecordMark[][]) => marks.map((m) => ({ cells: m.map((mark, i) => ({ key: String(i), mark })) }));

  it("names only the colours the rows show, in the key's order", () => {
    expect(keyMarks(rows(["missed", "clean"], ["covered", "late"]), "month")).toEqual(["clean", "late", "missed", "covered"]);
    expect(keyMarks(rows(["away", "letOff", "skipped"]), "month")).toEqual(["letOff", "skipped", "away"]);
    expect(keyMarks([], "month")).toEqual([]);
  });

  it("names Not done yet only on Week, and never Nothing dealt", () => {
    expect(keyMarks(rows(["open", "none"]), "month")).toEqual([]);
    expect(keyMarks(rows(["open", "none"]), "week")).toEqual(["open"]);
  });

  it("says each colour in a word or two", () => {
    expect(keyWord("clean", words)).toBe("On time");
    expect(keyWord("late", words)).toBe("Late");
    expect(keyWord("letOff", words)).toBe("Doesn’t count");
    expect(keyWord("open", words)).toBe("Not done yet");
    expect(keyWord("none", words)).toBe("Nothing dealt");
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

  it("reads a claim by someone else as not counting for its holder (docs/specs/claims.md)", () => {
    expect(heldMark({ outcome: "claimed", covered_by: "ana", excused: false, done_at: "x" })).toBe("letOff");
    expect(heldMark({ outcome: null, covered_by: "ana", claimed: true, excused: false, done_at: "x" })).toBe("letOff");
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
      "month",
     words);
    expect(record.range).toBe("October 2026");
    expect(record.rows.map((r) => [r.userId, r.cells.map((c) => c.mark), r.onTimePct])).toEqual([
      // This week is still going and nothing of Ana's has slipped, so it's an outline, as on Today, though she covered Sam's.
      ["ana", ["clean", "open"], 100],
      ["sam", ["late", "missed"], 33],
    ]);
    expect(record.rows[1].counts).toEqual({ onTime: 1, late: 1, missed: 1, letOff: 0, skipped: 0, covered: 0, helped: 0 });
    expect(record.rows[0].counts.covered).toBe(1);
  });

  it("says when week 1 starts rather than nothing dealt, and never opens on an empty month", () => {
    // Week 1 dealt to start on the 19th: it says so.
    expect(trackRecord(input([], { weeks: [NEXT] }), "month", words).range).toBe("Week 1 starts Mon 19 Oct");
    // Nothing dealt at all.
    expect(trackRecord(input([], { weeks: [] }), "month", words).range).toBe("Nothing dealt yet");
    // On 2 October the week going on started in September, so it counts there: Month is September, with this week in it.
    const early = trackRecord(input([], { now: new Date("2026-10-02T09:00:00Z") }), "month", words);
    expect(early.weeks).toEqual([W1]);
    expect(early.range).toBe("September 2026");
    expect(trackRecord(input([], { now: new Date("2026-10-02T09:00:00Z") }), "week", words).weeks).toEqual([W1]);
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

  it("adds up the ledger's lines as they are, never working them out again", () => {
    const done = john(W3, "sam", { points: 3 });
    const helped = john(W3, "ana", { points: 2 });
    const b = recordBreakdown(
      input([done, helped], {
        crew: [{ job_id: helped.id, assignment_id: helped.id, user_id: "sam", is_helper: true, points: 1 }],
        points: [
          { week_id: W3.id, assignment_id: null, user_id: "sam", points: "-1.5" },
          { week_id: W3.id, assignment_id: done.id, user_id: "sam", points: 2.5 },
          { week_id: W3.id, assignment_id: helped.id, user_id: "sam", points: 1 },
          { week_id: W3.id, assignment_id: helped.id, user_id: "ana", points: 1 },
        ],
      }),
      "week",
      "sam",
      nameOf,
      words,
    );
    expect(b.lines.map((l) => [l.key, l.points])).toEqual([
      ["share", -1.5],
      ["onTime", 2.5],
      ["helped", 1],
    ]);
    expect(b.total).toBe(2);
  });

  it("counts nothing but the Johns, with no ledger lines read", () => {
    const b = recordBreakdown({ ...input([john(W3, "sam")]), points: undefined }, "week", "sam", nameOf, words);
    expect(b.lines.map((l) => [l.key, l.points, l.johns.length])).toEqual([
      ["share", 0, 0],
      ["onTime", 0, 1],
    ]);
  });

  it("is just the share, with nothing handed", () => {
    const b = recordBreakdown(input([]), "month", "ana", nameOf, words);
    expect(b.lines).toEqual([{ key: "share", points: -4, johns: [] }]);
    expect(b.total).toBe(-4);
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
    expect(readSpan("week")).toBe("week");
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

describe("yourWeeks", () => {
  /** Monday weeks back from this one, earliest first. */
  const back = (n: number) => Array.from({ length: n }, (_, i) => week(new Date(Date.UTC(2026, 9, 12 - 7 * (n - 1 - i))).toISOString().slice(0, 10)));
  const run = (outcomes: (string | null)[], member = { streak: 0, immunityTokenCount: 0 }) => {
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
    expect(run(["done", "done", null], { streak: 2, immunityTokenCount: 0 })!.cheer).toBe("2 weeks on time so far. Good start.");
    const good = run(["late", "done", "done", "done", "done", "done", "done", "done", "done", null], { streak: 8, immunityTokenCount: 1 })!;
    // Only the last 8 weeks, this week last.
    expect(good.marks).toEqual(["clean", "clean", "clean", "clean", "clean", "clean", "clean", "open"]);
    expect(good.onTimePct).toBe(100);
    expect(good.cheer).toBe("8 weeks on time in a row. Good going.");
    expect(good.meta).toBe("Next skip in 4 weeks");
    expect(run(["late", "done", null], { streak: 1, immunityTokenCount: 0 })!.cheer).toBe("On time last week. Keep it going.");
    expect(run(["done", null], { streak: 9, immunityTokenCount: 2 })!.meta).toBe("2 skips, the most anyone can hold");
  });

  it("meets a slip with a fresh start, never a telling off", () => {
    const one = run(["done", "done", "late", null])!;
    expect(one.cheer).toBe("One week slipped. This week is a fresh start.");
    expect(one.onTimePct).toBe(67);
    expect(run(["done", "missed", "late", null])!.cheer).toBe("A few slipped lately. This week is a fresh start.");
    // Something late this week already shows, not as an outline.
    expect(run(["done", "late"])!.marks).toEqual(["clean", "late"]);
  });

  it("says the fresh start is made once this week's Johns are all done", () => {
    const FRESH = "All done this week. That’s your fresh start.";
    const w = run(["done", "missed", "late", "done"])!;
    expect(w.cheer).toBe(FRESH);
    // Only the words change: the week is an outline until it ends, and the percent counts as it did.
    expect(w.marks).toEqual(["clean", "missed", "late", "open"]);
    expect(w.onTimePct).toBe(50);
    expect(run(["done", "late", "done"])!.cheer).toBe(FRESH);

    const weeks = back(2);
    const now = (...outcomes: (string | null)[]) =>
      yourWeeks(
        input([john(weeks[0], "sam", { outcome: "late" }), ...outcomes.map((outcome) => john(weeks[1], "sam", { outcome }))], { weeks, memberIds: ["sam"] }),
        { userId: "sam", streak: 0, immunityTokenCount: 0 },
        words,
      )!.cheer;
    // One still to do, or one late, and it isn't all done.
    expect(now("done", null)).toBe("One week slipped. This week is a fresh start.");
    expect(now("done", "late")).toBe("One week slipped. This week is a fresh start.");
    // One someone else claimed asks nothing more of them, but on its own it's no fresh start.
    expect(now("done", "claimed")).toBe(FRESH);
    expect(now("claimed")).toBe("One week slipped. This week is a fresh start.");
    // A good run keeps its own line.
    expect(run(["done", "done", "done"], { streak: 2, immunityTokenCount: 0 })!.cheer).toBe("2 weeks on time so far. Good start.");
  });
});
