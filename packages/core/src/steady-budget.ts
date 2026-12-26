/**
 * The budget sheet's words: what each budget does to a house's own list,
 * from running that list forward through the deal (steadyRun) for half a
 * year, and which one fits. Pure, so the sheet and the tests agree.
 *
 * Suggested is the smallest budget that keeps most of the list on its own
 * schedule (KEEPS_UP of it): small enough that nobody faces a pile, big
 * enough that "every week" means it. Busy when none does. A list too long
 * for even Busy (a John more than three times slower than its schedule)
 * says so, and how much it asks.
 *
 * The John list reads the same run, for the budget the house has: a John
 * that comes round less often than it's set to says so on its row
 * (realPaces).
 */
import type { JohnDef } from "./board";
import { weeklyEffort } from "./board";
import type { DealMode } from "./domain";
import type { RunHouse, RunJohn } from "./steady-run-types";
import { periodOf, steadyRun } from "./steady-run";
import type { Words } from "./words-for";

/** Weeks run forward, and the first few left out while a fresh list settles. */
const RUN_WEEKS = 26;
const SETTLE_WEEKS = 4;
const COUNTED_WEEKS = RUN_WEEKS - SETTLE_WEEKS;
/** The part of a list the suggested budget keeps on its own schedule, at least. */
const KEEPS_UP = 0.75;
/** A John that comes round this many times less often than its schedule, even on Busy, means the list is too long. */
const MOST_SLIP = 3;
/** A John is on its schedule while it comes round no more than this much slower: one missed turn in the run is not a habit. */
const ON_TIME = 1.15;
/** How many turns a John needs in the run for its pace to mean anything: a rarer one is taken to keep to its schedule. */
const ENOUGH_TURNS = 4;

export type BudgetJohn = Pick<
  JohnDef,
  "id" | "points" | "everyWeeks" | "everyMonths" | "weekOfMonth" | "dueWeekday" | "when" | "perWeek" | "crewCount" | "groupId"
> & { keepsDay?: boolean };

/** How often each John came round in the run, in weeks between turns (Infinity: never). */
export function comesRound(
  johns: readonly BudgetJohn[],
  people: readonly string[],
  groups: Readonly<Record<string, readonly string[]>>,
  mode: DealMode,
  budget: number,
): { gaps: Map<string, number>; each: number } {
  const house: RunHouse = {
    id: "list",
    name: "list",
    people: people.map((id) => ({ id, name: id })),
    johns: johns.map((j): RunJohn => {
      const group = j.groupId ? groups[j.groupId]?.filter((id) => people.includes(id)) : undefined;
      return {
        name: j.id,
        pts: j.when === "on_call" ? j.points * j.perWeek : j.points,
        day: j.dueWeekday,
        sched: j.everyMonths ? { months: j.everyMonths, nth: j.weekOfMonth ?? 1 } : { every: j.everyWeeks },
        ...(j.when === "on_call" ? { onCall: true } : {}),
        ...(j.keepsDay && j.when !== "on_call" ? { fixed: true } : {}),
        ...(j.when !== "on_call" && j.crewCount !== 1 ? { crew: j.crewCount } : {}),
        ...(group?.length ? { group } : {}),
      };
    }),
  };
  const run = steadyRun(house, { mode, budget, weeks: RUN_WEEKS });
  const counted = run.weeks.filter((w) => w.w > SETTLE_WEEKS);
  const turns = new Map<string, number>();
  let items = 0;
  for (const w of counted) {
    for (const got of Object.values(w.got)) {
      items += got.filter((i) => !i.onCall).length;
      for (const id of new Set(got.map((i) => i.name))) turns.set(id, (turns.get(id) ?? 0) + 1);
    }
  }
  // A John done together is one turn, however many hands.
  for (const j of house.johns) {
    if (j.crew === undefined) continue;
    const weeks = counted.filter((w) => Object.values(w.got).some((g) => g.some((i) => i.name === j.name))).length;
    turns.set(j.name, weeks);
  }
  const gaps = new Map(house.johns.map((j) => [j.name, turns.get(j.name) ? counted.length / turns.get(j.name)! : Infinity]));
  return { gaps, each: people.length ? items / counted.length / people.length : 0 };
}

const weekly = (j: BudgetJohn) => j.everyWeeks === 1 && !j.everyMonths;

/** A John's own schedule, in weeks between turns. */
const schedule = (j: BudgetJohn) => periodOf(j.everyMonths ? { months: j.everyMonths, nth: 1 } : { every: j.everyWeeks });

/** Whether the run is long enough to show how often a John comes round: one every 3 months has too few turns in it. */
const judged = (j: BudgetJohn) => schedule(j) * ENOUGH_TURNS <= COUNTED_WEEKS;

/**
 * How often a John really comes round, in whole weeks, when that's less
 * often than it's set to; null when it keeps to its schedule. 1 is a weekly
 * John that comes round most weeks, though not every one. On call never
 * waits, and a John too rare to show a pace in the run (every 3 months, say)
 * isn't judged.
 */
export function realPace(john: BudgetJohn, gap: number | undefined): number | null {
  if (gap === undefined || john.when === "on_call" || !judged(john)) return null;
  const set = schedule(john);
  if (gap / set <= ON_TIME) return null;
  const weeks = Math.min(COUNTED_WEEKS, Math.round(gap));
  return weeks > set || weekly(john) ? weeks : null;
}

/** The Johns that come round less often than they're set to on the house's budget, by id, each with its real pace (realPace). */
export function realPaces(
  johns: readonly BudgetJohn[],
  people: readonly string[],
  house: { groups: Readonly<Record<string, readonly string[]>>; mode: DealMode; budget: number },
): Map<string, number> {
  if (people.length === 0 || johns.length === 0 || house.budget === 0) return new Map();
  const { gaps } = comesRound(johns, people, house.groups, house.mode, house.budget);
  return new Map(johns.flatMap((j) => {
    const pace = realPace(j, gaps.get(j.id));
    return pace === null ? [] : [[j.id, pace] as const];
  }));
}

export interface BudgetChoice {
  budget: number;
  label: string;
  /** What it does to this list, in a sentence or two. */
  effect: string;
  suggested: boolean;
}

/** Each budget, what it does to the list, and the one that fits. */
export function budgetChoices(
  johns: readonly BudgetJohn[],
  people: readonly string[],
  groups: Readonly<Record<string, readonly string[]>>,
  mode: DealMode, words: Words,
): { choices: BudgetChoice[]; need: number; tooLong: boolean } {
  const need = people.length ? weeklyEffort(johns, people.length) / people.length : 0;
  const day = johns.filter((j) => j.when !== "on_call");
  const runs = [2, 4, 6].map((budget) => {
    const { gaps, each } = comesRound(johns, people, groups, mode, budget);
    return { budget, gaps, each, paces: day.map((j) => ({ j, pace: realPace(j, gaps.get(j.id)) })) };
  });
  const suggested = runs.find((r) => r.paces.filter((p) => p.pace === null).length >= KEEPS_UP * day.length)?.budget ?? 6;
  const busy = runs[runs.length - 1].gaps;

  const choices: BudgetChoice[] = runs.map((r) => ({
    budget: r.budget,
    label: words('week.steady.budgetName', { budget: r.budget }),
    effect: `${words('week.steady.johnsEach', { n: Math.max(1, Math.round(r.each)) })} ${often(r.paces, words)}`,
    suggested: r.budget === suggested,
  }));
  choices.push({ budget: 0, label: words('week.steady.budgetName', { budget: 0 }), effect: words('week.steady.noLimit'), suggested: false });
  return { choices, need, tooLong: day.some((j) => judged(j) && busy.get(j.id)! / schedule(j) > MOST_SLIP) };
}

/**
 * How often the list's Johns come round on a budget, in words: everything as
 * it's set, or how many of the weekly ones keep their week and how often the
 * rest come ("2 of your 6 weekly Johns come round every week, the rest about
 * every 2 weeks.").
 */
function often(paces: readonly { j: BudgetJohn; pace: number | null }[], words: Words): string {
  const each = paces.filter((p) => weekly(p.j));
  const all = each.length === paces.length;
  if (paces.every((p) => p.pace === null)) return words(all ? 'week.steady.everyWeek' : 'week.steady.onTime');
  if (!each.length) return words('week.steady.someWait');
  const late = each.flatMap((p) => (p.pace === null ? [] : [p.pace]));
  const kept = each.length - late.length;
  if (!late.length) return words('week.steady.weeklyEvery', { lo: 1, all });
  const hi = Math.max(...late);
  const least = Math.min(...late);
  if (kept > 0) {
    // Beside the ones that come every week, one that only sometimes waits is rounded in with those that wait longer.
    const lo = hi === 1 ? 1 : Math.max(2, least);
    return words('week.steady.weeklyKept', { kept, n: each.length, late: late.length, pace: hi === 1 ? 'most' : lo === hi ? 'about' : 'range', lo, hi });
  }
  if (hi === 1) return words('week.steady.weeklyMost', { all });
  return least === hi ? words('week.steady.weeklyEvery', { lo: least, all }) : words('week.steady.weeklyEveryRange', { lo: least, hi, all });
}
