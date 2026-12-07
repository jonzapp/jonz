import { describe, expect, it } from "vitest";

import { adminClient } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { actorFor, addJohns, deal, makeHouse, reread, someoneElse, thisWeek, weeksAgo } from "@/tests/support/factories";
import { fromNow, rightNow } from "@/tests/support/clock";

/**
 * Claims, part 4 (docs/specs/claims.md): saying you did a John nobody was
 * dealt in a week. It counts as its next turn: a housemate's turn still
 * open or missed becomes your claim; one already done can't count; with
 * none dealt since, it's this week's, done early, and the next deal that
 * would hand it out doesn't.
 */

const HOUR = 3_600_000;
const db = adminClient();
const nextWeek = () => thisWeek(fromNow(7 * 24 * HOUR));

/**
 * A house whose list had Bins dealt two weeks ago and Oven not (it was on
 * the list, nobody was dealt it): the week a claim is said about.
 */
async function undealtOven(names?: string[]) {
  const house = await makeHouse(names);
  const then = weeksAgo(2);
  await addJohns(house.id, [{ name: "Bins", points: 2 }], then);
  const { weekId } = await deal(house.id, then, then.startsAt);
  const [oven] = await addJohns(house.id, [{ name: "Oven", points: 4 }], then);
  // Both on the list since then.
  expectOk(await db.from("johns").update({ created_at: then.startsAt.toISOString() }).eq("house_id", house.id));
  return { house, weekId, oven };
}

/** This week dealt, and Oven's place in it. */
async function ovenThisWeek(houseId: string, ovenId: string) {
  const { assignments, weekId } = await deal(houseId, thisWeek(), rightNow());
  return { weekId, turn: assignments.find((a) => a.john_id === ovenId)! };
}

describe("claim_next_turn on a housemate's next turn", () => {
  it("claims it while it's open, even once its cover has opened: yours, and its holder isn't blamed", async () => {
    const { house, weekId, oven } = await undealtOven();
    const { turn } = await ovenThisWeek(house.id, oven.id);
    // Overdue past its cover's opening: a plain claim would be refused (cover_open).
    expectOk(await db.from("assignments").update({ due_at: fromNow(-5 * HOUR).toISOString() }).eq("id", turn.id));
    const me = someoneElse(house, turn.user_id);
    const { data, error } = await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId });
    expect(error).toBeNull();
    expect(data).toBe(turn.id);
    const row = await reread("assignments", turn.id);
    expect([row.covered_by, row.claimed, row.done_at === null, row.done_early]).toEqual([me.userId, true, false, false]);
    const { data: posts } = await db.from("events").select("kind, user_id, data").eq("assignment_id", turn.id);
    expect(posts).toEqual([
      { kind: "covered", user_id: me.userId, data: { name: "Oven", points: 4, photo: false, for: turn.user_id, claimed: true, early: true } },
    ]);
    // Taken back as any claim is.
    expectOk(await me.db.rpc("undo_cover", { p_assignment: turn.id }));
    expect((await reread("assignments", turn.id)).covered_by).toBeNull();
  });

  it("claims a missed one while its month is open: its forfeit and its missed post go", async () => {
    const { house, weekId, oven } = await undealtOven();
    const last = weeksAgo(1);
    const { assignments } = await deal(house.id, last, last.startsAt);
    const turn = assignments.find((a) => a.john_id === oven.id)!;
    await ovenThisWeek(house.id, oven.id);
    const month = turn.due_at.slice(0, 7);
    expectOk(await db.from("assignments").update({ outcome: "missed", settled_at: rightNow().toISOString() }).eq("id", turn.id));
    expectOk(await db.from("ledger_entries").insert({ house_id: house.id, user_id: turn.user_id, kind: "forfeit", amount_minor: -300, month, assignment_id: turn.id }));
    expectOk(await db.from("events").insert({ house_id: house.id, kind: "missed", user_id: turn.user_id, assignment_id: turn.id, data: { name: "Oven" } }));

    const me = someoneElse(house, turn.user_id);
    expectOk(await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }));
    const row = await reread("assignments", turn.id);
    expect([row.outcome, row.settled_at, row.covered_by, row.claimed]).toEqual([null, null, me.userId, true]);
    expect((await db.from("ledger_entries").select("id").eq("assignment_id", turn.id)).data).toEqual([]);
    const { data: posts } = await db.from("events").select("kind").eq("assignment_id", turn.id);
    expect(posts!.map((p) => p.kind)).toEqual(["covered"]);
  });

  it("leaves a missed one alone once its month's money is shared out", async () => {
    const { house, weekId, oven } = await undealtOven();
    const last = weeksAgo(1);
    const { assignments } = await deal(house.id, last, last.startsAt);
    const turn = assignments.find((a) => a.john_id === oven.id)!;
    await ovenThisWeek(house.id, oven.id);
    const month = turn.due_at.slice(0, 7);
    expectOk(await db.from("assignments").update({ outcome: "missed", settled_at: rightNow().toISOString() }).eq("id", turn.id));
    expectOk(await db.from("ledger_entries").insert({ house_id: house.id, user_id: turn.user_id, kind: "forfeit", amount_minor: -300, month, assignment_id: turn.id }));
    expectOk(await db.from("month_closes").insert({ house_id: house.id, month }));
    expectRule(await someoneElse(house, turn.user_id).db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }), "month_shared");
  });

  it("can't count once its next turn is done: the house only needed it once", async () => {
    const { house, weekId, oven } = await undealtOven();
    const { turn } = await ovenThisWeek(house.id, oven.id);
    expectOk(await actorFor(house, turn.user_id).db.rpc("mark_done", { p_assignment: turn.id }));
    expectRule(await someoneElse(house, turn.user_id).db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }), "not_needed");
  });

  it("is ticked on its own sheet when the next turn is yours", async () => {
    const { house, weekId, oven } = await undealtOven();
    const { turn } = await ovenThisWeek(house.id, oven.id);
    expectRule(await actorFor(house, turn.user_id).db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }), "tick_it_yourself");
  });
});

describe("claim_next_turn with no turn dealt since: done early", () => {
  async function early() {
    const { house, weekId, oven } = await undealtOven();
    // This week is dealt without Oven: it's off the list till after the deal.
    expectOk(await db.from("johns").update({ archived_at: rightNow().toISOString() }).eq("id", oven.id));
    const now = await deal(house.id, thisWeek(), rightNow());
    expectOk(await db.from("johns").update({ archived_at: null }).eq("id", oven.id));
    return { house, weekId, oven, thisWeekId: now.weekId };
  }

  async function shares(weekId: string) {
    const { data } = await db.from("week_shares").select("user_id, share").eq("week_id", weekId);
    return new Map((data ?? []).map((r) => [r.user_id, Number(r.share)]));
  }

  it("is this week's John, yours and done, with its share owed by everyone who shares it", async () => {
    const { house, weekId, oven, thisWeekId } = await early();
    const before = await shares(thisWeekId);
    const me = house.everyone[1];
    const { data: id, error } = await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId });
    expect(error).toBeNull();
    const row = await reread("assignments", id!);
    expect([row.week_id, row.user_id, row.john_id, row.done_early, row.done_at === null, row.spent_on]).toEqual([
      thisWeekId, me.userId, oven.id, true, false, null,
    ]);
    const after = await shares(thisWeekId);
    for (const p of house.everyone) expect((after.get(p.userId) ?? 0) - (before.get(p.userId) ?? 0)).toBeCloseTo(4 / 3, 2);
    const { data: posts } = await db.from("events").select("kind, user_id, data").eq("assignment_id", id!);
    expect(posts).toEqual([
      { kind: "done", user_id: me.userId, data: { name: "Oven", points: 4, photo: false, early: true, with: [], absent: [], total: 4 } },
    ]);
  });

  it("isn't handed out by the next deal, which counts it; then it can't be taken back", async () => {
    const { house, weekId, oven } = await early();
    const me = house.everyone[1];
    const { data: id } = await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId });
    const next = nextWeek();
    const { assignments } = await deal(house.id, next, next.startsAt);
    expect(assignments.some((a) => a.john_id === oven.id)).toBe(false);
    expect((await reread("assignments", id!)).spent_on).toBe(next.startsOn);
    expectRule(await me.db.rpc("undo_done", { p_assignment: id! }), "cannot_undo");
  });

  it("can be taken back before then: the John goes, with its shares", async () => {
    const { house, weekId, oven, thisWeekId } = await early();
    const before = await shares(thisWeekId);
    const me = house.everyone[1];
    const { data: id } = await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId });
    expectOk(await me.db.rpc("undo_done", { p_assignment: id! }));
    expect((await db.from("assignments").select("id").eq("id", id!)).data).toEqual([]);
    const after = await shares(thisWeekId);
    for (const p of house.everyone) expect(after.get(p.userId) ?? 0).toBeCloseTo(before.get(p.userId) ?? 0, 2);
    // And the next deal hands Oven out as usual.
    const next = nextWeek();
    const { assignments } = await deal(house.id, next, next.startsAt);
    expect(assignments.some((a) => a.john_id === oven.id)).toBe(true);
  });

  it("with help splits the points between who did it", async () => {
    const { house, weekId, oven } = await early();
    const [ava, ben] = house.everyone;
    const { data: id } = await ava.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId, p_crew: [ava.userId, ben.userId] });
    const { data } = await db.from("crew_members").select("user_id, is_helper, points").eq("assignment_id", id!).order("user_id");
    const expected = [
      { user_id: ava.userId, is_helper: false, points: 2 },
      { user_id: ben.userId, is_helper: true, points: 2 },
    ].sort((x, y) => x.user_id.localeCompare(y.user_id));
    expect(data!.map((c) => ({ ...c, points: Number(c.points) }))).toEqual(expected);
  });

  it("counts against the cap", async () => {
    const { house, weekId, oven } = await early();
    const me = house.everyone[1];
    await db.from("members").update({ start_balance: 30 }).eq("house_id", house.id).eq("user_id", me.userId);
    expectRule(await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }), "claim_cap");
  });
});

describe("who can say so", () => {
  it("not about a week the John was dealt in, a John done together or on call, a skipped week, or a week before you lived here", async () => {
    const { house, weekId, oven } = await undealtOven();
    const bins = (await db.from("johns").select("id").eq("house_id", house.id).eq("name", "Bins").single()).data!;
    const me = house.everyone[1];
    expectRule(await me.db.rpc("claim_next_turn", { p_john: bins.id, p_week: weekId }), "already_dealt");
    expectOk(await db.from("johns").update({ crew_count: 2 }).eq("id", oven.id));
    expectRule(await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }), "cannot_claim");
    expectOk(await db.from("johns").update({ crew_count: 1 }).eq("id", oven.id));
    // A skipped week counts for nothing.
    expectOk(await db.from("weeks").update({ skipped_at: rightNow().toISOString() }).eq("id", weekId));
    expectRule(await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }), "already_skipped");
    expectOk(await db.from("weeks").update({ skipped_at: null }).eq("id", weekId));
    expectOk(await db.from("members").update({ joined_at: rightNow().toISOString() }).eq("house_id", house.id).eq("user_id", me.userId));
    expectDenied(await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }));
    const { house: other } = await undealtOven();
    expectDenied(await other.admin.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId }));
  });

  it("takes a photo from the John's own folder", async () => {
    const { house, weekId, oven } = await undealtOven();
    expectOk(await db.from("johns").update({ needs_photo: true }).eq("id", oven.id));
    await ovenThisWeek(house.id, oven.id);
    const me = house.everyone[1];
    expectRule(await me.db.rpc("claim_next_turn", { p_john: oven.id, p_week: weekId, p_photo_path: `${house.id}/elsewhere/x.jpg` }), "photo_path");
    const { data: may } = await me.db.rpc("can_upload_proof", { object_name: `${house.id}/${oven.id}/x.jpg` });
    expect(may).toBe(true);
  });
});

describe("can_upload_proof", () => {
  it("lets anyone in the house put a photo with a housemate's open John, before its cover opens too", async () => {
    const house = await makeHouse();
    await addJohns(house.id, [{ name: "Bins", points: 2 }], thisWeek());
    const { assignments } = await deal(house.id, thisWeek(), rightNow());
    const a = assignments[0];
    expectOk(await db.from("assignments").update({ due_at: fromNow(5 * HOUR).toISOString() }).eq("id", a.id));
    const { data } = await someoneElse(house, a.user_id).db.rpc("can_upload_proof", { object_name: `${house.id}/${a.id}/x.jpg` });
    expect(data).toBe(true);
    const { house: other } = await undealtOven();
    expect((await other.admin.db.rpc("can_upload_proof", { object_name: `${house.id}/${a.id}/x.jpg` })).data).toBe(false);
  });
});
