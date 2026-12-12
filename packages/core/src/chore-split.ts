/**
 * The free chore split at jonz.app/tools/chore-split: anyone, signed in or
 * not, lists who lives with them and their chores, and the deal a house
 * uses (steadyRun, Smart with no limit) runs them a month ahead, so they see
 * who does what each week and that it comes out even. "Start this house"
 * carries the chores into a new house as its John list (splitDraft). Pure:
 * the page only shows what this works out.
 */
import { z } from "zod";

import { CATEGORIES, type Category, type IsoDow } from "./domain";
import { DRAFT_MAX_JOHNS, type HouseDraft } from "./house-draft";
import { STARTER_LISTS } from "./starter-lists";
import { steadyRun } from "./steady-run";
import type { RunJohn } from "./steady-run-types";
import type { Words } from "./words-for";

/** Where the free chore split lives (app/tools/chore-split.tsx). */
export const CHORE_SPLIT_PATH = "/tools/chore-split";

/** Weeks the split runs ahead: a month, so a John every 4 weeks still comes round once. */
export const SPLIT_WEEKS = 4;
/** The fewest people there's anything to split between, and the most the tool takes. */
export const SPLIT_PEOPLE_MIN = 2;
export const SPLIT_PEOPLE_MAX = 8;
export const SPLIT_CHORES_MAX = DRAFT_MAX_JOHNS;
/** How often a chore can come round: every week up to every SPLIT_WEEKS weeks. */
export const SPLIT_EVERY = [1, 2, 3, 4] as const;
/** A chore's effort, as a John's: 1 for the bins up to 20 for a whole day's job. */
export const SPLIT_POINTS_MAX = 20;
export const SPLIT_NAME_MAX = 60;
export const SPLIT_PERSON_MAX = 40;
/** The time a carried chore is due by in the new house, as the starter lists' evening Johns are. */
const CARRIED_DUE_TIME = "21:00";

export const SplitPerson = z.object({
  id: z.string().min(1).max(12),
  name: z.string().max(SPLIT_PERSON_MAX),
});
export type SplitPerson = z.infer<typeof SplitPerson>;

export const SplitChore = z.object({
  id: z.string().min(1).max(12),
  name: z.string().trim().min(1).max(SPLIT_NAME_MAX),
  points: z.number().int().min(1).max(SPLIT_POINTS_MAX),
  everyWeeks: z.number().int().min(1).max(SPLIT_WEEKS),
  /** The day it's due on, carried into the house; the split itself leaves the day to the deal. */
  dueWeekday: z.number().int().min(1).max(7),
  /** The starting kind it goes in once it's a John, or null for No kind. */
  preset: z.enum(CATEGORIES).nullable(),
});
export type SplitChore = z.infer<typeof SplitChore>;

export const SplitList = z.object({
  people: z.array(SplitPerson).max(SPLIT_PEOPLE_MAX),
  chores: z.array(SplitChore).max(SPLIT_CHORES_MAX),
});
export type SplitList = z.infer<typeof SplitList>;

/** The example house the page opens with: three people and a flat share's Johns on a set day. */
const SAMPLE_PEOPLE = ["Alex", "Sam", "Jo"];

export function sampleSplit(): SplitList {
  return {
    people: SAMPLE_PEOPLE.map((name, i) => ({ id: `p${i + 1}`, name })),
    chores: STARTER_LISTS.flat_share
      .filter((j) => j.when === "day")
      .map((j, i) => ({ id: `c${i + 1}`, name: j.name, points: j.points, everyWeeks: j.everyWeeks, dueWeekday: j.dueWeekday, preset: j.preset })),
  };
}

/** A new id for the list's next person ("p") or chore ("c"): one past the highest so far. */
export function nextSplitId(prefix: "p" | "c", taken: readonly { id: string }[]): string {
  const numbers = taken.map((t) => (t.id.startsWith(prefix) ? Number(t.id.slice(1)) : 0)).filter(Number.isFinite);
  return `${prefix}${Math.max(0, ...numbers) + 1}`;
}

/** The day a new chore is due on: the one fewest chores are due on yet, the earliest of those. */
export function quietestDay(chores: readonly Pick<SplitChore, "dueWeekday">[]): IsoDow {
  const count = (day: number) => chores.filter((c) => c.dueWeekday === day).length;
  const days = [1, 2, 3, 4, 5, 6, 7] as const;
  return days.reduce((best, day) => (count(day) < count(best) ? day : best), days[0]);
}

/** A person's name as the split says it: what they typed, or "Person 2" while the box is empty. */
export function splitName(person: SplitPerson, list: SplitList, words: Words): string {
  return person.name.trim() || words("door.split.personLabel", { n: list.people.indexOf(person) + 1 });
}

/** One of someone's chores in one week. */
export interface SplitJohn {
  id: string;
  name: string;
  points: number;
}

/** Someone's month: each week's chores and points, and the month's points. */
export interface SplitShare {
  id: string;
  name: string;
  weeks: { johns: SplitJohn[]; points: number }[];
  total: number;
}

/**
 * Chores that come round every 2 to 4 weeks start in different weeks (the
 * first of each length in week 1, the next in week 2), so a month's work is
 * spread over it rather than landing all at once.
 */
function staggered(chores: readonly SplitChore[]): RunJohn[] {
  const seen = new Map<number, number>();
  return chores.map((c) => {
    const nth = seen.get(c.everyWeeks) ?? 0;
    seen.set(c.everyWeeks, nth + 1);
    return { name: c.id, pts: c.points, day: c.dueWeekday, sched: { every: c.everyWeeks, start: 1 + (nth % c.everyWeeks) } };
  });
}

/**
 * Who does what over SPLIT_WEEKS weeks: the list run forward through the
 * deal, everyone home and every chore done on time, so each chore goes to
 * whoever has done least so far. Nothing to split (fewer than two people, or
 * no chores) gives everyone empty weeks.
 */
export function splitChores(list: SplitList, words: Words): SplitShare[] {
  const nameOf = (p: SplitPerson) => splitName(p, list, words);
  if (list.people.length < SPLIT_PEOPLE_MIN || list.chores.length === 0) {
    return list.people.map((p) => ({ id: p.id, name: nameOf(p), weeks: [], total: 0 }));
  }
  const chores = new Map(list.chores.map((c) => [c.id, c]));
  const { weeks } = steadyRun(
    { id: "split", name: "split", people: list.people.map((p) => ({ id: p.id, name: nameOf(p) })), johns: staggered(list.chores) },
    { mode: "smart", budget: 0, weeks: SPLIT_WEEKS },
  );
  return list.people.map((p) => {
    const mine = weeks.map((w) => {
      const johns = (w.got[p.id] ?? []).map((item) => ({ id: item.name, name: chores.get(item.name)!.name, points: item.pts }));
      return { johns, points: johns.reduce((sum, j) => sum + j.points, 0) };
    });
    return { id: p.id, name: nameOf(p), weeks: mine, total: mine.reduce((sum, w) => sum + w.points, 0) };
  });
}

/**
 * The chores as a new house's draft John list, as a starter list's are: each
 * in its starting kind by name (made when kept), due on its day by
 * CARRIED_DUE_TIME, done by one person, for everyone.
 */
export function splitDraft(chores: readonly SplitChore[], words: Words): HouseDraft {
  const kindOf = (preset: Category | null) => (preset ? words(`ask.draft.kind.${preset}` as const) : null);
  return {
    johns: chores.map((c) => ({
      name: c.name.trim(),
      kind: kindOf(c.preset),
      points: c.points,
      everyWeeks: c.everyWeeks,
      everyMonths: null,
      weekOfMonth: null,
      dueWeekday: c.dueWeekday,
      dueTime: CARRIED_DUE_TIME,
      needsPhoto: false,
      when: "day",
      respondHours: 12,
      perWeek: 2,
      crewCount: 1,
      group: null,
      why: "",
    })),
    groups: [],
    note: null,
  };
}
