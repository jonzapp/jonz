import { localDate, monthOf, nextWeek } from "@app/core";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { onCallUsualPoints } from "@/lib/engine/deal-week";
import { tickHouse } from "@/lib/engine/tick";
import { adminClient, signedInUser } from "@/tests/support/clients";
import { rightNow } from "@/tests/support/clock";
import { expectOk, expectRule } from "@/tests/support/expect";
import { actorFor, addJohns, deal, makeHouse, reread, someoneElse, thisWeek, weeksAgo, ZONE, type House } from "@/tests/support/factories";
import { stakeRowsOf } from "@/tests/support/ledger";

/**
 * Five small rules put right (the game logic review of 29 November 2026;
 * migration 20270123090000): who shares a month's forfeits (9), what a swap
 * token may trade (10), what on call is weighed by (12), a flag's full time
 * (13), and immunity on a flag (14).
 *
 * The housemate functions read Postgres's own now(), so their Johns are
 * next week's (not yet due whenever the test runs) or this week's flags,
 * and the clock is ticked on a pretend time.
 */

const db = adminClient();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const sql = postgres(process.env.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54342/postgres", { max: 1, onnotice: () => {} });
afterAll(() => sql.end());

/** A month's money rows, as the ledger works them out from what happened. */
const ledgerOf = async (house: House, month: string) => (await stakeRowsOf(house)).filter((r) => r.month === month);

describe("a month's forfeits (finding 9)", () => {
  it("go to the people who lived there on its last day, never to someone who moved in since", async () => {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const [ava, ben, cal] = house.everyone;
    // A fixed week, the last of September 2026: its one miss is all the month holds.
    const week = weeksAgo(6, new Date("2026-11-08T12:00:00Z"));
    await addJohns(house.id, [{ name: "Bins", points: 2 }], week);
    const { assignments } = await deal(house.id, week, week.startsAt);
    expectOk(await db.from("assignments").update({ user_id: ava.userId }).eq("id", assignments[0].id));
    const month = monthOf(new Date(assignments[0].due_at), ZONE);

    // Dee moves in after September has ended, before the clock has closed it.
    const dee = await signedInUser("Dee");
    expectOk(await dee.db.rpc("join_house", { p_code: house.code }));
    const { data: joined } = await db.from("members").select("joined_at").eq("house_id", house.id).eq("user_id", dee.userId).single();
    expect(Date.parse(joined!.joined_at)).toBeGreaterThan(week.endsAt.getTime() + 10 * DAY);

    const later = new Date(week.endsAt.getTime() + 40 * DAY);
    await tickHouse(db, house.id, later);
    const rows = await ledgerOf(house, month);
    expect(rows.reduce((s, r) => s + r.amount_minor, 0)).toBe(0);
    // Ava's miss is shared between Ben and Cal, who were there. Dee gets nothing of it.
    const shares = rows.filter((r) => r.kind === "share");
    expect(shares.map((r) => r.user_id).sort()).toEqual([ben.userId, cal.userId].sort());
    expect(rows.filter((r) => r.user_id === dee.userId)).toEqual([]);
  });
});

describe("a swap token (finding 10)", () => {
  /** Ava with a token, her Bins due Wednesday and Ben's Hob due Friday, next week. */
  async function swapHouse() {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const [ava, ben, cal] = house.everyone;
    const week = nextWeek(thisWeek(), ZONE, 1);
    const [bins, hob] = await addJohns(house.id, [{ name: "Bins", dueWeekday: 3 }, { name: "Hob", dueWeekday: 5 }], week);
    const { weekId } = await deal(house.id, week, week.startsAt);
    expectOk(await db.from("assignments").update({ user_id: ava.userId }).eq("week_id", weekId).eq("name", "Bins"));
    expectOk(await db.from("assignments").update({ user_id: ben.userId }).eq("week_id", weekId).eq("name", "Hob"));
    expectOk(await db.from("members").update({ swap_token_count: 1 }).eq("house_id", house.id).eq("user_id", ava.userId));
    const { data: rows } = await db.from("assignments").select("id, name, due_at").eq("week_id", weekId);
    const row = (name: string) => rows!.find((r) => r.name === name)!;
    const swap = () => ava.db.rpc("use_swap", { p_mine: row("Bins").id, p_theirs: row("Hob").id });
    const dayOf = (name: string) => localDate(new Date(row(name).due_at), ZONE);
    const tokens = async () => (await db.from("members").select("swap_token_count").eq("house_id", house.id).eq("user_id", ava.userId).single()).data!.swap_token_count;
    return { house, ava, ben, cal, bins, hob, row, swap, dayOf, tokens };
  }

  it("can't put a John on someone away the day it is due, either way round", async () => {
    const { house, ava, ben, row, swap, dayOf, tokens } = await swapHouse();
    // Ben is away on the Wednesday Ava's Bins is due.
    const away = await db.from("away_periods").insert({ house_id: house.id, user_id: ben.userId, starts_on: dayOf("Bins"), ends_on: dayOf("Bins") }).select("id").single();
    expectOk(away);
    expectRule(await swap(), "swap_away");
    expect(await tokens()).toBe(1);
    expect((await reread("assignments", row("Bins").id)).user_id).toBe(ava.userId);

    // Or Ava herself is away on the Friday Ben's Hob is due.
    expectOk(await db.from("away_periods").update({ user_id: ava.userId, starts_on: dayOf("Hob"), ends_on: dayOf("Hob") }).eq("id", away.data!.id));
    expectRule(await swap(), "swap_away");

    // Away another day of that week is no bar.
    const thursday = localDate(new Date(Date.parse(row("Bins").due_at) + DAY), ZONE);
    expectOk(await db.from("away_periods").update({ starts_on: thursday, ends_on: thursday }).eq("id", away.data!.id));
    expectOk(await swap());
    expect(await tokens()).toBe(0);
    expect((await reread("assignments", row("Bins").id)).user_id).toBe(ben.userId);
    expect((await reread("assignments", row("Hob").id)).user_id).toBe(ava.userId);
  });

  it("can't move a group's John to someone outside the group", async () => {
    const { house, ava, ben, cal, bins, hob, swap, tokens } = await swapHouse();
    const group = await house.admin.db.rpc("save_group", { p_house: house.id, p_group: null as unknown as string, p_name: "Upstairs", p_members: [ava.userId, cal.userId] });
    expectOk(group);
    // Ava's Bins is Upstairs's, and Ben isn't upstairs.
    expectOk(await db.from("johns").update({ group_id: group.data! }).eq("id", bins.id));
    expectRule(await swap(), "swap_group");
    // Nor can Ben's John come to Ava when it belongs to a group she isn't in.
    expectOk(await db.from("johns").update({ group_id: null }).eq("id", bins.id));
    const downstairs = await house.admin.db.rpc("save_group", { p_house: house.id, p_group: null as unknown as string, p_name: "Downstairs", p_members: [ben.userId] });
    expectOk(downstairs);
    expectOk(await db.from("johns").update({ group_id: downstairs.data! }).eq("id", hob.id));
    expectRule(await swap(), "swap_group");
    expect(await tokens()).toBe(1);

    // Both in the group that shares it: the swap goes through.
    expectOk(await db.from("group_members").insert({ group_id: downstairs.data!, house_id: house.id, user_id: ava.userId }));
    expectOk(await swap());
    expect(await tokens()).toBe(0);
  });
});

describe("what on call is weighed by (finding 12)", () => {
  it("leaves out flags that were let off, over its last four weeks", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    const [bins] = await addJohns(house.id, [{ name: "Bins", points: 2, onCall: { respondHours: 12, perWeek: 3 } }], weeksAgo(5));
    // Four weeks on call with a flag in each. Two were let off, as an admin's reset or a spent immunity leaves them.
    for (const n of [4, 3, 2, 1]) {
      const week = weeksAgo(n);
      await deal(house.id, week, week.startsAt);
      const flag = await db.rpc("open_flag", { p_john: bins.id, p_at: new Date(week.startsAt.getTime() + DAY).toISOString() });
      expectOk(flag);
      const settled = new Date(week.startsAt.getTime() + 3 * DAY).toISOString();
      expectOk(await db.from("assignments").update(n > 2 ? { excused: true, outcome: "excused", settled_at: settled } : { outcome: "missed", settled_at: settled }).eq("id", flag.data!));
    }
    const { data: onCallRows } = await db.from("on_call_picks").select("john_id, user_id, week_id, weeks!inner(starts_on)").eq("john_id", bins.id).order("weeks(starts_on)", { ascending: false });
    expect(onCallRows).toHaveLength(4);
    const list = [{ id: bins.id, kind: "on_call", points: 2 }] as unknown as Parameters<typeof onCallUsualPoints>[1];
    const usual = await onCallUsualPoints(db, list, onCallRows as unknown as Parameters<typeof onCallUsualPoints>[2]);
    // Two flags that counted in four weeks, at 2 points: 1 point a week. All four would have made it 2.
    expect(usual.get(bins.id)).toBe(1);
  });
});

describe("a flag's time (finding 13)", () => {
  it("is the same late in the week as early: twice its window, past the week's end", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    const week = nextWeek(thisWeek(), ZONE, 1);
    const [bins] = await addJohns(house.id, [{ name: "Bins", points: 1, onCall: { respondHours: 12, perWeek: 3 } }], week);
    await deal(house.id, week, week.startsAt);
    // Raised 15 hours before the week ends: due 3 hours before it, and missed 9 hours into the next.
    const raised = new Date(week.endsAt.getTime() - 15 * HOUR);
    const flag = await db.rpc("open_flag", { p_john: bins.id, p_at: raised.toISOString() });
    expectOk(flag);
    const [row] = await sql<{ closes: Date }[]>`
      select public.closes_at(a, w.ends_at) as closes
      from public.assignments a join public.weeks w on w.id = a.week_id where a.id = ${flag.data!}::uuid`;
    expect(row.closes.getTime()).toBe(raised.getTime() + 24 * HOUR);

    // The clock agrees: still open an hour past the week's end, missed at its full time.
    await tickHouse(db, house.id, new Date(week.endsAt.getTime() + HOUR));
    expect((await reread("assignments", flag.data!)).outcome).toBeNull();
    await tickHouse(db, house.id, new Date(raised.getTime() + 24 * HOUR));
    expect((await reread("assignments", flag.data!)).outcome).toBe("missed");
  });
});

describe("immunity on a flag (finding 14)", () => {
  /** A house with Bins on call this week, flagged, and its holder holding one immunity. */
  async function flagged(names: string[]) {
    const house = await makeHouse(names);
    const [bins] = await addJohns(house.id, [{ name: "Bins", points: 1, onCall: { respondHours: 12, perWeek: 3 } }, { name: "Bathroom", points: 4 }], thisWeek());
    const { weekId } = await deal(house.id, thisWeek(), rightNow());
    const { data: onCall } = await db.from("on_call_picks").select("user_id").eq("week_id", weekId).eq("john_id", bins.id);
    const holder = actorFor(house, onCall![0].user_id);
    const { data: flagId } = await someoneElse(house, holder.userId).db.rpc("raise_flag", { p_john: bins.id });
    expectOk(await db.from("members").update({ immunity_token_count: 1 }).eq("house_id", house.id).eq("user_id", holder.userId));
    return { house, holder, weekId, flagId: flagId! };
  }

  it("passes the flag to someone else at home, with its full time from then, and the Wall says who", async () => {
    const { house, holder, weekId, flagId } = await flagged(["Ava", "Ben", "Cal"]);
    const before = await reread("assignments", flagId);
    // Whoever else has least this week takes it; a tie goes by id, as a flag finds its holder.
    const { data: week } = await db.from("assignments").select("user_id, points").eq("week_id", weekId);
    const points = (id: string) => week!.filter((a) => a.user_id === id).reduce((s, a) => s + a.points, 0);
    const [next] = house.everyone.filter((a) => a.userId !== holder.userId).sort((a, b) => points(a.userId) - points(b.userId) || (a.userId < b.userId ? -1 : 1));

    expectOk(await holder.db.rpc("use_immunity", { p_assignment: flagId }));
    const after = await reread("assignments", flagId);
    expect(after).toMatchObject({ user_id: next.userId, handed_from_user_id: holder.userId, outcome: null, excused: false, done_at: null, reminder_count: 0 });
    expect(Date.parse(after.flagged_at as string)).toBeGreaterThanOrEqual(Date.parse(before.flagged_at as string));
    expect(Date.parse(after.due_at as string) - Date.parse(after.flagged_at as string)).toBe(12 * HOUR);
    const { data: m } = await db.from("members").select("immunity_token_count").eq("house_id", house.id).eq("user_id", holder.userId).single();
    expect(m!.immunity_token_count).toBe(0);
    const { data: posts } = await db.from("events").select("user_id, data").eq("assignment_id", flagId).eq("kind", "immunity_used");
    expect(posts).toEqual([{ user_id: holder.userId, data: { name: "Bins", to: next.userId } }]);

    // It is theirs to do now, and nobody else's to skip.
    expectOk(await next.db.rpc("mark_done", { p_assignment: flagId }));
    expect((await reread("assignments", flagId)).done_at).not.toBeNull();
  });

  it("is skipped as before when nobody else is home to take it", async () => {
    const { house, holder, flagId } = await flagged(["Ava", "Ben"]);
    const other = someoneElse(house, holder.userId);
    const today = rightNow().getTime();
    expectOk(await db.from("away_periods").insert({ house_id: house.id, user_id: other.userId, starts_on: localDate(new Date(today - DAY), ZONE), ends_on: localDate(new Date(today + DAY), ZONE) }));
    expectOk(await holder.db.rpc("use_immunity", { p_assignment: flagId }));
    expect(await reread("assignments", flagId)).toMatchObject({ user_id: holder.userId, excused: true, outcome: "excused" });
    const { data: posts } = await db.from("events").select("data").eq("assignment_id", flagId).eq("kind", "immunity_used");
    expect(posts).toEqual([{ data: { name: "Bins" } }]);
  });

  it("still skips a John due on a day, as it always has", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    const week = nextWeek(thisWeek(), ZONE, 1);
    await addJohns(house.id, [{ name: "Hob" }], week);
    const { assignments } = await deal(house.id, week, week.startsAt);
    const me = actorFor(house, assignments[0].user_id);
    expectOk(await db.from("members").update({ immunity_token_count: 1 }).eq("house_id", house.id).eq("user_id", me.userId));
    expectOk(await me.db.rpc("use_immunity", { p_assignment: assignments[0].id }));
    expect(await reread("assignments", assignments[0].id)).toMatchObject({ user_id: me.userId, excused: true, outcome: "excused" });
  });
});
