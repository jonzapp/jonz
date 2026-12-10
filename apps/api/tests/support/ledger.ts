import type { LedgerRow } from "@app/core";
import { expect } from "vitest";

import { adminClient } from "./clients";
import type { House } from "./factories";

/**
 * What a John's holder pays for it as the ledger works it out
 * (house_ledger_fees): its fee by the rules when it was due, or nothing if
 * it costs nothing or its month was let off.
 */
export async function feeOf(assignmentId: string): Promise<number> {
  const fee = await feeRowOf(assignmentId);
  return fee && !fee.let_off ? fee.fee : 0;
}

/** A John's fee as the ledger has it (house_ledger_fees): whose, how much, who it goes to; null if it costs nothing. */
export async function feeRowOf(assignmentId: string) {
  const db = adminClient();
  const { data: john } = await db.from("assignments").select("house_id").eq("id", assignmentId).single();
  const { data, error } = await db.rpc("house_ledger_fees", { p_house: john!.house_id });
  expect(error).toBeNull();
  return (data ?? []).find((f) => f.assignment_id === assignmentId) ?? null;
}

/** What each person still owes (minus) or is owed, as the ledger works it out (house_ledger_money). */
export async function stillOwedOf(houseId: string): Promise<Map<string, number>> {
  const { data, error } = await adminClient().rpc("house_ledger_money", { p_house: houseId });
  expect(error).toBeNull();
  return new Map((data ?? []).map((m) => [m.user_id, Number(m.still_owed)]));
}

/** The Stake's money rows as the ledger works them out (house_stake), read by the house's admin. */
export async function stakeRowsOf(house: House): Promise<LedgerRow[]> {
  const { data, error } = await house.admin.db.rpc("house_stake", { p_house: house.id });
  expect(error).toBeNull();
  return (data as unknown as { ledger: LedgerRow[] }).ledger;
}

let missed = 0;

/**
 * Money as the ledger works it out, from facts alone: a John someone
 * missed in a month, at a fee of `fee`, under rules in force from just
 * before it was due (a House Pass, and a Stake too big to cap it). With
 * `split`, the month is split too, so the others share it and it's owed.
 */
export async function missedFee(houseId: string, userId: string, fee: number, month: string, split: boolean) {
  const db = adminClient();
  missed += 1;
  const day = `${month}-${String((missed % 27) + 1).padStart(2, "0")}`;
  const due = new Date(`${day}T12:00:00Z`);
  const { data: house } = await db.from("houses").select("timezone, kind, pocket_cap_minor").eq("id", houseId).single();
  const rules = {
    house_id: houseId,
    starts_at: new Date(due.getTime() - 1000).toISOString(),
    timezone: house!.timezone,
    kind: house!.kind,
    pocket_cap_minor: house!.pocket_cap_minor,
    stake_minor: 1_000_000,
    late_forfeit_minor: fee,
    missed_forfeit_minor: fee,
    pass_plan: "founding" as const,
    pass_ends_at: null,
    splits_pass: false,
  };
  const week = { house_id: houseId, starts_on: day, starts_at: due.toISOString(), ends_at: new Date(due.getTime() + 86_400_000).toISOString() };
  expect((await db.from("house_rule_changes").insert(rules)).error).toBeNull();
  const { data: made, error } = await db.from("weeks").insert(week).select("id").single();
  expect(error).toBeNull();
  const john = { house_id: houseId, week_id: made!.id, user_id: userId, name: "Bins", points: 2, due_at: due.toISOString(), outcome: "missed", settled_at: due.toISOString() };
  expect((await db.from("assignments").insert(john)).error).toBeNull();
  if (split) {
    expect((await db.from("month_closes").upsert({ house_id: houseId, month }, { onConflict: "house_id,month" })).error).toBeNull();
  }
}

/**
 * Each person's share of a week as the ledger sums it (house_week_shares):
 * what a week dealt before part 3 kept, plus their share of each John since
 * (john_sharers). Nobody with no share has a row.
 */
export async function weekSharesOf(weekId: string): Promise<Map<string, number>> {
  const db = adminClient();
  const { data: week } = await db.from("weeks").select("house_id").eq("id", weekId).single();
  const { data, error } = await db.rpc("house_week_shares", { p_house: week!.house_id, p_week: weekId });
  expect(error).toBeNull();
  return new Map((data ?? []).map((r) => [r.user_id, Number(r.share)]));
}

/** The part of each person's share of a week that was a group's Johns (house_week_group_shares). */
export async function weekGroupSharesOf(weekId: string): Promise<{ group_id: string; user_id: string; share: number }[]> {
  const db = adminClient();
  const { data: week } = await db.from("weeks").select("house_id").eq("id", weekId).single();
  const { data, error } = await db.rpc("house_week_group_shares", { p_house: week!.house_id });
  expect(error).toBeNull();
  return (data ?? []).filter((r) => r.week_id === weekId).map((r) => ({ group_id: r.group_id, user_id: r.user_id, share: Number(r.share) }));
}

/** What each kid has earned, John by John, as the ledger works it out (house_pocket_earnings). */
export async function pocketEarningsOf(houseId: string): Promise<{ assignment_id: string; user_id: string; month: string; amount_minor: number }[]> {
  const { data, error } = await adminClient().rpc("house_pocket_earnings", { p_house: houseId });
  expect(error).toBeNull();
  return data ?? [];
}
