import { localDate, nextWeek, type WeekWindow } from "@app/core";
import { describe, expect, it } from "vitest";

import { tickHouse } from "@/lib/engine/tick";
import { adminClient, type Actor } from "@/tests/support/clients";
import { expectOk } from "@/tests/support/expect";
import { addJohns, deal, makeHouse, thisWeek, ZONE, type House } from "@/tests/support/factories";

/**
 * Leaving with Johns still to do, and a moving-out date that has passed
 * (docs/specs/moving-on.md; migration 20270121090000): a leaver's Johns not
 * yet due pass to whoever stays, and the clock moves someone out the day
 * after their date.
 *
 * remove_member reads Postgres's own now(), so the Johns here are next
 * week's: not yet due whenever the test runs. The clock is ticked on a
 * pretend one.
 */

const db = adminClient();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Dealt = Awaited<ReturnType<typeof deal>>["assignments"];

/** A house with next week dealt and each John put with who the test says, so nothing rides on the deal's own choice. */
async function dealt(names: string[], johns: { name: string; to: string; points?: number; dueWeekday?: 1 | 2 | 3 | 4 | 5 | 6 | 7; groupId?: string }[], kind: "housemates" | "family" = "housemates") {
  const house = await makeHouse(names, kind);
  const who = (name: string) => house.everyone[names.indexOf(name)];
  return { house, who, ...(await dealTo(house, who, johns)) };
}

async function dealTo(house: House, who: (name: string) => Actor, johns: { name: string; to: string; points?: number; dueWeekday?: 1 | 2 | 3 | 4 | 5 | 6 | 7; groupId?: string }[]) {
  const week = nextWeek(thisWeek(), ZONE, 1);
  await addJohns(house.id, johns.map((j) => ({ name: j.name, points: j.points ?? 2, dueWeekday: j.dueWeekday ?? 5, groupId: j.groupId })), week);
  const { weekId } = await deal(house.id, week, week.startsAt);
  for (const j of johns) expectOk(await db.from("assignments").update({ user_id: who(j.to).userId }).eq("week_id", weekId).eq("name", j.name));
  return { week, weekId };
}

async function johnsOf(weekId: string) {
  const { data } = await db.from("assignments").select("name, user_id, excused, handed_from_user_id, reminder_count").eq("week_id", weekId).order("name");
  return new Map((data as Dealt).map((a) => [a.name, a]));
}

async function movedOutPost(houseId: string) {
  const { data } = await db.from("events").select("user_id, data").eq("house_id", houseId).eq("kind", "moved_out");
  return data!;
}

const isIn = async (house: House, actor: Actor) => {
  const { data } = await db.from("members").select("role").eq("house_id", house.id).eq("user_id", actor.userId).maybeSingle();
  return data?.role ?? null;
};

describe("leaving with Johns still to do", () => {
  it("passes each one not yet due to whoever stays with least this week, and tells the Wall how many", async () => {
    const { house, who, weekId } = await dealt(["Ava", "Ben", "Cal"], [
      { name: "Bath", to: "Ava", points: 3 },
      { name: "Floors", to: "Cal" },
      { name: "Bins", to: "Ben", dueWeekday: 2 },
      { name: "Hob", to: "Ben", dueWeekday: 4 },
    ]);
    const ben = who("Ben");
    expectOk(await ben.db.rpc("remove_member", { p_house: house.id, p_user: ben.userId }));

    const johns = await johnsOf(weekId);
    // Tuesday's bins to Cal (2 points against Ava's 3), then Thursday's hob to Ava (3 against Cal's 4 now).
    expect(johns.get("Bins")).toMatchObject({ user_id: who("Cal").userId, handed_from_user_id: ben.userId, excused: false, reminder_count: 0 });
    expect(johns.get("Hob")).toMatchObject({ user_id: who("Ava").userId, handed_from_user_id: ben.userId, excused: false });
    expect(johns.get("Bath")).toMatchObject({ user_id: who("Ava").userId, handed_from_user_id: null });
    expect(await movedOutPost(house.id)).toEqual([{ user_id: ben.userId, data: { who: "Ben", handed: 2, excused: 0 } }]);
  });

  it("leaves a John that was already due where it was, and one that's done", async () => {
    const { house, who, weekId } = await dealt(["Ava", "Ben"], [
      { name: "Bins", to: "Ben" },
      { name: "Hob", to: "Ben" },
      { name: "Bath", to: "Ben" },
    ]);
    const ben = who("Ben");
    // This week began before now, whenever the test runs.
    const past = thisWeek().startsAt.toISOString();
    expectOk(await db.from("assignments").update({ due_at: past }).eq("week_id", weekId).eq("name", "Bins"));
    // Ticked, and not yet settled.
    expectOk(await db.from("assignments").update({ done_at: past }).eq("week_id", weekId).eq("name", "Hob"));
    expectOk(await ben.db.rpc("remove_member", { p_house: house.id, p_user: ben.userId }));

    const johns = await johnsOf(weekId);
    expect(johns.get("Bins")).toMatchObject({ user_id: ben.userId, handed_from_user_id: null });
    expect(johns.get("Hob")).toMatchObject({ user_id: ben.userId, handed_from_user_id: null });
    expect(johns.get("Bath")).toMatchObject({ user_id: who("Ava").userId, handed_from_user_id: ben.userId });
  });

  it("skips one nobody is home to take, or that nobody else shares", async () => {
    const { house, who, week, weekId } = await dealt(["Ava", "Ben"], [{ name: "Bins", to: "Ben", dueWeekday: 3 }, { name: "Hob", to: "Ben", dueWeekday: 6 }]);
    const [ava, ben] = [who("Ava"), who("Ben")];
    // Ava is away on the Wednesday.
    const wednesday = localDate(new Date(week.startsAt.getTime() + 2.5 * DAY), ZONE);
    expectOk(await db.from("away_periods").insert({ house_id: house.id, user_id: ava.userId, starts_on: wednesday, ends_on: wednesday }));
    expectOk(await ben.db.rpc("remove_member", { p_house: house.id, p_user: ben.userId }));

    const johns = await johnsOf(weekId);
    expect(johns.get("Bins")).toMatchObject({ user_id: ben.userId, excused: true, handed_from_user_id: ben.userId });
    expect(johns.get("Hob")).toMatchObject({ user_id: ava.userId, excused: false });
    expect((await movedOutPost(house.id))[0].data).toEqual({ who: "Ben", handed: 1, excused: 1 });
  });

  it("keeps a group's John in the group, and passes nothing to someone moving out before it's due", async () => {
    const house = await makeHouse(["Ava", "Ben", "Cal", "Dee"]);
    const who = (name: string) => house.everyone[["Ava", "Ben", "Cal", "Dee"].indexOf(name)];
    const { data: groupId, error } = await house.admin.db.rpc("save_group", { p_house: house.id, p_group: null as unknown as string, p_name: "Upstairs", p_members: [who("Ben").userId, who("Cal").userId] });
    expect(error).toBeNull();
    const { week, weekId } = await dealTo(house, who, [
      { name: "Upstairs bath", to: "Ben", groupId: groupId! },
      { name: "Floors", to: "Cal", points: 8 },
      { name: "Bins", to: "Ben", dueWeekday: 6 },
    ]);
    // Ava moves out on the Wednesday, before Saturday's bins.
    expectOk(await db.from("members").update({ moving_out_on: localDate(new Date(week.startsAt.getTime() + 2.5 * DAY), ZONE) }).eq("house_id", house.id).eq("user_id", who("Ava").userId));
    expectOk(await house.admin.db.rpc("remove_member", { p_house: house.id, p_user: who("Ben").userId }));

    const johns = await johnsOf(weekId);
    // Cal has far more this week, but is the only other one upstairs.
    expect(johns.get("Upstairs bath")).toMatchObject({ user_id: who("Cal").userId, handed_from_user_id: who("Ben").userId });
    // Dee, not Ava: Ava has nothing this week but will have gone.
    expect(johns.get("Bins")).toMatchObject({ user_id: who("Dee").userId });
    // An admin removed Ben, who had no date: no move, and no post.
    expect(await movedOutPost(house.id)).toEqual([]);
  });

  it("takes an open ask to swap with them away", async () => {
    const { house, who, week, weekId } = await dealt(["Ava", "Ben"], [{ name: "Bins", to: "Ben" }, { name: "Hob", to: "Ava" }]);
    const [ava, ben] = [who("Ava"), who("Ben")];
    const { data: rows } = await db.from("assignments").select("id, name").eq("week_id", weekId);
    const id = (name: string) => rows!.find((r) => r.name === name)!.id;
    expectOk(await db.from("swap_offers").insert({ house_id: house.id, asker_assignment_id: id("Hob"), asked_assignment_id: id("Bins"), asked_by: ava.userId, asked_user_id: ben.userId, expires_at: week.endsAt.toISOString() }));
    expectOk(await ben.db.rpc("remove_member", { p_house: house.id, p_user: ben.userId }));
    const { data: asks } = await db.from("swap_offers").select("id").eq("house_id", house.id);
    expect(asks).toEqual([]);
  });

  it("puts whoever stays with least that week on call in their place, and a flag goes to them", async () => {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const [ava, ben, cal] = house.everyone;
    const week = nextWeek(thisWeek(), ZONE, 1);
    await addJohns(house.id, [{ name: "Bath", points: 3, dueWeekday: 5 }, { name: "Rubbish", onCall: {} }], week);
    const { weekId } = await deal(house.id, week, week.startsAt);
    expectOk(await db.from("assignments").update({ user_id: ava.userId }).eq("week_id", weekId).eq("name", "Bath"));
    const { data: rubbish } = await db.from("johns").select("id").eq("house_id", house.id).eq("name", "Rubbish").single();
    expectOk(await db.from("on_call_picks").upsert({ week_id: weekId, house_id: house.id, john_id: rubbish!.id, user_id: ben.userId }));

    expectOk(await ben.db.rpc("remove_member", { p_house: house.id, p_user: ben.userId }));
    const { data: picks } = await db.from("on_call_picks").select("user_id").eq("week_id", weekId);
    expect(picks).toEqual([{ user_id: cal.userId }]);
    // Being put on call is not a John passed on: the Wall counts none.
    expect(await movedOutPost(house.id)).toEqual([{ user_id: ben.userId, data: { who: "Ben" } }]);

    const flag = await db.rpc("open_flag", { p_john: rubbish!.id, p_at: new Date(week.startsAt.getTime() + DAY).toISOString() });
    expectOk(flag);
    const { data: flagged } = await db.from("assignments").select("user_id").eq("id", flag.data!).single();
    expect(flagged!.user_id).toBe(cal.userId);
  });

  it("passes them on when an account is deleted too", async () => {
    const { house, who, weekId } = await dealt(["Ava", "Ben"], [{ name: "Bins", to: "Ben" }]);
    expectOk(await db.rpc("finish_account_deletion", { p_user: who("Ben").userId }));
    expect(await isIn(house, who("Ben"))).toBeNull();
    expect((await johnsOf(weekId)).get("Bins")).toMatchObject({ user_id: who("Ava").userId });
  });
});

describe("the clock and a moving-out date", () => {
  /** Ben's date is the Wednesday of the week dealt; the moments around it. */
  async function movingOut(week: WeekWindow, house: House, actor: Actor) {
    const wednesday = new Date(week.startsAt.getTime() + 2.5 * DAY);
    expectOk(await db.from("members").update({ moving_out_on: localDate(wednesday, ZONE) }).eq("house_id", house.id).eq("user_id", actor.userId));
    return { onTheDay: wednesday, dayAfter: new Date(wednesday.getTime() + DAY) };
  }

  it("moves them out the day after, as if they'd left, with their Johns not yet due passed on", async () => {
    const { house, who, week, weekId } = await dealt(["Ava", "Ben", "Cal"], [
      { name: "Bins", to: "Ben", dueWeekday: 2 },
      { name: "Hob", to: "Ben", dueWeekday: 5 },
      { name: "Bath", to: "Cal", points: 5 },
    ]);
    const ben = who("Ben");
    const { onTheDay, dayAfter } = await movingOut(week, house, ben);

    // On the day itself they still live there.
    expect((await tickHouse(db, house.id, onTheDay)).movedOut).toBe(0);
    expect(await isIn(house, ben)).toBe("member");

    expect((await tickHouse(db, house.id, dayAfter)).movedOut).toBe(1);
    expect(await isIn(house, ben)).toBeNull();
    const johns = await johnsOf(weekId);
    // Tuesday's had gone by: it stays theirs. Friday's goes to Ava, who has least.
    expect(johns.get("Bins")).toMatchObject({ user_id: ben.userId, handed_from_user_id: null });
    expect(johns.get("Hob")).toMatchObject({ user_id: who("Ava").userId, handed_from_user_id: ben.userId });
    // A move of their own, so Moving on offers the house, and the Wall says who went.
    const { data: moves } = await db.from("moves").select("from_house_id").eq("user_id", ben.userId);
    expect(moves).toEqual([{ from_house_id: house.id }]);
    expect(await movedOutPost(house.id)).toEqual([{ user_id: ben.userId, data: { who: "Ben", handed: 1, excused: 0 } }]);
    // The join code is as it was: nobody removed them.
    const { data: after } = await db.from("houses").select("join_code").eq("id", house.id).single();
    expect(after!.join_code).toBe(house.code);

    // The tick again moves nobody.
    expect((await tickHouse(db, house.id, dayAfter)).movedOut).toBe(0);
  });

  it("hands the house to whoever has lived there longest when the only admin moves out", async () => {
    const { house, who, week } = await dealt(["Ava", "Ben", "Cal"], [{ name: "Bins", to: "Cal" }]);
    const { dayAfter } = await movingOut(week, house, who("Ava"));
    expect((await tickHouse(db, house.id, dayAfter)).movedOut).toBe(1);
    expect(await isIn(house, who("Ava"))).toBeNull();
    expect(await isIn(house, who("Ben"))).toBe("admin");
    expect(await isIn(house, who("Cal"))).toBe("member");
  });

  it("leaves a family's only parent where they are, and the last one in a house goes like anyone", async () => {
    const family = await dealt(["Pam", "Kit"], [{ name: "Bins", to: "Kit" }], "family");
    const parent = await movingOut(family.week, family.house, family.who("Pam"));
    expect((await tickHouse(db, family.house.id, parent.dayAfter)).movedOut).toBe(0);
    expect(await isIn(family.house, family.who("Pam"))).toBe("admin");

    const alone = await dealt(["Ava"], [{ name: "Bins", to: "Ava" }]);
    const last = await movingOut(alone.week, alone.house, alone.who("Ava"));
    expect((await tickHouse(db, alone.house.id, last.dayAfter)).movedOut).toBe(1);
    expect(await isIn(alone.house, alone.who("Ava"))).toBeNull();
  });
});
