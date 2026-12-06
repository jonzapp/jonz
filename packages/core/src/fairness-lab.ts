/**
 * The fairness lab's houses: seeded houses whose people behave differently, for running under each claim rule
 * (steady-run.ts, ClaimRule) for years and measuring how evenly the work ends up split (fairness-measure.ts). The
 * same seed always builds the same house, on any machine.
 */
import type { DealMode } from "./domain";
import { range, wk } from "./steady-houses";
import { KINDS, mulberry } from "./steady-matrix";
import type { RunHouse, RunJohn, RunPerson } from "./steady-run-types";

/** How someone behaves, beyond doing what they're handed. */
export type Behaviour = "steady" | "keen" | "early" | "pair" | "slack";

export const BEHAVIOURS: Record<Behaviour, string> = {
  steady: "Does their own Johns, now and then misses one or helps someone",
  keen: "Most weeks also does a John nobody was handed",
  early: "Most weeks also does someone else's John before it's due, picking the smallest",
  pair: "Most weeks does one of their Johns with their partner, points split",
  slack: "Often leaves a John: someone else covers it, or it's missed",
};

/** A lab house: the run's house, the deal it runs under, and how each person behaves. */
export interface LabHouse extends RunHouse {
  mode: DealMode;
  budget: number;
  who: Record<string, Behaviour>;
}

type Draw = () => number;
const NAMES = ["Ada", "Sam", "Priya", "Tom", "Mo", "Lena", "Kit", "Ola"];
const pickOf = <T>(r: Draw, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

/** Two to eight people; about half steady, the rest keen, early, slack, or a pair. One may move in or out. */
function labPeople(r: Draw, weeks: number): { people: RunPerson[]; who: Record<string, Behaviour> } {
  const n = 2 + Math.floor(r() * 7);
  const people: RunPerson[] = NAMES.slice(0, n).map((name, i) => ({ id: "p" + i, name }));
  const who: Record<string, Behaviour> = {};
  for (const p of people) {
    const x = r();
    who[p.id] = x < 0.5 ? "steady" : x < 0.65 ? "keen" : x < 0.8 ? "early" : x < 0.9 ? "slack" : "steady";
  }
  if (n >= 3 && r() < 0.3) [who.p0, who.p1] = ["pair", "pair"];
  const last = people[n - 1];
  const x = r();
  if (x < 0.15) last.from = 2 + Math.floor(r() * (weeks / 2));
  else if (x < 0.3) last.until = Math.floor(weeks / 2) + Math.floor(r() * (weeks / 2 - 2));
  return { people, who };
}

/** Four to fourteen Johns of 1 to 5 points on the lab's schedules; a few done together, for a group, or on call. */
function labJohns(r: Draw, people: readonly RunPerson[]): RunJohn[] {
  const johns: RunJohn[] = range(1, 4 + Math.floor(r() * 11)).map((i) => {
    const j: RunJohn = { name: "John " + i, pts: 1 + Math.floor(r() * 5), day: 1 + Math.floor(r() * 7), sched: pickOf(r, KINDS)(r) };
    const y = r();
    if (y < 0.05) j.crew = r() < 0.5 ? 0 : 2;
    else if (y < 0.12 && people.length >= 4) j.group = people.slice(0, 2).map((p) => p.id);
    else if (y < 0.2) j.fixed = j.sched !== undefined && "every" in j.sched && j.sched.every <= 2;
    return j;
  });
  if (r() < 0.2) johns.push({ name: "On call", pts: 1 + Math.floor(r() * 3), day: 1, onCall: true, sched: wk(1) });
  return johns;
}

/** What each person does week by week, by how they behave; and time away for anyone, now and then. */
function labLife(r: Draw, house: Pick<LabHouse, "people" | "who">, weeks: number): Partial<RunHouse> {
  const life = { away: {} as Record<number, string[]>, miss: [] as [number, string][], cover: [] as [number, string, string][], claims: [] as [number, string, null][], helps: [] as [number, string, string][], extras: [] as [number, string, null][] };
  const ids = house.people.map((p) => p.id);
  const partner = (id: string) => ids.find((x) => x !== id && house.who[x] === "pair");
  for (const w of range(1, weeks)) {
    for (const id of ids) {
      const x = r();
      const other = pickOf(r, ids.filter((o) => o !== id));
      if (r() < 0.05) (life.away[w] ??= []).push(id);
      const as = house.who[id];
      if (as === "keen" && x < 0.6) life.extras.push([w, id, null]);
      else if (as === "early" && x < 0.6) life.claims.push([w, id, null]);
      else if (as === "pair" && x < 0.5 && partner(id)) life.helps.push([w, id, partner(id)!]);
      else if (as === "slack" && x < 0.35) {
        if (x < 0.17) life.miss.push([w, id]);
        else life.cover.push([w, id, other]);
      }
      else if (x < 0.03) life.miss.push([w, id]);
      else if (x < 0.06) life.helps.push([w, id, other]);
    }
  }
  return life;
}

/** The lab's house for a seed: its people and how they behave, its list, its deal, and its weeks. */
export function labHouse(seed: number, weeks: number): LabHouse {
  const r = mulberry(seed);
  const { people, who } = labPeople(r, weeks);
  const johns = labJohns(r, people);
  const mode: DealMode = r() < 0.7 ? "smart" : "classic";
  const budget = pickOf(r, [0, 2, 4, 4, 6]);
  const makeup = pickOf(r, [1, 1, 0.5, 0]);
  const kinds = Object.values(who).filter((b) => b !== "steady");
  const blurb = `${people.length} people (${kinds.length ? kinds.join(", ") : "all steady"}), ${johns.length} Johns, ${mode} on ${budget || "no"} budget.`;
  return { id: "lab-" + seed, group: "Fairness lab", name: `Lab house #${seed}`, blurb, people, johns, makeup, mode, budget, who, ...labLife(r, { people, who }, weeks) };
}
