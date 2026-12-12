/**
 * Chore charts for houses of 2 to 6, one article each: a typical list for a
 * house that size, and a month of who does what worked out by the same deal
 * as the free chore split (splitChores, Smart with no limit), so every chart
 * is one Jonz would really deal. People search for a chart for their own
 * number ("chore chart for 4 roommates"), so each number has its own page.
 */
import { ARTICLE_SLUGS, articlePath, chartSlug, writtenOn, type Article } from "./articles";
import { START_HOUSE } from "./article-sharing";
import { CHORE_SPLIT_PATH, splitChores, SPLIT_WEEKS, type SplitChore, type SplitList, type SplitShare } from "./chore-split";
import type { Category, IsoDow } from "./domain";
import type { Words } from "./words-for";

/** The day these were written. */
const WRITTEN_ON = "2026-12-12";
const WRITTEN = writtenOn(WRITTEN_ON);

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

/** The words each size's chart has of its own: what's different about a house that size. */
const SIZE_NOTES: Record<ChartSize, string> = {
  2: "With two of you it's tempting to split the house in half for good: one does the kitchen, the other the bathroom. Swapping the jobs round means you each know how long the other's take, which is where most arguments between two people start.",
  3: "Three is where taking turns goes wrong: with jobs that come round every two weeks, a strict order keeps handing the same big job to the same person. Sharing by points, as this chart does, fixes that.",
  4: "Four people use the kitchen enough to need it wiped twice a week, so this list has a second kitchen wipe-down and a living room tidy. Each of you still has only a job or two a week.",
  5: "Five people usually means two bathrooms and a busy kitchen, so this list cleans both bathrooms every week. If you share one bathroom, cross the second off.",
  6: "With six there's less for each of you: most weeks everyone has one or two jobs, and it evens out over the month. A house of six usually has two bathrooms and stairs, so both are on the list.",
};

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
const row = (cells: readonly (string | number)[]) => `| ${cells.join(" | ")} |`;
const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]) => [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Three short columns at most, so every table reads on a 320 phone (a reply's Table doesn't fold into rows).
function choresTable(house: SplitList): string {
  return table(["Job", "When", "Points"], house.chores.map((c) => [c.name, often(c.everyWeeks), c.points]));
}

/** One week of the chart: each job due that week, in the week's order, with its day and who does it (the job first, as a table's first column is its widest). */
function weekTable(house: SplitList, share: readonly SplitShare[], week: number): string {
  const due = house.chores.flatMap((c) => {
    const holder = share.find((s) => s.weeks[week]?.johns.some((j) => j.id === c.id));
    return holder ? [{ day: c.dueWeekday, cells: [c.name, DAYS[c.dueWeekday - 1]!, holder.name] }] : [];
  });
  return table(["Job", "Day", "Who"], due.sort((a, b) => a.day - b.day).map((d) => d.cells));
}

/** Everyone's points each week and over the month. */
function pointsTable(shares: readonly SplitShare[]): string {
  return table(["Housemate", "Weekly", "Total"], shares.map((s) => [s.name, s.weeks.map((w) => w.points).join(", "), s.total]));
}

/** How close the month came out: the most and fewest points anyone did. */
export function chartSpread(shares: readonly SplitShare[]): { most: number; fewest: number } {
  const totals = shares.map((s) => s.total);
  return { most: Math.max(...totals), fewest: Math.min(...totals) };
}

function chartArticle(size: ChartSize, words: Words): Article {
  const house = chartHouse(size);
  const shares = splitChores(house, words);
  const { most, fewest } = chartSpread(shares);
  const evenly = most === fewest ? `Everyone does ${most} points over the month.` : `Over the month everyone does between ${fewest} and ${most} points.`;
  return {
    slug: chartSlug(size),
    group: "charts",
    title: `A fair chore chart for ${size} housemates`,
    about: `A ready-made month of chores for ${size} housemates or roommates, shared out evenly by how much work each job is.`,
    name: `For ${size} housemates`,
    meta: `${house.chores.length} jobs over four weeks`,
    on: WRITTEN_ON,
    updated: WRITTEN,
    lead: `Here's a month of chores for a house of ${size}, shared out so everyone does about the same amount of work. ${evenly} It was worked out by the deal Jonz uses: each week every job goes to whoever has done the least so far, counted in points for effort. Copy it, print it, or put in your own names and chores in the free chore split.`,
    sections: [
      {
        heading: "The chores",
        body: `${choresTable(house)}\n\nPoints are effort: 1 is about 5 minutes, 2 about 15, 3 about half an hour and 5 about an hour. Jobs that come round every 2 weeks are due in alternate weeks, so each week has about the same amount to do.`,
      },
      ...Array.from({ length: SPLIT_WEEKS }, (_, week) => ({ heading: `Week ${week + 1}`, body: weekTable(house, shares, week) })),
      {
        heading: "How it evens out",
        body: `${pointsTable(shares)}\n\nNo single week is exactly even, because jobs don't come in equal pieces. Whoever has a heavy week gets a lighter one next, so the month comes out level.`,
      },
      { heading: `A house of ${size}`, body: SIZE_NOTES[size] },
      {
        heading: "Make it yours",
        body: "Put in your own names and chores, and the free chore split works out your month the same way, with no sign-in. Starting a house in Jonz carries the list in, and Jonz deals it out every week from then on.",
        links: [
          { label: "The free fair chore split, with no sign-in", href: CHORE_SPLIT_PATH },
          { label: "A cleaning checklist for a shared house", href: articlePath(ARTICLE_SLUGS.checklist) },
          START_HOUSE,
        ],
      },
    ],
  };
}

export function chartArticles(words: Words): Article[] {
  return CHART_SIZES.map((size) => chartArticle(size, words));
}
