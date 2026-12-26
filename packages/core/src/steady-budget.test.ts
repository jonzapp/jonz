import { describe, expect, it } from "vitest";

import { NEW_JOHN } from "./board";
import { budgetChoices, comesRound, realPace, realPaces, type BudgetJohn } from "./steady-budget";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");

const john = (id: string, points: number, over: Partial<BudgetJohn> = {}): BudgetJohn => ({ ...NEW_JOHN, id, points, ...over });

// The design's two-person list: about 9 points a week.
const LIST = [
  john("mopping", 3),
  john("garbage", 1, { dueWeekday: 4 }),
  john("sweeping", 2, { dueWeekday: 3 }),
  john("kitchen", 2, { dueWeekday: 3 }),
  john("recycling", 1, { dueWeekday: 4 }),
];
const TWO = ["ava", "ben"];

describe("comesRound", () => {
  it("says how often each John comes round, less often on a smaller budget", () => {
    const light = comesRound(LIST, TWO, {}, "smart", 2);
    const busy = comesRound(LIST, TWO, {}, "smart", 6);
    for (const j of LIST) {
      expect(busy.gaps.get(j.id)).toBeCloseTo(1);
      expect(light.gaps.get(j.id)!).toBeGreaterThan(1.5);
    }
    expect(light.each).toBeGreaterThanOrEqual(1);
    expect(light.each).toBeLessThan(busy.each);
  });

  it("always deals a John that keeps its day, and counts on call at its calls a week", () => {
    const bins = john("bins", 1, { keepsDay: true, dueWeekday: 2 });
    expect(comesRound([...LIST, bins], TWO, {}, "smart", 2).gaps.get("bins")).toBeCloseTo(1);
    // On call seven times a week is seven points, so on Light it's someone's one John when it's dealt.
    const dishes = john("dishes", 1, { when: "on_call", perWeek: 7 });
    const light = comesRound([...LIST, dishes], TWO, {}, "smart", 2);
    expect(light.gaps.get("dishes")!).toBeLessThan(Infinity);
    expect(light.each).toBeLessThan(comesRound(LIST, TWO, {}, "smart", 2).each + 0.01);
  });

  it("hands a group's John only to the group", () => {
    const list = [john("upstairs", 2, { groupId: "g" })];
    expect(comesRound(list, ["ava", "ben", "cal"], { g: ["cal"] }, "smart", 2).gaps.get("upstairs")).toBeCloseTo(1);
  });
});

describe("realPace", () => {
  it("says nothing of a John that keeps to its schedule, and whole weeks of one that doesn't", () => {
    const weekly = john("mopping", 3);
    expect(realPace(weekly, 1)).toBeNull();
    // One missed turn in the run isn't a habit.
    expect(realPace(weekly, 22 / 20)).toBeNull();
    // Most weeks, but not every one.
    expect(realPace(weekly, 22 / 17)).toBe(1);
    expect(realPace(weekly, 1.8)).toBe(2);
    // One that never came in the run: as long as the run says.
    expect(realPace(weekly, Infinity)).toBe(22);
  });

  it("measures a John against its own schedule", () => {
    const fridge = john("fridge", 3, { everyWeeks: 2 });
    expect(realPace(fridge, 2)).toBeNull();
    // Every 2 weeks and a bit still rounds to every 2 weeks.
    expect(realPace(fridge, 2.4)).toBeNull();
    expect(realPace(fridge, 3.1)).toBe(3);
  });

  it("doesn't judge on call, or a John too rare to have a pace in the run", () => {
    expect(realPace(john("bins", 1, { when: "on_call" }), 3)).toBeNull();
    expect(realPace(john("oven", 5, { everyMonths: 3, weekOfMonth: 1 }), 22)).toBeNull();
    expect(realPace(john("new", 1), undefined)).toBeNull();
  });
});

describe("realPaces", () => {
  const house = { groups: {}, mode: "smart" as const, budget: 2 };

  it("has the Johns the house's budget slows down, and not the ones that keep their day", () => {
    const bins = john("bins", 1, { keepsDay: true, dueWeekday: 2 });
    const paces = realPaces([...LIST, bins], TWO, house);
    expect([...paces.keys()].sort()).toEqual(LIST.map((j) => j.id).sort());
    expect(paces.get("mopping")).toBeGreaterThanOrEqual(2);
    expect(realPaces(LIST, TWO, { ...house, budget: 6 }).size).toBe(0);
  });

  it("is empty with no limit, no people or no Johns", () => {
    expect(realPaces(LIST, TWO, { ...house, budget: 0 }).size).toBe(0);
    expect(realPaces(LIST, [], house).size).toBe(0);
    expect(realPaces([], TWO, house).size).toBe(0);
  });
});

describe("budgetChoices", () => {
  it("offers Light, Usual, Busy and no limit, each saying what it does to this list", () => {
    const { choices, need, tooLong } = budgetChoices(LIST, TWO, {}, "smart", words);
    expect(choices.map((c) => c.budget)).toEqual([2, 4, 6, 0]);
    expect(choices.map((c) => c.label)).toEqual(["Light, 2 points", "Usual, 4 points", "Busy, 6 points", "No limit"]);
    expect(choices[0].effect).toMatch(/^About one John each\. Each comes round every 2( to 3)? weeks\.$/);
    expect(choices[2].effect).toBe(`${words('week.steady.johnsEach', { n: 3 })} ${words('week.steady.everyWeek')}`);
    expect(choices[3].effect).toBe(words('week.steady.noLimit'));
    expect(need).toBeCloseTo(4.5);
    expect(tooLong).toBe(false);
  });

  it("suggests the smallest budget that keeps most of the list on its own schedule", () => {
    const picks = (johns: BudgetJohn[], people: string[]) => budgetChoices(johns, people, {}, "smart", words).choices.filter((c) => c.suggested).map((c) => c.budget);
    // 9 points a week between two: Usual hands out 8 at most, so every John would wait now and then.
    expect(picks(LIST, TWO)).toEqual([6]);
    // The same list between five is one John each, whatever the budget.
    expect(picks(LIST, ["ava", "ben", "cal", "dee", "eli"])).toEqual([2]);
  });

  it("says how many weekly Johns keep their week, and how often the rest come", () => {
    const bins = john("bins", 1, { keepsDay: true, dueWeekday: 2 });
    const fridge = john("fridge", 3, { everyWeeks: 2 });
    const { choices } = budgetChoices([...LIST, bins, fridge], TWO, {}, "smart", words);
    expect(choices[0].effect).toMatch(/1 of your 6 weekly Johns comes round every week, the rest (about every \d|every \d to \d) weeks\.$/);
    // One left waiting is "the other", not "the rest".
    expect(words('week.steady.weeklyKept', { kept: 5, n: 6, late: 1, pace: "about", lo: 2, hi: 2 })).toBe("5 of your 6 weekly Johns come round every week, the other about every 2 weeks.");
    // Nothing kept, some waiting more often than others: a range.
    expect(budgetChoices(LIST, TWO, {}, "smart", words).choices[1].effect).toBe(`${words('week.steady.johnsEach', { n: 2 })} Each comes round every 1 to 2 weeks.`);
  });

  it("says when even Busy can't keep up, and how much the list asks", () => {
    const huge = Array.from({ length: 16 }, (_, i) => john(`j${i}`, 5, { dueWeekday: ((i % 7) + 1) as BudgetJohn["dueWeekday"] }));
    const { choices, need, tooLong } = budgetChoices(huge, TWO, {}, "smart", words);
    expect(tooLong).toBe(true);
    expect(need).toBeCloseTo(40);
    expect(choices.find((c) => c.suggested)!.budget).toBe(6);
    expect(words('week.steady.tooLong', { need })).toContain("about 40 points a week each");
  });

  it("works for a house of one, and in Classic", () => {
    const { choices } = budgetChoices(LIST.slice(0, 2), ["ava"], {}, "classic", words);
    expect(choices.filter((c) => c.suggested)).toHaveLength(1);
  });
});
