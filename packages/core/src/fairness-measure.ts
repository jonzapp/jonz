/**
 * The fairness lab's measures (fairness-lab.ts has its houses): one house run under each claim rule for years, then
 * how far apart the standings of the people at home drifted, how much of their share each person did, and how much
 * more the steady people did than the same house under today's rules. `summarise` turns thousands of houses into
 * the report.
 */
import { check } from "./steady-checks";
import type { Behaviour, LabHouse } from "./fairness-lab";
import { steadyRun } from "./steady-run";
import type { ClaimRule, RunWeek } from "./steady-run-types";

/** A rule the lab tries: what people may claim, and the cap on claims for anyone well ahead (in weeks of a share). */
export interface LabRule {
  claims: ClaimRule;
  cap?: number;
}

export const LAB_RULES: readonly LabRule[] = [
  { claims: "own" },
  { claims: "dealt" },
  { claims: "dealt", cap: 2 },
  { claims: "dealt", cap: 1 },
  { claims: "next turn" },
  { claims: "next turn", cap: 2 },
  { claims: "on top" },
  { claims: "on top", cap: 2 },
];

/** A rule's name in the report: "dealt, cap 2". */
export const ruleName = (r: LabRule): string => (r.cap === undefined ? r.claims : `${r.claims}, cap ${r.cap}`);

/** One person over a run: how they behave, how long they lived there, the work they did and their share of it. */
interface PersonTotal {
  id: string;
  as: Behaviour;
  weeks: number;
  done: number;
  share: number;
  /** Points of Johns they did that nobody was handed. */
  extra: number;
  /** Their standing at the end against the average of the people there, in the house's biggest Johns; null if they'd left. */
  end: number | null;
}

/** One house under one rule. Gaps are in the house's biggest Johns: how close to level a deal of whole Johns can keep people. */
export interface RuleMeasure {
  rule: string;
  /** The typical gap between the furthest ahead and furthest behind at home, over the weeks. */
  gap: number;
  /** The gap it reached in its worst twentieth of weeks. */
  gapHigh: number;
  people: PersonTotal[];
  /** Points done in all, by everyone. */
  work: number;
  /** The fairness rules (steady-checks.ts) that failed. */
  fails: string[];
}

const quantile = (xs: readonly number[], q: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

/** Each week from the 13th: the spread of balances among people home who have lived there the last 12 weeks. */
function gaps(weeks: readonly RunWeek[], unit: number): number[] {
  const out: number[] = [];
  weeks.forEach((wk, i) => {
    if (i < 12) return;
    const settled = wk.present.filter((id) => !wk.away.includes(id) && weeks.slice(i - 12, i).every((x) => x.present.includes(id)));
    if (settled.length < 2) return;
    const v = settled.map((id) => wk.bal[id]);
    out.push((Math.max(...v) - Math.min(...v)) / unit);
  });
  return out;
}

function totals(house: LabHouse, weeks: readonly RunWeek[], unit: number): PersonTotal[] {
  const by = new Map<string, PersonTotal>(house.people.map((p) => [p.id, { id: p.id, as: house.who[p.id], weeks: 0, done: 0, share: 0, extra: 0, end: null }]));
  for (const wk of weeks) {
    for (const e of wk.end) Object.assign(by.get(e.pid)!, { weeks: by.get(e.pid)!.weeks + 1, done: by.get(e.pid)!.done + e.done, share: by.get(e.pid)!.share + e.share });
    for (const x of wk.extras) by.get(x.by)!.extra += x.pts;
  }
  const last = weeks[weeks.length - 1];
  const avg = last.present.reduce((s, id) => s + last.bal[id], 0) / Math.max(1, last.present.length);
  for (const id of last.present) by.get(id)!.end = (last.bal[id] - avg) / unit;
  return [...by.values()];
}

/** One house, run for `weeks` under one rule, measured. */
export function measureRule(house: LabHouse, rule: LabRule, weeks: number): RuleMeasure {
  const res = steadyRun(house, { mode: house.mode, budget: house.budget, weeks, claims: rule.claims, claimCap: rule.cap });
  const unit = Math.max(...house.johns.map((j) => j.pts));
  const g = gaps(res.weeks, unit);
  const people = totals(house, res.weeks, unit);
  return { rule: ruleName(rule), gap: quantile(g, 0.5), gapHigh: quantile(g, 0.95), people, work: people.reduce((s, p) => s + p.done, 0), fails: Object.keys(check(res).fails) };
}

/** A spread of values: the middle, and the low and high ends. */
interface Spread {
  low: number;
  mid: number;
  high: number;
}
const spreadOf = (xs: readonly number[], low = 0.05, high = 0.95): Spread => ({ low: quantile(xs, low), mid: quantile(xs, 0.5), high: quantile(xs, high) });

/** One rule over every house: the report's row. */
export interface RuleReport {
  rule: string;
  houses: number;
  /** Each house's typical gap, across houses (low is the 5th in 100, high the 95th). */
  gap: Spread;
  /** Each house's worst-weeks gap, across houses (high is the 99th in 100). */
  gapHigh: Spread;
  /** Work done over share, for everyone who lived there half a year or more, by how they behave. */
  doneOverShare: Partial<Record<Behaviour, Spread & { people: number }>>;
  /** Where people ended against the average, in biggest Johns, by how they behave. */
  endedAt: Partial<Record<Behaviour, Spread>>;
  /** How much more (per week, in points) the steady people did than in the same house under today's rules. */
  steadyMore: Spread;
  /** Houses where each fairness rule failed. */
  fails: Record<string, number>;
}

/** A row of the report from every house's measures under one rule, and the same houses under today's rules. */
export function summarise(runs: readonly RuleMeasure[], today: readonly RuleMeasure[]): RuleReport {
  const people = runs.flatMap((r) => r.people.filter((p) => p.weeks >= 26 && p.share > 0));
  const kinds = [...new Set(people.map((p) => p.as))].sort();
  const steadyMore = runs.flatMap((r, i) =>
    r.people.filter((p) => p.as === "steady" && p.weeks >= 26).map((p) => (p.done - today[i].people.find((q) => q.id === p.id)!.done) / p.weeks),
  );
  const fails: Record<string, number> = {};
  for (const r of runs) for (const f of r.fails) fails[f] = (fails[f] ?? 0) + 1;
  return {
    rule: runs[0]?.rule ?? "own",
    houses: runs.length,
    gap: spreadOf(runs.map((r) => r.gap)),
    gapHigh: spreadOf(runs.map((r) => r.gapHigh), 0.05, 0.99),
    doneOverShare: Object.fromEntries(kinds.map((k) => {
      const of = people.filter((p) => p.as === k);
      return [k, { ...spreadOf(of.map((p) => p.done / p.share)), people: of.length }];
    })),
    endedAt: Object.fromEntries(kinds.map((k) => [k, spreadOf(people.filter((p) => p.as === k && p.end !== null).map((p) => p.end!))])),
    steadyMore: spreadOf(steadyMore),
    fails,
  };
}
