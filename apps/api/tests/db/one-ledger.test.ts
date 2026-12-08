import { monthOf, settleMonth, settleUp, type MonthForfeit, type TablesUpdate } from "@app/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { tickHouse } from "@/lib/engine/tick";
import { adminClient, signedInUser } from "@/tests/support/clients";
import { expectOk } from "@/tests/support/expect";
import { addJohns, deal, makeHouse, weeksAgo, ZONE, type House } from "@/tests/support/factories";
import { expectLedgerAgrees } from "@/tests/support/ledger";
import { v1 } from "@/tests/support/v1";

/**
 * One ledger, part 1 (docs/specs/one-ledger.md, migration
 * 20270204090000_one_ledger.sql): the ledger worked out from what happened
 * agrees with today's sums (house_balances for points, the stored money
 * rows for money), month by month and person by person, as made-up houses
 * go through the engine and the changes people make.
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;
const db = adminClient();
const savedOrigins = process.env.ALLOWED_ORIGINS;

beforeAll(() => {
  process.env.ALLOWED_ORIGINS = "http://localhost:8211";
});

afterAll(() => {
  process.env.ALLOWED_ORIGINS = savedOrigins;
});

/** A seeded random number, so a failure comes back the same every run. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
}

describe("a month's split", () => {
  it("comes out penny for penny as core's settleMonth works it out", async () => {
    const random = seeded(8);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)];
    for (let n = 0; n < 150; n += 1) {
      const people = Array.from({ length: 1 + Math.floor(random() * 6) }, () => crypto.randomUUID());
      // Someone who has left pays, but shares in nothing.
      const gone = random() < 0.3 ? [crypto.randomUUID()] : [];
      const stake = pick([0, 500, 1000, 1500, 2000]);
      const forfeits: MonthForfeit[] = Array.from({ length: Math.floor(random() * 8) }, () => {
        const userId = pick([...people, ...gone]);
        const named = random();
        const to = named < 0.25 ? pick(people) : named < 0.4 ? people.filter(() => random() < 0.6) : null;
        return { userId, amount: pick([150, 300, 450, 500, 701]), to };
      });
      const month = `20${26 + Math.floor(random() * 3)}-${String(1 + Math.floor(random() * 12)).padStart(2, "0")}`;

      const core = settleMonth(people, stake, forfeits, month);
      const { data, error } = await db.rpc("ledger_month", {
        p_members: people,
        p_stake: stake,
        p_forfeits: forfeits.map((f) => ({ user_id: f.userId, amount: f.amount, to: typeof f.to === "string" ? [f.to] : f.to ? [...f.to] : null })),
        p_month: month,
      });
      expect(error).toBeNull();
      const sql = new Map(data!.map((r) => [r.user_id, r]));
      for (const id of new Set([...people, ...forfeits.map((f) => f.userId)])) {
        const charged = forfeits.filter((f) => f.userId === id).reduce((t, f) => t + f.amount, 0);
        const back = core.entries.filter((e) => e.userId === id && e.kind === "cap_refund").reduce((t, e) => t + e.amount, 0);
        const share = core.entries.filter((e) => e.userId === id && e.kind === "share").reduce((t, e) => t + e.amount, 0);
        const row = sql.get(id);
        expect([Number(row?.charged ?? 0), Number(row?.cap_back ?? 0), Number(row?.share ?? 0)], `case ${n}, ${month}`).toEqual([charged, back, share]);
      }
    }
  });
});

/** Where the ledger and today's sums disagree, as at a day: empty when they agree. */
async function differences(houseId: string, before: string) {
  const { data, error } = await db.rpc("ledger_check", { p_house: houseId, p_before: before });
  expect(error).toBeNull();
  return data!;
}

/**
 * A house of four with a week of six Johns (the last of September 2026,
 * so the month holds only this week): two done on time, one late, one
 * missed, one covered by a housemate and one claimed, then the clock
 * settles it and splits the month.
 */
async function playedHouse(): Promise<{ house: House; month: string; days: string[]; ids: string[] }> {
  const house = await makeHouse(["Ava", "Ben", "Cal", "Dee"]);
  const [ava, ben, cal, dee] = house.everyone;
  const week = weeksAgo(6, new Date("2026-11-08T12:00:00Z"));
  await addJohns(
    house.id,
    [
      { name: "Bins", points: 2 },
      { name: "Hob", points: 3 },
      { name: "Mop", points: 1 },
      { name: "Hoover", points: 4 },
      { name: "Fridge", points: 2 },
      { name: "Stairs", points: 3 },
    ],
    week,
  );
  const { assignments } = await deal(house.id, week, week.startsAt);
  expect(assignments).toHaveLength(6);
  const [bins, hob, mop, hoover, fridge, stairs] = assignments;
  const at = (iso: string, by: number) => new Date(Date.parse(iso) + by).toISOString();
  const set = async (id: string, values: TablesUpdate<"assignments">) => expectOk(await db.from("assignments").update(values).eq("id", id));
  await set(bins.id, { user_id: ava.userId, done_at: at(bins.due_at, -HOUR) });
  await set(hob.id, { user_id: ben.userId, done_at: at(hob.due_at, -HOUR) });
  await set(mop.id, { user_id: cal.userId, done_at: at(mop.due_at, 5 * HOUR) });
  await set(hoover.id, { user_id: dee.userId });
  await set(fridge.id, { user_id: ava.userId, covered_by: ben.userId, done_at: at(fridge.due_at, 6 * HOUR) });
  await set(stairs.id, { user_id: cal.userId, covered_by: dee.userId, claimed: true, done_at: at(stairs.due_at, -2 * HOUR) });

  await tickHouse(db, house.id, new Date(week.endsAt.getTime() + DAY));
  await tickHouse(db, house.id, new Date(week.endsAt.getTime() + 40 * DAY));
  const month = monthOf(new Date(bins.due_at), ZONE);
  const { data: closes } = await db.from("month_closes").select("month").eq("house_id", house.id);
  expect(closes!.map((c) => c.month)).toContain(month);
  const { data: rows } = await db.from("ledger_entries").select("kind").eq("house_id", house.id).eq("month", month);
  // Late, missed and covered each cost something, and the month was split.
  expect(rows!.filter((r) => r.kind === "forfeit")).toHaveLength(3);
  expect(rows!.some((r) => r.kind === "share")).toBe(true);

  const days = [week.startsOn, "2026-10-05", "2099-01-01"];
  return { house, month, days, ids: assignments.map((a) => a.id) };
}

describe("the ledger beside today's sums", () => {
  it("agrees on everyone's points and every month's money once the clock has played a month", async () => {
    const { house, days } = await playedHouse();
    await expectLedgerAgrees(house.id, days);
  });

  it("keeps someone who has left in the month they shared, and out of the rest", async () => {
    const { house, days } = await playedHouse();
    const [ava, , , dee] = house.everyone;
    expectOk(await ava.db.rpc("remove_member", { p_house: house.id, p_user: dee.userId }));
    const { data: kept } = await db.from("past_members").select("user_id, joined_at").eq("house_id", house.id);
    expect(kept).toEqual([{ user_id: dee.userId, joined_at: expect.any(String) }]);
    await expectLedgerAgrees(house.id, days);
  });

  it("works a past month out with its own fees after the fees change", async () => {
    const { house, days } = await playedHouse();
    expectOk(await db.from("houses").update({ late_forfeit_minor: 999, missed_forfeit_minor: 1999, stake_minor: 100 }).eq("id", house.id));
    const { data: rules } = await db.from("house_rule_changes").select("late_forfeit_minor").eq("house_id", house.id).order("starts_at");
    expect(rules!.at(-1)!.late_forfeit_minor).toBe(999);
    await expectLedgerAgrees(house.id, days);
  });

  it("counts payments on both sides", async () => {
    const { house, days } = await playedHouse();
    const { data: closed } = await db.from("month_closes").select("month").eq("house_id", house.id);
    const { data: rows } = await db.from("ledger_entries").select("user_id, amount_minor").eq("house_id", house.id).in("month", closed!.map((c) => c.month));
    const owed = new Map<string, number>();
    for (const r of rows!) owed.set(r.user_id, (owed.get(r.user_id) ?? 0) + r.amount_minor);
    // The first payment Settle up asks for, said by whoever it's to.
    const [first] = settleUp(owed);
    const amount = first.amount;
    const payee = house.everyone.find((a) => a.userId === first.to)!;
    expectOk(await payee.db.rpc("confirm_payment", { p_house: house.id, p_from: first.from, p_amount: amount }));
    await expectLedgerAgrees(house.id, days);

    const { data: lines } = await db.rpc("house_ledger_rows", { p_house: house.id });
    const paid = lines!.filter((l) => l.kind === "payment");
    // One line, both sides of it.
    expect(new Set(paid.map((l) => l.line_id)).size).toBe(1);
    expect(paid.map((l) => Number(l.money_minor)).sort((a, b) => a - b)).toEqual([-amount, amount]);
  });

  it("lists only the odd pennies where an admin's change after a split was put right by hand", async () => {
    const { house, month, days, ids } = await playedHouse();
    // Cal's late Mop marked done, and Ben's on-time Hob marked missed (an admin never changes their own).
    for (const [assignmentId, outcome] of [[ids[2], "done"], [ids[1], "missed"]] as const) {
      const response = await v1(house.admin, `POST /v1/houses/${house.id}/resets`, { kind: "result", assignmentId, outcome, apply: true });
      expect(response.status, await response.clone().text()).toBe(201);
    }
    // Today's corrections split a change between the others with the odd penny to whoever comes first;
    // the ledger splits the month again as the month's close would, so the penny can land on someone else.
    for (const day of days) {
      const found = await differences(house.id, day);
      expect(found.every((d) => d.what === "money" && d.month === month && Math.abs(Number(d.ledger) - Number(d.today)) <= 1)).toBe(true);
      expect(found.reduce((t, d) => t + Number(d.ledger) - Number(d.today), 0)).toBe(0);
    }
  });
});

describe("reading the ledger on /v1", () => {
  it("gives anyone in the house its lines and everyone's totals, one person's when asked, and nobody else anything", async () => {
    const { house, month } = await playedHouse();
    const [ava, ben] = house.everyone;
    const all = await v1(ava, `GET /v1/houses/${house.id}/ledger?to=2026-11-01`);
    expect(all.status).toBe(200);
    const ledger = (await all.json()) as LedgerRead;
    expect(ledger.to).toBe("2026-11-01");
    expect(ledger.closedMonths).toContain(month);
    expect(ledger.people).toHaveLength(4);
    // Totals are the sums of the lines.
    for (const p of ledger.people) {
      const mine = ledger.lines.flatMap((l) => l.people).filter((x) => x.userId === p.userId);
      expect(mine.reduce((t, x) => t + x.points, 0)).toBeCloseTo(p.points.done - p.points.share, 2);
    }
    expect(ledger.lines.filter((l) => l.kind === "covered" || l.kind === "claimed").map((l) => l.john?.name).length).toBe(2);
    // The split is a line from when the month was split (by the clock, today), so it reads to any day after.
    expect(ledger.lines.some((l) => l.kind === "split")).toBe(false);
    const later = (await (await v1(ava, `GET /v1/houses/${house.id}/ledger?to=2099-01-01`)).json()) as LedgerRead;
    expect(later.lines.some((l) => l.kind === "split" && l.month === month)).toBe(true);

    const bens = (await (await v1(ava, `GET /v1/houses/${house.id}/ledger?to=2026-11-01&userId=${ben.userId}`)).json()) as LedgerRead;
    expect(bens.people.map((p) => p.userId)).toEqual([ben.userId]);
    expect(bens.lines.length).toBeGreaterThan(0);
    expect(bens.lines.every((l) => l.people.some((x) => x.userId === ben.userId))).toBe(true);

    const window = (await (await v1(ava, `GET /v1/houses/${house.id}/ledger?from=2026-10-01&to=2026-11-01`)).json()) as LedgerRead;
    expect(window.lines.every((l) => l.at >= "2026-09-30")).toBe(true);
    expect(window.lines.length).toBeLessThan(ledger.lines.length);

    const outsider = await signedInUser("Zed");
    expect((await v1(outsider, `GET /v1/houses/${house.id}/ledger`)).status).toBe(403);
  });
});

interface LedgerRead {
  to: string;
  closedMonths: string[];
  lines: { kind: string; at: string; month: string | null; john: { name: string } | null; people: { userId: string; points: number; money: number }[] }[];
  people: { userId: string; points: { share: number; done: number }; money: { stillOwed: number } }[];
}
