import { describe, expect, it } from "vitest";

import { NEW_JOHN } from "./board";
import { DEFAULT_RULES } from "./domain";
import type { RecordJohn, RecordWeek } from "./record";
import { livedIn, nextTurnAfter, nextTurnOffer, readUndealtId, undealtId, undealtItem, undealtJohns, undealtSharers, undealtWhen, type ListedJohn } from "./undealt";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const ZONE = "Europe/London";
const people = [
  { userId: "alex", name: "Alex Lee" },
  { userId: "sam", name: "Sam Owusu" },
];
// Wednesday 9 December 2026, the week after 23–29 Nov's.
const NOW = new Date("2026-12-09T12:00:00Z");
const viewing = { people, viewerId: "alex", rules: { ...DEFAULT_RULES, timezone: ZONE, currency: "GBP" as const }, now: NOW, zone: ZONE, words };

const week = (id: string, startsOn: string): RecordWeek => ({
  id,
  starts_on: startsOn,
  starts_at: `${startsOn}T00:00:00Z`,
  ends_at: new Date(Date.parse(`${startsOn}T00:00:00Z`) + 7 * 86_400_000).toISOString(),
});
const NOV23 = week("w1", "2026-11-23");
const NOV30 = week("w2", "2026-11-30");
const DEC7 = week("w3", "2026-12-07");

const listed = (id: string, over: Partial<ListedJohn> = {}): ListedJohn => ({ ...NEW_JOHN, id, name: id, createdAt: "2026-10-01T00:00:00Z", ...over });

const turn = (over: Partial<RecordJohn> = {}): RecordJohn => ({
  id: "t1",
  week_id: "w2",
  john_id: "oven",
  user_id: "sam",
  name: "Clean the oven",
  points: 2,
  due_at: "2026-12-02T21:00:00Z",
  done_at: null,
  outcome: null,
  excused: false,
  covered_by: null,
  ...over,
});

describe("undealtJohns", () => {
  it("lists the Johns on the list that week nobody was dealt, that you could have done", () => {
    const list = [
      listed("bins"),
      listed("oven"),
      listed("garden", { crewCount: 2 }),
      listed("bin-day", { when: "on_call" }),
      listed("unsaved", { createdAt: undefined }),
      listed("new", { createdAt: "2026-12-01T00:00:00Z" }),
      listed("upstairs", { groupId: "g1" }),
      listed("downstairs", { groupId: "g2" }),
      listed("empty", { groupId: "g3" }),
    ];
    const groups = [
      { id: "g1", name: "Upstairs", memberIds: ["sam"] },
      { id: "g2", name: "Downstairs", memberIds: ["alex", "sam"] },
      { id: "g3", name: "Nobody", memberIds: [] },
    ];
    const johns = [{ week_id: "w1", john_id: "bins" }, { week_id: "w2", john_id: "oven" }];
    expect(undealtJohns(list, { week: NOV23, johns, groups, viewerId: "alex" }).map((j) => j.id)).toEqual(["oven", "unsaved", "downstairs", "empty"]);
  });

  it("is nothing when every John was dealt", () => {
    expect(undealtJohns([listed("bins")], { week: NOV23, johns: [{ week_id: "w1", john_id: "bins" }], groups: [], viewerId: "alex" })).toEqual([]);
    expect(undealtJohns([], { week: NOV23, johns: [], groups: [], viewerId: "alex" })).toEqual([]);
  });
});

describe("undealt ids", () => {
  it("name the week and the John, and nothing else", () => {
    expect(readUndealtId(undealtId("w1", "oven"))).toEqual({ weekId: "w1", johnId: "oven" });
    expect(readUndealtId("6f1c2a")).toBeNull();
    expect(readUndealtId("undealt:w1")).toBeNull();
  });
});

describe("nextTurnAfter", () => {
  it("is the first turn dealt in a later week, never one before or that week's", () => {
    const rows = {
      weeks: [NOV23, NOV30, DEC7],
      johns: [turn({ id: "before", week_id: "w1" }), turn({ id: "later", week_id: "w3", due_at: "2026-12-09T21:00:00Z" }), turn({ id: "next" }), turn({ id: "other", john_id: "bins" })],
    };
    expect(nextTurnAfter("oven", NOV23, rows)).toEqual({ turn: rows.johns[2], weekEndsAt: NOV30.ends_at });
    expect(nextTurnAfter("oven", DEC7, rows)).toBeNull();
  });
});

describe("nextTurnOffer", () => {
  const offer = (next: RecordJohn | null, over: { lived?: boolean; room?: number | null; week?: RecordWeek; endsAt?: string } = {}) =>
    nextTurnOffer(
      { points: 2 },
      { week: over.week ?? NOV23, next: next && { turn: next, weekEndsAt: over.endsAt ?? NOV30.ends_at }, lived: over.lived ?? true, room: over.room ?? null },
      viewing,
    );

  it("claims a housemate's missed turn: theirs isn't blamed", () => {
    expect(offer(turn({ outcome: "missed" }))).toEqual({
      kind: "claim",
      text: "Did it that week? It counts as its next turn, Sam’s on Wed 2 Dec, which was missed. Its 2 pts are yours, and Sam isn’t blamed for it.",
    });
    // Its week over and nobody ticked it: missed, though the clock hasn't said so yet.
    expect(offer(turn()).text).toContain("which was missed");
  });

  it("claims a housemate's turn still to do: they needn't do it", () => {
    expect(offer(turn({ week_id: "w3", due_at: "2026-12-10T21:00:00Z" }), { endsAt: DEC7.ends_at })).toEqual({
      kind: "claim",
      text: "Did it that week? It counts as its next turn, Sam’s on Thu 10 Dec. Its 2 pts are yours, and Sam needn’t do it.",
    });
  });

  it("is done early when no turn has been dealt since", () => {
    expect(offer(null)).toEqual({ kind: "early", text: "Did it that week? It counts as its next turn, so the next deal leaves it out. Its 2 pts are yours." });
    expect(offer(null, { week: DEC7 }).text.startsWith("Did it this week?")).toBe(true);
  });

  it("can't count once its next turn is done, however it was", () => {
    const done = "Its next turn, on Wed 2 Dec, was already done, so this can’t count: the house only needed it once.";
    for (const t of [
      turn({ done_at: "2026-12-02T20:00:00Z" }),
      turn({ covered_by: "alex", done_at: "2026-12-03T10:00:00Z", outcome: "covered" }),
      turn({ excused: true, outcome: "excused" }),
      turn({ outcome: "claimed", covered_by: "alex" }),
    ]) {
      expect(offer(t)).toEqual({ kind: "done", text: done });
    }
  });

  it("points you to your own turn", () => {
    expect(offer(turn({ user_id: "alex", week_id: "w3", due_at: "2026-12-10T21:00:00Z" }), { endsAt: DEC7.ends_at })).toEqual({
      kind: "yours",
      text: "Its next turn is yours, on Thu 10 Dec, so tick it there.",
    });
    expect(offer(turn({ user_id: "alex", outcome: "missed" })).text).toBe("Its next turn was yours, on Wed 2 Dec, and it was missed.");
  });

  it("holds back past the cap, and before you lived here", () => {
    expect(offer(turn({ outcome: "missed" }), { room: 0 }).kind).toBe("cap");
    expect(offer(null, { room: -3 }).kind).toBe("cap");
    expect(offer(null, { room: 0.5 }).kind).toBe("early");
    expect(offer(turn(), { lived: false })).toEqual({ kind: "away", text: "You didn’t live here that week." });
  });
});

describe("undealtWhen", () => {
  it("says which week nobody was dealt it in", () => {
    expect(undealtWhen(NOV23, { now: NOW, zone: ZONE, words })).toBe("Nobody was dealt it in 23–29 Nov");
    expect(undealtWhen(DEC7, { now: NOW, zone: ZONE, words })).toBe("Nobody was dealt it this week");
  });
});

describe("livedIn", () => {
  it("is a share that week or one before, away or not", () => {
    const rows = { weeks: [NOV23, NOV30, DEC7], shares: [{ week_id: "w2", user_id: "alex" }] };
    expect(livedIn(NOV23, rows, "alex")).toBe(false);
    expect(livedIn(NOV30, rows, "alex")).toBe(true);
    expect(livedIn(DEC7, rows, "alex")).toBe(true);
    expect(livedIn(DEC7, rows, "sam")).toBe(false);
  });
});

describe("undealtItem", () => {
  it("is the viewer's to say they did, open, with its kind and group, and a photo only with photos on", () => {
    const john = listed("oven", { name: "Clean the oven", kindId: "k1", groupId: "g1", needsPhoto: true });
    const kinds = [{ id: "k1", name: "Kitchen", colour: "#aa0000", position: 0, preset: null }];
    const groups = [{ id: "g1", name: "Downstairs", memberIds: ["alex", "sam"] }];
    const item = undealtItem(john, NOV23, { viewerId: "alex", kinds, groups, photos: true });
    expect(item).toMatchObject({
      id: "undealt:w1:oven",
      johnId: "oven",
      userId: "alex",
      name: "Clean the oven",
      kindName: "Kitchen",
      kindColour: "#aa0000",
      groupName: "Downstairs",
      needsPhoto: true,
      status: "upcoming",
      doneAt: null,
      dealt: null,
    });
    expect(undealtItem(john, NOV23, { viewerId: "alex", kinds: [], groups: [], photos: false })).toMatchObject({ needsPhoto: false, kindName: "", groupName: null });
    expect(undealtSharers(john, groups)).toEqual(["alex", "sam"]);
    expect(undealtSharers(listed("bins"), groups)).toBeNull();
  });
});
