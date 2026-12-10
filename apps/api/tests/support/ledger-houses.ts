import { settleUp, weekWindow, type Tables, type WeekWindow } from "@app/core";
import { expect } from "vitest";

import { adminClient, type Actor } from "./clients";
import { expectOk } from "./expect";
import { deal, ZONE, type House } from "./factories";
import { stillOwedOf } from "./ledger";
import { v1 } from "./v1";

/**
 * Houses played out for the ledger's tests (tests/db/ledger-*.test.ts):
 * weeks dealt by the engine on fixed days long past, results written as the
 * clock writes them (settle_assignments), months split as the clock splits
 * them (close_month), and admin changes made on /v1 as the app makes them.
 * Nothing here reads the real clock.
 */

const HOUR = 3_600_000;
type John = Tables<"assignments">;

/** The week (Monday to Sunday, in London) that a day falls in. */
export function weekOf(day: string): WeekWindow {
  return weekWindow(new Date(`${day}T12:00:00Z`), ZONE, 1);
}

/** A week dealt by the engine, its Johns by name. */
export async function dealt(house: House, week: WeekWindow): Promise<Record<string, John>> {
  const { assignments } = await deal(house.id, week, week.startsAt);
  return Object.fromEntries(assignments.map((a) => [a.name, a]));
}

/** What became of a John: done on time, late, missed, still open, or covered by someone else. */
export type Result = "done" | "late" | "missed" | "open" | { coveredBy: Actor };

/**
 * Each John given to a holder with what became of it, settled as the clock
 * settles: done an hour before it was due, late five hours after, covered
 * six hours after.
 */
export async function play(johns: readonly John[], plan: readonly [Actor, Result][]) {
  const db = adminClient();
  const items: { id: string; outcome: string }[] = [];
  for (const [i, john] of johns.entries()) {
    const [holder, result] = plan[i];
    const due = Date.parse(john.due_at);
    const at = (by: number) => new Date(due + by).toISOString();
    const fact =
      result === "done" ? { done_at: at(-HOUR) }
      : result === "late" ? { done_at: at(5 * HOUR) }
      : typeof result === "object" ? { covered_by: result.coveredBy.userId, done_at: at(6 * HOUR) }
      : {};
    expectOk(await db.from("assignments").update({ user_id: holder.userId, ...fact }).eq("id", john.id));
    if (result !== "open") items.push({ id: john.id, outcome: typeof result === "object" ? "covered" : result });
  }
  expectOk(await db.rpc("settle_assignments", { p_items: items }));
}

/** The clock splits a month. */
export async function split(houseId: string, month: string) {
  const { data, error } = await adminClient().rpc("close_month", { p_house: houseId, p_month: month });
  expect(error).toBeNull();
  expect(data).toBe(true);
}

/** An admin's change on /v1, applied; gives its action's id. */
export async function change(house: House, body: Record<string, unknown>): Promise<string> {
  const response = await v1(house.admin, `POST /v1/houses/${house.id}/resets`, { ...body, apply: true });
  expect(response.status, await response.clone().text()).toBe(201);
  return ((await response.json()) as { action: string }).action;
}

/** An admin's change on /v1, applied if it may be (a month with nothing to let off may not); its action's id, or null. */
export async function tryChange(house: House, body: Record<string, unknown>): Promise<string | null> {
  const response = await v1(house.admin, `POST /v1/houses/${house.id}/resets`, { ...body, apply: true });
  return response.status === 201 ? ((await response.json()) as { action: string }).action : null;
}

/** Undo an action from History, as the admin. */
export async function undo(house: House, action: string) {
  expectOk(await house.admin.db.rpc("undo_action", { p_action: action }));
}

/**
 * Everyone pays what Settle up says, each payment marked as Settle up has
 * it: by whoever it's to, or, when they've moved out, by whoever paid them.
 * Between two people who've both moved out, nobody here can. Gives every
 * payment Settle up asks.
 */
export async function settleAll(house: House) {
  const owed = await stillOwedOf(house.id);
  const transfers = settleUp(owed);
  const { data: here } = await adminClient().from("members").select("user_id").eq("house_id", house.id);
  const living = new Set(here!.map((m) => m.user_id));
  const actor = (userId: string) => house.everyone.find((a) => a.userId === userId)!;
  for (const t of transfers) {
    const payment = { p_house: house.id, p_from: t.from, p_amount: t.amount };
    if (living.has(t.to)) expectOk(await actor(t.to).db.rpc("confirm_payment", payment));
    else if (living.has(t.from)) expectOk(await actor(t.from).db.rpc("confirm_payment", { ...payment, p_to: t.to }));
  }
  return transfers;
}

/**
 * The whole ledger as a list to compare: every line, whom it moves and by
 * how much (points to the hundredth), and everyone's standing far ahead.
 * Only what the ledger works out, so two reads of the same facts are equal.
 */
export async function ledgerOf(houseId: string) {
  const db = adminClient();
  const { data: rows, error } = await db.rpc("house_ledger_rows", { p_house: houseId });
  expect(error).toBeNull();
  const { data: standings } = await db.rpc("house_ledger_standings", { p_house: houseId, p_before: "2999-01-01" });
  const lines = rows!
    .filter((r) => Number(r.points) !== 0 || Number(r.money_minor) !== 0)
    .map((r) => [r.line_id, r.kind, r.user_id, Number(r.points).toFixed(2), Number(r.money_minor)].join("|"))
    .sort();
  const people = standings!.map((s) => [s.user_id, Number(s.share).toFixed(2), Number(s.done).toFixed(2), Number(s.standing ?? 0).toFixed(2)].join("|")).sort();
  return { lines, people };
}

/** Each person's standing far ahead (below zero is behind), as the deal reads it. */
export async function standingsOf(houseId: string): Promise<Map<string, { share: number; done: number; standing: number | null }>> {
  const { data, error } = await adminClient().rpc("house_ledger_standings", { p_house: houseId, p_before: "2999-01-01" });
  expect(error).toBeNull();
  return new Map(data!.map((s) => [s.user_id, { share: Number(s.share), done: Number(s.done), standing: s.standing === null ? null : Number(s.standing) }]));
}

/** The house's rules from a moment on (house_rule_changes), as the Rules page or a House Pass would have left them. */
export async function rulesFrom(
  houseId: string,
  startsAt: string,
  rules: { late?: number; missed?: number; stake?: number; timezone?: string; passEndsAt?: string | null; pocketCap?: number; kind?: "family" | "housemates"; splitsPass?: boolean },
) {
  const db = adminClient();
  const { data: house } = await db.from("houses").select("*").eq("id", houseId).single();
  const row = {
    house_id: houseId,
    starts_at: startsAt,
    timezone: rules.timezone ?? house!.timezone,
    kind: rules.kind ?? house!.kind,
    pocket_cap_minor: rules.pocketCap ?? house!.pocket_cap_minor,
    stake_minor: rules.stake ?? house!.stake_minor,
    late_forfeit_minor: rules.late ?? house!.late_forfeit_minor,
    missed_forfeit_minor: rules.missed ?? house!.missed_forfeit_minor,
    pass_plan: rules.passEndsAt === undefined ? ("founding" as const) : ("yearly" as const),
    pass_ends_at: rules.passEndsAt ?? null,
    splits_pass: rules.splitsPass ?? house!.splits_pass,
  };
  expectOk(await db.from("house_rule_changes").insert(row));
}

interface LedgerRead {
  lines: { kind: string; month: string | null; people: { userId: string; points: number; money: number }[] }[];
  people: { userId: string; points: { share: number; done: number }; money: { stillOwed: number } }[];
  closedMonths: string[];
}

/**
 * The ledger as /v1 gives it (GET /v1/houses/{houseId}/ledger, read by the
 * admin) adds up: each person's points lines come to what they did less
 * their share, and their money lines in split months, with their payments,
 * to what they still owe.
 */
export async function expectReadAddsUp(house: House) {
  const response = await v1(house.admin, `GET /v1/houses/${house.id}/ledger?to=2999-01-01`);
  expect(response.status).toBe(200);
  const read = (await response.json()) as LedgerRead;
  for (const p of read.people) {
    const mine = read.lines.flatMap((l) => l.people.filter((x) => x.userId === p.userId).map((x) => ({ ...x, line: l })));
    expect(mine.reduce((t, x) => t + x.points, 0), `${p.userId} points`).toBeCloseTo(p.points.done - p.points.share, 1);
    const settled = mine.filter((x) => x.line.kind === "payment" || (x.line.month !== null && read.closedMonths.includes(x.line.month)));
    expect(settled.reduce((t, x) => t + x.money, 0), `${p.userId} money`).toBe(p.money.stillOwed);
  }
}
