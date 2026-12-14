import { describe, expect, it } from "vitest";

import { ARTICLE_DIAGRAMS, diagramSize, EFFORT_EXAMPLES, fairShareShown, isArticleDiagram, monthByJohn, turnsVsPoints } from "./article-diagrams";
import { CHART_SIZES } from "./chore-charts";

describe("an article's diagrams", () => {
  it("are known by name, and an unknown name isn't one", () => {
    expect(ARTICLE_DIAGRAMS.every(isArticleDiagram)).toBe(true);
    expect(isArticleDiagram("pie-chart")).toBe(false);
  });

  it("read a house size from the MDX, and draw a house of 4 for anything else", () => {
    expect(diagramSize("6")).toBe(6);
    expect(diagramSize(undefined)).toBe(4);
    expect(diagramSize("9")).toBe(4);
    expect(diagramSize("four")).toBe(4);
  });

  it("show a point as about 5 minutes, biggest last", () => {
    expect(EFFORT_EXAMPLES.map((e) => e.points)).toEqual([1, 2, 3, 5]);
    expect(EFFORT_EXAMPLES[0]!.time).toBe("5 minutes");
  });
});

describe("taking turns against balancing the points", () => {
  it("leaves a house of 4 much further apart taking turns", () => {
    const four = turnsVsPoints(4);
    expect(four.jobs).toBe(9);
    expect(four.people.map((p) => p.name)).toEqual(["Alex", "Sam", "Jo", "Priya"]);
    expect(four.people.map((p) => p.turns)).toEqual([22, 14, 22, 14]);
    expect(four.people.map((p) => p.points)).toEqual([18, 19, 17, 18]);
    expect(four.apart).toEqual({ turns: 8, points: 2 });
    expect(four.fair).toBe(18);
  });

  it("does the same work both ways, so the fair share is the same", () => {
    for (const size of CHART_SIZES) {
      const { people, fair } = turnsVsPoints(size);
      const sum = (key: "turns" | "points") => people.reduce((s, p) => s + p[key], 0);
      expect(sum("turns")).toBe(sum("points"));
      expect(fair * size).toBe(sum("points"));
    }
  });

  it("draws everyone inside its scale, which starts on an even number and never below 0", () => {
    for (const size of CHART_SIZES) {
      const { people, scale } = turnsVsPoints(size);
      for (const p of people) {
        expect(p.turns).toBeGreaterThan(scale.from);
        expect(p.points).toBeLessThan(scale.to);
      }
      expect(scale.from % 2).toBe(0);
      expect(scale.from).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("a month by John", () => {
  it("adds each person's Johns up to their week and their month", () => {
    for (const size of CHART_SIZES) {
      for (const p of monthByJohn(size).people) {
        for (const w of p.weeks) expect(w.johns.reduce((s, j) => s + j.points, 0)).toBe(w.points);
        expect(p.weeks.reduce((s, w) => s + w.points, 0)).toBe(p.total);
      }
    }
  });

  it("names each kind it shows once, in the list's order", () => {
    const { kinds, people } = monthByJohn(4);
    expect(kinds.map((k) => k.label)).toEqual(["Kitchen", "Bins & recycling", "Floors & vacuuming", "Errands & shopping", "Bathroom"]);
    const shown = new Set(people.flatMap((p) => p.weeks.flatMap((w) => w.johns.map((j) => j.kind))));
    expect(kinds.map((k) => k.kind).sort()).toEqual([...shown].sort());
  });

  it("gives Sam the heaviest week of a house of 4 in week 3, and the fair share as 18", () => {
    const { people, fair } = monthByJohn(4);
    const sam = people.find((p) => p.name === "Sam")!;
    expect(sam.weeks.map((w) => w.points)).toEqual([5, 4, 6, 4]);
    expect(fair).toBe(18);
  });
});

describe("fairShareShown", () => {
  it("shows the fair share to a tenth of a point", () => {
    expect(fairShareShown(56 / 3)).toBe("18.7");
    expect(fairShareShown(18)).toBe("18");
    expect(fairShareShown(15.35)).toBe("15.4");
    expect(fairShareShown(0)).toBe("0");
  });
});
