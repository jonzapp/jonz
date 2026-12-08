import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { adminClient, type Actor } from "@/tests/support/clients";
import { rightNow } from "@/tests/support/clock";
import { expectOk } from "@/tests/support/expect";
import { actorFor, addJohns, deal, makeHouse, thisWeek, weeksAgo, type House } from "@/tests/support/factories";
import { feeOf } from "@/tests/support/ledger";
import { change, dealt, ledgerOf, play, standingsOf, undo, weekOf } from "@/tests/support/ledger-houses";
import { expectMoneyFromFacts, expectPointsAddUp } from "@/tests/support/ledger-model";

/**
 * The one ledger's points (docs/specs/one-ledger.md): each John keeps who
 * shares its points (john_sharers), a week's share is their sum, and a
 * group's Johns count in the group's own pool. Here: a group's John let off,
 * on-call flags and the times added afterwards, Johns done early, and an
 * admin's change to a week taking flags with it. After each step the points
 * add up (expectPointsAddUp).
 */

const db = adminClient();
const savedOrigins = process.env.ALLOWED_ORIGINS;
const WEEK = weekOf("2026-09-09");

beforeAll(() => {
  process.env.ALLOWED_ORIGINS = "http://localhost:8211";
});

afterAll(() => {
  process.env.ALLOWED_ORIGINS = savedOrigins;
});

async function groupOf(house: House, name: string, people: Actor[]): Promise<string> {
  const { data, error } = await house.admin.db.rpc("save_group", { p_house: house.id, p_group: null as unknown as string, p_name: name, p_members: people.map((p) => p.userId) });
  expect(error).toBeNull();
  return data!;
}

/** Each person's part of a group's pool far ahead: what they owe and what they did. */
async function poolOf(houseId: string, groupId: string) {
  const { data, error } = await db.rpc("house_group_balances", { p_house: houseId, p_before: "2999-01-01" });
  expect(error).toBeNull();
  return new Map(data!.filter((r) => r.group_id === groupId).map((r) => [r.user_id, { owed: Number(r.owed), credited: Number(r.credited) }]));
}

/**
 * Ava, Ben and Cal; Ava and Ben share Upstairs. One week: Bath (2 points,
 * Upstairs only, Ben's) and Hob (3 points, everyone's, Ava's).
 */
async function upstairs() {
  const house = await makeHouse(["Ava", "Ben", "Cal"]);
  const [ava, ben, cal] = house.everyone;
  const group = await groupOf(house, "Upstairs", [ava, ben]);
  await addJohns(house.id, [{ name: "Bath", points: 2, groupId: group }, { name: "Hob", points: 3 }], WEEK);
  const johns = await dealt(house, WEEK);
  await play([johns.Bath, johns.Hob], [[ben, "open"], [ava, "done"]]);
  return { house, ava, ben, cal, group, johns };
}

describe("a group's John", () => {
  it("is shared by the group alone, in its own pool", async () => {
    const { house, ava, ben, cal, group } = await upstairs();
    const s = await standingsOf(house.id);
    expect([ava, ben, cal].map((p) => s.get(p.userId)!.share)).toEqual([2, 2, 1]);
    const pool = await poolOf(house.id, group);
    expect([pool.get(ava.userId)?.owed, pool.get(ben.userId)?.owed, pool.get(cal.userId)?.owed]).toEqual([1, 1, undefined]);
    await expectPointsAddUp(house.id);
  });

  it("let off, gives its share back to the group alone, and its pool owes nothing for it", async () => {
    const { house, ava, ben, cal, group, johns } = await upstairs();
    await change(house, { kind: "result", assignmentId: johns.Bath.id, outcome: "excused" });
    const s = await standingsOf(house.id);
    // Cal never shared Bath: letting it off doesn't touch his share of Hob.
    expect([ava, ben, cal].map((p) => s.get(p.userId)!.share)).toEqual([1, 1, 1]);
    const pool = await poolOf(house.id, group);
    expect([pool.get(ava.userId)?.owed ?? 0, pool.get(ben.userId)?.owed ?? 0]).toEqual([0, 0]);
    await expectPointsAddUp(house.id);
  });

  it("covered by someone outside the group, is their work and the holder's miss", async () => {
    const { house, ben, cal, group, johns } = await upstairs();
    await play([johns.Bath], [[ben, { coveredBy: cal }]]);
    const s = await standingsOf(house.id);
    expect([s.get(ben.userId)!.done, s.get(cal.userId)!.done]).toEqual([0, 2]);
    expect(await feeOf(johns.Bath.id)).toBe(300);
    expect((await poolOf(house.id, group)).get(ben.userId)!.credited).toBe(0);
    await expectPointsAddUp(house.id);
    await expectMoneyFromFacts(house.id);
  });
});

/** A house with Bins on call (1 point), `week` dealt, and who is on call. */
async function onCall(week = weeksAgo(2)) {
  const house = await makeHouse(["Ava", "Ben", "Cal"]);
  const [bins] = await addJohns(house.id, [{ name: "Bins", points: 1, onCall: { respondHours: 12, perWeek: 3 } }, { name: "Bathroom", points: 4 }], week);
  const { weekId } = await deal(house.id, week, week.endsAt < rightNow() ? week.startsAt : rightNow());
  const { data: picks } = await db.from("on_call_picks").select("user_id").eq("week_id", weekId).eq("john_id", bins.id);
  return { house, bins, weekId, holder: actorFor(house, picks![0].user_id) };
}

describe("on-call flags", () => {
  it("adds each time afterwards to everyone's share and to the holder's work, a line each", async () => {
    const { house, bins, weekId, holder } = await onCall();
    const before = await standingsOf(house.id);
    expectOk(await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 3 }));
    const after = await standingsOf(house.id);
    for (const p of house.everyone) {
      expect(after.get(p.userId)!.share - before.get(p.userId)!.share, p.name).toBeCloseTo(1, 2);
      expect(after.get(p.userId)!.done - before.get(p.userId)!.done).toBe(p === holder ? 3 : 0);
    }
    const { data: lines } = await db.rpc("house_ledger_rows", { p_house: house.id });
    // Open until the clock settles them, as any tick is.
    const flags = lines!.filter((l) => l.john_name === "Bins" && Number(l.points) !== 0);
    expect(flags.map((l) => [l.kind, l.user_id, Number(l.points)])).toEqual(Array(3).fill(["open", holder.userId, 1]));
    await expectPointsAddUp(house.id);
  });

  it("costs its holder the missed fee when missed, and its share stays", async () => {
    const { house, bins, weekId, holder } = await onCall();
    const { data: ids } = await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 1 });
    expectOk(await db.from("assignments").update({ done_at: null }).eq("id", ids![0]));
    expectOk(await db.rpc("settle_assignments", { p_items: [{ id: ids![0], outcome: "missed" }] }));
    expect(await feeOf(ids![0])).toBe(300);
    const s = await standingsOf(house.id);
    expect(s.get(holder.userId)!.done).toBe(0);
    await expectPointsAddUp(house.id);
    await expectMoneyFromFacts(house.id);
  });

  it("go with an admin's reset of their week, shares and all, and Undo brings them back", async () => {
    const { house, bins, weekId, holder } = await onCall();
    expectOk(await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 2 }));
    const whole = await ledgerOf(house.id);
    const action = await change(house, { kind: "week", weekId });
    // Only Bathroom's sharers are left.
    const { count } = await db.from("john_sharers").select("*", { count: "exact", head: true }).eq("house_id", house.id);
    expect(count).toBe(3);
    await expectPointsAddUp(house.id);
    await undo(house, action);
    expect(await ledgerOf(house.id)).toEqual(whole);
  });

  it("raised this week, adds its points to everyone's share as it's raised, and its holder's when done", async () => {
    const { house, bins, holder } = await onCall(thisWeek());
    const before = await standingsOf(house.id);
    const other = house.everyone.find((p) => p !== holder)!;
    const { data: flag, error } = await other.db.rpc("raise_flag", { p_john: bins.id });
    expect(error).toBeNull();
    const after = await standingsOf(house.id);
    // A third each, as a week's share is kept: to the penny.
    for (const p of house.everyone) expect(after.get(p.userId)!.share - before.get(p.userId)!.share).toBeCloseTo(1 / 3, 1);
    const { data: row } = await db.from("assignments").select("user_id").eq("id", flag!).single();
    expectOk(await actorFor(house, row!.user_id).db.rpc("mark_done", { p_assignment: flag! }));
    expect((await standingsOf(house.id)).get(row!.user_id)!.done - before.get(row!.user_id)!.done).toBe(1);
    await expectPointsAddUp(house.id);
  });
});

describe("a John done early", () => {
  /** Ava, Ben and Cal; Oven (4 points) on the list since two weeks ago, never dealt; this week dealt without it. */
  async function ovenUndealt(group?: (house: House) => Promise<string>) {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const then = weeksAgo(2);
    await addJohns(house.id, [{ name: "Bins", points: 2 }], then);
    const { weekId } = await deal(house.id, then, then.startsAt);
    const groupId = group ? await group(house) : undefined;
    const [oven] = await addJohns(house.id, [{ name: "Oven", points: 4, groupId }], then);
    expectOk(await db.from("johns").update({ created_at: then.startsAt.toISOString() }).eq("house_id", house.id));
    expectOk(await db.from("johns").update({ archived_at: rightNow().toISOString() }).eq("id", oven.id));
    await deal(house.id, thisWeek(), rightNow());
    expectOk(await db.from("johns").update({ archived_at: null }).eq("id", oven.id));
    return { house, weekId, oven, groupId };
  }

  it("is its claimer's work and everyone's share, and taking it back leaves the ledger as it was", async () => {
    const { house, weekId, oven } = await ovenUndealt();
    const whole = await ledgerOf(house.id);
    const ben = house.everyone[1];
    const { data: id, error } = await ben.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId });
    expect(error).toBeNull();
    const { data: lines } = await db.rpc("house_ledger_rows", { p_house: house.id });
    expect(lines!.filter((l) => l.assignment_id === id && Number(l.points) !== 0).map((l) => [l.kind, l.user_id, Number(l.points)])).toEqual([["open", ben.userId, 4]]);
    await expectPointsAddUp(house.id);
    expectOk(await ben.db.rpc("undo_done", { p_assignment: id! }));
    expect(await ledgerOf(house.id)).toEqual(whole);
  });

  it("of a group's John counts in the group's pool, and let off gives it back to the group alone", async () => {
    let group = "";
    const { house, weekId, oven } = await ovenUndealt(async (h) => (group = await groupOf(h, "Kitchen", [h.everyone[1], h.everyone[2]])));
    const [ava, ben, cal] = house.everyone;
    const before = await standingsOf(house.id);
    const { data: id } = await ben.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId });
    const pool = await poolOf(house.id, group);
    expect([pool.get(ben.userId)!.owed, pool.get(cal.userId)!.owed, pool.get(ben.userId)!.credited]).toEqual([2, 2, 4]);
    expect((await standingsOf(house.id)).get(ava.userId)!.share).toBe(before.get(ava.userId)!.share);
    await change(house, { kind: "result", assignmentId: id!, outcome: "excused" });
    const s = await standingsOf(house.id);
    for (const p of [ava, ben, cal]) expect(s.get(p.userId)!.share, p.name).toBeCloseTo(before.get(p.userId)!.share, 2);
    await expectPointsAddUp(house.id);
  });
});
