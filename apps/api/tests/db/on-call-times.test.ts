import { describe, expect, it } from "vitest";

import { adminClient } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { actorFor, addJohns, deal, makeHouse, thisWeek, weeksAgo } from "@/tests/support/factories";
import { rightNow } from "@/tests/support/clock";

/**
 * Times an on-call John was done that nobody marked (Glyn, 8 Dec 2026: "add
 * those as a quantity", "multiple can happen in a week"): whoever was on call,
 * or an admin for them, adds them, and each counts as Mark done does, a flag
 * done at once and on time, in that week.
 */

const db = adminClient();

/** A house with Bins on call (1 point) and Bathroom on a day, `week` dealt. */
async function onCallHouse(week = thisWeek()) {
  const house = await makeHouse(["Ava", "Ben", "Cal"]);
  const [bins, bathroom] = await addJohns(
    house.id,
    [{ name: "Bins", points: 1, onCall: { respondHours: 12, perWeek: 3 } }, { name: "Bathroom", points: 4 }],
    week,
  );
  const dealt = await deal(house.id, week, week.endsAt < rightNow() ? week.startsAt : rightNow());
  const { data: onCall } = await db.from("on_call_picks").select("user_id").eq("week_id", dealt.weekId).eq("john_id", bins.id);
  const holderId = onCall![0].user_id;
  return { house, bins, bathroom, holder: actorFor(house, holderId), ...dealt };
}

async function sharesOf(weekId: string) {
  const { data } = await db.from("week_shares").select("user_id, share").eq("week_id", weekId);
  return new Map(data!.map((r) => [r.user_id, Number(r.share)]));
}

async function flagsOf(weekId: string) {
  const { data } = await db.from("assignments").select("*").eq("week_id", weekId).not("flagged_at", "is", null).order("id");
  return data!;
}

describe("add_on_call_times", () => {
  it("adds each time as a flag done on time by whoever is on call, with its share and its posts", async () => {
    const { house, bins, holder, weekId } = await onCallHouse();
    const before = await sharesOf(weekId);

    const { data: ids, error } = await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 2 });
    expectOk({ error });
    expect(ids).toHaveLength(2);

    const flags = await flagsOf(weekId);
    expect(flags).toHaveLength(2);
    for (const f of flags) {
      expect(f).toMatchObject({ user_id: holder.userId, flagged_by: holder.userId, name: "Bins", points: 1, needs_photo: false });
      expect(f.done_at).toBe(f.flagged_at);
      expect(Date.parse(f.done_at!)).toBeLessThanOrEqual(Date.parse(f.due_at));
    }
    const after = await sharesOf(weekId);
    for (const m of house.everyone) expect(after.get(m.userId)! - before.get(m.userId)!).toBeCloseTo(2 / 3, 1);

    const { data: posts } = await db.from("events").select("kind, user_id, data").in("assignment_id", ids!);
    expect(posts!.map((p) => p.kind).sort()).toEqual(["done", "done", "flagged", "flagged"]);
    expect(posts!.every((p) => p.user_id === holder.userId && (p.data as { added?: boolean }).added)).toBe(true);
  });

  it("puts a time in an earlier week at that week's last second", async () => {
    const week = weeksAgo(2);
    const { bins, holder, weekId } = await onCallHouse(week);
    const { data: ids } = await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 1 });
    const { data: flag } = await db.from("assignments").select("done_at, week_id").eq("id", ids![0]).single();
    expect(flag!.week_id).toBe(weekId);
    expect(Date.parse(flag!.done_at!)).toBe(week.endsAt.getTime() - 1000);
  });

  it("lets an admin add them for whoever was on call, and nobody else", async () => {
    const { house, bins, weekId } = await onCallHouse();
    // Ben on call, Cal neither on call nor an admin.
    const [ben, cal] = house.members;
    await db.from("on_call_picks").update({ user_id: ben.userId }).eq("week_id", weekId).eq("john_id", bins.id);
    expectDenied(await cal.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 1 }));
    expectOk(await house.admin.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 1 }));
    expect((await flagsOf(weekId)).map((f) => f.user_id)).toEqual([ben.userId]);
  });

  it("refuses a count out of range, a John that isn't on call, and someone outside the house", async () => {
    const { bins, bathroom, holder, weekId } = await onCallHouse();
    expectRule(await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 0 }), "bad_count");
    expectRule(await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 15 }), "bad_count");
    expectRule(await holder.db.rpc("add_on_call_times", { p_john: bathroom.id, p_week: weekId, p_count: 1 }), "not_on_call");
    const stranger = (await makeHouse(["Dee"])).admin;
    expectDenied(await stranger.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 1 }));
    expect(await flagsOf(weekId)).toEqual([]);
  });

  it("undoes one time from its tick, taking the flag and its share with it", async () => {
    const { bins, holder, weekId } = await onCallHouse();
    const before = await sharesOf(weekId);
    const { data: ids } = await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 2 });
    const { data: tick } = await db.from("house_actions").select("id").eq("assignment_id", ids![0]).eq("kind", "tick").single();

    expectOk(await holder.db.rpc("undo_action", { p_action: tick!.id }));

    expect((await flagsOf(weekId)).map((f) => f.id)).toEqual([ids![1]]);
    const after = await sharesOf(weekId);
    for (const [userId, share] of before) expect(after.get(userId)! - share).toBeCloseTo(1 / 3, 1);
  });
});

describe("house_record", () => {
  it("says who was on call for each John each week, and which Johns were flags", async () => {
    const { house, bins, holder, weekId } = await onCallHouse();
    const { data: ids } = await holder.db.rpc("add_on_call_times", { p_john: bins.id, p_week: weekId, p_count: 1 });
    const { data } = await house.admin.db.rpc("house_record" as never, { p_house: house.id } as never);
    const record = data as unknown as { on_call: unknown[]; assignments: { id: string; flagged_at: string | null }[] };
    expect(record.on_call).toEqual([{ week_id: weekId, john_id: bins.id, user_id: holder.userId, name: "Bins" }]);
    expect(record.assignments.find((a) => a.id === ids![0])!.flagged_at).not.toBeNull();
    expect(record.assignments.filter((a) => a.id !== ids![0]).every((a) => a.flagged_at === null)).toBe(true);
  });
});
