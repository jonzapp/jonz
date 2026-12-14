/**
 * The diagrams an article can draw (<Diagram name="turns-vs-points" size="4" />),
 * and what each one shows, worked out by the deal from the chore charts'
 * houses (chore-charts.ts), and the rules' worked examples
 * (article-examples.ts), so a diagram never shows a number that isn't so.
 * English, as the articles are. apps/site draws them.
 */
import { CATEGORY_LABEL, type Category } from "./domain";
import { chartHouse, isChartSize, type ChartSize } from "./chore-charts";
import { splitChores, SPLIT_WEEKS, type SplitList, type SplitShare } from "./chore-split";
import { wordsFor } from "./words-for";

/** Every diagram an article can name. */
export const ARTICLE_DIAGRAMS = [
  "effort-scale",
  "turns-vs-points",
  "month-evens-out",
  // The rules' worked examples (article-examples.ts).
  "on-call",
  "catch-up",
  "stake-split",
  "late-and-missed",
  "month-by-kind",
  "sample-agreement",
] as const;
export type ArticleDiagram = (typeof ARTICLE_DIAGRAMS)[number];

/** Whether a name is a diagram's. */
export function isArticleDiagram(name: string): name is ArticleDiagram {
  return (ARTICLE_DIAGRAMS as readonly string[]).includes(name);
}

/** A diagram's house size from its MDX (size="4"): one of the charts', or 4. */
export function diagramSize(size: string | undefined): ChartSize {
  const n = Number(size);
  return isChartSize(n) ? n : 4;
}

/** The pictures the effort diagram's jobs carry (apps/site draws them, as the articles' signs). */
export type EffortPicture = "bins-out" | "spray" | "vacuum" | "oven";

/** What a point is, by four jobs of each size: about 5 minutes a point. */
export const EFFORT_EXAMPLES: readonly { points: number; time: string; job: string; picture: EffortPicture }[] = [
  { points: 1, time: "5 minutes", job: "Bins out", picture: "bins-out" },
  { points: 2, time: "15 minutes", job: "Kitchen wipe-down", picture: "spray" },
  { points: 3, time: "Half an hour", job: "Vacuum and mop", picture: "vacuum" },
  { points: 5, time: "An hour", job: "Kitchen deep clean", picture: "oven" },
];

const WORDS = wordsFor("en", "housemates");

function dealt(size: ChartSize): { house: SplitList; shares: SplitShare[] } {
  const house = chartHouse(size);
  return { house, shares: splitChores(house, WORDS) };
}

/** Everyone's points over the month, the house's points shared equally. */
function fairShare(shares: readonly SplitShare[]): number {
  return shares.reduce((sum, s) => sum + s.total, 0) / shares.length;
}

/**
 * The same month taken in turns: each job goes round everyone in the same
 * order, one along each week, whatever it weighs.
 */
function turnsTotals(house: SplitList, shares: readonly SplitShare[]): number[] {
  const totals = house.people.map(() => 0);
  for (let week = 0; week < SPLIT_WEEKS; week++) {
    house.chores.forEach((chore, i) => {
      if (shares.some((s) => s.weeks[week]?.johns.some((j) => j.id === chore.id))) totals[(i + week) % totals.length]! += chore.points;
    });
  }
  return totals;
}

const apart = (totals: readonly number[]) => Math.max(...totals) - Math.min(...totals);

/** One housemate's month taken in turns and balanced by points. */
export interface TurnsRow {
  name: string;
  turns: number;
  points: number;
}

/** The fair share as a diagram shows it, to a tenth of a point: a house of 3 shares 56 points as 18.7 each. */
export const fairShareShown = (n: number): string => String(Math.round(n * 10) / 10);

/** A house's month both ways: everyone's points, the fair share, how far apart each way leaves the most and the fewest, and the scale to draw it on. */
export interface TurnsVsPoints {
  jobs: number;
  people: TurnsRow[];
  fair: number;
  apart: { turns: number; points: number };
  scale: { from: number; to: number };
}

export function turnsVsPoints(size: ChartSize): TurnsVsPoints {
  const { house, shares } = dealt(size);
  const turns = turnsTotals(house, shares);
  const people = shares.map((s, i) => ({ name: s.name, turns: turns[i]!, points: s.total }));
  const all = people.flatMap((p) => [p.turns, p.points]);
  return {
    jobs: house.chores.length,
    people,
    fair: fairShare(shares),
    apart: { turns: apart(turns), points: apart(shares.map((s) => s.total)) },
    scale: { from: Math.max(0, Math.floor(Math.min(...all) / 2) * 2 - 2), to: Math.ceil(Math.max(...all) / 2) * 2 + 2 },
  };
}

/** One John someone did in a week, with its kind's name for its colour. */
export interface MonthJohn {
  name: string;
  points: number;
  kind: Category;
}

/** A house's month as each housemate's Johns, week by week, the kinds among them, and the fair share. */
export interface MonthByJohn {
  people: { name: string; total: number; weeks: { points: number; johns: MonthJohn[] }[] }[];
  kinds: { kind: Category; label: string }[];
  fair: number;
}

export function monthByJohn(size: ChartSize): MonthByJohn {
  const { house, shares } = dealt(size);
  const kindOf = new Map(house.chores.map((c) => [c.id, c.preset ?? "kitchen"]));
  const people = shares.map((s) => ({
    name: s.name,
    total: s.total,
    weeks: s.weeks.map((w) => ({ points: w.points, johns: w.johns.map((j) => ({ name: j.name, points: j.points, kind: kindOf.get(j.id)! })) })),
  }));
  const used = new Set(people.flatMap((p) => p.weeks.flatMap((w) => w.johns.map((j) => j.kind))));
  const kinds = house.chores.flatMap((c) => (c.preset && used.has(c.preset) ? [c.preset] : []));
  return { people, kinds: [...new Set(kinds)].map((kind) => ({ kind, label: CATEGORY_LABEL[kind] })), fair: fairShare(shares) };
}
