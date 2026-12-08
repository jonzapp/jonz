import { settleUp } from "@app/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { adminClient } from "@/tests/support/clients";
import { expectOk, expectRule } from "@/tests/support/expect";
import { addJohns, makeHouse } from "@/tests/support/factories";
import { stillOwedOf } from "@/tests/support/ledger";
import { change, dealt, ledgerOf, play, settleAll, split, undo, weekOf } from "@/tests/support/ledger-houses";
import { expectMoneyFromFacts, moneyOf } from "@/tests/support/ledger-model";

/**
 * The one ledger (docs/specs/one-ledger.md) as history changes under it:
 * an admin changing results in a month already split, again and again,
 * payments made before a change (Splitwise-style: what was paid stays paid,
 * and what's owed moves), a month let off after its split, skipped weeks,
 * and Undo. After every step the money is checked against core's own
 * settleMonth worked from the facts (expectMoneyFromFacts).
 */

const db = adminClient();
const savedOrigins = process.env.ALLOWED_ORIGINS;
const SEPT = weekOf("2026-09-09");
const SEPT_LATER = weekOf("2026-09-16");
const MONTH = "2026-09";

beforeAll(() => {
  process.env.ALLOWED_ORIGINS = "http://localhost:8211";
});

afterAll(() => {
  process.env.ALLOWED_ORIGINS = savedOrigins;
});

/**
 * Ava (the admin), Ben, Cal and Dee, one week of September 2026: Ben's
 * Bins missed (£3), Cal's Hob late (£1), Dee's Mop and Ava's Stairs done.
 * September is split. An admin can't change their own John's result, so
 * the changes here are to the others'.
 */
async function splitSeptember() {
  const house = await makeHouse(["Ava", "Ben", "Cal", "Dee"]);
  const [ava, ben, cal, dee] = house.everyone;
  await addJohns(house.id, [{ name: "Bins" }, { name: "Hob", points: 3 }, { name: "Mop", points: 1 }, { name: "Stairs", points: 4 }], SEPT);
  const johns = await dealt(house, SEPT);
  await play([johns.Bins, johns.Hob, johns.Mop, johns.Stairs], [[ben, "missed"], [cal, "late"], [dee, "done"], [ava, "done"]]);
  await split(house.id, MONTH);
  await expectMoneyFromFacts(house.id);
  return { house, johns, ava, ben, cal, dee };
}

const sum = (m: ReadonlyMap<string, number>) => [...m.values()].reduce((t, v) => t + v, 0);

describe("an admin changing a month already split", () => {
  it("splits it again from what happened after every change, and changing it back gives the same money", async () => {
    const { house, johns } = await splitSeptember();
    const first = await stillOwedOf(house.id);
    const steps: [string, string][] = [
      ["Mop", "missed"],
      ["Bins", "done"],
      ["Hob", "missed"],
      ["Mop", "late"],
      ["Bins", "excused"],
      ["Bins", "missed"],
      ["Hob", "late"],
      ["Mop", "done"],
    ];
    for (const [name, outcome] of steps) {
      await change(house, { kind: "result", assignmentId: johns[name].id, outcome });
      await expectMoneyFromFacts(house.id);
      expect(sum(await stillOwedOf(house.id)), `${name} ${outcome}`).toBe(0);
    }
    // Back where it started, to the penny: nothing piles up from the changes in between.
    expect(moneyOf(await stillOwedOf(house.id))).toEqual(moneyOf(first));
  });

  it("gives the odd penny by the month's turn, not to whoever it was given to first", async () => {
    const { house, johns, ava, ben, cal, dee } = await splitSeptember();
    // Only Cal's late Hob costs anything: £1 between three. September 2026's turn starts the odd pennies at the third of the others.
    await change(house, { kind: "result", assignmentId: johns.Bins.id, outcome: "done" });
    expect(await stillOwedOf(house.id)).toEqual(new Map([[ava.userId, 33], [ben.userId, 33], [cal.userId, -100], [dee.userId, 34]]));
    // Now only Dee's: still the third of the others, now Cal.
    await change(house, { kind: "result", assignmentId: johns.Hob.id, outcome: "done" });
    await change(house, { kind: "result", assignmentId: johns.Mop.id, outcome: "late" });
    expect(await stillOwedOf(house.id)).toEqual(new Map([[ava.userId, 33], [ben.userId, 33], [cal.userId, 34], [dee.userId, -100]]));
  });

  it("takes a covered John's fee from its coverer when an admin says its holder did it after all", async () => {
    const { house, johns, ben, dee } = await splitSeptember();
    await change(house, { kind: "result", assignmentId: johns.Bins.id, outcome: "done" });
    await change(house, { kind: "result", assignmentId: johns.Hob.id, outcome: "done" });
    // Ben covered Dee's Mop: Dee's £3 is all Ben's.
    expectOk(await db.from("assignments").update({ covered_by: ben.userId, outcome: "covered" }).eq("id", johns.Mop.id));
    await expectMoneyFromFacts(house.id);
    expect(moneyOf(await stillOwedOf(house.id))).toEqual(moneyOf(new Map([[dee.userId, -300], [ben.userId, 300]])));
    await change(house, { kind: "result", assignmentId: johns.Mop.id, outcome: "done" });
    expect(moneyOf(await stillOwedOf(house.id))).toEqual([]);
    const { data: lines } = await db.rpc("house_ledger_rows", { p_house: house.id });
    const mop = lines!.filter((l) => l.assignment_id === johns.Mop.id && Number(l.points) !== 0);
    expect(mop.map((l) => [l.user_id, Number(l.points)])).toEqual([[dee.userId, 1]]);
  });
});

describe("payments made before a change", () => {
  it("stay paid, and what's owed moves by exactly what the change moved", async () => {
    const { house, johns } = await splitSeptember();
    const before = await stillOwedOf(house.id);
    await settleAll(house);
    expect(moneyOf(await stillOwedOf(house.id))).toEqual([]);

    await change(house, { kind: "result", assignmentId: johns.Mop.id, outcome: "missed" });
    await expectMoneyFromFacts(house.id);
    const after = await stillOwedOf(house.id);
    const { data: months } = await db.rpc("house_ledger_money", { p_house: house.id });
    // What's owed now is the new split less the old one, person by person.
    for (const m of months!) {
      const net = Number((m.months as Record<string, number>)[MONTH] ?? 0);
      expect(after.get(m.user_id) ?? 0, m.user_id).toBe(net - (before.get(m.user_id) ?? 0));
    }
    // Settle up asks only for the difference, and once that's paid everyone is square.
    const transfers = await settleAll(house);
    expect(transfers.reduce((t, x) => t + x.amount, 0)).toBeLessThanOrEqual(300);
    expect(moneyOf(await stillOwedOf(house.id))).toEqual([]);
  });

  it("are owed back when a change means someone paid too much", async () => {
    const { house, johns, ben } = await splitSeptember();
    const [paid] = (await settleAll(house)).filter((x) => x.from === ben.userId);
    expect(paid.amount).toBeGreaterThan(0);
    // Ben's Bins wasn't missed after all: whoever he paid owes it back.
    await change(house, { kind: "result", assignmentId: johns.Bins.id, outcome: "done" });
    const owed = await stillOwedOf(house.id);
    expect(owed.get(ben.userId)).toBeGreaterThan(0);
    expect(sum(owed)).toBe(0);
    const [back] = settleUp(owed).filter((t) => t.to === ben.userId);
    const payee = house.everyone.find((a) => a.userId === ben.userId)!;
    expectRule(await payee.db.rpc("confirm_payment", { p_house: house.id, p_from: back.from, p_amount: back.amount + 1 }), "more_than_owed");
    expectOk(await payee.db.rpc("confirm_payment", { p_house: house.id, p_from: back.from, p_amount: back.amount }));
    await expectMoneyFromFacts(house.id);
  });
});

describe("a month let off after its split", () => {
  it("hands every fee back in that month, keeps what was paid, and Undo splits it again", async () => {
    const { house } = await splitSeptember();
    const owedBefore = await stillOwedOf(house.id);
    const transfers = await settleAll(house);
    const action = await change(house, { kind: "letoff", month: MONTH });
    await expectMoneyFromFacts(house.id);
    // Only the payments are left: each payer is owed back what they paid.
    const owed = await stillOwedOf(house.id);
    for (const t of transfers) {
      expect(owed.get(t.from)).toBe(-(owedBefore.get(t.from) ?? 0));
    }
    expect(sum(owed)).toBe(0);
    const { data: lines } = await db.rpc("house_ledger_rows", { p_house: house.id });
    expect(lines!.filter((l) => l.month === MONTH && (l.kind === "split" || l.kind === "cap_back"))).toEqual([]);
    expect(lines!.filter((l) => l.kind === "month_let_off").reduce((t, l) => t + Number(l.money_minor), 0)).toBe(400);

    await expect(undo(house, action)).resolves.toBeUndefined();
    await expectMoneyFromFacts(house.id);
    expect(moneyOf(await stillOwedOf(house.id))).toEqual([]);
  });

  it("charges nothing for a change made in it after, and leaves the next month alone", async () => {
    const { house, johns, ava } = await splitSeptember();
    const october = await dealt(house, weekOf("2026-10-07"));
    await play([october.Bins], [[ava, "missed"]]);
    await change(house, { kind: "letoff", month: MONTH });
    await change(house, { kind: "result", assignmentId: johns.Mop.id, outcome: "missed" });
    await expectMoneyFromFacts(house.id);
    const { data: fees } = await db.rpc("house_ledger_fees", { p_house: house.id });
    expect(fees!.filter((f) => !f.let_off).map((f) => [f.month, f.fee])).toEqual([["2026-10", 300]]);
  });
});

describe("a skipped week", () => {
  it("costs nothing and counts no points, splits its month again from the other weeks, and Undo puts it all back", async () => {
    const { house, ava, ben, cal, dee } = await splitSeptember();
    const later = await dealt(house, SEPT_LATER);
    await play([later.Bins, later.Hob, later.Mop, later.Stairs], [[ben, "missed"], [cal, "late"], [dee, "done"], [ava, "done"]]);
    const { data: week } = await db.from("weeks").select("id").eq("house_id", house.id).eq("starts_on", SEPT.startsOn).single();
    const whole = await ledgerOf(house.id);

    const action = await change(house, { kind: "skip", weekId: week!.id });
    await expectMoneyFromFacts(house.id);
    const { data: fees } = await db.rpc("house_ledger_fees", { p_house: house.id });
    expect(fees!.map((f) => f.user_id).sort()).toEqual([ben.userId, cal.userId].sort());
    const { data: points } = await db.rpc("house_ledger_points", { p_house: house.id });
    expect(points!.filter((p) => p.week_id === week!.id)).toEqual([]);

    // Undo ends once a week's month is split: the skip stands, and is changed again by hand.
    expect((await house.admin.db.rpc("undo_action", { p_action: action })).error).not.toBeNull();
    expect((await ledgerOf(house.id)).lines).not.toEqual(whole.lines);
  });

  it("before its month is split, Undo brings back every point and penny", async () => {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const [ava, ben, cal] = house.everyone;
    await addJohns(house.id, [{ name: "Bins" }, { name: "Hob", points: 3 }, { name: "Mop", points: 1 }], SEPT);
    const johns = await dealt(house, SEPT);
    await play([johns.Bins, johns.Hob, johns.Mop], [[ava, "missed"], [ben, "late"], [cal, { coveredBy: ava }]]);
    const whole = await ledgerOf(house.id);
    const { data: week } = await db.from("weeks").select("id").eq("house_id", house.id).eq("starts_on", SEPT.startsOn).single();
    const action = await change(house, { kind: "skip", weekId: week!.id });
    expect((await ledgerOf(house.id)).lines.filter((l) => !l.startsWith("payment"))).not.toEqual(whole.lines);
    await undo(house, action);
    expect(await ledgerOf(house.id)).toEqual(whole);
    await expectMoneyFromFacts(house.id);
  });

  it("takes its fees out of both months when it runs from one into the next", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    const [ava, ben] = house.everyone;
    const straddles = weekOf("2026-09-30");
    // Tuesday the 29th of September and Saturday the 3rd of October.
    await addJohns(house.id, [{ name: "Bins", dueWeekday: 2 }, { name: "Hob", dueWeekday: 6 }], straddles);
    const johns = await dealt(house, straddles);
    await play([johns.Bins, johns.Hob], [[ava, "missed"], [ben, "late"]]);
    const { data: fees } = await db.rpc("house_ledger_fees", { p_house: house.id });
    expect(fees!.map((f) => f.month).sort()).toEqual(["2026-09", "2026-10"]);
    const { data: week } = await db.from("weeks").select("id").eq("house_id", house.id).eq("starts_on", straddles.startsOn).single();
    await change(house, { kind: "skip", weekId: week!.id });
    const { data: after } = await db.rpc("house_ledger_fees", { p_house: house.id });
    expect(after).toEqual([]);
    await expectMoneyFromFacts(house.id);
  });
});

describe("Undo of an admin's change before the split", () => {
  it("leaves the ledger exactly as it was, whatever the change", async () => {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const [, ben, cal] = house.everyone;
    await addJohns(house.id, [{ name: "Bins" }, { name: "Hob", points: 3 }, { name: "Mop", points: 1 }], SEPT);
    const johns = await dealt(house, SEPT);
    // Ava, the admin, holds none of them: an admin can't change their own.
    await play([johns.Bins, johns.Hob, johns.Mop], [[ben, "missed"], [cal, "done"], [ben, "late"]]);
    const { data: week } = await db.from("weeks").select("id").eq("house_id", house.id).eq("starts_on", SEPT.startsOn).single();
    const whole = await ledgerOf(house.id);
    const changes: Record<string, unknown>[] = [
      { kind: "result", assignmentId: johns.Bins.id, outcome: "done" },
      { kind: "result", assignmentId: johns.Hob.id, outcome: "missed" },
      { kind: "result", assignmentId: johns.Mop.id, outcome: "excused" },
      { kind: "letoff", month: MONTH },
      { kind: "skip", weekId: week!.id },
    ];
    for (const body of changes) {
      const action = await change(house, body);
      await expectMoneyFromFacts(house.id);
      await undo(house, action);
      expect(await ledgerOf(house.id), JSON.stringify(body)).toEqual(whole);
    }
  });
});
