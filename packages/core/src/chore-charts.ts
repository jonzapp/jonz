/**
 * Chore charts for houses of 2 to 6, as the site's chore chart article shows
 * them (<ChoreChart size="4" show="week" week="1" /> in an article's MDX, or
 * <ChoreChart show="month" size="4" /> for every size's month, opening on
 * one): a
 * typical list for a house that size, and a month of who does what worked
 * out by the same deal as the free chore split (splitChores, Smart with no
 * limit), so every chart is one Jonz would really deal. English, as the
 * articles are.
 */
import { splitChores, SPLIT_WEEKS, type SplitChore, type SplitList, type SplitShare } from "./chore-split";
import type { Category, IsoDow } from "./domain";
import { wordsFor } from "./words-for";

/** The house sizes with a chart of their own. */
export const CHART_SIZES = [2, 3, 4, 5, 6] as const;
export type ChartSize = (typeof CHART_SIZES)[number];

/** The names in the charts: the chore split's example house, then three more. */
const NAMES = ["Alex", "Sam", "Jo", "Priya", "Ben", "Mia"];

type ChartChore = [name: string, points: number, everyWeeks: number, day: IsoDow, preset: Category, from: ChartSize];

/**
 * A typical shared house's chores, and the smallest house each is on the
 * list for: a bigger house makes more mess (the kitchen twice a week from
 * four, a second bathroom from five). Days are spread over the week.
 */
const CHART_CHORES: readonly ChartChore[] = [
  ["Kitchen wipe-down", 2, 1, 1, "kitchen", 2],
  ["Bins and recycling out", 1, 1, 2, "bins", 2],
  ["Living room tidy", 2, 1, 3, "floors", 4],
  ["Stairs and hallway", 2, 2, 3, "floors", 6],
  ["Second kitchen wipe-down", 2, 1, 4, "kitchen", 4],
  ["Toilet paper and supplies", 1, 2, 4, "errands", 2],
  ["Fridge clear-out", 2, 2, 5, "kitchen", 2],
  ["Bathroom clean", 4, 1, 6, "bathroom", 2],
  ["Second bathroom clean", 4, 1, 6, "bathroom", 5],
  ["Vacuum and mop", 3, 1, 7, "floors", 2],
  ["Kitchen deep clean", 5, 2, 7, "kitchen", 2],
];

/** The house a chart is for: its first `size` names, and the chores on the list at that size. */
export function chartHouse(size: ChartSize): SplitList {
  return {
    people: NAMES.slice(0, size).map((name, i) => ({ id: `p${i + 1}`, name })),
    chores: CHART_CHORES.filter((c) => c[5] <= size).map(
      ([name, points, everyWeeks, dueWeekday, preset], i): SplitChore => ({ id: `c${i + 1}`, name, points, everyWeeks, dueWeekday, preset }),
    ),
  };
}

const often = (weeks: number) => (weeks === 1 ? "Every week" : `Every ${weeks} weeks`);
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A table of a chart: its column names and rows. Three short columns at most, so it reads on a 320 phone. */
export interface ChartTable {
  head: readonly string[];
  rows: readonly (readonly string[])[];
}

/** Which part of a chart a block shows: the jobs, one week, or everyone's points. */
export const CHART_SHOWS = ["jobs", "week", "points"] as const;
export type ChartShow = (typeof CHART_SHOWS)[number];

/** Whether a number is a house size with a chart. */
export function isChartSize(size: number): size is ChartSize {
  return (CHART_SIZES as readonly number[]).includes(size);
}

const WORDS = wordsFor("en", "housemates");

/** A size's month, dealt once. */
function chartMonth(size: ChartSize): { house: SplitList; shares: SplitShare[] } {
  const house = chartHouse(size);
  return { house, shares: splitChores(house, WORDS) };
}

/** The jobs, how often each comes round, and its points. */
function jobsTable(house: SplitList): ChartTable {
  return { head: ["Job", "When", "Points"], rows: house.chores.map((c) => [c.name, often(c.everyWeeks), String(c.points)]) };
}

/** One week of the chart (0 is the first): each job due that week, in the week's order, with its day and who does it. */
function weekTable(house: SplitList, shares: readonly SplitShare[], week: number): ChartTable {
  const due = house.chores.flatMap((c) => {
    const holder = shares.find((s) => s.weeks[week]?.johns.some((j) => j.id === c.id));
    return holder ? [{ day: c.dueWeekday, cells: [c.name, DAYS[c.dueWeekday - 1]!, holder.name] }] : [];
  });
  return { head: ["Job", "Day", "Who"], rows: due.sort((a, b) => a.day - b.day).map((d) => d.cells) };
}

/** Everyone's points each week and over the month. */
function pointsTable(shares: readonly SplitShare[]): ChartTable {
  return { head: ["Housemate", "Weekly", "Total"], rows: shares.map((s) => [s.name, s.weeks.map((w) => w.points).join(", "), String(s.total)]) };
}

/** A part of a size's chart: its jobs, a week (1 to 4), or everyone's points. A week past the month is empty. */
export function chartTable(size: ChartSize, show: ChartShow, week = 1): ChartTable {
  const { house, shares } = chartMonth(size);
  if (show === "jobs") return jobsTable(house);
  if (show === "points") return pointsTable(shares);
  return week >= 1 && week <= SPLIT_WEEKS ? weekTable(house, shares, week - 1) : { head: ["Job", "Day", "Who"], rows: [] };
}

/** How close the month came out: the most and fewest points anyone did. */
export function chartSpread(shares: readonly SplitShare[]): { most: number; fewest: number } {
  const totals = shares.map((s) => s.total);
  return { most: Math.max(...totals), fewest: Math.min(...totals) };
}

/** The sentence on how even a size's month came out. */
export function chartSpreadLine(size: ChartSize): string {
  const { most, fewest } = chartSpread(chartMonth(size).shares);
  return most === fewest ? `Everyone does ${most} points over the month.` : `Over the month everyone does between ${fewest} and ${most} points.`;
}

/** Where a size's month sits in the chore chart article: jonz.app/articles/chore-chart-for-housemates#for-3-housemates. */
export function chartAnchor(size: ChartSize): string {
  return `for-${size}-housemates`;
}

/**
 * Where an old address leads inside the article it moved to. The chore
 * charts were one article a size until 13 December 2026 (Glyn's pick: one
 * article, pick 2 to 6), so an old one, chore-chart-for-3-housemates, opens
 * the chore chart on its size; any other old address, the article's top.
 */
export function movedAnchor(oldSlug: string): string {
  const size = Number(/^chore-chart-for-(\d)-housemates$/.exec(oldSlug)?.[1]);
  return isChartSize(size) ? `#${chartAnchor(size)}` : "";
}
