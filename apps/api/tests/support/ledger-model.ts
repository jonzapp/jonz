import { monthOf, monthWindow, settleMonth, type MonthForfeit } from "@app/core";
import { expect } from "vitest";

import { adminClient } from "./clients";

/**
 * The house's money worked out again in TypeScript, straight from the facts
 * and core's own settleMonth (packages/core/src/stake.ts), as
 * docs/specs/one-ledger.md says the ledger works it: each John's fee by the
 * rules in force when it was due, nothing in a skipped week or a month let
 * off, each month split between the people who lived here when it was split
 * and had moved in before it ended, with the cap in force at its end. An
 * independent second opinion for the database's house_ledger_months and
 * house_ledger_money.
 */

interface Rule {
  starts_at: string;
  created_at: string;
  timezone: string;
  stake_minor: number;
  late_forfeit_minor: number;
  missed_forfeit_minor: number;
  pass_plan: string;
  pass_ends_at: string | null;
}

interface Facts {
  rules: Rule[];
  johns: { id: string; user_id: string; outcome: string | null; covered_by: string | null; absent_at: string | null; job_id: string | null; due_at: string; week_id: string }[];
  skipped: Set<string>;
  letOff: Set<string>;
  closes: Map<string, string>;
  members: { user_id: string; joined_at: string }[];
  past: { user_id: string; joined_at: string; left_at: string }[];
  crews: { job_id: string; user_id: string }[];
  payments: { user_id: string; amount_minor: number }[];
}

const ms = (iso: string) => Date.parse(iso);

async function factsOf(houseId: string): Promise<Facts> {
  const db = adminClient();
  const [rules, johns, weeks, letOffs, closes, members, past, crews, payments] = await Promise.all([
    db.from("house_rule_changes").select("*").eq("house_id", houseId),
    db.from("assignments").select("id, user_id, outcome, covered_by, absent_at, job_id, due_at, week_id").eq("house_id", houseId),
    db.from("weeks").select("id, skipped_at").eq("house_id", houseId),
    db.from("month_let_offs").select("month").eq("house_id", houseId),
    db.from("month_closes").select("month, closed_at").eq("house_id", houseId),
    db.from("members").select("user_id, joined_at").eq("house_id", houseId),
    db.from("past_members").select("user_id, joined_at, left_at").eq("house_id", houseId),
    db.from("crew_members").select("job_id, user_id").eq("house_id", houseId),
    db.from("ledger_entries").select("user_id, amount_minor").eq("house_id", houseId).eq("kind", "payment"),
  ]);
  return {
    rules: rules.data as Rule[],
    johns: johns.data!,
    skipped: new Set(weeks.data!.filter((w) => w.skipped_at).map((w) => w.id)),
    letOff: new Set(letOffs.data!.map((l) => l.month)),
    closes: new Map(closes.data!.map((c) => [c.month, c.closed_at])),
    members: members.data!,
    past: past.data!,
    crews: crews.data!,
    payments: payments.data!,
  };
}

/** The rules in force at a moment: the newest that had started, or the first of all when none had. */
function ruleAt(rules: readonly Rule[], at: number): Rule {
  const started = rules.filter((r) => ms(r.starts_at) <= at);
  const pool = started.length > 0 ? started : rules;
  const order = started.length > 0 ? -1 : 1;
  return [...pool].sort((a, b) => order * (ms(a.starts_at) - ms(b.starts_at)) || ms(b.created_at) - ms(a.created_at))[0];
}

interface Fee extends MonthForfeit {
  month: string;
  due: number;
  id: string;
}

/** Each settled John's fee, by the rules when it was due, in the month it was due in then. */
function feesOf(f: Facts): Fee[] {
  const fees: Fee[] = [];
  for (const a of f.johns) {
    if (!a.outcome || !["late", "missed", "covered"].includes(a.outcome) || f.skipped.has(a.week_id)) continue;
    const due = ms(a.due_at);
    const rule = ruleAt(f.rules, due);
    const hasPass = rule.pass_plan === "founding" || (rule.pass_ends_at !== null && ms(rule.pass_ends_at) > due);
    const amount = !hasPass ? 0 : a.outcome === "late" ? rule.late_forfeit_minor : rule.missed_forfeit_minor;
    if (amount === 0) continue;
    const to =
      a.outcome === "covered"
        ? [a.covered_by!]
        : a.absent_at
          ? f.crews.filter((c) => c.job_id === a.job_id).map((c) => c.user_id).sort()
          : null;
    fees.push({ id: a.id, userId: a.user_id, amount, to, month: monthOf(new Date(due), rule.timezone), due });
  }
  return fees.sort((a, b) => a.due - b.due || a.id.localeCompare(b.id));
}

/** Who shares a month: who lived here when it was split (or lives here now, before then), moved in before it ended, in join order. */
function sharersOf(f: Facts, month: string, endsAt: number): string[] {
  const closed = f.closes.get(month);
  const here = f.members.filter((m) => !closed || ms(m.joined_at) <= ms(closed));
  const gone = closed ? f.past.filter((p) => ms(p.joined_at) <= ms(closed) && ms(p.left_at) > ms(closed)) : [];
  return [...here, ...gone]
    .filter((p) => ms(p.joined_at) < endsAt)
    .sort((a, b) => ms(a.joined_at) - ms(b.joined_at) || a.user_id.localeCompare(b.user_id))
    .map((p) => p.user_id);
}

interface ModelMonth {
  month: string;
  closed: boolean;
  /** Each person's net for the month: back over the cap plus their split, less what they were charged. */
  net: Map<string, number>;
}

/** Each month with money in it, split as core splits it. */
async function modelMonths(houseId: string): Promise<ModelMonth[]> {
  const f = await factsOf(houseId);
  const fees = feesOf(f).filter((x) => !f.letOff.has(x.month));
  const months = [...new Set(fees.map((x) => x.month))].sort();
  return months.map((month) => {
    const zone = ruleAt(f.rules, ms(`${month}-01T00:00:00Z`)).timezone;
    const endsAt = monthWindow(month, zone).endsAt.getTime();
    const stake = ruleAt(f.rules, endsAt - 1).stake_minor;
    const mine = fees.filter((x) => x.month === month);
    const split = settleMonth(sharersOf(f, month, endsAt), stake, mine, month);
    const net = new Map<string, number>();
    const add = (id: string, amount: number) => net.set(id, (net.get(id) ?? 0) + amount);
    for (const x of mine) add(x.userId, -x.amount);
    for (const e of split.entries) add(e.userId, e.amount);
    return { month, closed: f.closes.has(month), net };
  });
}

/** What each person still owes (minus) or is owed: every split month, and payments. */
async function modelStillOwed(houseId: string): Promise<Map<string, number>> {
  const f = await factsOf(houseId);
  const owed = new Map<string, number>();
  const add = (id: string, amount: number) => owed.set(id, (owed.get(id) ?? 0) + amount);
  for (const m of await modelMonths(houseId)) if (m.closed) for (const [id, v] of m.net) add(id, v);
  for (const p of f.payments) add(p.user_id, p.amount_minor);
  return owed;
}

/** Drops zeros and sorts, so two maps of money compare whoever is listed with nothing. */
export function moneyOf(map: ReadonlyMap<string, number>): [string, number][] {
  return [...map].filter(([, v]) => v !== 0).sort(([a], [b]) => a.localeCompare(b));
}

/**
 * The database's ledger and the model agree, month by month and person by
 * person, and every month sums to nothing.
 */
export async function expectMoneyFromFacts(houseId: string) {
  const db = adminClient();
  const model = await modelMonths(houseId);
  const { data: rows, error } = await db.rpc("house_ledger_months", { p_house: houseId });
  expect(error).toBeNull();
  const sql = new Map<string, Map<string, number>>();
  for (const r of rows!) {
    const net = sql.get(r.month) ?? new Map<string, number>();
    net.set(r.user_id, (net.get(r.user_id) ?? 0) + Number(r.cap_back) + Number(r.share) - Number(r.charged));
    sql.set(r.month, net);
  }
  expect([...sql.keys()].sort(), "months with money").toEqual(model.map((m) => m.month));
  for (const m of model) {
    expect(moneyOf(sql.get(m.month)!), m.month).toEqual(moneyOf(m.net));
    expect([...m.net.values()].reduce((t, v) => t + v, 0), `${m.month} sums to nothing`).toBe(0);
  }
  const { data: money } = await db.rpc("house_ledger_money", { p_house: houseId });
  const owed = new Map(money!.map((m) => [m.user_id, Number(m.still_owed)]));
  expect(moneyOf(owed), "still owed").toEqual(moneyOf(await modelStillOwed(houseId)));
}

/**
 * Points add up, week by week and John by John, in every week not skipped:
 * a week's shares come to the points of the Johns in it (to the penny each
 * person's share is kept to), the part let off to the points of the Johns
 * let off, and each John's lines to its points when someone did it (or it's
 * still open), nothing when it was missed or let off.
 */
export async function expectPointsAddUp(houseId: string) {
  const db = adminClient();
  const [{ data: lines }, { data: johns }, { data: weeks }, { data: sharers }] = await Promise.all([
    db.rpc("house_ledger_points", { p_house: houseId }),
    db.from("assignments").select("id, week_id, points, outcome, excused, covered_by").eq("house_id", houseId),
    db.from("weeks").select("id, skipped_at").eq("house_id", houseId),
    db.from("john_sharers").select("assignment_id, user_id, share").eq("house_id", houseId),
  ]);
  const people = new Set(sharers!.map((s) => s.user_id)).size;
  const counted = johns!.filter((a) => !weeks!.find((w) => w.id === a.week_id)!.skipped_at);
  const letOff = (a: (typeof counted)[number]) => !a.covered_by && (a.excused || a.outcome === "excused");
  const total = (kind: string, weekId: string) =>
    lines!.filter((l) => l.week_id === weekId && l.line_id.startsWith(`${kind}:`)).reduce((t, l) => t + Number(l.points), 0);
  for (const w of weeks!.filter((x) => !x.skipped_at)) {
    const mine = counted.filter((a) => a.week_id === w.id);
    const tolerance = 0.006 * Math.max(people, 1);
    expect(Math.abs(-total("dealt", w.id) - mine.reduce((t, a) => t + a.points, 0)), `week ${w.id} shares`).toBeLessThanOrEqual(tolerance);
    const excused = mine.filter(letOff).reduce((t, a) => t + a.points, 0);
    expect(Math.abs(total("share_let_off", w.id) - excused), `week ${w.id} let off`).toBeLessThanOrEqual(tolerance);
    expectEachShare(w.id, mine.map((a) => ({ sharers: sharers!.filter((s) => s.assignment_id === a.id), letOff: letOff(a) })), lines!);
  }
  for (const a of counted) {
    const worked = lines!.filter((l) => l.assignment_id === a.id).reduce((t, l) => t + Number(l.points), 0);
    const credited = a.covered_by !== null || (a.outcome !== "missed" && !letOff(a));
    expect(worked, `John ${a.id} (${a.outcome})`).toBeCloseTo(credited ? a.points : 0, 6);
  }
}

type PointsLine = { line_id: string; week_id: string | null; user_id: string; points: number };

/**
 * Each person's share of a week, after what was let off, is their own share
 * of each John not let off: a John let off gives back only to whoever shared
 * it. Only where every John of the week keeps its sharers (dealt since part 3a).
 */
function expectEachShare(weekId: string, johns: { sharers: { user_id: string; share: number }[]; letOff: boolean }[], lines: PointsLine[]) {
  if (johns.some((j) => j.sharers.length === 0)) return;
  const sum = (list: typeof johns, userId: string) =>
    list.flatMap((j) => j.sharers).filter((s) => s.user_id === userId).reduce((t, s) => t + Number(s.share), 0);
  const people = new Set(johns.flatMap((j) => j.sharers.map((s) => s.user_id)));
  for (const userId of people) {
    const kept = sum(johns, userId) - sum(johns.filter((j) => j.letOff), userId);
    const owed = -lines
      .filter((l) => l.week_id === weekId && l.user_id === userId && /^(dealt|share_let_off):/.test(l.line_id))
      .reduce((t, l) => t + Number(l.points), 0);
    expect(Math.abs(owed - kept), `week ${weekId}, ${userId}'s share after let-offs`).toBeLessThanOrEqual(0.011);
  }
}
