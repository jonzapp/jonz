import { describe, expect, it } from "vitest";

import { settleUp } from "@app/core";

import { adminClient, signedInUser } from "@/tests/support/clients";
import { expectOk, expectRule } from "@/tests/support/expect";
import { addJohns, makeHouse } from "@/tests/support/factories";
import { feeRowOf, stillOwedOf } from "@/tests/support/ledger";
import { dealt, play, rulesFrom, settleAll, split, weekOf } from "@/tests/support/ledger-houses";
import { expectMoneyFromFacts, moneyOf } from "@/tests/support/ledger-model";

/**
 * The one ledger (docs/specs/one-ledger.md) over time: each John costs what
 * the rules said when it was due, a month is capped by the Stake in force at
 * its end, the House Pass counts as it stood, a month is the one its due day
 * fell in by the time zone then; and a month is split between whoever lived
 * here when it was split and had moved in before it ended, however people
 * come and go. The rules are written as the facts they are
 * (house_rule_changes), from days long past.
 */

const db = adminClient();
const SEPT_A = weekOf("2026-09-09");
const SEPT_B = weekOf("2026-09-16");
const OCT = weekOf("2026-10-07");

/** Ava and Ben, with Bins (missed by Ben) and Hob (late, Ben) dealt in each of these weeks. */
async function bensWeeks(weeks: ReturnType<typeof weekOf>[]) {
  const house = await makeHouse(["Ava", "Ben"]);
  const [ava, ben] = house.everyone;
  await addJohns(house.id, [{ name: "Bins" }, { name: "Hob", points: 3 }], weeks[0]);
  const played = [];
  for (const week of weeks) {
    const johns = await dealt(house, week);
    await play([johns.Bins, johns.Hob], [[ben, "missed"], [ben, "late"]]);
    played.push(johns);
  }
  return { house, ava, ben, played };
}

const feeOfJohn = async (id: string) => (await feeRowOf(id))?.fee ?? 0;

describe("what a John costs, by the rules when it was due", () => {
  it("charges each John the fees in force on its due day, whatever they are now", async () => {
    const { house, played } = await bensWeeks([SEPT_A, SEPT_B]);
    await rulesFrom(house.id, "2026-09-01T00:00:00Z", { late: 100, missed: 300 });
    await rulesFrom(house.id, "2026-09-15T00:00:00Z", { late: 200, missed: 500 });
    // Today's fees, changed now, reach no John of September's.
    expectOk(await db.from("houses").update({ late_forfeit_minor: 999, missed_forfeit_minor: 1999 }).eq("id", house.id));
    const [a, b] = played;
    expect(await Promise.all([a.Bins, a.Hob, b.Bins, b.Hob].map((j) => feeOfJohn(j.id)))).toEqual([300, 100, 500, 200]);
    await split(house.id, "2026-09");
    await expectMoneyFromFacts(house.id);
  });

  it("caps a month at the Stake in force at its end, not before or after", async () => {
    const { house, ava, ben } = await bensWeeks([SEPT_A, SEPT_B, OCT]);
    await rulesFrom(house.id, "2026-09-01T00:00:00Z", { late: 100, missed: 300, stake: 2000 });
    // Lowered late in September, after its Johns: September's cap is £5.
    await rulesFrom(house.id, "2026-09-25T00:00:00Z", { late: 100, missed: 300, stake: 500 });
    // Lowered again in October: October's cap is £2, September's stays £5.
    await rulesFrom(house.id, "2026-10-02T00:00:00Z", { late: 100, missed: 300, stake: 200 });
    await split(house.id, "2026-09");
    await split(house.id, "2026-10");
    await expectMoneyFromFacts(house.id);
    const { data: months } = await db.rpc("house_ledger_months", { p_house: house.id });
    const bens = (month: string) => months!.find((m) => m.month === month && m.user_id === ben.userId)!;
    // September: £8 charged, £5 kept. October: £4 charged, £2 kept.
    expect([bens("2026-09").charged, bens("2026-09").cap_back].map(Number)).toEqual([800, 300]);
    expect([bens("2026-10").charged, bens("2026-10").cap_back].map(Number)).toEqual([400, 200]);
    expect(await stillOwedOf(house.id)).toEqual(new Map([[ava.userId, 700], [ben.userId, -700]]));
  });

  it("charges nothing while the House Pass had lapsed, and again once it was back", async () => {
    const { house, played } = await bensWeeks([SEPT_A, SEPT_B, OCT]);
    // A yearly Pass that ended on the 15th of September, and Founding from the 1st of October.
    await rulesFrom(house.id, "2026-09-01T00:00:00Z", { passEndsAt: "2026-09-15T00:00:00Z" });
    await rulesFrom(house.id, "2026-10-01T00:00:00Z", {});
    const [a, b, c] = played;
    expect(await Promise.all([a.Bins, b.Bins, c.Bins].map((j) => feeOfJohn(j.id)))).toEqual([300, 0, 300]);
    await expectMoneyFromFacts(house.id);
  });

  it("puts a John in the month its due day fell in by the time zone then", async () => {
    const { house, played } = await bensWeeks([OCT]);
    const bins = played[0].Bins;
    // 2am in London on the 1st of October is still the 30th of September in Toronto.
    expectOk(await db.from("assignments").update({ due_at: "2026-10-01T02:00:00Z" }).eq("id", bins.id));
    await rulesFrom(house.id, "2026-09-01T00:00:00Z", { timezone: "America/Toronto" });
    await rulesFrom(house.id, "2026-12-01T00:00:00Z", { timezone: "Europe/London" });
    expect((await feeRowOf(bins.id))!.month).toBe("2026-09");
    await rulesFrom(house.id, "2026-09-20T00:00:00Z", { timezone: "Europe/London" });
    expect((await feeRowOf(bins.id))!.month).toBe("2026-10");
    await expectMoneyFromFacts(house.id);
  });
});

/** Ava, Ben, Cal and Dee; Ben misses Bins (£3) in September's second week, Cal misses Hob (£3). */
async function fourInSeptember() {
  const house = await makeHouse(["Ava", "Ben", "Cal", "Dee"]);
  const [ava, ben, cal, dee] = house.everyone;
  await addJohns(house.id, [{ name: "Bins" }, { name: "Hob" }], SEPT_A);
  const johns = await dealt(house, SEPT_A);
  await play([johns.Bins, johns.Hob], [[ben, "missed"], [cal, "missed"]]);
  return { house, ava, ben, cal, dee };
}

async function joinedOn(houseId: string, userId: string, at: string) {
  expectOk(await db.from("members").update({ joined_at: at }).eq("house_id", houseId).eq("user_id", userId));
}

describe("people coming and going", () => {
  it("shares a month with whoever moved in before it ended, and not with whoever came after", async () => {
    const { house, ava, ben, cal, dee } = await fourInSeptember();
    // Dee moved in on the 20th of September; Eve on the 3rd of October, before September was split.
    await joinedOn(house.id, dee.userId, "2026-09-20T10:00:00Z");
    const eve = await signedInUser("Eve");
    expectOk(await eve.db.rpc("join_house", { p_code: house.code }));
    await joinedOn(house.id, eve.userId, "2026-10-03T10:00:00Z");
    await split(house.id, "2026-09");
    await expectMoneyFromFacts(house.id);
    const owed = await stillOwedOf(house.id);
    expect(owed.get(eve.userId) ?? 0).toBe(0);
    // Ben's £3 between Ava, Cal and Dee; Cal's between Ava, Ben and Dee.
    expect([ava, ben, cal, dee].map((p) => owed.get(p.userId))).toEqual([200, -200, -200, 200]);
  });

  it("leaves someone who moved out before the split out of it, still owing their own", async () => {
    const { house, ava, ben, cal, dee } = await fourInSeptember();
    expectOk(await ava.db.rpc("remove_member", { p_house: house.id, p_user: cal.userId }));
    await split(house.id, "2026-09");
    await expectMoneyFromFacts(house.id);
    const owed = await stillOwedOf(house.id);
    // Cal's £3 between Ava, Ben and Dee; Ben's between Ava and Dee only.
    expect([ava, ben, cal, dee].map((p) => owed.get(p.userId))).toEqual([250, -200, -300, 250]);
    const { data: people } = await db.rpc("house_ledger_people", { p_house: house.id, p_before: "2999-01-01" });
    expect(people!.find((p) => p.user_id === cal.userId)).toMatchObject({ lives_here: false, standing: null, still_owed: -300 });
  });

  it("settles up with someone who moved out owing: whoever they paid marks it received", async () => {
    const { house, ava, cal } = await fourInSeptember();
    expectOk(await ava.db.rpc("remove_member", { p_house: house.id, p_user: cal.userId }));
    await split(house.id, "2026-09");
    const transfers = await settleAll(house);
    expect(transfers.some((t) => t.from === cal.userId)).toBe(true);
    expect(moneyOf(await stillOwedOf(house.id))).toEqual([]);
    await expectMoneyFromFacts(house.id);
  });

  it("settles up with someone who moved out owed: whoever paid them marks it paid, as in Splitwise", async () => {
    const { house, ava, ben, dee } = await fourInSeptember();
    await split(house.id, "2026-09");
    expectOk(await ava.db.rpc("remove_member", { p_house: house.id, p_user: dee.userId }));
    const toDee = settleUp(await stillOwedOf(house.id)).find((t) => t.to === dee.userId)!;
    const payer = house.everyone.find((p) => p.userId === toDee.from)!;
    // Not more than they're owed, and not for two other people.
    expectRule(await payer.db.rpc("confirm_payment", { p_house: house.id, p_from: payer.userId, p_to: dee.userId, p_amount: toDee.amount + 1 }), "more_than_owed");
    const other = [ava, ben].find((p) => p.userId !== payer.userId)!;
    const { error: forOthers } = await other.db.rpc("confirm_payment", { p_house: house.id, p_from: payer.userId, p_to: dee.userId, p_amount: toDee.amount });
    expect(forOthers?.message).toBe("bad_payment");
    expectOk(await payer.db.rpc("confirm_payment", { p_house: house.id, p_from: payer.userId, p_to: dee.userId, p_amount: toDee.amount }));
    expect((await stillOwedOf(house.id)).get(dee.userId) ?? 0).toBe(200 - toDee.amount);
    // Undone from the toast, as any payment.
    expectOk(await payer.db.rpc("undo_latest", { p_kind: "payment", p_about: dee.userId }));
    expect((await stillOwedOf(house.id)).get(dee.userId)).toBe(200);
    await settleAll(house);
    expect(moneyOf(await stillOwedOf(house.id))).toEqual([]);
    await expectMoneyFromFacts(house.id);
  });

  it("still takes a payment between housemates only from whoever was paid, and none with a stranger", async () => {
    const { house, ava, ben, cal } = await fourInSeptember();
    await split(house.id, "2026-09");
    // Ben owes Ava: Ben can't say he paid someone still here; they say it.
    const { error: own } = await ben.db.rpc("confirm_payment", { p_house: house.id, p_from: ben.userId, p_to: ava.userId, p_amount: 100 });
    expect(own?.message).toBe("bad_payment");
    const stranger = await signedInUser("Zed");
    const { error: from } = await ava.db.rpc("confirm_payment", { p_house: house.id, p_from: stranger.userId, p_amount: 100 });
    expect(from?.message).toBe("bad_payment");
    const { error: to } = await cal.db.rpc("confirm_payment", { p_house: house.id, p_from: cal.userId, p_to: stranger.userId, p_amount: 100 });
    expect(to?.message).toBe("bad_payment");
  });

  it("keeps someone who moved out after the split in it, and in what's owed", async () => {
    const { house, ava, ben, cal, dee } = await fourInSeptember();
    await split(house.id, "2026-09");
    const before = await stillOwedOf(house.id);
    expectOk(await ava.db.rpc("remove_member", { p_house: house.id, p_user: dee.userId }));
    await expectMoneyFromFacts(house.id);
    expect(moneyOf(await stillOwedOf(house.id))).toEqual(moneyOf(before));
    expect([ava, ben, cal, dee].map((p) => before.get(p.userId))).toEqual([200, -200, -200, 200]);
  });

  it("splits a month not yet split between who lives here now, and again when someone goes", async () => {
    const { house, ava, cal } = await fourInSeptember();
    const { data: open } = await db.rpc("house_ledger_months", { p_house: house.id });
    expect(open!.filter((m) => Number(m.share) > 0)).toHaveLength(4);
    expectOk(await ava.db.rpc("remove_member", { p_house: house.id, p_user: cal.userId }));
    const { data: after } = await db.rpc("house_ledger_months", { p_house: house.id });
    expect(after!.filter((m) => Number(m.share) > 0).map((m) => m.user_id)).not.toContain(cal.userId);
    await expectMoneyFromFacts(house.id);
  });
});
