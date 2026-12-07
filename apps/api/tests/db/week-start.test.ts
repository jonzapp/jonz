import { nextWeek, weekWindow, type WeekWindow } from "@app/core";
import { describe, expect, it } from "vitest";

import { takeUpWeekStart } from "@/lib/engine/deal-week";
import { loadHouse } from "@/lib/engine/shared";
import { tickHouse } from "@/lib/engine/tick";
import { adminClient } from "@/tests/support/clients";
import { expectOk } from "@/tests/support/expect";
import { addJohns, deal, makeHouse, reread, thisWeek, weeksAgo, ZONE, type House } from "@/tests/support/factories";

/**
 * Changing the day the week starts on (docs/specs/steady-weeks.md; migration
 * 20270120090000): the new day waits in houses.next_week_starts while a week
 * is running, and the clock takes it up once that week has ended. Which
 * week is dealt when is @app/core weekTurn, tested there for every pair of
 * days; this is the trigger that holds the day, and the tick that takes it up.
 *
 * The trigger asks Postgres whether a week is running, by its own now(). So
 * the week in hand here is next week, which is still running whenever the
 * test runs, and the engine is ticked through it on a pretend clock.
 */

const db = adminClient();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A house on Monday weeks with next week dealt, as the clock would have left it. */
async function running(names = ["Ava", "Ben"]): Promise<{ house: House; week: WeekWindow }> {
  const house = await makeHouse(names);
  const week = nextWeek(thisWeek(), ZONE, 1);
  await addJohns(house.id, [{ name: "Bins", dueWeekday: 3 }, { name: "Hob", dueWeekday: 5 }], week);
  await deal(house.id, week, week.startsAt);
  expectOk(await db.from("houses").update({ first_dealt_at: week.startsAt.toISOString() }).eq("id", house.id));
  return { house, week };
}

const days = async (houseId: string) => {
  const row = await reread("houses", houseId);
  return { weekStarts: row.week_starts, next: row.next_week_starts };
};

const weeksOf = async (houseId: string) => {
  const { data } = await db.from("weeks").select("id, starts_on, starts_at, ends_at").eq("house_id", houseId).order("starts_at");
  return data!;
};

/** Rules' form as the app saves it: every rule at once, with only the day and the stake changed. */
async function saveRules(house: House, weekStarts: number, stakeMinor?: number) {
  const row = await reread("houses", house.id);
  // The generated types leave this function out, so it is called by name.
  const untyped = house.admin.db as unknown as { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ error: { code?: string; message: string } | null }> };
  return untyped.rpc("save_house_rules", {
    p_house: house.id,
    p_name: row.name as string,
    p_timezone: row.timezone as string,
    p_currency: row.currency as string,
    p_week_starts: weekStarts,
    p_stake_minor: stakeMinor ?? (row.stake_minor as number),
    p_late_forfeit_minor: row.late_forfeit_minor as number,
    p_missed_forfeit_minor: row.missed_forfeit_minor as number,
    p_dispute_hours: row.dispute_hours as number,
    p_away_makeup: row.away_makeup as number,
  });
}

describe("picking a new day for the week to start on", () => {
  it("waits while a week is running, through Rules' form and through the column", async () => {
    const { house } = await running();
    expectOk(await saveRules(house, 4));
    expect(await days(house.id)).toEqual({ weekStarts: 1, next: 4 });

    // Another day picked before the first is taken up: the newest one waits.
    expectOk(await house.admin.db.from("houses").update({ week_starts: 6 }).eq("id", house.id));
    expect(await days(house.id)).toEqual({ weekStarts: 1, next: 6 });

    // Saving another rule with the day that waits, as the form sends it, keeps it waiting.
    expectOk(await saveRules(house, 6, 700));
    expect(await reread("houses", house.id)).toMatchObject({ week_starts: 1, next_week_starts: 6, stake_minor: 700 });

    // A rule saved without the day touches neither.
    expectOk(await house.admin.db.from("houses").update({ deal_budget: 6 }).eq("id", house.id));
    expect(await days(house.id)).toEqual({ weekStarts: 1, next: 6 });
  });

  it("is dropped by picking the day it already is", async () => {
    const { house } = await running();
    expectOk(await saveRules(house, 4));
    expectOk(await saveRules(house, 1));
    expect(await days(house.id)).toEqual({ weekStarts: 1, next: null });
  });

  it("is the house's day at once when no week is running", async () => {
    const fresh = await makeHouse(["Ava"]);
    expectOk(await saveRules(fresh, 6));
    expect(await days(fresh.id)).toEqual({ weekStarts: 6, next: null });

    // A house whose last week has ended, with nothing dealt since.
    const quiet = await makeHouse(["Ava", "Ben"]);
    const week = weeksAgo(2);
    await addJohns(quiet.id, [{ name: "Bins" }], week);
    await deal(quiet.id, week, week.startsAt);
    expectOk(await saveRules(quiet, 3));
    expect(await days(quiet.id)).toEqual({ weekStarts: 3, next: null });
  });

  it("is an admin's: a housemate's change touches nothing, and nobody sets the day that waits by hand", async () => {
    const { house } = await running();
    await house.members[0].db.from("houses").update({ week_starts: 4 }).eq("id", house.id);
    expect(await days(house.id)).toEqual({ weekStarts: 1, next: null });
    expect((await house.admin.db.from("houses").update({ next_week_starts: 4 }).eq("id", house.id)).error).not.toBeNull();
    expect(await days(house.id)).toEqual({ weekStarts: 1, next: null });
  });

  it("is only ever a day of the week", async () => {
    const { house } = await running();
    expect((await house.admin.db.from("houses").update({ week_starts: 8 }).eq("id", house.id)).error).not.toBeNull();
    expect(await days(house.id)).toEqual({ weekStarts: 1, next: null });
  });
});

describe("the clock taking up a day that waits", () => {
  it("Monday to Thursday: the week runs to its end, three quiet days, then Thursday weeks", async () => {
    const { house, week } = await running();
    expectOk(await saveRules(house, 4));

    // Mid-week, and at the week's end: nothing is dealt over the week, and the day still waits.
    for (const now of [new Date(week.startsAt.getTime() + 3 * DAY), new Date(week.endsAt.getTime() + HOUR), new Date(week.endsAt.getTime() + 2 * DAY)]) {
      expect((await tickHouse(db, house.id, now)).dealt).toBeNull();
      expect(await days(house.id)).toEqual({ weekStarts: 1, next: 4 });
    }
    expect(await weeksOf(house.id)).toHaveLength(1);

    // Thursday comes round.
    const thursday = new Date(week.endsAt.getTime() + 3 * DAY + 2 * HOUR);
    const first = weekWindow(thursday, ZONE, 4);
    expect((await tickHouse(db, house.id, thursday)).dealt).toBeTruthy();
    expect(await days(house.id)).toEqual({ weekStarts: 4, next: null });
    const weeks = await weeksOf(house.id);
    expect(weeks.map((w) => w.starts_on)).toEqual([week.startsOn, first.startsOn]);
    expect(Date.parse(weeks[1].starts_at)).toBeGreaterThanOrEqual(week.endsAt.getTime());

    // And every week after it begins as the one before ends.
    const after = new Date(first.endsAt.getTime() + HOUR);
    expect((await tickHouse(db, house.id, after)).dealt).toBeTruthy();
    const later = await weeksOf(house.id);
    expect(later).toHaveLength(3);
    expect(later[2].starts_at).toBe(later[1].ends_at);
  });

  it("Monday to Sunday: taken up as the week ends, and the Sunday week is dealt on the days still to come", async () => {
    const { house, week } = await running();
    expectOk(await saveRules(house, 7));
    expect((await tickHouse(db, house.id, new Date(week.endsAt.getTime() - DAY))).dealt).toBeNull();
    expect(await days(house.id)).toEqual({ weekStarts: 1, next: 7 });

    const now = new Date(week.endsAt.getTime() + HOUR);
    const sunday = weekWindow(now, ZONE, 7);
    const dealt = (await tickHouse(db, house.id, now)).dealt;
    expect(dealt).toBeTruthy();
    expect(await days(house.id)).toEqual({ weekStarts: 7, next: null });
    expect((await weeksOf(house.id)).map((w) => w.starts_on)).toEqual([week.startsOn, sunday.startsOn]);
    // The Sunday it began on was the old week's last day: nothing is dealt into it.
    const { data: johns } = await db.from("assignments").select("due_at").eq("week_id", dealt!);
    expect(johns!.length).toBeGreaterThan(0);
    for (const a of johns!) expect(Date.parse(a.due_at)).toBeGreaterThan(week.endsAt.getTime());

    // The tick again changes nothing.
    expect((await tickHouse(db, house.id, now)).dealt).toBeNull();
    expect(await weeksOf(house.id)).toHaveLength(2);
  });

  it("an admin's own deal in the quiet days is the new day's week, on the days still to come", async () => {
    const { house, week } = await running();
    expectOk(await saveRules(house, 4));
    // Tuesday of the quiet days.
    const now = new Date(week.endsAt.getTime() + DAY + 2 * HOUR);
    await tickHouse(db, house.id, now);
    expect(await weeksOf(house.id)).toHaveLength(1);

    const row = (await loadHouse(db, house.id)).house;
    const taken = await takeUpWeekStart(db, row, { now, byHand: true });
    expect(taken).toMatchObject({ week_starts: 4, next_week_starts: null });
    expect(await days(house.id)).toEqual({ weekStarts: 4, next: null });
    const thursdays = weekWindow(now, ZONE, 4);
    const { assignments } = await deal(house.id, thursdays, now);
    for (const a of assignments) expect(Date.parse(a.due_at)).toBeGreaterThan(now.getTime());

    // Thursday's own week follows it, and nothing else.
    expect((await tickHouse(db, house.id, new Date(thursdays.endsAt.getTime() + HOUR))).dealt).toBeTruthy();
    const weeks = await weeksOf(house.id);
    expect(weeks.map((w) => w.starts_on)).toEqual([week.startsOn, thursdays.startsOn, nextWeek(thursdays, ZONE, 4).startsOn]);

    // While a week runs, a deal by hand takes nothing up.
    const other = await running();
    expectOk(await saveRules(other.house, 4));
    const mid = new Date(other.week.startsAt.getTime() + 2 * DAY);
    expect(await takeUpWeekStart(db, (await loadHouse(db, other.house.id)).house, { now: mid, byHand: true })).toMatchObject({ week_starts: 1, next_week_starts: 4 });
  });

  it("a house with nothing waiting is dealt week after week as before", async () => {
    const { house, week } = await running();
    const following = nextWeek(week, ZONE, 1);
    expect((await tickHouse(db, house.id, new Date(week.endsAt.getTime() + HOUR))).dealt).toBeTruthy();
    expect((await weeksOf(house.id)).map((w) => w.starts_on)).toEqual([week.startsOn, following.startsOn]);
  });
});
