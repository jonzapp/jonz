import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { adminClient, signedInUser, type Actor } from "@/tests/support/clients";
import { expectOk } from "@/tests/support/expect";
import { addJohns, makeHouse, type House, type JohnSpec } from "@/tests/support/factories";
import { change, dealt, expectReadAddsUp, ledgerOf, play, rulesFrom, settleAll, split, tryChange, undo, weekOf, type Result } from "@/tests/support/ledger-houses";
import { expectMoneyFromFacts, expectPointsAddUp } from "@/tests/support/ledger-model";

/**
 * The one ledger (docs/specs/one-ledger.md) on made-up houses played at
 * random: who lives there, who comes and goes, what the rules were and when,
 * what became of each John, which months were split, let off or paid, and
 * an admin's changes afterwards. Whatever happened, the money is what core's
 * settleMonth makes of the facts and every month sums to nothing, the points
 * add up, the /v1 read adds up, and Undo of a change before a split leaves
 * the ledger exactly as it was. Seeded, so a failure comes back the same
 * every run: the seed is in the failure's message.
 */

const db = adminClient();
const savedOrigins = process.env.ALLOWED_ORIGINS;
const WEEKS = ["2026-09-02", "2026-09-09", "2026-09-16", "2026-09-23", "2026-09-30", "2026-10-07", "2026-10-14"].map(weekOf);
const NAMES = ["Ava", "Ben", "Cal", "Dee", "Eve"];
const RESULTS = ["done", "done", "late", "missed", "open", "covered"] as const;

beforeAll(() => {
  process.env.ALLOWED_ORIGINS = "http://localhost:8211";
});

afterAll(() => {
  process.env.ALLOWED_ORIGINS = savedOrigins;
});

/** A seeded random number in [0, 1), and picks from it. */
function seeded(seed: number) {
  let s = seed * 7919 + 17;
  const next = () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)];
  const day = (from: string, days: number) => new Date(Date.parse(`${from}T00:00:00Z`) + Math.floor(next() * days) * 86_400_000 + 3_600_000).toISOString();
  return { next, pick, day };
}

type Random = ReturnType<typeof seeded>;

/** The house's rules changed up to twice between August and October. */
async function randomRules(house: House, r: Random) {
  for (let n = Math.floor(r.next() * 3); n > 0; n -= 1) {
    const lapsed = r.next() < 0.2;
    await rulesFrom(house.id, r.day("2026-08-25", 60), {
      late: r.pick([0, 50, 100, 150]),
      missed: r.pick([0, 200, 300, 450]),
      stake: r.pick([0, 300, 700, 2000]),
      passEndsAt: lapsed ? r.day("2026-09-01", 40) : undefined,
    });
  }
}

/** Someone moves in part-way (joined on a day in September or October) as the weeks are played. */
async function maybeJoin(house: House, r: Random): Promise<Actor | null> {
  if (r.next() < 0.6) return null;
  const newcomer = await signedInUser("Fay");
  expectOk(await newcomer.db.rpc("join_house", { p_code: house.code }));
  expectOk(await db.from("members").update({ joined_at: r.day("2026-09-05", 45) }).eq("house_id", house.id).eq("user_id", newcomer.userId));
  house.everyone.push(newcomer);
  return newcomer;
}

/** Each John of each week played: who it was dealt to (or, for the whole house's, anyone), a random result. */
async function playWeeks(house: House, r: Random, weeks: ReturnType<typeof weekOf>[]) {
  for (const week of weeks) {
    const johns = Object.values(await dealt(house, week));
    const plan: [Actor, Result][] = johns.map((john) => {
      const dealtTo = house.everyone.find((p) => p.userId === john.user_id);
      const holder = john.group_name || r.next() < 0.5 ? (dealtTo ?? house.admin) : r.pick(house.everyone);
      const result = r.pick(RESULTS);
      const coverer = r.pick(house.everyone.filter((p) => p !== holder));
      return [holder, result === "covered" ? { coveredBy: coverer } : result];
    });
    await play(johns, plan);
  }
}

/**
 * The house's Johns: three for everyone, and maybe Bath for a group of two
 * and Recycling on call.
 */
async function randomJohns(house: House, r: Random) {
  const johns: JohnSpec[] = [{ name: "Bins", points: 1 + Math.floor(r.next() * 4) }, { name: "Hob", points: 2 }, { name: "Mop", points: 3 }];
  if (house.everyone.length > 2 && r.next() < 0.6) {
    const two = [r.pick(house.everyone.slice(0, 2)), r.pick(house.everyone.slice(2))].map((p) => p.userId);
    const { data: groupId, error } = await house.admin.db.rpc("save_group", { p_house: house.id, p_group: null as unknown as string, p_name: "Upstairs", p_members: two });
    expect(error).toBeNull();
    johns.push({ name: "Bath", points: 2 + Math.floor(r.next() * 3), groupId: groupId! });
  }
  const onCall = r.next() < 0.5;
  if (onCall) johns.push({ name: "Recycling", points: 1, onCall: { perWeek: 2 } });
  const added = await addJohns(house.id, johns, WEEKS[0]);
  return onCall ? added.find((j) => j.name === "Recycling")!.id : null;
}

/** Times Recycling was done that nobody marked, added by the admin, some later found missed. */
async function randomFlags(house: House, r: Random, recycling: string) {
  const { data: picks } = await db.from("on_call_picks").select("week_id").eq("john_id", recycling);
  for (const { week_id } of picks!.filter(() => r.next() < 0.5)) {
    const { data: ids, error } = await house.admin.db.rpc("add_on_call_times", { p_john: recycling, p_week: week_id, p_count: 1 + Math.floor(r.next() * 2) });
    expect(error).toBeNull();
    const items = ids!.map((id) => ({ id, outcome: r.next() < 0.3 ? "missed" : "done" }));
    for (const item of items.filter((i) => i.outcome === "missed")) expectOk(await db.from("assignments").update({ done_at: null }).eq("id", item.id));
    expectOk(await db.rpc("settle_assignments", { p_items: items }));
  }
}

/** A house played at random from a seed. */
async function randomHouse(seed: number) {
  const r = seeded(seed);
  const house = await makeHouse(NAMES.slice(0, 2 + Math.floor(r.next() * 4)));
  const recycling = await randomJohns(house, r);
  const start = Math.floor(r.next() * 3);
  const weeks = WEEKS.slice(start, start + 2 + Math.floor(r.next() * 4));
  await randomRules(house, r);
  await playWeeks(house, r, weeks.slice(0, 1));
  await maybeJoin(house, r);
  await playWeeks(house, r, weeks.slice(1));
  if (recycling) await randomFlags(house, r, recycling);
  return { house, r };
}

/** Months split, let off, paid and people moved out, at random, in a random order of those. */
async function randomMonths(house: House, r: Random) {
  const leaver = house.everyone.length > 2 && r.next() < 0.4 ? r.pick(house.everyone.slice(1)) : null;
  if (leaver && r.next() < 0.5) await leave(house, leaver);
  for (const month of ["2026-09", "2026-10"]) {
    if (r.next() < 0.15) await tryChange(house, { kind: "letoff", month });
    if (r.next() < 0.7) await split(house.id, month);
  }
  if (r.next() < 0.5) await settleAll(house);
  if (leaver && house.everyone.includes(leaver)) await leave(house, leaver);
}

async function leave(house: House, who: Actor) {
  expectOk(await house.admin.db.rpc("remove_member", { p_house: house.id, p_user: who.userId }));
  house.everyone.splice(house.everyone.indexOf(who), 1);
}

/** Every check there is. */
async function expectAllAddsUp(house: House, said: string) {
  await expectMoneyFromFacts(house.id).catch((e: Error) => Promise.reject(new Error(`${said}: ${e.message}`)));
  await expectPointsAddUp(house.id).catch((e: Error) => Promise.reject(new Error(`${said}: ${e.message}`)));
  await expectReadAddsUp(house).catch((e: Error) => Promise.reject(new Error(`${said}: ${e.message}`)));
}

/** A John an admin may change: settled or open, and neither theirs nor covered by them. */
async function changeable(house: House) {
  const { data } = await db.from("assignments").select("id, user_id, covered_by").eq("house_id", house.id).is("flagged_at", null);
  return data!.filter((a) => a.user_id !== house.admin.userId && a.covered_by !== house.admin.userId);
}

describe("made-up houses played at random", () => {
  it("keep money, points and the /v1 read adding up as they are played, split and paid", { timeout: 240_000 }, async () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const { house, r } = await randomHouse(seed);
      await expectAllAddsUp(house, `seed ${seed}, played`);
      await randomMonths(house, r);
      await expectAllAddsUp(house, `seed ${seed}, split`);
    }
  });

  it("keep adding up through an admin's changes afterwards, split months included", { timeout: 240_000 }, async () => {
    for (let seed = 11; seed <= 18; seed += 1) {
      const { house, r } = await randomHouse(seed);
      await randomMonths(house, r);
      const johns = await changeable(house);
      for (let n = 0; n < 4 && johns.length > 0; n += 1) {
        const john = r.pick(johns);
        const outcome = r.pick(["done", "late", "missed", "excused"]);
        await change(house, { kind: "result", assignmentId: john.id, outcome });
        await expectAllAddsUp(house, `seed ${seed}, change ${n} (${outcome})`);
      }
    }
  });

  it("are left exactly as they were by Undo of any change made before a split", { timeout: 240_000 }, async () => {
    for (let seed = 21; seed <= 26; seed += 1) {
      const { house, r } = await randomHouse(seed);
      const whole = await ledgerOf(house.id);
      const johns = await changeable(house);
      const { data: weeks } = await db.from("weeks").select("id").eq("house_id", house.id);
      const bodies: Record<string, unknown>[] = [
        ...(johns.length > 0 ? [{ kind: "result", assignmentId: r.pick(johns).id, outcome: r.pick(["done", "late", "missed", "excused"]) }] : []),
        { kind: "skip", weekId: r.pick(weeks!).id },
        { kind: "letoff", month: r.pick(["2026-09", "2026-10"]) },
      ];
      for (const body of bodies) {
        const action = await tryChange(house, body);
        if (!action) continue;
        await expectAllAddsUp(house, `seed ${seed}, ${JSON.stringify(body)}`);
        await undo(house, action);
        expect(await ledgerOf(house.id), `seed ${seed}, undo ${JSON.stringify(body)}`).toEqual(whole);
      }
    }
  });

  it("are left exactly as they were by Undo of any change made after a split, paid or not", { timeout: 240_000 }, async () => {
    for (let seed = 27; seed <= 32; seed += 1) {
      const { house, r } = await randomHouse(seed);
      await randomMonths(house, r);
      const whole = await ledgerOf(house.id);
      const johns = await changeable(house);
      const { data: weeks } = await db.from("weeks").select("id").eq("house_id", house.id);
      const bodies: Record<string, unknown>[] = [
        ...(johns.length > 0 ? [{ kind: "result", assignmentId: r.pick(johns).id, outcome: r.pick(["done", "late", "missed", "excused"]) }] : []),
        { kind: "skip", weekId: r.pick(weeks!).id },
        { kind: "letoff", month: r.pick(["2026-09", "2026-10"]) },
      ];
      for (const body of bodies) {
        const action = await tryChange(house, body);
        if (!action) continue;
        await expectAllAddsUp(house, `seed ${seed}, ${JSON.stringify(body)}`);
        await undo(house, action);
        expect(await ledgerOf(house.id), `seed ${seed}, undo ${JSON.stringify(body)}`).toEqual(whole);
      }
    }
  });
});
