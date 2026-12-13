import { describe, expect, it } from "vitest";

import { catchUpExample, johnDay, onCallExample, sampleRules, stakeExample, starterMonth } from "./article-examples";
import { CATCH_UP_PACE } from "./deal";
import { DEFAULT_RULES } from "./domain";

describe("the bins article's on-call example", () => {
  it("counts a week on call as the bin's points each time it fills", () => {
    const bin = onCallExample();
    expect(bin.john).toBe("Kitchen bin");
    expect(bin.weekPoints).toBe(3);
    expect(bin.respondHours).toBe(12);
  });

  it("puts someone different on call each week", () => {
    const { weeks } = onCallExample();
    expect(weeks).toEqual(["Alex", "Sam", "Jo", "Priya"]);
    expect(new Set(weeks).size).toBe(weeks.length);
  });
});

describe("the time away article's catch-up example", () => {
  const example = catchUpExample();

  it("leaves someone two usual weeks behind after two weeks away", () => {
    expect(example.weeks.filter((w) => w.away)).toHaveLength(2);
    expect(Math.max(...example.weeks.map((w) => w.behind))).toBe(example.usual * 2);
  });

  it("never hands anyone more than half as much again as a usual week", () => {
    expect(example.most).toBe(example.usual * (1 + CATCH_UP_PACE));
    for (const week of example.weeks) expect(week.did).toBeLessThanOrEqual(example.most);
  });

  it("is level again in the weeks the deal says, then back to a usual week", () => {
    const back = example.weeks.findIndex((w) => !w.away && w.week > 1);
    const level = example.weeks.findIndex((w, i) => i >= back && w.behind === 0);
    expect(level - back + 1).toBe(example.weeksToLevel);
    expect(example.weeks.at(-1)).toMatchObject({ did: example.usual, behind: 0 });
  });
});

describe("the money article's Stake example", () => {
  const example = stakeExample();

  it("charges Sam the late and missed fees a new house starts with", () => {
    expect(example.payer).toBe("Sam");
    expect(example.forfeits.map((f) => f.amount)).toEqual(["$1", "$3"]);
    expect(example.owes).toBe("$4");
    expect(example.ofStake).toBe((DEFAULT_RULES.lateForfeitMinor + DEFAULT_RULES.missedForfeitMinor) / DEFAULT_RULES.stakeMinor);
  });

  it("shares it between the other three to the cent, as a month closes", () => {
    expect(example.shares.map((s) => s.name)).toEqual(["Alex", "Jo", "Priya"]);
    const cents = example.shares.map((s) => Math.round(Number(s.amount.replace("$", "")) * 100));
    expect(cents.reduce((a, b) => a + b, 0)).toBe(400);
    expect(Math.max(...cents) - Math.min(...cents)).toBeLessThanOrEqual(1);
  });
});

describe("the late and missed example", () => {
  it("opens a cover at the house's grace and misses it at its late window", () => {
    expect(johnDay()).toMatchObject({ coverAfter: DEFAULT_RULES.coverGraceHours, missedAfter: DEFAULT_RULES.lateHours });
  });

  it("gives a late John half its points, rounded up", () => {
    const day = johnDay();
    expect(day.latePoints).toBe(Math.ceil(day.points / 2));
    expect(day).toMatchObject({ lateFee: "$1", missedFee: "$3" });
  });
});

describe("a month of the starter list", () => {
  const month = starterMonth();

  it("adds up each kind's Johns, the bin each time it fills", () => {
    const bins = month.kinds.find((k) => k.kind === "bins")!;
    expect(bins.johns).toEqual([
      { name: "Kitchen bin", points: 12 },
      { name: "Bins and recycling out", points: 4 },
    ]);
    for (const kind of month.kinds) expect(kind.points).toBe(kind.johns.reduce((sum, j) => sum + j.points, 0));
  });

  it("shares the month between four", () => {
    expect(month.total).toBe(68);
    expect(month.each).toBe(17);
    expect(month.kinds.map((k) => k.kind)).toEqual(["kitchen", "bathroom", "bins", "floors", "errands"]);
  });
});

describe("the house rules maker's sample", () => {
  it("is what the maker writes before anything is changed, with who agreed", () => {
    const rules = sampleRules();
    expect(rules.title).toBe("Our house rules");
    expect(rules.parts.map((p) => p.heading)).toEqual(["Chores", "Guests", "Bills", "Quiet hours"]);
    expect(rules.agreed).toBe("Agreed by Alex, Sam and Jo.");
    expect(rules.people).toEqual(["Alex", "Sam", "Jo"]);
  });
});
