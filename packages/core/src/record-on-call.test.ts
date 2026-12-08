import { describe, expect, it } from "vitest";

import { isOnCallTurn, onCallWeeks } from "./record-on-call";
import type { RecordJohn, RecordOnCall } from "./record";

const turn = (id: string, over: Partial<RecordJohn> = {}): RecordJohn => ({
  id,
  week_id: "w1",
  user_id: "sam",
  name: "Kitchen bin",
  points: 1,
  due_at: "2026-12-08T20:00:00Z",
  done_at: null,
  outcome: null,
  excused: false,
  covered_by: null,
  john_id: "bin",
  flagged_at: "2026-12-08T08:00:00Z",
  ...over,
});
const picks: RecordOnCall[] = [
  { week_id: "w1", john_id: "bin", user_id: "sam", name: "Kitchen bin" },
  { week_id: "w1", john_id: "dish", user_id: "jo", name: "Dishwasher" },
  { week_id: "w0", john_id: "bin", user_id: "jo", name: "Kitchen bin" },
];

describe("onCallWeeks", () => {
  it("gives each on-call John one row a week, by name, with who was on call and how many times it was done", () => {
    const johns = [
      turn("b", { flagged_at: "2026-12-09T08:00:00Z", done_at: "2026-12-09T09:00:00Z" }),
      turn("a", { done_at: "2026-12-08T08:30:00Z" }),
      turn("c", { flagged_at: "2026-12-10T08:00:00Z" }),
      turn("old", { week_id: "w0", done_at: "2026-12-01T08:00:00Z" }),
      turn("hob", { john_id: "hob", name: "Wipe the hob", flagged_at: null, done_at: "2026-12-08T08:00:00Z" }),
    ];
    const rows = onCallWeeks({ onCall: picks, johns }, "w1");
    expect(rows.map((r) => [r.name, r.holderId, r.done, r.flags.map((f) => f.id)])).toEqual([
      ["Dishwasher", "jo", 0, []],
      ["Kitchen bin", "sam", 2, ["a", "b", "c"]],
    ]);
  });

  it("counts a turn someone else did for whoever was on call", () => {
    const rows = onCallWeeks({ onCall: picks, johns: [turn("a", { covered_by: "jo", done_at: "2026-12-08T22:00:00Z" })] }, "w1");
    expect(rows.find((r) => r.johnId === "bin")!.done).toBe(1);
  });

  it("has no rows when the record didn't say who was on call", () => {
    expect(onCallWeeks({ johns: [turn("a")] }, "w1")).toEqual([]);
  });
});

describe("isOnCallTurn", () => {
  it("is a flag's turn only when the record says who was on call", () => {
    expect(isOnCallTurn({ onCall: picks }, turn("a"))).toBe(true);
    expect(isOnCallTurn({ onCall: picks }, turn("a", { flagged_at: null }))).toBe(false);
    expect(isOnCallTurn({}, turn("a"))).toBe(false);
  });
});
