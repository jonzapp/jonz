import { describe, expect, it } from "vitest";

import type { BoardItem, WeekBoard } from "./board";
import type { RecordInput, RecordJohn, RecordWeek } from "./record";
import { recordBoard, recordWeekItems, recordWeekLabel, recordWeekLine, whoseJohns } from "./record-johns";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const VIEWER = { userId: "ana", disputeHours: 24 };
// Wednesday 14 Oct 2026, noon in London.
const now = new Date("2026-10-14T11:00:00Z");

function week(startsOn: string): RecordWeek {
  const start = new Date(`${startsOn}T00:00:00+01:00`);
  return { id: `w-${startsOn}`, starts_on: startsOn, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * 86_400_000).toISOString() };
}

const LAST = week("2026-10-05");
const THIS = week("2026-10-12");
const day = (w: RecordWeek, days: number) => new Date(Date.parse(w.starts_at) + days * 86_400_000).toISOString();

function john(id: string, w: RecordWeek, extra: Partial<RecordJohn> = {}): RecordJohn {
  return { id, week_id: w.id, user_id: "ana", name: "Bins", points: 2, due_at: day(w, 1), done_at: null, outcome: null, excused: false, covered_by: null, ...extra };
}

function input(johns: RecordJohn[], extra: Partial<RecordInput> = {}): RecordInput {
  return { weeks: [LAST, THIS], shares: [], johns, away: [], memberIds: ["ana", "sam", "jo"], now, zone: "Europe/London", ...extra };
}

describe("recordBoard", () => {
  it("reads an earlier week's Johns as the board would: settled, ticked, covered or missed", () => {
    const board = recordBoard(
      input([
        john("late", LAST, { due_at: day(LAST, 2), done_at: day(LAST, 3), outcome: "late" }),
        john("done", LAST, { done_at: day(LAST, 0.5), outcome: "done" }),
        john("covered", LAST, { user_id: "sam", done_at: day(LAST, 2), covered_by: "jo", outcome: "covered" }),
        // Nothing stamped yet, though the week has ended: missed, as Week would say.
        john("open", LAST, { user_id: "sam", due_at: day(LAST, 6) }),
        john("other", THIS),
      ]),
      LAST,
      VIEWER,
    );
    expect(board.week?.id).toBe(LAST.id);
    expect(board.items.map((i) => [i.id, i.status, i.carried])).toEqual([
      ["done", "done", false],
      ["covered", "covered", false],
      ["late", "late", false],
      ["open", "missed", false],
    ]);
    expect(board.items[1].coveredBy).toBe("jo");
  });

  it("keeps a roll call on the place it was ticked from, its helpers with it", () => {
    const board = recordBoard(
      input([john("place", LAST, { job_id: "job", done_at: day(LAST, 1), outcome: "done" })], {
        crew: [
          { job_id: "job", assignment_id: "place", user_id: "ana", is_helper: false, points: "1" },
          { job_id: "job", assignment_id: "place", user_id: "jo", is_helper: true, points: 1 },
        ],
      }),
      LAST,
      VIEWER,
    );
    expect(board.items[0].crew?.people.map((p) => [p.userId, p.isHelper, p.points])).toEqual([
      ["ana", false, 1],
      ["jo", true, 1],
    ]);
  });

  it("says what the record read of each: its photo, its group, and a claim or an early turn", () => {
    const board = recordBoard(
      input([
        john("claimed", LAST, { user_id: "sam", done_at: day(LAST, 0.5), covered_by: "jo", claimed: true, photo_path: "h/claimed/p.jpg", group_name: "Upstairs" }),
        john("early", LAST, { done_at: day(LAST, 0.5), done_early: true }),
        john("plain", LAST, { done_at: day(LAST, 0.5) }),
      ]),
      LAST,
      VIEWER,
    );
    const byId = new Map(board.items.map((i) => [i.id, i]));
    expect(byId.get("claimed")).toMatchObject({ claimed: true, photoPath: "h/claimed/p.jpg", groupName: "Upstairs" });
    expect(byId.get("early")?.doneEarly).toBe(true);
    expect(byId.get("plain")).toMatchObject({ photoPath: null, groupName: null });
    expect(byId.get("plain")?.claimed).toBeFalsy();
    expect(byId.get("plain")?.doneEarly).toBeFalsy();
  });

  it("has no Johns for a week with none", () => {
    expect(recordBoard(input([]), LAST, VIEWER).items).toEqual([]);
  });
});

describe("recordWeekItems", () => {
  const live = { id: "live", carried: false } as BoardItem;
  const carried = { id: "carried", carried: true } as BoardItem;
  const board = { week: { id: THIS.id }, items: [carried, live] } as unknown as WeekBoard;

  it("takes this week's from the board, live, leaving out what last week carried in", () => {
    expect(recordWeekItems(input([john("x", THIS)]), THIS, { board, viewer: VIEWER })).toEqual([live]);
  });

  it("builds any other week's from the record, and any week's with no board", () => {
    expect(recordWeekItems(input([john("x", LAST)]), LAST, { board, viewer: VIEWER }).map((i) => i.id)).toEqual(["x"]);
    expect(recordWeekItems(input([john("x", THIS)]), THIS, { board: null, viewer: VIEWER }).map((i) => i.id)).toEqual(["x"]);
  });
});

describe("whoseJohns", () => {
  const item = (id: string, userId: string, extra: Partial<BoardItem> = {}) => ({ id, userId, coveredBy: null, crew: null, ...extra }) as BoardItem;
  const items = [
    item("theirs", "sam"),
    item("covered", "ana", { coveredBy: "sam" }),
    item("helped", "jo", { crew: { tickedFrom: "helped", tickedBy: "jo", total: 2, people: [{ userId: "jo", isHelper: false, points: 1 }, { userId: "sam", isHelper: true, points: 1 }] } }),
    item("not", "jo"),
  ];

  it("takes a person's own, the ones they covered and the ones they helped with", () => {
    expect(whoseJohns(items, "sam").map((i) => i.id)).toEqual(["theirs", "covered", "helped"]);
  });

  it("is empty for someone with none", () => {
    expect(whoseJohns(items, "max")).toEqual([]);
  });
});

describe("recordWeekLine", () => {
  const of = (...statuses: BoardItem["status"][]) => statuses.map((status) => ({ status }));

  it("says a running week's parts as Week's bar does", () => {
    expect(recordWeekLine(of("done", "late", "overdue", "upcoming", "due-soon"), false, words)).toBe("2 done, 1 overdue, 2 to go");
  });

  it("says an ended week's overdue and missed as missed", () => {
    expect(recordWeekLine(of("done", "missed", "overdue", "covered"), true, words)).toBe("2 done, 2 missed");
  });

  it("is empty with no Johns", () => {
    expect(recordWeekLine([], true, words)).toBe("");
  });
});

describe("recordWeekLabel", () => {
  it("calls the week going on this week, and an earlier one by its days", () => {
    expect(recordWeekLabel(THIS, { now, zone: "Europe/London" }, words)).toBe(words("week.record.thisWeek"));
    expect(recordWeekLabel(LAST, { now, zone: "Europe/London" }, words)).toBe("5–11 Oct");
  });
});
