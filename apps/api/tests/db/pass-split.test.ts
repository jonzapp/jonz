import { describe, expect, it } from "vitest";
import type Stripe from "stripe";

import { closeMonths } from "@/lib/engine/close";
import { loadHouse } from "@/lib/engine/shared";
import { applyPassEvent } from "@/lib/pass/events";
import type { PassStripe } from "@/lib/pass/stripe";
import { adminClient, signedInUser } from "@/tests/support/clients";
import { expectOk } from "@/tests/support/expect";
import { makeHouse, type House } from "@/tests/support/factories";
import { ledgerOf, rulesFrom, settleAll, split } from "@/tests/support/ledger-houses";
import { stakeRowsOf, stillOwedOf } from "@/tests/support/ledger";

/**
 * Split the Pass (docs/specs/house-pass.md): what the buyer paid Stripe is
 * kept (pass_payments, from invoice.paid), and the ledger splits it month by
 * month between everyone who shares the month's money, each owing the
 * buyer an equal part. Every month here is long past or far ahead, so
 * nothing depends on today.
 */

const db = adminClient();
let invoices = 0;

/** What the buyer paid, as the webhook keeps it: a year from `starts` (or a month), in pence. */
async function paid(house: House, by: string, amount: number, starts: string, months = 12, currency = "GBP") {
  invoices += 1;
  const from = new Date(starts);
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + months);
  expectOk(
    await db.from("pass_payments").insert({
      house_id: house.id,
      paid_by: by,
      amount_minor: amount,
      currency,
      paid_at: from.toISOString(),
      starts_at: from.toISOString(),
      ends_at: to.toISOString(),
      stripe_invoice_id: `in_split_${house.id}_${invoices}`,
    }),
  );
}

async function passRows(house: House, month: string) {
  const { data, error } = await db.rpc("house_ledger_pass", { p_house: house.id });
  expect(error).toBeNull();
  return new Map(data!.filter((r) => r.month === month).map((r) => [r.user_id, Number(r.amount_minor)]));
}

async function costs(house: House) {
  const { data, error } = await db.rpc("house_pass_costs", { p_house: house.id });
  expect(error).toBeNull();
  return data!.map((c) => [c.month, Number(c.cost_minor)] as const).sort(([a], [b]) => a.localeCompare(b));
}

/** Four housemates with a yearly House Pass Ava bought, splitting it, from long ago. */
async function passHouse(names = ["Ava", "Ben", "Cal", "Dee"]) {
  const house = await makeHouse(names);
  await rulesFrom(house.id, "2020-01-01T00:00:00Z", { passEndsAt: "2099-01-01T00:00:00Z", splitsPass: true });
  return house;
}

describe("the Pass's cost, month by month", () => {
  it("spreads a yearly payment over its twelve months, the odd pennies first, and a monthly one in its month", async () => {
    const house = await passHouse();
    await paid(house, house.admin.userId, 2999, "2025-03-10T09:00:00Z");
    await paid(house, house.admin.userId, 399, "2025-03-20T09:00:00Z", 1);
    const all = await costs(house);
    expect(all).toHaveLength(12);
    expect(all[0]).toEqual(["2025-03", 250 + 399]);
    expect(all.slice(1, 11).every(([, c]) => c === 250)).toBe(true);
    expect(all[11]).toEqual(["2026-02", 249]);
    expect(all.reduce((sum, [, c]) => sum + c, 0)).toBe(2999 + 399);
  });

  it("leaves a payment in another currency, and the months still to come, out", async () => {
    const house = await passHouse();
    await paid(house, house.admin.userId, 3999, "2025-03-10T09:00:00Z", 12, "EUR");
    await paid(house, house.admin.userId, 2999, "2099-03-10T09:00:00Z");
    expect(await costs(house)).toEqual([]);
  });
});

describe("splitting it", () => {
  it("has everyone owe the buyer an equal part once the month is split, the buyer keeping the odd pennies", async () => {
    const house = await passHouse();
    const [ava, ben, cal, dee] = house.everyone;
    await paid(house, ava.userId, 2999, "2025-03-10T09:00:00Z");
    // 250p in March between four: 62p each, and Ava keeps the 2p over.
    expect(await passRows(house, "2025-03")).toEqual(
      new Map([[ava.userId, 186], [ben.userId, -62], [cal.userId, -62], [dee.userId, -62]]),
    );
    expect([...(await stillOwedOf(house.id)).values()].every((v) => v === 0)).toBe(true);

    await split(house.id, "2025-03");
    const owed = await stillOwedOf(house.id);
    expect(owed.get(ava.userId)).toBe(186);
    expect(owed.get(ben.userId)).toBe(-62);

    const lines = (await ledgerOf(house.id)).lines.filter((l) => l.includes("|pass|"));
    expect(lines).toHaveLength(4);
    const stake = (await stakeRowsOf(house)).filter((r) => r.kind === "pass");
    expect(stake.find((r) => r.user_id === ben.userId)).toMatchObject({ month: "2025-03", amount_minor: -62, counterparty_user_id: ava.userId });
    expect(stake.find((r) => r.user_id === ava.userId)).toMatchObject({ amount_minor: 186, counterparty_user_id: null });

    const transfers = await settleAll(house);
    expect(transfers.map((t) => [t.from, t.to, t.amount])).toEqual(
      expect.arrayContaining([[ben.userId, ava.userId, 62], [cal.userId, ava.userId, 62], [dee.userId, ava.userId, 62]]),
    );
    expect([...(await stillOwedOf(house.id)).values()].every((v) => v === 0)).toBe(true);
  });

  it("splits only between those who lived here that month", async () => {
    const house = await passHouse();
    const [ava, ben, cal, dee] = house.everyone;
    expectOk(await db.from("members").update({ joined_at: "2025-04-02T00:00:00Z" }).eq("house_id", house.id).eq("user_id", dee.userId));
    await paid(house, ava.userId, 2999, "2025-03-10T09:00:00Z");
    expect(await passRows(house, "2025-03")).toEqual(new Map([[ava.userId, 166], [ben.userId, -83], [cal.userId, -83]]));
    expect((await passRows(house, "2025-04")).get(dee.userId)).toBe(-62);
  });

  it("splits nothing in a month its buyer turned it off, a family, a house of one, or for a buyer who doesn't live here", async () => {
    const off = await passHouse();
    await rulesFrom(off.id, "2025-04-15T00:00:00Z", { passEndsAt: "2099-01-01T00:00:00Z", splitsPass: false });
    await rulesFrom(off.id, "2025-06-15T00:00:00Z", { passEndsAt: "2099-01-01T00:00:00Z", splitsPass: true });
    await paid(off, off.admin.userId, 2999, "2025-03-10T09:00:00Z");
    const months = async (house: House) => {
      const { data } = await db.rpc("house_ledger_pass", { p_house: house.id });
      return [...new Set(data!.map((r) => r.month))].sort();
    };
    // Off from mid-April to mid-June: April and May end with it off.
    expect((await months(off)).slice(0, 3)).toEqual(["2025-03", "2025-06", "2025-07"]);

    const family = await makeHouse(["Pat", "Kit"], "family");
    await rulesFrom(family.id, "2020-01-01T00:00:00Z", { passEndsAt: "2099-01-01T00:00:00Z", kind: "family" });
    await paid(family, family.admin.userId, 2999, "2025-03-10T09:00:00Z");

    const alone = await passHouse(["Solo"]);
    await paid(alone, alone.admin.userId, 2999, "2025-03-10T09:00:00Z");

    const away = await passHouse(["Uma", "Vic"]);
    const gone = await signedInUser("Wyn");
    await paid(away, gone.userId, 2999, "2025-03-10T09:00:00Z");

    for (const house of [family, alone, away]) expect(await months(house)).toEqual([]);
  });

  it("closes a past month with nothing but the Pass in it, so its split is owed", async () => {
    const house = await passHouse(["Ada", "Bo"]);
    await paid(house, house.admin.userId, 2999, "2025-03-10T09:00:00Z");
    const { house: row } = await loadHouse(db, house.id);
    const closed = await closeMonths(db, row, new Date("2025-05-02T12:00:00Z"));
    expect(closed).toEqual(["2025-03", "2025-04"]);
    expect((await stillOwedOf(house.id)).get(house.members[0].userId)).toBe(-125 * 2);
  });
});

describe("set_pass_split", () => {
  it("starts off, and lets the buyer alone turn it on and off, kept with the rules and told to the house", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    const [ava, ben] = house.everyone;
    expectOk(await db.from("houses").update({ pass_plan: "yearly", pass_ends_at: "2099-01-01T00:00:00Z", pass_bought_by: ava.userId }).eq("id", house.id));
    const outsider = await signedInUser("Zed");
    const splits = async () => (await db.from("houses").select("splits_pass").eq("id", house.id).single()).data!.splits_pass;
    // Off to start (Glyn, 10 Dec 2026): the buyer turns it on.
    expect(await splits()).toBe(false);

    expect((await ben.db.rpc("set_pass_split", { p_house: house.id, p_splits: true })).error?.message).toBe("not_buyer");
    expect((await outsider.db.rpc("set_pass_split", { p_house: house.id, p_splits: true })).error?.code).toBe("42501");
    expect((await ava.db.rpc("set_pass_split", { p_house: house.id, p_splits: null as unknown as boolean })).error?.message).toBe("bad_split");
    expect(await splits()).toBe(false);

    expectOk(await ava.db.rpc("set_pass_split", { p_house: house.id, p_splits: true }));
    expect(await splits()).toBe(true);
    const { data: kept } = await db.from("house_rule_changes").select("splits_pass").eq("house_id", house.id).order("starts_at", { ascending: false }).order("created_at", { ascending: false }).limit(1).single();
    expect(kept!.splits_pass).toBe(true);
    const { data: told } = await db.from("events").select("user_id, data").eq("house_id", house.id).eq("kind", "rules");
    expect(told).toEqual([{ user_id: ava.userId, data: expect.objectContaining({ changes: { splits_pass: [false, true] } }) }]);

    // The same again changes nothing and tells nobody; off again is told.
    expectOk(await ava.db.rpc("set_pass_split", { p_house: house.id, p_splits: true }));
    expect((await db.from("events").select("id").eq("house_id", house.id).eq("kind", "rules")).data).toHaveLength(1);
    expectOk(await ava.db.rpc("set_pass_split", { p_house: house.id, p_splits: false }));
    expect(await splits()).toBe(false);
    expect((await db.from("events").select("id").eq("house_id", house.id).eq("kind", "rules")).data).toHaveLength(2);
  });
});

describe("Stripe's invoice.paid", () => {
  const stripe = {} as PassStripe;
  const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);

  function invoiceEvent(house: House, over: { id: string; amount?: number; subscription?: string; stage?: string; currency?: string }) {
    const start = at("2025-03-10T09:00:00Z");
    const end = at("2026-03-10T09:00:00Z");
    const invoice = {
      id: over.id,
      amount_paid: over.amount ?? 2999,
      currency: over.currency ?? "gbp",
      created: start,
      status_transitions: { paid_at: start },
      parent: {
        type: "subscription_details",
        subscription_details: {
          subscription: over.subscription ?? `sub_${over.id}`,
          metadata: { house_id: house.id, buyer: house.admin.userId, plan: "yearly", ...(over.stage ? { stage: over.stage } : {}) },
        },
      },
      lines: {
        data: [
          { amount: -150, period: { start: start - 86_400 * 10, end: start } },
          { amount: (over.amount ?? 2999) + 150, period: { start, end } },
        ],
      },
    };
    return { type: "invoice.paid", data: { object: invoice } } as unknown as Stripe.Event;
  }

  const kept = async (house: House) =>
    (await db.from("pass_payments").select("paid_by, amount_minor, currency, starts_at, ends_at").eq("house_id", house.id)).data!;

  it("keeps what the buyer paid for the house, once, with the time the plan's line paid for", async () => {
    const house = await passHouse(["Ava", "Ben"]);
    const event = invoiceEvent(house, { id: `in_${house.id}_1` });
    expect(await applyPassEvent(db, stripe, event, new Date("2025-03-10T09:00:00Z"), "production")).toBe("payment");
    expect(await applyPassEvent(db, stripe, event, new Date("2025-03-10T09:00:00Z"), "production")).toBe("payment");
    expect(await kept(house)).toEqual([
      { paid_by: house.admin.userId, amount_minor: 2999, currency: "GBP", starts_at: "2025-03-10T09:00:00+00:00", ends_at: "2026-03-10T09:00:00+00:00" },
    ]);
  });

  it("ignores the free month's invoice, another stage's, and a Pass its buyer is carrying to their next house", async () => {
    const house = await passHouse(["Ava", "Ben"]);
    const now = new Date("2025-03-10T09:00:00Z");
    expect(await applyPassEvent(db, stripe, invoiceEvent(house, { id: `in_${house.id}_free`, amount: 0 }), now, "production")).toBe("ignored");
    expect(await applyPassEvent(db, stripe, invoiceEvent(house, { id: `in_${house.id}_staging`, stage: "staging" }), now, "production")).toBe("ignored");

    const { data: move } = await db
      .from("moves")
      .insert({ user_id: house.admin.userId, from_house_id: house.id, pass_plan: "yearly", pass_ends_at: "2099-01-01T00:00:00Z", pass_state: "waiting" })
      .select("id")
      .single();
    expectOk(await db.from("moving_pass_billing").insert({ move_id: move!.id, stripe_customer_id: "cus_split", stripe_subscription_id: `sub_carried_${house.id}` }));
    const carried = invoiceEvent(house, { id: `in_${house.id}_carried`, subscription: `sub_carried_${house.id}` });
    expect(await applyPassEvent(db, stripe, carried, now, "production")).toBe("ignored");
    expect(await kept(house)).toEqual([]);
  });
});
