import { expect } from "vitest";

import { adminClient } from "./clients";

/**
 * The side-by-side check (ledger_check, docs/specs/one-ledger.md): the
 * ledger's money, worked out from what happened, agrees with the money rows
 * still stored for a house (every month's), as at each day given.
 */
export async function expectLedgerAgrees(houseId: string, days: readonly string[] = ["2099-01-01"]) {
  for (const day of days) {
    const { data, error } = await adminClient().rpc("ledger_check", { p_house: houseId, p_before: day });
    expect(error).toBeNull();
    expect(data, `the ledger as at ${day}`).toEqual([]);
  }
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
  const { data: house } = await db.from("houses").select("timezone").eq("id", houseId).single();
  const rules = {
    house_id: houseId,
    starts_at: new Date(due.getTime() - 1000).toISOString(),
    timezone: house!.timezone,
    stake_minor: 1_000_000,
    late_forfeit_minor: fee,
    missed_forfeit_minor: fee,
    pass_plan: "founding" as const,
    pass_ends_at: null,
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
