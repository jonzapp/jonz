import { describe, expect, it } from "vitest";

import { tickHouse } from "@/lib/engine/tick";
import { adminClient } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { actorFor, addJohns, deal, makeHouse, reread, someoneElse, thisWeek, weeksAgo } from "@/tests/support/factories";
import { fromNow, rightNow } from "@/tests/support/clock";

/**
 * Claims (docs/specs/claims.md): saying you did a housemate's John, alone or
 * with help, before it can be covered. The points are yours, its holder
 * isn't blamed, and the cap stops anyone running far ahead.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const db = adminClient();

/** A John dealt this week, due `dueInHours` from now (negative: overdue). */
async function dealtJohn(dueInHours: number, john: { name: string; points?: number; needsPhoto?: boolean; crew?: number } = { name: "Bins", points: 4 }) {
  const house = await makeHouse();
  await addJohns(house.id, [john], thisWeek());
  const { assignments, weekId } = await deal(house.id, thisWeek(), rightNow());
  const a = assignments[0];
  await db.from("assignments").update({ due_at: fromNow(dueInHours * HOUR).toISOString() }).eq("id", a.id);
  const holder = actorFor(house, a.user_id);
  const claimer = someoneElse(house, a.user_id);
  const third = house.everyone.find((x) => x.userId !== a.user_id && x.userId !== claimer.userId)!;
  return { house, a, weekId, holder, claimer, third };
}

async function crewOf(assignmentId: string) {
  const { data } = await db.from("crew_members").select("user_id, is_helper, points").eq("assignment_id", assignmentId).order("user_id");
  return (data ?? []).map((c) => ({ ...c, points: Number(c.points) }));
}

describe("claim_john", () => {
  it("says you did a housemate's John: it's ticked in your name and the Wall says so", async () => {
    const { house, a, claimer } = await dealtJohn(5);
    const { data, error } = await claimer.db.rpc("claim_john", { p_assignment: a.id });
    expect(error).toBeNull();
    expect(data).toBe(1);
    const row = await reread("assignments", a.id);
    expect([row.covered_by, row.claimed, row.done_at === null]).toEqual([claimer.userId, true, false]);
    const { data: posts } = await house.admin.db.from("events").select("kind, user_id, data").eq("assignment_id", a.id);
    expect(posts).toEqual([
      { kind: "covered", user_id: claimer.userId, data: { name: "Bins", points: 4, photo: false, for: a.user_id, claimed: true } },
    ]);
  });

  it("is for someone who shares it: not its holder, another house, or someone outside its group", async () => {
    const { house, a, holder, claimer, third } = await dealtJohn(5);
    expectRule(await holder.db.rpc("claim_john", { p_assignment: a.id }), "tick_it_yourself");
    const { house: other } = await dealtJohn(5);
    expectDenied(await other.admin.db.rpc("claim_john", { p_assignment: a.id }));

    const { data: group } = await db.from("groups").insert({ house_id: house.id, name: "Upstairs" }).select("id").single();
    for (const id of [a.user_id, claimer.userId]) {
      expectOk(await db.from("group_members").insert({ group_id: group!.id, house_id: house.id, user_id: id }));
    }
    await db.from("johns").update({ group_id: group!.id }).eq("id", a.john_id!);
    expectDenied(await third.db.rpc("claim_john", { p_assignment: a.id }));
    expectOk(await claimer.db.rpc("claim_john", { p_assignment: a.id }));
  });

  it("isn't for a John done together", async () => {
    const { a, claimer } = await dealtJohn(5, { name: "Garden", points: 4, crew: 2 });
    expectRule(await claimer.db.rpc("claim_john", { p_assignment: a.id }), "cannot_claim");
  });

  it("isn't for an on-call flag", async () => {
    const house = await makeHouse();
    const [bins] = await addJohns(house.id, [{ name: "Bins", points: 1, onCall: { respondHours: 12 } }, { name: "Bath", points: 4 }], thisWeek());
    const { weekId } = await deal(house.id, thisWeek(), rightNow());
    const { data: pick } = await db.from("on_call_picks").select("user_id").eq("week_id", weekId).eq("john_id", bins.id).single();
    const flagger = someoneElse(house, pick!.user_id);
    const { data: flagId } = await flagger.db.rpc("raise_flag", { p_john: bins.id });
    expectRule(await flagger.db.rpc("claim_john", { p_assignment: flagId! }), "cannot_claim");
  });

  it("ends where a cover begins", async () => {
    const early = await dealtJohn(-2);
    expectOk(await early.claimer.db.rpc("claim_john", { p_assignment: early.a.id }));
    const late = await dealtJohn(-4);
    expectRule(await late.claimer.db.rpc("claim_john", { p_assignment: late.a.id }), "cover_open");
  });

  it("loses to a tick that came first, and the first claim wins", async () => {
    const { a, holder, claimer, third } = await dealtJohn(5);
    expectOk(await claimer.db.rpc("claim_john", { p_assignment: a.id }));
    expectRule(await third.db.rpc("claim_john", { p_assignment: a.id }), "already_done");
    expectRule(await holder.db.rpc("mark_done", { p_assignment: a.id }), "already_done");

    const next = await dealtJohn(5);
    expectOk(await next.holder.db.rpc("mark_done", { p_assignment: next.a.id }));
    expectRule(await next.claimer.db.rpc("claim_john", { p_assignment: next.a.id }), "already_done");
  });

  it("with help splits the points between who did it", async () => {
    const { a, claimer, third } = await dealtJohn(5);
    expectRule(await claimer.db.rpc("claim_john", { p_assignment: a.id, p_crew: [third.userId] }), "not_in_crew");
    const { data } = await claimer.db.rpc("claim_john", { p_assignment: a.id, p_crew: [claimer.userId, third.userId, claimer.userId] });
    expect(data).toBe(2);
    const expected = [claimer.userId, third.userId].sort().map((user_id) => ({ user_id, is_helper: true, points: 2 }));
    expect(await crewOf(a.id)).toEqual(expected);
  });

  it("with its holder among who did it, is their own John done with help: theirs, split, at any time", async () => {
    const { house, a, holder, claimer } = await dealtJohn(-4);
    await db.from("members").update({ start_balance: 9 }).eq("house_id", house.id).eq("user_id", claimer.userId);
    // Past the cover's opening and the claimer's cap: neither stops help.
    const { data } = await claimer.db.rpc("claim_john", { p_assignment: a.id, p_crew: [claimer.userId, holder.userId] });
    expect(data).toBe(2);
    const row = await reread("assignments", a.id);
    expect([row.covered_by, row.claimed, row.done_at === null]).toEqual([null, false, false]);
    const expected = [
      { user_id: claimer.userId, is_helper: true, points: 2 },
      { user_id: holder.userId, is_helper: false, points: 2 },
    ].sort((x, y) => x.user_id.localeCompare(y.user_id));
    expect(await crewOf(a.id)).toEqual(expected);
    const { data: posts } = await house.admin.db.from("events").select("kind, user_id, data").eq("assignment_id", a.id);
    expect(posts).toEqual([
      { kind: "late", user_id: holder.userId, data: { name: "Bins", points: 4, photo: false, with: [claimer.userId], absent: [], total: 4 } },
    ]);
    // Its holder can take it back, as their own tick.
    expectOk(await holder.db.rpc("undo_done", { p_assignment: a.id }));
    expect(await crewOf(a.id)).toEqual([]);
  });

  it("needs a photo on a photo John, from that John's folder", async () => {
    const { house, a, claimer } = await dealtJohn(5, { name: "Oven", points: 5, needsPhoto: true });
    expectRule(await claimer.db.rpc("claim_john", { p_assignment: a.id }), "photo_required");
    expectRule(await claimer.db.rpc("claim_john", { p_assignment: a.id, p_photo_path: `${house.id}/elsewhere/x.jpg` }), "photo_path");
    expectOk(await claimer.db.rpc("claim_john", { p_assignment: a.id, p_photo_path: `${house.id}/${a.id}/x.jpg` }));
  });

  it("stops at two weeks of an even share ahead", async () => {
    const { house, a, claimer } = await dealtJohn(5);
    const { data: room } = await claimer.db.rpc("claim_room", { p_house: house.id });
    // 4 points shared by 3 (1.33 each, as shares are kept), nobody ahead yet: twice an even share.
    expect(Number(room)).toBeCloseTo(8 / 3, 1);
    await db.from("members").update({ start_balance: 9 }).eq("house_id", house.id).eq("user_id", claimer.userId);
    // 9 against an average of 3: 6 ahead, past the 2.67 the cap allows.
    expect(Number((await claimer.db.rpc("claim_room", { p_house: house.id })).data)).toBeCloseTo(8 / 3 - 6, 1);
    expectRule(await claimer.db.rpc("claim_john", { p_assignment: a.id }), "claim_cap");
  });

  it("counts this week's claims against the cap", async () => {
    const house = await makeHouse();
    await addJohns(house.id, [{ name: "Bins", points: 2 }, { name: "Bath", points: 2 }, { name: "Hall", points: 2 }], thisWeek());
    await deal(house.id, thisWeek(), rightNow());
    const ava = house.everyone[0];
    const theirs = (await db.from("assignments").select("id").eq("house_id", house.id).neq("user_id", ava.userId)).data!;
    // 6 points shared by 3: room of 4 at the start; each claim takes 2.
    expectOk(await ava.db.rpc("claim_john", { p_assignment: theirs[0].id }));
    expect(Number((await ava.db.rpc("claim_room", { p_house: house.id })).data)).toBeCloseTo(2, 2);
    expectOk(await ava.db.rpc("claim_john", { p_assignment: theirs[1].id }));
    expect(Number((await ava.db.rpc("claim_room", { p_house: house.id })).data)).toBeCloseTo(0, 2);
  });
});

describe("taking a claim back", () => {
  it("is the claimer's to undo, with its help; its holder can't undo it for them", async () => {
    const { house, a, holder, claimer, third } = await dealtJohn(5);
    await claimer.db.rpc("claim_john", { p_assignment: a.id, p_crew: [claimer.userId, third.userId] });
    expectRule(await holder.db.rpc("undo_done", { p_assignment: a.id }), "john_covered");
    expectDenied(await third.db.rpc("undo_cover", { p_assignment: a.id }));

    expectOk(await claimer.db.rpc("undo_cover", { p_assignment: a.id }));
    const row = await reread("assignments", a.id);
    expect([row.done_at, row.covered_by, row.claimed]).toEqual([null, null, false]);
    expect(await crewOf(a.id)).toEqual([]);
    const { data } = await house.admin.db.from("events").select("kind").eq("assignment_id", a.id);
    expect(data).toEqual([]);
  });

  it("can be undone from its post in History", async () => {
    const { a, claimer } = await dealtJohn(5);
    expectOk(await claimer.db.rpc("claim_john", { p_assignment: a.id }));
    const { data: actions } = await db.from("house_actions").select("id, kind").eq("assignment_id", a.id);
    expect(actions!.map((x) => x.kind)).toEqual(["cover"]);
    expectOk(await claimer.db.rpc("undo_action", { p_action: actions![0].id }));
    const row = await reread("assignments", a.id);
    expect([row.done_at, row.covered_by, row.claimed]).toEqual([null, null, false]);
  });
});

describe("questioning a claim", () => {
  it("is for the rest of the house, as for a cover, and upheld opens the John again", async () => {
    const { a, holder, claimer, third } = await dealtJohn(5);
    await claimer.db.rpc("claim_john", { p_assignment: a.id });
    expectDenied(await claimer.db.rpc("raise_dispute", { p_assignment: a.id, p_reason: "I did it" }));
    expectDenied(await holder.db.rpc("raise_dispute", { p_assignment: a.id, p_reason: "I did it" }));
    const { data: dispute, error } = await third.db.rpc("raise_dispute", { p_assignment: a.id, p_reason: "Still full" });
    expect(error).toBeNull();
    expectOk(await db.rpc("resolve_dispute", { p_dispute: dispute!, p_resolution: "upheld" }));
    const row = await reread("assignments", a.id);
    expect([row.done_at, row.covered_by, row.claimed]).toEqual([null, null, false]);
  });
});

describe("what the clock does with a claim", () => {
  /** A past week's John, claimed by someone else before it was due (written as claim_john writes it). */
  async function claimedLastWeeks(crew: "alone" | "with help") {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const week = weeksAgo(3);
    await addJohns(house.id, [{ name: "Bins", points: 4 }], week);
    const { assignments } = await deal(house.id, week, week.startsAt);
    const a = assignments[0];
    await db.from("johns").update({ archived_at: rightNow().toISOString() }).eq("house_id", house.id);
    const claimer = someoneElse(house, a.user_id);
    const third = house.everyone.find((x) => x.userId !== a.user_id && x.userId !== claimer.userId)!;
    const doneAt = new Date(new Date(a.due_at).getTime() - HOUR).toISOString();
    expectOk(await db.from("assignments").update({ done_at: doneAt, covered_by: claimer.userId, claimed: true }).eq("id", a.id));
    if (crew === "with help") {
      const rows = [claimer, third].map((p) => ({ job_id: a.id, assignment_id: a.id, house_id: house.id, user_id: p.userId, is_helper: true, points: 2, created_at: doneAt }));
      expectOk(await db.from("crew_members").insert(rows));
    }
    await tickHouse(db, house.id, new Date(week.endsAt.getTime() + 2 * DAY));
    return { house, a, claimer, third };
  }

  async function credited(houseId: string) {
    const { data } = await db.rpc("house_balances", { p_house: houseId, p_before: thisWeek().startsAt.toISOString().slice(0, 10) });
    return new Map((data ?? []).map((r: { user_id: string; credited: number }) => [r.user_id, Number(r.credited)]));
  }

  it("settles it as claimed: no forfeit, its points the claimer's, its holder's week still clean", async () => {
    const { house, a, claimer } = await claimedLastWeeks("alone");
    expect((await reread("assignments", a.id)).outcome).toBe("claimed");
    const { data: forfeits } = await db.from("ledger_entries").select("id").eq("assignment_id", a.id);
    expect(forfeits).toEqual([]);
    const work = await credited(house.id);
    expect([work.get(claimer.userId), work.get(a.user_id) ?? 0]).toEqual([4, 0]);
    const { data: holder } = await db.from("members").select("streak").eq("house_id", house.id).eq("user_id", a.user_id).single();
    expect(holder!.streak).toBe(1);
  });

  it("shares a claim with help between its crew, once", async () => {
    const { house, a, claimer, third } = await claimedLastWeeks("with help");
    const work = await credited(house.id);
    expect([work.get(claimer.userId), work.get(third.userId), work.get(a.user_id) ?? 0]).toEqual([2, 2, 0]);
  });
});

describe("house_record", () => {
  it("says which Johns were claimed, and gives what a John's sheet needs", async () => {
    const { house, a, claimer } = await dealtJohn(5);
    await claimer.db.rpc("claim_john", { p_assignment: a.id });
    const { data } = await claimer.db.rpc("house_record" as never, { p_house: house.id } as never);
    const row = (data as unknown as { assignments: Record<string, unknown>[] }).assignments.find((x) => x.id === a.id)!;
    expect(row).toMatchObject({ covered_by: claimer.userId, claimed: true, photo_path: null, john_id: a.john_id, group_name: null });
  });
});
