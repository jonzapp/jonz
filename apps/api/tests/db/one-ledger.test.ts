import { buildStake, monthOf, settleMonth, settleUp, type LedgerRow, type MonthForfeit, type TablesUpdate } from "@app/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { tickHouse } from "@/lib/engine/tick";
import { adminClient, signedInUser } from "@/tests/support/clients";
import { expectOk } from "@/tests/support/expect";
import { addJohns, deal, makeHouse, weeksAgo, ZONE, type House } from "@/tests/support/factories";
import { weekSharesOf } from "@/tests/support/ledger";
import { v1 } from "@/tests/support/v1";

/**
 * One ledger (docs/specs/one-ledger.md). Part 1 (migration
 * 20270204090000_one_ledger.sql): the ledger worked out from what happened
 * agrees with the money rows still stored, month by month and person by
 * person, as made-up houses go through the engine and the changes people
 * make. Part 2 (20270205090000_ledger_readers.sql): every read of points
 * and money (balances, the Stake, payments, the Track record) is the
 * ledger's. Part 3a (20270206090000_john_sharers.sql): each John keeps who
 * shares its points, and a week's share is their sum. Part 3b
 * (20270207090000_money_facts.sql): no money is written but payments; each
 * John's fee is worked out from its result by the rules when it was due.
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
  // Late, missed and covered each cost something, and the month was split.
  const { data: fees } = await db.rpc("house_ledger_fees", { p_house: house.id });
  expect(fees!.filter((f) => f.month === month)).toHaveLength(3);
  const { data: split } = await db.rpc("house_ledger_months", { p_house: house.id });
  expect(split!.some((m) => m.month === month && m.closed_at !== null && Number(m.share) > 0)).toBe(true);

  const days = [week.startsOn, "2026-10-05", "2099-01-01"];
  return { house, month, days, ids: assignments.map((a) => a.id) };
}

/** A Stake row, as a string to compare: kind, whose, month, who it's to, amount. */
function tally(rows: readonly { user_id: string; kind: string; amount_minor: number; month: string; counterparty_user_id: string | null }[]) {
  return rows.map((r) => [r.kind, r.user_id, r.month, r.counterparty_user_id ?? "", r.amount_minor].join("|")).sort();
}

/**
 * The Stake's rows as the engine wrote them until part 3b, worked out by
 * core from the facts as they stand: each late, missed or covered John's
 * forfeit at the house's fees, and each closed month split
 * (settleMonth) between `sharers`.
 */
async function coreRows(houseId: string, sharers: readonly string[]) {
  const { data: house } = await db.from("houses").select("stake_minor, late_forfeit_minor, missed_forfeit_minor").eq("id", houseId).single();
  const { data: johns } = await db
    .from("assignments")
    .select("user_id, outcome, covered_by, due_at")
    .eq("house_id", houseId)
    .in("outcome", ["late", "missed", "covered"]);
  const { data: closes } = await db.from("month_closes").select("month").eq("house_id", houseId);
  const rows = johns!.map((j) => ({
    kind: "forfeit",
    user_id: j.user_id,
    month: monthOf(new Date(j.due_at), ZONE),
    counterparty_user_id: j.outcome === "covered" ? j.covered_by : null,
    amount_minor: -(j.outcome === "late" ? house!.late_forfeit_minor : house!.missed_forfeit_minor),
  }));
  for (const { month } of closes!) {
    const forfeits: MonthForfeit[] = rows.filter((r) => r.month === month).map((r) => ({ userId: r.user_id, amount: -r.amount_minor, to: r.counterparty_user_id }));
    for (const e of settleMonth(sharers, house!.stake_minor, forfeits, month).entries) {
      rows.push({ kind: e.kind, user_id: e.userId, month, counterparty_user_id: null, amount_minor: e.amount });
    }
  }
  return rows;
}

describe("money from facts alone (part 3b)", () => {
  it("writes no money as the clock settles a month and splits it, and the Stake reads as core works it out", async () => {
    const { house } = await playedHouse();
    const { count } = await db.from("ledger_entries").select("*", { count: "exact", head: true }).eq("house_id", house.id);
    expect(count).toBe(0);
    const { ledger } = await stakeRows(house);
    expect(tally(ledger)).toEqual(tally(await coreRows(house.id, house.everyone.map((p) => p.userId))));
  });

  it("keeps someone who has left in the month they shared", async () => {
    const { house } = await playedHouse();
    const [ava, , , dee] = house.everyone;
    const before = await coreRows(house.id, house.everyone.map((p) => p.userId));
    expectOk(await ava.db.rpc("remove_member", { p_house: house.id, p_user: dee.userId }));
    const { data: kept } = await db.from("past_members").select("user_id, joined_at").eq("house_id", house.id);
    expect(kept).toEqual([{ user_id: dee.userId, joined_at: expect.any(String) }]);
    expect(tally((await stakeRows(house)).ledger)).toEqual(tally(before));
  });

  it("works a past month out with its own fees after the fees change", async () => {
    const { house } = await playedHouse();
    const before = await coreRows(house.id, house.everyone.map((p) => p.userId));
    expectOk(await db.from("houses").update({ late_forfeit_minor: 999, missed_forfeit_minor: 1999, stake_minor: 100 }).eq("id", house.id));
    const { data: rules } = await db.from("house_rule_changes").select("late_forfeit_minor").eq("house_id", house.id).order("starts_at");
    expect(rules!.at(-1)!.late_forfeit_minor).toBe(999);
    expect(tally((await stakeRows(house)).ledger)).toEqual(tally(before));
  });

  it("counts payments on both sides", async () => {
    const { house } = await playedHouse();
    // The first payment Settle up asks for, said by whoever it's to.
    const [first] = settleUp(await stillOwed(house.id));
    const amount = first.amount;
    const payee = house.everyone.find((a) => a.userId === first.to)!;
    expectOk(await payee.db.rpc("confirm_payment", { p_house: house.id, p_from: first.from, p_amount: amount }));
    const after = await stillOwed(house.id);
    expect(after.get(first.from)).toBe(0);
    expect([...after.values()].reduce((t, v) => t + v, 0)).toBe(0);

    const { data: lines } = await db.rpc("house_ledger_rows", { p_house: house.id });
    const paid = lines!.filter((l) => l.kind === "payment");
    // One line, both sides of it.
    expect(new Set(paid.map((l) => l.line_id)).size).toBe(1);
    expect(paid.map((l) => Number(l.money_minor)).sort((a, b) => a - b)).toEqual([-amount, amount]);
  });

  it("keeps nothing but payments: settling and closing a month write no money (part 4)", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    const [ava, ben] = house.everyone;
    const week = weeksAgo(9, new Date("2026-11-08T12:00:00Z"));
    await addJohns(house.id, [{ name: "Bins", points: 2 }], week);
    const { assignments } = await deal(house.id, week, week.startsAt);
    const month = monthOf(new Date(assignments[0].due_at), ZONE);
    expectOk(await db.from("assignments").update({ user_id: ava.userId }).eq("id", assignments[0].id));
    expectOk(await db.rpc("settle_assignments", { p_items: [{ id: assignments[0].id, outcome: "missed" }] }));
    expectOk(await db.rpc("close_month", { p_house: house.id, p_month: month }));
    const { count } = await db.from("ledger_entries").select("*", { count: "exact", head: true }).eq("house_id", house.id);
    expect(count).toBe(0);
    // A money row of any other kind can't be written, even by the server.
    const forfeit = await db.from("ledger_entries").insert({ house_id: house.id, user_id: ava.userId, kind: "forfeit", amount_minor: -300, month });
    expect(forfeit.error?.code).toBe("23514");
    // The fee is the house's, and Ben gets it.
    const owed = await stillOwed(house.id);
    expect([owed.get(ava.userId), owed.get(ben.userId)]).toEqual([-300, 300]);
  });
});

/** The Stake's rows as house_stake gives them to someone in the house. */
async function stakeRows(house: House): Promise<{ ledger: LedgerRow[]; closed_months: string[] }> {
  const { data, error } = await house.admin.db.rpc("house_stake", { p_house: house.id });
  expect(error).toBeNull();
  return data as unknown as { ledger: LedgerRow[]; closed_months: string[] };
}

/** What each person still owes (minus) or is owed, as the ledger works it out. */
async function stillOwed(houseId: string): Promise<Map<string, number>> {
  const { data } = await db.rpc("house_ledger_money", { p_house: houseId });
  return new Map(data!.map((m) => [m.user_id, Number(m.still_owed)]));
}

describe("every reader on the ledger", () => {
  it("gives the Stake its rows newest first, each with an id of its own", async () => {
    const { house } = await playedHouse();
    const { ledger } = await stakeRows(house);
    expect(ledger.length).toBeGreaterThan(0);
    expect(new Set(ledger.map((r) => r.id)).size).toBe(ledger.length);
    expect(ledger.map((r) => r.id)).toEqual([...ledger.map((r) => r.id)].sort((a, b) => b - a));
  });

  it("moves what's owed when an admin changes a split month, payments staying, as Splitwise would", async () => {
    const { house, ids } = await playedHouse();
    const [first] = settleUp(await stillOwed(house.id));
    const payee = house.everyone.find((a) => a.userId === first.to)!;
    expectOk(await payee.db.rpc("confirm_payment", { p_house: house.id, p_from: first.from, p_amount: first.amount }));
    const before = await stillOwed(house.id);

    // Ben's on-time Hob marked missed, after the month was split and paid towards.
    const response = await v1(house.admin, `POST /v1/houses/${house.id}/resets`, { kind: "result", assignmentId: ids[1], outcome: "missed", apply: true });
    expect(response.status, await response.clone().text()).toBe(201);
    const after = await stillOwed(house.id);
    const ben = house.everyone[1].userId;
    expect(after.get(ben)!).toBeLessThan(before.get(ben)!);
    expect([...after.values()].reduce((t, v) => t + v, 0)).toBe(0);

    // The Stake's own sums, as both apps make them, say the same.
    const stake = await stakeRows(house);
    const view = buildStake({ ledger: stake.ledger, closedMonths: stake.closed_months, memberIds: house.everyone.map((a) => a.userId), stakeMinor: 0, month: "2099-01" });
    for (const [userId, owed] of after) expect(view.outstanding.get(userId) ?? 0, userId).toBe(owed);
    // And nobody records more than the ledger says is owed.
    const [next] = settleUp(after);
    const owedTo = house.everyone.find((a) => a.userId === next.to)!;
    expect((await owedTo.db.rpc("confirm_payment", { p_house: house.id, p_from: next.from, p_amount: next.amount + 1 })).error?.message).toBe("more_than_owed");
    expectOk(await owedTo.db.rpc("confirm_payment", { p_house: house.id, p_from: next.from, p_amount: next.amount }));
  });

  it("gives the deal and the house the ledger's standings, and nobody outside the house anything", async () => {
    const { house, days } = await playedHouse();
    for (const day of days) {
      const { data: standings } = await db.rpc("house_ledger_standings", { p_house: house.id, p_before: day });
      const { data: server } = await db.rpc("house_balances", { p_house: house.id, p_before: day });
      const { data: member } = await house.everyone[1].db.rpc("house_balances", { p_house: house.id, p_before: day });
      const as = (rows: readonly { user_id: string; standing: number | null }[]) => rows.map((r) => [r.user_id, r.standing]).sort();
      expect(as(server!)).toEqual(as(standings!));
      expect(as(member!)).toEqual(as(standings!));
    }
    const outsider = await signedInUser("Zed");
    expect((await outsider.db.rpc("house_balances", { p_house: house.id, p_before: days[0] })).error?.message).toBe("not_in_house");
  });

  it("hands the Track record each person's points lines, adding up to what they did less their share", async () => {
    const { house } = await playedHouse();
    const { data, error } = await house.everyone[2].db.rpc("house_record", { p_house: house.id });
    expect(error).toBeNull();
    const record = data as unknown as { points: { user_id: string; points: number }[] };
    const { data: balances } = await db.rpc("house_balances", { p_house: house.id, p_before: "2099-01-01" });
    for (const b of balances!) {
      const lines = record.points.filter((p) => p.user_id === b.user_id).reduce((t, p) => t + Number(p.points), 0);
      expect(lines).toBeCloseTo(Number(b.credited) - Number(b.owed), 2);
    }
  });
});

describe("who shares each John's points (part 3a)", () => {
  it("is kept with each John as it's dealt, and a week's share is their sum", async () => {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const week = weeksAgo(2);
    await addJohns(house.id, [{ name: "Bins", points: 2 }, { name: "Hob", points: 3 }, { name: "Mop", points: 1 }], week);
    const { weekId, assignments } = await deal(house.id, week, week.startsAt);
    expect(assignments).toHaveLength(3);
    const { data: rows } = await db.from("john_sharers").select("assignment_id, user_id, share").eq("house_id", house.id);
    for (const a of assignments) {
      const theirs = rows!.filter((r) => r.assignment_id === a.id);
      expect(theirs.map((r) => r.user_id).sort()).toEqual(house.everyone.map((p) => p.userId).sort());
      expect(theirs.reduce((t, r) => t + Number(r.share), 0)).toBeCloseTo(a.points, 9);
    }
    // Nothing is kept whole any more: the week's share is worked out.
    const { count } = await db.from("week_shares").select("*", { count: "exact", head: true }).eq("week_id", weekId);
    expect(count).toBe(0);
    expect([...(await weekSharesOf(weekId)).entries()].sort()).toEqual(house.everyone.map((p) => [p.userId, 2]).sort());
  });

  it("still reads the shares a week dealt before part 3 kept", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    const [ava, ben] = house.everyone;
    const week = weeksAgo(3);
    await addJohns(house.id, [{ name: "Bins", points: 3 }], week);
    const { weekId } = await deal(house.id, week, week.startsAt);
    // As a deal before 8 December 2026 left it: the week's shares whole, its Johns without sharers.
    expectOk(await db.from("john_sharers").delete().eq("house_id", house.id));
    expectOk(
      await db.from("week_shares").insert([
        { week_id: weekId, house_id: house.id, user_id: ava.userId, share: 1.5 },
        { week_id: weekId, house_id: house.id, user_id: ben.userId, share: 1.5 },
      ]),
    );
    expect([...(await weekSharesOf(weekId)).entries()].sort()).toEqual([[ava.userId, 1.5], [ben.userId, 1.5]].sort());
  });

  it("takes no week's shares from the engine any more (part 4)", async () => {
    const house = await makeHouse(["Ava"]);
    const week = weeksAgo(3);
    const { error } = await db.rpc("deal_week", {
      p_house: house.id,
      p_starts_on: week.startsOn,
      p_starts_at: week.startsAt.toISOString(),
      p_ends_at: week.endsAt.toISOString(),
      p_assignments: [],
      p_shares: [],
    });
    expect(error).not.toBeNull();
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
