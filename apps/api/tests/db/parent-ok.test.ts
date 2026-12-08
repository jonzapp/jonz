import { nextWeek, OK_WAIT_HOURS, wordsFor, type WeekWindow } from "@app/core";
import { describe, expect, it } from "vitest";

import { tickHouse } from "@/lib/engine/tick";
import { adminClient } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { addJohns, deal, makeHouse, reread, thisWeek, ZONE } from "@/tests/support/factories";
import { pushIn, type PushMessage, type SaidPush } from "@/lib/engine/shared";
import { pocketEarningsOf } from "@/tests/support/ledger";

const words = wordsFor("en", "housemates");

/**
 * A parent's OK, family step 2 (docs/specs/family-houses.md): in a family a
 * kid's tick waits for a parent to say OK or Not yet, and with no answer in
 * three days it counts as OK; a parent's tick needs none, and nobody can
 * dispute. Housemates don't change.
 *
 * Every John here is dealt next week, so a tick is never late or closed
 * whatever moment the suite runs. The clock is told a pretend time, counted
 * from the tick itself where the three days matter.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const db = adminClient();
const WEEK = nextWeek(thisWeek(), ZONE, 1);
/** Well past the week: anything not held by an OK would have settled. */
const LATER = new Date(WEEK.endsAt.getTime() + 2 * 24 * HOUR);

/** A family (Sam the parent, Leo and Maya the kids) with one John dealt to `to`. */
async function family(to: "Sam" | "Leo" | "Maya" = "Leo", john: { name: string; pay?: number } = { name: "Feed the fish" }) {
  const house = await makeHouse(["Sam", "Leo", "Maya"], "family");
  const [sam, leo, maya] = house.everyone;
  await addJohns(house.id, [john], WEEK);
  const { assignments } = await deal(house.id, WEEK, WEEK.startsAt);
  const holder = { Sam: sam, Leo: leo, Maya: maya }[to];
  const a = assignments[0];
  expectOk(await db.from("assignments").update({ user_id: holder.userId }).eq("id", a.id).select("id"));
  return { house, sam, leo, maya, a };
}

function recorder() {
  const sent: { to: string[]; message: SaidPush }[] = [];
  return { sent, notify: async (to: string[], message: PushMessage) => void sent.push({ to, message: pushIn(message, "en") }) };
}

describe("a kid's tick in a family", () => {
  it("waits three days for a parent's OK, then counts as OK and the Wall says so", async () => {
    const { house, leo, a } = await family();
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    const ticked = await reread("assignments", a.id);
    expect(ticked.awaits_ok).toBe(true);
    const after = (hours: number) => new Date(Date.parse(ticked.done_at as string) + hours * HOUR);
    const posts = async () => (await db.from("events").select("user_id, data").eq("assignment_id", a.id).eq("kind", "okayed")).data;

    // An hour short of the three days it still waits.
    await tickHouse(db, house.id, after(OK_WAIT_HOURS - 1));
    expect(await reread("assignments", a.id)).toMatchObject({ outcome: null, awaits_ok: true });
    expect(await posts()).toEqual([]);

    // At three days nobody has answered: it stands, with no parent's name on it.
    await tickHouse(db, house.id, after(OK_WAIT_HOURS));
    const stood = await reread("assignments", a.id);
    expect(stood).toMatchObject({ outcome: "done", awaits_ok: false, okayed_by: null });
    expect(Date.parse(stood.okayed_at as string)).toBe(after(OK_WAIT_HOURS).getTime());
    expect(await posts()).toEqual([{ user_id: null, data: { name: "Feed the fish", against: leo.userId, unanswered: true } }]);

    // The clock again says nothing more, and there's nothing left for a parent to answer.
    await tickHouse(db, house.id, after(OK_WAIT_HOURS + 12));
    expect(await posts()).toHaveLength(1);
    expectRule(await house.admin.db.rpc("answer_tick", { p_assignment: a.id, p_ok: false }), "nothing_to_ok");
  });

  it("earns its pocket money when it stands with no answer, as an OK'd one does", async () => {
    const { house, leo, a } = await family("Leo", { name: "Feed the fish", pay: 20 });
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    const doneAt = Date.parse((await reread("assignments", a.id)).done_at as string);
    await tickHouse(db, house.id, new Date(doneAt + OK_WAIT_HOURS * HOUR));
    const earned = await pocketEarningsOf(house.id);
    expect(earned.map((e) => ({ user_id: e.user_id, amount_minor: e.amount_minor }))).toEqual([{ user_id: leo.userId, amount_minor: 20 }]);
  });

  it("a Not yet inside the three days still sends it back, and the three days start again with the next tick", async () => {
    const { house, sam, leo, a } = await family();
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    const first = Date.parse((await reread("assignments", a.id)).done_at as string);
    expectOk(await sam.db.rpc("answer_tick", { p_assignment: a.id, p_ok: false }));
    await tickHouse(db, house.id, new Date(first + OK_WAIT_HOURS * HOUR));
    expect(await reread("assignments", a.id)).toMatchObject({ done_at: null, outcome: null });
  });

  it("stands once a parent says OK", async () => {
    const { house, sam, leo, a } = await family();
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    expect((await sam.db.rpc("answer_tick", { p_assignment: a.id, p_ok: true })).data).toBe(leo.userId);
    const okd = await reread("assignments", a.id);
    expect(okd).toMatchObject({ awaits_ok: false, okayed_by: sam.userId });
    await tickHouse(db, house.id, LATER);
    expect((await reread("assignments", a.id)).outcome).toBe("done");
    const { data } = await db.from("events").select("kind, user_id, data").eq("assignment_id", a.id).eq("kind", "okayed");
    expect(data).toEqual([{ kind: "okayed", user_id: sam.userId, data: { name: "Feed the fish", against: leo.userId } }]);
  });

  it("goes back to the kid, open again, on Not yet", async () => {
    const { sam, leo, a } = await family();
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    expectOk(await sam.db.rpc("answer_tick", { p_assignment: a.id, p_ok: false }));
    expect(await reread("assignments", a.id)).toMatchObject({ done_at: null, awaits_ok: false, outcome: null });
    const { data } = await db.from("events").select("kind").eq("assignment_id", a.id).eq("kind", "not_yet");
    expect(data).toHaveLength(1);
    // Leo has another go, and it waits again.
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    expect((await reread("assignments", a.id)).awaits_ok).toBe(true);
  });

  it("can still be taken back by the kid while it waits", async () => {
    const { leo, a } = await family();
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    expectOk(await leo.db.rpc("undo_done", { p_assignment: a.id }));
    expect(await reread("assignments", a.id)).toMatchObject({ done_at: null, awaits_ok: false });
  });

  it("is answered only by a parent of that house", async () => {
    const { sam, leo, maya, a } = await family();
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    expectRule(await maya.db.rpc("answer_tick", { p_assignment: a.id, p_ok: true }), "parents_only");
    expectRule(await leo.db.rpc("answer_tick", { p_assignment: a.id, p_ok: true }), "parents_only");
    const other = await makeHouse(["Pat"], "family");
    expectDenied(await other.admin.db.rpc("answer_tick", { p_assignment: a.id, p_ok: true }));
    expectOk(await sam.db.rpc("answer_tick", { p_assignment: a.id, p_ok: true }));
    expectRule(await sam.db.rpc("answer_tick", { p_assignment: a.id, p_ok: false }), "nothing_to_ok");
  });

  it("tells the parents once, never the kid", async () => {
    const { house, sam, leo, a } = await family();
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    const r = recorder();
    // Counted from the tick itself: at the week's start a tick made early in this week has already waited its three days.
    const ticked = Date.parse((await reread("assignments", a.id)).done_at as string);
    await tickHouse(db, house.id, new Date(ticked + HOUR), r.notify);
    await tickHouse(db, house.id, new Date(ticked + 2 * HOUR), r.notify);
    const asks = r.sent.filter((s) => s.message.body === words('today.parentOk.askBody'));
    expect(asks).toHaveLength(1);
    expect(asks[0].to).toEqual([sam.userId]);
    expect(asks[0].message.title).toBe(words('today.parentOk.askTitle', { kid: "Leo", john: "Feed the fish" }));
  });
});

describe("a family where no parent ever answers", () => {
  /** Leo's two Johns of a week, ticked an hour before each is due, as his own tick leaves them: waiting. */
  async function tickedUnanswered(houseId: string, leoId: string, week: WeekWindow) {
    const { weekId, assignments } = await deal(houseId, week, week.startsAt);
    for (const a of assignments) {
      const doneAt = new Date(Date.parse(a.due_at) - HOUR).toISOString();
      expectOk(await db.from("assignments").update({ user_id: leoId, done_at: doneAt }).eq("id", a.id).select("id"));
      // The tick is the server's here, so that it can be made at a pretend time: it is set waiting by hand.
      expectOk(await db.from("assignments").update({ awaits_ok: true }).eq("id", a.id).select("id"));
    }
    return { weekId, week, lastTick: Math.max(...assignments.map((a) => Date.parse(a.due_at) - HOUR)) };
  }

  it("still closes every week, at most three days after its last tick, for six weeks running", async () => {
    const house = await makeHouse(["Sam", "Leo", "Maya"], "family");
    const leo = house.everyone[1];
    // One early in the week and one on its last day, so the three days run past the week's end.
    await addJohns(house.id, [{ name: "Feed the fish", dueWeekday: 2 }, { name: "Tidy your room", dueWeekday: 7 }], WEEK);
    const weeks: Awaited<ReturnType<typeof tickedUnanswered>>[] = [];
    let week = WEEK;
    for (let n = 0; n < 6; n++) {
      weeks.push(await tickedUnanswered(house.id, leo.userId, week));
      week = nextWeek(week, ZONE, 1);
    }

    // The clock, twice a day from the first week's start to four days past the last one's end.
    const closedBy = new Map<string, number>();
    const end = weeks[5].week.endsAt.getTime() + 4 * DAY;
    for (let t = WEEK.startsAt.getTime(); t <= end; t += 12 * HOUR) {
      await tickHouse(db, house.id, new Date(t));
      const { data } = await db.from("weeks").select("id").eq("house_id", house.id).not("closed_at", "is", null);
      for (const w of data!) if (!closedBy.has(w.id)) closedBy.set(w.id, t);
    }

    for (const w of weeks) {
      const closed = closedBy.get(w.weekId);
      expect(closed, `week ${w.week.startsOn}`).toBeDefined();
      // Never before the week ends, and no later than the first tick of the clock after the last John's three days.
      expect(closed!).toBeGreaterThanOrEqual(w.week.endsAt.getTime());
      expect(closed!).toBeLessThanOrEqual(Math.max(w.week.endsAt.getTime(), w.lastTick + OK_WAIT_HOURS * HOUR) + 12 * HOUR);
    }
    // Every tick stood as done, each said once on the Wall, and none is left open to hold a month.
    const ids = weeks.map((w) => w.weekId);
    const { data: rows } = await db.from("assignments").select("outcome, awaits_ok, okayed_by").in("week_id", ids);
    expect(rows).toHaveLength(12);
    for (const r of rows!) expect(r).toEqual({ outcome: "done", awaits_ok: false, okayed_by: null });
    const { data: posts } = await db.from("events").select("id").eq("house_id", house.id).eq("kind", "okayed");
    expect(posts).toHaveLength(12);
  });
});

describe("a parent's tick in a family", () => {
  it("needs no OK and stands at once", async () => {
    const { house, sam, a } = await family("Sam");
    expectOk(await sam.db.rpc("mark_done", { p_assignment: a.id }));
    expect((await reread("assignments", a.id)).awaits_ok).toBe(false);
    expectRule(await sam.db.rpc("answer_tick", { p_assignment: a.id, p_ok: true }), "nothing_to_ok");
    await tickHouse(db, house.id, LATER);
    expect((await reread("assignments", a.id)).outcome).toBe("done");
  });
});

describe("no vote in a family", () => {
  it("has no window to dispute in, and can't be given one", async () => {
    const { house, sam, leo, maya, a } = await family();
    const { data } = await db.from("houses").select("dispute_hours").eq("id", house.id).single();
    expect(data!.dispute_hours).toBe(0);
    expectOk(await leo.db.rpc("mark_done", { p_assignment: a.id }));
    expectRule(await maya.db.rpc("raise_dispute", { p_assignment: a.id, p_reason: "Fish look hungry" }), "not_disputable");
    const res = await sam.db.from("houses").update({ dispute_hours: 24 }).eq("id", house.id).select("id");
    expect(res.error?.message ?? "").toContain("houses_family_no_window");
  });
});

describe("housemates", () => {
  it("tick as before: nothing waits for an OK", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    await addJohns(house.id, [{ name: "Bins" }], WEEK);
    const { assignments } = await deal(house.id, WEEK, WEEK.startsAt);
    const a = assignments[0];
    const ben = house.members[0];
    expectOk(await db.from("assignments").update({ user_id: ben.userId }).eq("id", a.id).select("id"));
    expectOk(await ben.db.rpc("mark_done", { p_assignment: a.id }));
    expect((await reread("assignments", a.id)).awaits_ok).toBe(false);
    expectRule(await house.admin.db.rpc("answer_tick", { p_assignment: a.id, p_ok: true }), "nothing_to_ok");
  });
});
