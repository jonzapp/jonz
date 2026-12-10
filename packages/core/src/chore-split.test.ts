import { describe, expect, it } from "vitest";

import { nextSplitId, quietestDay, sampleSplit, SPLIT_WEEKS, splitChores, splitDraft, splitName, type SplitChore, type SplitList } from "./chore-split";
import { HouseDraft } from "./house-draft";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");

const chore = (id: string, points: number, everyWeeks = 1, dueWeekday = 1): SplitChore => ({ id, name: `Chore ${id}`, points, everyWeeks, dueWeekday, preset: null });
const people = (...names: string[]) => names.map((name, i) => ({ id: `p${i + 1}`, name }));

/** Every chore each week it lands, by id: what the split dealt, whoever got it. */
function dealtByWeek(list: SplitList): string[][] {
  const split = splitChores(list, words);
  return Array.from({ length: SPLIT_WEEKS }, (_, w) => split.flatMap((s) => s.weeks[w].johns.map((j) => j.id)).sort());
}

describe("the example house", () => {
  it("is three people and a flat share's Johns on a set day, none on call", () => {
    const sample = sampleSplit();
    expect(sample.people.map((p) => p.name)).toEqual(["Alex", "Sam", "Jo"]);
    expect(sample.chores.map((c) => c.name)).not.toContain("Kitchen bin");
    expect(sample.chores.length).toBeGreaterThan(4);
  });

  it("comes out within one chore's points of even over the month", () => {
    const split = splitChores(sampleSplit(), words);
    const totals = split.map((s) => s.total);
    const biggest = Math.max(...sampleSplit().chores.map((c) => c.points));
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(biggest);
  });
});

describe("splitChores", () => {
  it("deals every chore each week it lands, to one person", () => {
    const list = { people: people("A", "B"), chores: [chore("c1", 3), chore("c2", 2, 2), chore("c3", 4, 4)] };
    // c2 every other week from week 1, c3 once in the month, c1 every week.
    expect(dealtByWeek(list)).toEqual([["c1", "c2", "c3"], ["c1"], ["c1", "c2"], ["c1"]]);
  });

  it("starts chores that come round less often in different weeks, so the month's work is spread", () => {
    const list = { people: people("A", "B"), chores: [chore("c1", 2, 2), chore("c2", 2, 2), chore("c3", 1, 4), chore("c4", 1, 4)] };
    expect(dealtByWeek(list)).toEqual([["c1", "c3"], ["c2", "c4"], ["c1"], ["c2"]]);
  });

  it("adds each week's points and the month's", () => {
    const [a] = splitChores({ people: people("A", "B"), chores: [chore("c1", 3), chore("c2", 5)] }, words);
    expect(a.weeks).toHaveLength(SPLIT_WEEKS);
    for (const week of a.weeks) expect(week.points).toBe(week.johns.reduce((sum, j) => sum + j.points, 0));
    expect(a.total).toBe(a.weeks.reduce((sum, w) => sum + w.points, 0));
  });

  it("takes turns at one big chore between two people", () => {
    const split = splitChores({ people: people("A", "B"), chores: [chore("c1", 5)] }, words);
    expect(split.map((s) => s.total)).toEqual([10, 10]);
  });

  it("names a person with an empty box by their place in the list", () => {
    const split = splitChores({ people: people("A", " "), chores: [chore("c1", 1)] }, words);
    expect(split.map((s) => s.name)).toEqual(["A", "Person 2"]);
  });

  it("splits nothing with fewer than two people or no chores", () => {
    expect(splitChores({ people: people("A"), chores: [chore("c1", 1)] }, words)).toEqual([{ id: "p1", name: "A", weeks: [], total: 0 }]);
    expect(splitChores({ people: people("A", "B"), chores: [] }, words).map((s) => s.total)).toEqual([0, 0]);
  });

  it("is the same split every time for the same list", () => {
    expect(splitChores(sampleSplit(), words)).toEqual(splitChores(sampleSplit(), words));
  });
});

describe("splitName", () => {
  it("trims a name, and falls back to the person's place", () => {
    const list = { people: people("  Sam ", ""), chores: [] };
    expect(splitName(list.people[0], list, words)).toBe("Sam");
    expect(splitName(list.people[1], list, words)).toBe("Person 2");
  });
});

describe("nextSplitId", () => {
  it("counts on from the highest id of its kind", () => {
    expect(nextSplitId("c", [{ id: "c1" }, { id: "c7" }, { id: "p9" }])).toBe("c8");
    expect(nextSplitId("p", [])).toBe("p1");
  });
});

describe("quietestDay", () => {
  it("picks the day fewest chores are due on, the earliest of a tie", () => {
    expect(quietestDay([])).toBe(1);
    expect(quietestDay([{ dueWeekday: 1 }, { dueWeekday: 2 }])).toBe(3);
    expect(quietestDay([1, 2, 3, 4, 5, 6, 7, 1].map((dueWeekday) => ({ dueWeekday })))).toBe(2);
  });
});

describe("splitDraft", () => {
  it("makes each chore a John for everyone, in its starting kind by name", () => {
    const draft = splitDraft([{ ...chore("c1", 4, 2, 6), name: " Bathroom clean ", preset: "bathroom" }, chore("c2", 1)], words);
    expect(HouseDraft.parse(draft)).toEqual(draft);
    expect(draft.johns[0]).toMatchObject({ name: "Bathroom clean", kind: "Bathroom", points: 4, everyWeeks: 2, dueWeekday: 6, when: "day", crewCount: 1, group: null });
    expect(draft.johns[1].kind).toBeNull();
    expect(draft.groups).toEqual([]);
  });
});
