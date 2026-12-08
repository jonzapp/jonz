import { describe, expect, it } from "vitest";

import type { JohnDef } from "./board";
import type { RecordInput, RecordJohn, RecordOnCall, RecordWeek } from "./record";
import { recordBoard } from "./record-johns";
import {
  addedAfterwards,
  onCallHazard,
  onCallHead,
  onCallLine,
  onCallSaid,
  onCallSheetId,
  onCallWeeks,
  readOnCallSheetId,
  whoseOnCall,
} from "./record-on-call";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
// Wednesday 14 Oct 2026, noon in London.
const now = new Date("2026-10-14T11:00:00Z");

function week(startsOn: string): RecordWeek {
  const start = new Date(`${startsOn}T00:00:00+01:00`);
  return { id: `w-${startsOn}`, starts_on: startsOn, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * 86_400_000).toISOString() };
}

const LAST = week("2026-10-05");
const THIS = week("2026-10-12");
const at = (w: RecordWeek, days: number) => new Date(Date.parse(w.starts_at) + days * 86_400_000).toISOString();

/** A turn at the kitchen bin: flagged on a day of the week, due 12 hours later. */
function turn(id: string, w: RecordWeek, days: number, extra: Partial<RecordJohn> = {}): RecordJohn {
  return {
    id,
    week_id: w.id,
    user_id: "sam",
    name: "Kitchen bin",
    points: 1,
    due_at: at(w, days + 0.5),
    done_at: null,
    outcome: null,
    excused: false,
    covered_by: null,
    john_id: "bin",
    flagged_at: at(w, days),
    ...extra,
  };
}

const PICKS: RecordOnCall[] = [
  { week_id: THIS.id, john_id: "bin", user_id: "sam", name: "Kitchen bin" },
  { week_id: THIS.id, john_id: "dish", user_id: "ana", name: "Dishwasher" },
  { week_id: LAST.id, john_id: "bin", user_id: "jo", name: "Kitchen bin" },
];

function itemsOf(johns: RecordJohn[], w: RecordWeek) {
  const input: Pick<RecordInput, "johns" | "memberIds" | "now"> = { johns, memberIds: ["ana", "sam", "jo"], now };
  return recordBoard(input, w, { userId: "ana", disputeHours: 24 }).items;
}

const nameOf = (id: string) => ({ ana: "Ana Lee", sam: "Sam Ng", jo: "Jo Park" })[id] ?? null;
const viewing = { viewerId: "ana", nameOf, now, words };

describe("onCallSheetId", () => {
  it("names the week and the John, and reads back only its own ids", () => {
    expect(readOnCallSheetId(onCallSheetId("w1", "bin"))).toEqual({ weekId: "w1", johnId: "bin" });
    expect(readOnCallSheetId("undealt:w1:bin")).toBeNull();
    expect(readOnCallSheetId("oncall:w1")).toBeNull();
    expect(readOnCallSheetId("4b1c")).toBeNull();
  });
});

describe("onCallWeeks", () => {
  it("gives each on-call John one row a week, by name, its turns under it earliest first, and leaves the rest", () => {
    const items = itemsOf(
      [
        turn("b", THIS, 1, { done_at: at(THIS, 1.1) }),
        turn("a", THIS, 0, { done_at: at(THIS, 0.1), outcome: "done" }),
        turn("hob", THIS, 0, { john_id: "hob", name: "Wipe the hob", flagged_at: null }),
      ],
      THIS,
    );
    const { rows, rest } = onCallWeeks(PICKS, THIS.id, items);
    expect(rows.map((r) => [r.name, r.holderId, r.turns.map((t) => t.id)])).toEqual([
      ["Dishwasher", "ana", []],
      ["Kitchen bin", "sam", ["a", "b"]],
    ]);
    expect(rest.map((i) => i.id)).toEqual(["hob"]);
  });

  it("keeps a flag nobody was put on call for that week as a row of its own", () => {
    const items = itemsOf([turn("x", THIS, 0, { john_id: "mop" })], THIS);
    expect(onCallWeeks(PICKS, THIS.id, items).rest.map((i) => i.id)).toEqual(["x"]);
  });

  it("has no rows, and leaves every John, when the record didn't say who was on call", () => {
    const items = itemsOf([turn("a", THIS, 0)], THIS);
    expect(onCallWeeks(undefined, THIS.id, items)).toEqual({ rows: [], rest: items });
  });
});

describe("whoseOnCall", () => {
  it("is someone's when they were on call or did one of its turns", () => {
    const items = itemsOf([turn("a", THIS, 0, { done_at: at(THIS, 0.2), covered_by: "jo" })], THIS);
    const { rows } = onCallWeeks(PICKS, THIS.id, items);
    expect(whoseOnCall(rows, "sam").map((r) => r.johnId)).toEqual(["bin"]);
    expect(whoseOnCall(rows, "jo").map((r) => r.johnId)).toEqual(["bin"]);
    expect(whoseOnCall(rows, "ana").map((r) => r.johnId)).toEqual(["dish"]);
  });
});

describe("onCallLine and onCallSaid", () => {
  it("says who is on call this week and how its turns are going", () => {
    const items = itemsOf([turn("a", THIS, 0, { done_at: at(THIS, 0.1) }), turn("b", THIS, 2.45)], THIS);
    const { rows } = onCallWeeks(PICKS, THIS.id, items);
    expect(onCallLine(rows[1], THIS, viewing)).toBe("Sam is on call, 1 done, 1 to go");
    expect(onCallLine(rows[0], THIS, viewing)).toBe("You’re on call, not needed yet");
    expect(onCallSaid(rows[1], THIS, { ...viewing, zone: "Europe/London" })).toBe("Sam is on call this week");
  });

  it("says who was on call in an earlier week, with its days, and a turn left undone as missed", () => {
    const items = itemsOf([turn("a", LAST, 1, { user_id: "jo" })], LAST);
    const { rows } = onCallWeeks(PICKS, LAST.id, items);
    expect(onCallLine(rows[0], LAST, viewing)).toBe("Jo was on call, 1 missed");
    expect(onCallSaid(rows[0], LAST, { ...viewing, zone: "Europe/London" })).toBe("Jo was on call 5–11 Oct");
    expect(onCallLine({ ...rows[0], turns: [], holderId: "ana" }, LAST, viewing)).toBe("You were on call, not needed");
  });
});

describe("onCallHazard", () => {
  it("draws the hazard edge once a turn is overdue or missed", () => {
    const [missed] = itemsOf([turn("a", LAST, 1)], LAST);
    const [done] = itemsOf([turn("b", LAST, 1, { done_at: at(LAST, 1.1), outcome: "done" })], LAST);
    const row = { johnId: "bin", name: "Kitchen bin", holderId: "sam" };
    expect(onCallHazard({ ...row, turns: [done, missed] })).toBe(true);
    expect(onCallHazard({ ...row, turns: [done] })).toBe(false);
    expect(onCallHazard({ ...row, turns: [] })).toBe(false);
  });
});

describe("addedAfterwards", () => {
  it("is a turn marked done the moment it was flagged", () => {
    const flagged = new Date(at(THIS, 1));
    expect(addedAfterwards({ flaggedAt: flagged, doneAt: new Date(flagged) })).toBe(true);
    expect(addedAfterwards({ flaggedAt: flagged, doneAt: new Date(flagged.getTime() + 1) })).toBe(false);
    expect(addedAfterwards({ flaggedAt: flagged, doneAt: null })).toBe(false);
    expect(addedAfterwards({ flaggedAt: null, doneAt: flagged })).toBe(false);
  });
});

describe("onCallHead", () => {
  const BIN: JohnDef = {
    id: "bin",
    name: "Kitchen bin",
    points: 2,
    kindId: "k1",
    groupId: "g1",
  } as JohnDef;
  const kinds = [{ id: "k1", name: "Bins", colour: "bins" }] as never;
  const groups = [{ id: "g1", name: "Upstairs", memberIds: ["ana"] }] as never;

  it("reads the John from the list, held by whoever was on call, said as on call", () => {
    const row = { johnId: "bin", name: "Old name", holderId: "sam", turns: [] };
    const head = onCallHead(row, THIS, { john: BIN, kinds, groups });
    expect(head).toMatchObject({ id: onCallSheetId(THIS.id, "bin"), name: "Kitchen bin", userId: "sam", kindName: "Bins", kindColour: "bins", points: 2, groupName: "Upstairs" });
    expect(head.flaggedAt).toEqual(new Date(THIS.starts_at));
  });

  it("falls back on its first turn once the John has gone from the list", () => {
    const [first] = itemsOf([turn("a", THIS, 0, { points: 3, group_name: "Downstairs" })], THIS);
    const head = onCallHead({ johnId: "bin", name: "Kitchen bin", holderId: "sam", turns: [first] }, THIS, { kinds: [], groups: [] });
    expect(head).toMatchObject({ name: "Kitchen bin", points: 3, groupName: "Downstairs" });
  });
});
