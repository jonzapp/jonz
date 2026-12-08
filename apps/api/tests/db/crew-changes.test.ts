import { monthOf, ResetResponse } from "@app/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { tickHouse } from "@/lib/engine/tick";
import { adminClient, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { actorFor, addJohns, deal, makeHouse, reread, thisWeek, weeksAgo, ZONE } from "@/tests/support/factories";
import { v1 } from "@/tests/support/v1";
import { fromNow, rightNow } from "@/tests/support/clock";

/**
 * Changing who did a John afterwards (docs/specs/claims.md, "Changing who
 * did it"; 20270131090000_crew_changes.sql): while it's being checked,
 * whoever did it adds or takes off who helped, a helper adds others or
 * comes off, and anyone else says they helped (change_crew); an admin
 * changes anyone's (reset_house, kind crew), even once its month's money
 * is split, when the difference goes into that month
 * (20270202090000_closed_months.sql). When it was done never changes, and
 * Undo puts the crew back.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const db = adminClient();
const savedOrigins = process.env.ALLOWED_ORIGINS;

beforeAll(() => {
  process.env.ALLOWED_ORIGINS = "http://localhost:8211";
});

afterAll(() => {
  process.env.ALLOWED_ORIGINS = savedOrigins;
});

/** A John dealt this week to someone who isn't the admin, ticked by them (or not), with the other two to help. */
async function tickedJohn({ ticked = true, crew }: { ticked?: boolean; crew?: number } = {}) {
  const house = await makeHouse(["Ava", "Ben", "Cal"]);
  await addJohns(house.id, [{ name: "Bins", points: 4, ...(crew ? { crew } : {}) }], thisWeek());
  const { assignments } = await deal(house.id, thisWeek(), rightNow());
  const a = assignments.find((x) => x.user_id !== house.admin.userId) ?? assignments[0];
  await db.from("assignments").update({ due_at: fromNow(5 * HOUR).toISOString() }).in("id", assignments.map((x) => x.id));
  const doer = actorFor(house, a.user_id);
  const [helper, third] = house.everyone.filter((x) => x.userId !== a.user_id);
  if (ticked && !crew) expectOk(await doer.db.rpc("mark_done", { p_assignment: a.id }));
  return { house, a, assignments, doer, helper, third };
}

async function crewOf(jobId: string) {
  const { data } = await db.from("crew_members").select("user_id, is_helper, points").eq("job_id", jobId);
  return new Map((data ?? []).map((c) => [c.user_id, { helper: c.is_helper, points: Number(c.points) }]));
}

async function credited(houseId: string) {
  const { data } = await db.rpc("house_balances", { p_house: houseId, p_before: "2999-01-01" });
  return new Map((data ?? []).map((r: { user_id: string; credited: number }) => [r.user_id, Number(r.credited)]));
}

describe("change_crew", () => {
  it("lets anyone say they helped while it's being checked: the points split, its time stays, and the Wall says so", async () => {
    const { house, a, doer, helper } = await tickedJohn();
    const doneAt = (await reread("assignments", a.id)).done_at;
    const { data, error } = await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId] });
    expect(error).toBeNull();
    expect(data).toBe(2);
    expect(await crewOf(a.id)).toEqual(
      new Map([
        [doer.userId, { helper: false, points: 2 }],
        [helper.userId, { helper: true, points: 2 }],
      ]),
    );
    expect((await reread("assignments", a.id)).done_at).toBe(doneAt);
    const { data: posts } = await db.from("events").select("user_id, data").eq("assignment_id", a.id).eq("kind", "crew");
    expect(posts).toEqual([
      { user_id: helper.userId, data: { name: "Bins", for: doer.userId, how: "joined", added: [helper.userId], removed: [], crew: [doer.userId, helper.userId] } },
    ]);
    const { data: history } = await helper.db.rpc("house_history", { p_house: house.id });
    expect(history!.find((r) => r.kind === "crew")).toMatchObject({ done_by: helper.userId, subject_user_id: doer.userId, reach: "own" });
  });

  it("lets a helper come off and add others, and whoever did it take helpers off", async () => {
    const { a, doer, helper, third } = await tickedJohn();
    expectOk(await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId] }));
    expectOk(await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId, third.userId] }));
    expect([...(await crewOf(a.id)).keys()].sort()).toEqual([doer.userId, helper.userId, third.userId].sort());
    expectOk(await doer.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId] }));
    expectOk(await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId] }));
    // Done by one alone again: no crew to keep.
    expect((await crewOf(a.id)).size).toBe(0);
    const { data: hows } = await db.from("events").select("data->>how").eq("assignment_id", a.id).eq("kind", "crew").order("created_at");
    expect(hows!.map((h) => (h as { how: string }).how)).toEqual(["joined", "added", "removed", "left"]);
  });

  it("keeps whoever did it on it, and lets anyone else change only themselves", async () => {
    const { a, doer, helper, third } = await tickedJohn();
    expectRule(await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [helper.userId] }), "doer_stays");
    expectDenied(await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, third.userId] }));
    expectOk(await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId] }));
    expectDenied(await third.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, third.userId] }));
    expectRule(await doer.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId] }), "no_change");
  });

  it("is only for a tick being checked, in your own house", async () => {
    const open = await tickedJohn({ ticked: false });
    expectRule(await open.helper.db.rpc("change_crew", { p_assignment: open.a.id, p_crew: [open.doer.userId, open.helper.userId] }), "not_done");

    const { house, a, doer, helper, third } = await tickedJohn();
    const outsider = (await makeHouse(["Dee"])).admin;
    expectDenied(await outsider.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, outsider.userId] }));

    const { data: dispute } = await third.db.rpc("raise_dispute", { p_assignment: a.id, p_reason: "Not done" });
    expect(dispute).toBeTruthy();
    expectRule(await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId] }), "disputed");
    expectOk(await db.from("disputes").delete().eq("house_id", house.id));

    expectOk(await db.from("assignments").update({ outcome: "done", settled_at: rightNow().toISOString() }).eq("id", a.id));
    expectRule(await helper.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId] }), "already_settled");
  });

  it("is undone by whoever made it, putting the crew back as it was", async () => {
    const { a, doer, helper, third } = await tickedJohn();
    expectOk(await doer.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId] }));
    expectOk(await doer.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, helper.userId, third.userId] }));
    expectOk(await doer.db.rpc("undo_latest", { p_kind: "crew", p_about: a.id }));
    expect([...(await crewOf(a.id)).keys()].sort()).toEqual([doer.userId, helper.userId].sort());
    const { data: posts } = await db.from("events").select("id").eq("assignment_id", a.id).eq("kind", "crew");
    expect(posts).toHaveLength(1);
  });

  it("keeps a John done together's places as its roll call left them", async () => {
    const { house, a, assignments, doer } = await tickedJohn({ crew: 2 });
    const other = assignments.find((x) => x.job_id === a.job_id && x.id !== a.id)!;
    const outsider = house.everyone.find((x) => x.userId !== a.user_id && x.userId !== other.user_id)!;
    // Its roll call leaves the other holder off: theirs is a miss to dispute, not a helper's place.
    expectOk(await doer.db.rpc("roll_call", { p_assignment: a.id, p_crew: [doer.userId] }));
    expectOk(await outsider.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, outsider.userId] }));
    expectRule(await doer.db.rpc("change_crew", { p_assignment: a.id, p_crew: [doer.userId, outsider.userId, other.user_id] }), "holders_stay");
    expectRule(await outsider.db.rpc("change_crew", { p_assignment: other.id, p_crew: [doer.userId] }), "not_done");
  });
});

describe("an admin changing who did it", () => {
  async function reset(actor: Actor, { houseId, ...body }: { houseId: string; [key: string]: unknown }) {
    const response = await v1(actor, `POST /v1/houses/${houseId}/resets`, body);
    return { status: response.status, body: (await response.json()) as ResetResponse & { detail?: string } };
  }

  /** A John from three weeks ago, done by its holder (an hour before it was due, or `late` hours after: past the 3 hours before anyone may cover it), settled by the clock. */
  async function settledJohn(late?: number) {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    const week = weeksAgo(3);
    await addJohns(house.id, [{ name: "Bins", points: 4 }], week);
    const { assignments } = await deal(house.id, week, week.startsAt);
    // Someone's other than the admin's: an admin can't change their own.
    const a = { ...assignments[0], user_id: house.members[0].userId };
    expectOk(await db.from("assignments").update({ user_id: a.user_id }).eq("id", a.id));
    await db.from("johns").update({ archived_at: rightNow().toISOString() }).eq("house_id", house.id);
    const doneAt = new Date(new Date(a.due_at).getTime() + (late ?? -1) * HOUR).toISOString();
    expectOk(await db.from("assignments").update({ done_at: doneAt }).in("id", assignments.map((x) => x.id)));
    await tickHouse(db, house.id, new Date(week.endsAt.getTime() + 2 * DAY));
    const third = house.everyone.find((x) => x.userId !== a.user_id && x.userId !== house.admin.userId)!;
    return { house, a, third };
  }

  it("says what it would change, changes it, and Undo puts it back", async () => {
    const { house, a, third } = await settledJohn();
    expect((await credited(house.id)).get(a.user_id)).toBe(4);
    const preview = await reset(house.admin, { houseId: house.id, kind: "crew", assignmentId: a.id, crew: [a.user_id, third.userId] });
    expect(preview.status).toBe(201);
    expect(preview.body.preview).toMatchObject({ kind: "crew", nothing: false, people: { [a.user_id]: { points: -2 }, [third.userId]: { points: 2 } } });
    expect(preview.body.preview!.told.sort()).toEqual([a.user_id, third.userId].sort());
    expect((await crewOf(a.id)).size).toBe(0);

    const applied = await reset(house.admin, { houseId: house.id, kind: "crew", assignmentId: a.id, crew: [a.user_id, third.userId], apply: true });
    expect(applied.body.action).toBeTruthy();
    const work = await credited(house.id);
    expect([work.get(a.user_id), work.get(third.userId)]).toEqual([2, 2]);
    expect(await reread("assignments", a.id)).toMatchObject({ outcome: "done", changed_by: house.admin.userId });

    const { data } = await house.admin.db.rpc("house_history", { p_house: house.id });
    const row = data!.find((r) => r.kind === "reset" && !r.undone_at)!;
    expect(row.reach).toBe("admin");
    expectOk(await house.admin.db.rpc("undo_action", { p_action: row.id }));
    expect((await crewOf(a.id)).size).toBe(0);
    expect((await credited(house.id)).get(a.user_id)).toBe(4);
  });

  it("makes it a claim when its holder comes off one done before its cover opened, and a cover after", async () => {
    const early = await settledJohn();
    await reset(early.house.admin, { houseId: early.house.id, kind: "crew", assignmentId: early.a.id, crew: [early.third.userId], apply: true });
    expect(await reread("assignments", early.a.id)).toMatchObject({ covered_by: early.third.userId, claimed: true, outcome: "claimed" });

    const late = await settledJohn(4);
    await reset(late.house.admin, { houseId: late.house.id, kind: "crew", assignmentId: late.a.id, crew: [late.third.userId], apply: true });
    expect(await reread("assignments", late.a.id)).toMatchObject({ covered_by: late.third.userId, claimed: false, outcome: "covered" });
    expect((await credited(late.house.id)).get(late.third.userId)).toBe(4);
  });

  it("is refused on an admin's own John, and to anyone but an admin", async () => {
    const { house, a, third } = await settledJohn();
    expect((await reset(actorFor(house, a.user_id), { houseId: house.id, kind: "crew", assignmentId: a.id, crew: [a.user_id, third.userId] })).status).toBe(403);
    expect((await reset(house.admin, { houseId: house.id, kind: "crew", assignmentId: a.id, crew: [a.user_id, house.admin.userId] })).status).toBe(403);
  });

  it("changes one once its month's money is split: the difference goes into that month, and a second change counts from the first", async () => {
    const { house, a, third } = await settledJohn(4);
    const month = monthOf(new Date(a.due_at), ZONE);
    const { data: rules } = await db.from("houses").select("late_forfeit_minor, missed_forfeit_minor").eq("id", house.id).single();
    const [late, missed] = [rules!.late_forfeit_minor, rules!.missed_forfeit_minor];
    expect(await money(a.id)).toEqual(new Map([[a.user_id, -late]]));
    await db.from("month_closes").insert({ house_id: house.id, month });

    // Someone else did it after it could be covered: a cover, its holder's miss paid to them.
    const preview = await reset(house.admin, { houseId: house.id, kind: "crew", assignmentId: a.id, crew: [third.userId] });
    expect(preview.body.preview!.correction).toBe(true);
    expect((await reset(house.admin, { houseId: house.id, kind: "crew", assignmentId: a.id, crew: [third.userId], apply: true })).status).toBe(201);
    expect(await reread("assignments", a.id)).toMatchObject({ covered_by: third.userId, outcome: "covered" });
    const { data: rows } = await db.from("ledger_entries").select("month, kind, amount_minor").eq("assignment_id", a.id);
    // Into the split month itself, so it's owed at once; what was split stays as it was.
    expect(rows!.filter((r) => r.kind === "correction").every((r) => r.month === month)).toBe(true);
    expect(rows!.filter((r) => r.kind === "forfeit").map((r) => r.amount_minor)).toEqual([-late]);
    const after = await money(a.id);
    expect(after.get(a.user_id)).toBe(-missed);
    // The late forfeit back from the two others, half each, and the miss to whoever did it.
    expect(after.get(third.userId)).toBe(missed - late / 2);
    expect(after.get(house.admin.userId)).toBe(-late / 2);

    // Back to its holder, late: the miss goes back to the coverer and the late forfeit is shared again.
    await reset(house.admin, { houseId: house.id, kind: "crew", assignmentId: a.id, crew: [a.user_id], apply: true });
    expect(await reread("assignments", a.id)).toMatchObject({ covered_by: null, outcome: "late" });
    const again = await money(a.id);
    expect([again.get(a.user_id), again.get(third.userId) ?? 0, again.get(house.admin.userId) ?? 0]).toEqual([-late, 0, 0]);
  });
});

/** What each person has paid or got for one John: its forfeit and every change since, summed. */
async function money(assignmentId: string) {
  const { data } = await db.from("ledger_entries").select("user_id, amount_minor").eq("assignment_id", assignmentId).in("kind", ["forfeit", "correction"]);
  const out = new Map<string, number>();
  for (const r of data ?? []) out.set(r.user_id, (out.get(r.user_id) ?? 0) + r.amount_minor);
  return new Map([...out].filter(([, n]) => n !== 0));
}
