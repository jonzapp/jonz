import { localDate, nextWeek, type WeekWindow } from "@app/core";
import { describe, expect, it } from "vitest";

import { loadBalances } from "@/lib/engine/deal-week";
import { adminClient, signedInUser } from "@/tests/support/clients";
import { rightNow } from "@/tests/support/clock";
import { expectOk } from "@/tests/support/expect";
import { addJohns, deal, makeHouse, thisWeek, weeksAgo, ZONE, type House } from "@/tests/support/factories";

/**
 * Standings people can read (the game logic review of 29 November 2026,
 * finding 8; migration 20270124090000): a standing is where someone started
 * plus work done less share, set against the average of the people at home,
 * and someone new starts level at their first deal.
 *
 * Every week here is dealt by the engine on a pretend time.
 */

const db = adminClient();
const DAY = 86_400_000;

type Row = { user_id: string; owed: number; credited: number; start_balance: number | null; standing: number | null };

async function standings(houseId: string, before: string): Promise<Map<string, Row>> {
  const { data, error } = await db.rpc("house_balances", { p_house: houseId, p_before: before });
  expect(error).toBeNull();
  return new Map(
    data!.map((r) => [
      r.user_id,
      {
        user_id: r.user_id,
        owed: Number(r.owed),
        credited: Number(r.credited),
        start_balance: r.start_balance === null ? null : Number(r.start_balance),
        standing: r.standing === null ? null : Number(r.standing),
      },
    ]),
  );
}

/** Deal one 4-point John in a past week and settle it: missed by whoever got it, or done. */
async function pastWeek(house: House, week: WeekWindow, outcome: "missed" | "done") {
  const { assignments } = await deal(house.id, week, week.startsAt);
  const a = assignments[0];
  const at = new Date(week.startsAt.getTime() + DAY).toISOString();
  expectOk(await db.from("assignments").update({ outcome, settled_at: at, ...(outcome === "done" ? { done_at: at } : {}) }).eq("id", a.id));
  return a.user_id as string;
}

/**
 * Ava and Ben, two past weeks of one 4-point John: the first missed, the
 * second done. Whoever did the second is `ahead`; the other is `behind`.
 * Before any average: `ahead` is 2 up on the second week, less 2 for the
 * first, so 0; `behind` is 2 short twice, so −4. The average is −2.
 */
async function twoWeeksIn() {
  const house = await makeHouse(["Ava", "Ben"]);
  const [first, second] = [weeksAgo(3), weeksAgo(2)];
  await addJohns(house.id, [{ name: "Bathroom", points: 4 }], first);
  await pastWeek(house, first, "missed");
  const ahead = await pastWeek(house, second, "done");
  const behind = house.everyone.find((x) => x.userId !== ahead)!.userId;
  return { house, ahead, behind, next: weeksAgo(1) };
}

/** Someone moves in, a day into the week before `week`. */
async function movesIn(house: House, name: string, week: WeekWindow) {
  const actor = await signedInUser(name);
  expectOk(await actor.db.rpc("join_house", { p_code: house.code }));
  const joined = new Date(week.startsAt.getTime() - 6 * DAY).toISOString();
  expectOk(await db.from("members").update({ joined_at: joined }).eq("house_id", house.id).eq("user_id", actor.userId));
  return actor;
}

describe("a standing is set against the house average", () => {
  it("reads level when everyone is the same amount short, and adds up to zero when they aren't", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    const [first, second] = [weeksAgo(3), weeksAgo(2)];
    await addJohns(house.id, [{ name: "Bathroom", points: 4 }], first);
    await pastWeek(house, first, "missed");
    const [a, b] = house.everyone.map((x) => x.userId);
    // A missed John is in both shares and nobody's work: both 2 short, so both level.
    let now = await standings(house.id, second.startsOn);
    expect([now.get(a), now.get(b)].map((r) => r!.credited - r!.owed)).toEqual([-2, -2]);
    expect([now.get(a)!.standing, now.get(b)!.standing]).toEqual([0, 0]);

    const ahead = await pastWeek(house, second, "done");
    const behind = ahead === a ? b : a;
    now = await standings(house.id, weeksAgo(1).startsOn);
    expect([now.get(ahead)!.standing, now.get(behind)!.standing]).toEqual([2, -2]);
  });

  it("leaves someone away that week out of the average", async () => {
    const { house, ahead, behind, next } = await twoWeeksIn();
    expectOk(
      await db.from("away_periods").insert({
        house_id: house.id,
        user_id: behind,
        starts_on: next.startsOn,
        ends_on: localDate(new Date(next.endsAt.getTime() - 1), ZONE),
      }),
    );
    // The one at home is the whole average, so they read level; the one away reads against them.
    const now = await standings(house.id, next.startsOn);
    expect([now.get(ahead)!.standing, now.get(behind)!.standing]).toEqual([0, -4]);
  });

  it("is what the deal reads", async () => {
    const { house, ahead, behind, next } = await twoWeeksIn();
    const { balances } = await loadBalances(db, house.id, next.startsOn, [ahead, behind]);
    expect([balances.get(ahead), balances.get(behind)]).toEqual([2, -2]);
  });
});

describe("someone who moves in", () => {
  it("reads level before their first deal, and is given the average at it", async () => {
    const { house, ahead, behind, next } = await twoWeeksIn();
    const cal = await movesIn(house, "Cal", next);

    // Not dealt in yet: nothing started, level, and out of the others' average.
    let now = await standings(house.id, next.startsOn);
    expect(now.get(cal.userId)).toMatchObject({ start_balance: null, standing: 0, owed: 0, credited: 0 });
    expect([now.get(ahead)!.standing, now.get(behind)!.standing]).toEqual([2, -2]);

    await deal(house.id, next, next.startsAt);
    // The others came to 0 and −4, so the average was −2: Cal starts there, and nobody else moves.
    now = await standings(house.id, next.startsOn);
    expect(now.get(cal.userId)).toMatchObject({ start_balance: -2, standing: 0 });
    expect([now.get(ahead)!.standing, now.get(behind)!.standing]).toEqual([2, -2]);
    const sum = [...now.values()].reduce((n, r) => n + r.standing!, 0);
    expect(sum).toBeCloseTo(0, 6);
    const { balances } = await loadBalances(db, house.id, next.startsOn, [ahead, behind, cal.userId]);
    expect(balances.get(cal.userId)).toBe(0);
  });

  it("keeps the start they were given, whatever the house does next", async () => {
    const { house, next } = await twoWeeksIn();
    const cal = await movesIn(house, "Cal", next);
    await deal(house.id, next, next.startsAt);
    const after = nextWeek(next, ZONE, 1);
    await deal(house.id, after, after.startsAt);
    const { data: member } = await db.from("members").select("start_balance").eq("house_id", house.id).eq("user_id", cal.userId).single();
    expect(Number(member!.start_balance)).toBe(-2);
  });

  it("is level again when they come back after leaving", async () => {
    const { house, ahead, behind, next } = await twoWeeksIn();
    const leaver = house.everyone.find((x) => x.userId === behind && x.userId !== house.admin.userId) ?? house.members[0];
    expectOk(await leaver.db.rpc("remove_member", { p_house: house.id, p_user: leaver.userId }));
    // Gone: their share and work are still on the books, with no standing.
    let now = await standings(house.id, next.startsOn);
    expect(now.get(leaver.userId)!.standing).toBeNull();

    expectOk(await leaver.db.rpc("join_house", { p_code: house.code }));
    const joined = new Date(next.startsAt.getTime() - 6 * DAY).toISOString();
    expectOk(await db.from("members").update({ joined_at: joined }).eq("house_id", house.id).eq("user_id", leaver.userId));
    await deal(house.id, next, next.startsAt);
    now = await standings(house.id, next.startsOn);
    const stayer = leaver.userId === ahead ? behind : ahead;
    expect([now.get(leaver.userId)!.standing, now.get(stayer)!.standing]).toEqual([0, 0]);
  });
});

describe("starting over, and putting someone back", () => {
  it("sets everyone level when the house's history is reset", async () => {
    const { house, next } = await twoWeeksIn();
    const cal = await movesIn(house, "Cal", next);
    await deal(house.id, next, next.startsAt);
    expectOk(await house.admin.db.rpc("reset_house_data", { p_house: house.id }));
    const { data: members } = await db.from("members").select("start_balance").eq("house_id", house.id);
    expect(members!.map((m) => Number(m.start_balance))).toEqual([0, 0, 0]);
    // No week left to stand against: the read is empty until the next deal.
    const now = await standings(house.id, localDate(new Date(rightNow().getTime() + 14 * DAY), ZONE));
    expect(now.has(cal.userId)).toBe(false);
  });

  it("gives someone their start back when their removal is undone", async () => {
    const { house, next } = await twoWeeksIn();
    const cal = await movesIn(house, "Cal", next);
    await deal(house.id, next, next.startsAt);
    expectOk(await house.admin.db.rpc("remove_member", { p_house: house.id, p_user: cal.userId }));
    const { data: action } = await db.from("house_actions").select("id").eq("house_id", house.id).eq("kind", "remove").single();
    expectOk(await house.admin.db.rpc("undo_action", { p_action: action!.id }));
    const { data: member } = await db.from("members").select("start_balance").eq("house_id", house.id).eq("user_id", cal.userId).single();
    expect(Number(member!.start_balance)).toBe(-2);
  });
});

describe("the read", () => {
  it("is housemates' own, with the standing on it", async () => {
    const { house, ahead, behind } = await twoWeeksIn();
    const mine = await house.admin.db.rpc("house_balances", { p_house: house.id, p_before: thisWeek().startsOn });
    expect(mine.error).toBeNull();
    const by = new Map(mine.data!.map((r) => [r.user_id, Number(r.standing)]));
    expect([by.get(ahead), by.get(behind)]).toEqual([2, -2]);
    const outsider = await signedInUser("Nosy");
    const theirs = await outsider.db.rpc("house_balances", { p_house: house.id, p_before: thisWeek().startsOn });
    expect(theirs.data ?? []).toEqual([]);
    const levelling = await house.admin.db.rpc("level_newcomers", { p_house: house.id, p_before: thisWeek().startsOn, p_users: [ahead] });
    expect(levelling.error).not.toBeNull();
  });
});
