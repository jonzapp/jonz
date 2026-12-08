import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { adminClient, type Actor } from "@/tests/support/clients";
import { expectOk, expectRule } from "@/tests/support/expect";
import { addJohns, makeHouse, type House } from "@/tests/support/factories";
import { pocketEarningsOf } from "@/tests/support/ledger";
import { change, dealt, rulesFrom, undo, weekOf } from "@/tests/support/ledger-houses";

/**
 * Pocket money worked out from what happened (docs/specs/one-ledger.md,
 * part 3c): each John a kid did that pays something earns it once it
 * settles done, up to the cap the family had when it settled, in the month
 * it was due, unless whoever did it was a parent then. The family's rules
 * and everyone's roles are written as the facts they are (house_rule_changes,
 * member_roles) on days long past, so nothing hangs on today.
 */

const db = adminClient();
const savedOrigins = process.env.ALLOWED_ORIGINS;

beforeAll(() => {
  process.env.ALLOWED_ORIGINS = "http://localhost:8211";
});

afterAll(() => {
  process.env.ALLOWED_ORIGINS = savedOrigins;
});

/** Sam (the parent), Leo and Maya, with `count` Johns dealt, each paying something. */
async function family(count: number) {
  const house = await makeHouse(["Sam", "Leo", "Maya"], "family");
  const [sam, leo, maya] = house.everyone;
  const names = Array.from({ length: count }, (_, i) => `John ${i + 1}`);
  await addJohns(house.id, names.map((name) => ({ name, pay: 10 })), weekOf("2026-09-09"));
  const johns = await dealt(house, weekOf("2026-09-09"));
  return { house, sam, leo, maya, ids: names.map((n) => johns[n].id) };
}

/** That `who` did this John, paying `pay`: due on `due`, done then, and settled done on `settled` (the same day unless given). */
async function did(id: string, who: Actor, pay: number, due: string, settled = due) {
  const fact = { user_id: who.userId, pay_minor: pay, due_at: `${due}T10:00:00Z`, done_at: `${due}T09:00:00Z`, settled_at: `${settled}T12:00:00Z`, outcome: "done" };
  expectOk(await db.from("assignments").update(fact).eq("id", id));
}

async function earned(houseId: string) {
  return (await pocketEarningsOf(houseId)).map((e) => [e.assignment_id, e.month, e.amount_minor]);
}

/** Someone's role from a moment on, as setting it would have kept it. */
async function roleFrom(house: House, who: Actor, role: "admin" | "member", startsAt: string) {
  expectOk(await db.from("member_roles").insert({ house_id: house.id, user_id: who.userId, role, starts_at: startsAt }));
}

describe("the cap, as it was when each John settled", () => {
  it("fills in the order Johns settled, by the cap each time", async () => {
    const { house, leo, ids } = await family(3);
    await rulesFrom(house.id, "2021-03-01T00:00:00Z", { kind: "family", pocketCap: 50 });
    await rulesFrom(house.id, "2021-03-20T00:00:00Z", { kind: "family", pocketCap: 100 });
    await did(ids[0], leo, 40, "2021-03-10");
    await did(ids[1], leo, 40, "2021-03-12");
    await did(ids[2], leo, 40, "2021-03-25");
    // £0.50 a month till the 20th, then £1: 40, then 10 to the cap, then 40 more under the new one.
    expect(await earned(house.id)).toEqual([
      [ids[0], "2021-03", 40],
      [ids[1], "2021-03", 10],
      [ids[2], "2021-03", 40],
    ]);
  });

  it("counts a John settled after its month ends in the month it was due, against that month's cap", async () => {
    const { house, leo, ids } = await family(3);
    await rulesFrom(house.id, "2021-05-01T00:00:00Z", { kind: "family", pocketCap: 50 });
    await did(ids[0], leo, 40, "2021-05-20");
    await did(ids[1], leo, 40, "2021-05-31", "2021-06-02");
    await did(ids[2], leo, 40, "2021-06-05");
    expect(await earned(house.id)).toEqual([
      [ids[0], "2021-05", 40],
      [ids[1], "2021-05", 10],
      [ids[2], "2021-06", 40],
    ]);
  });

  it("earns nothing while the family's cap was nothing, or it wasn't a family", async () => {
    const { house, leo, ids } = await family(3);
    await rulesFrom(house.id, "2021-07-01T00:00:00Z", { kind: "family", pocketCap: 0 });
    await rulesFrom(house.id, "2021-07-10T00:00:00Z", { kind: "housemates", pocketCap: 100 });
    await rulesFrom(house.id, "2021-07-20T00:00:00Z", { kind: "family", pocketCap: 100 });
    await did(ids[0], leo, 40, "2021-07-05");
    await did(ids[1], leo, 40, "2021-07-15");
    await did(ids[2], leo, 40, "2021-07-25");
    expect(await earned(house.id)).toEqual([[ids[2], "2021-07", 40]]);
  });
});

describe("who was a parent when each John settled", () => {
  it("earns a kid nothing while they were a parent, before or after", async () => {
    const { house, leo, ids } = await family(3);
    await rulesFrom(house.id, "2021-04-01T00:00:00Z", { kind: "family", pocketCap: 1000 });
    await roleFrom(house, leo, "member", "2021-04-01T00:00:00Z");
    await roleFrom(house, leo, "admin", "2021-04-15T00:00:00Z");
    await roleFrom(house, leo, "member", "2021-04-25T00:00:00Z");
    await did(ids[0], leo, 20, "2021-04-10");
    await did(ids[1], leo, 20, "2021-04-20");
    await did(ids[2], leo, 20, "2021-04-28");
    expect((await earned(house.id)).map(([id]) => id)).toEqual([ids[0], ids[2]]);
  });

  it("earns nothing for a parent who covered a kid's John, and a kid's cover of a parent's John earns the kid", async () => {
    const { house, sam, leo, maya, ids } = await family(2);
    await rulesFrom(house.id, "2021-04-01T00:00:00Z", { kind: "family", pocketCap: 1000 });
    await did(ids[0], leo, 20, "2021-04-10");
    expectOk(await db.from("assignments").update({ covered_by: sam.userId }).eq("id", ids[0]));
    await did(ids[1], sam, 30, "2021-04-11");
    expectOk(await db.from("assignments").update({ covered_by: maya.userId }).eq("id", ids[1]));
    expect(await pocketEarningsOf(house.id)).toEqual([{ assignment_id: ids[1], user_id: maya.userId, month: "2021-04", amount_minor: 30 }]);
  });

  it("keeps what a kid earned after they've moved out", async () => {
    const { house, sam, leo, ids } = await family(1);
    await rulesFrom(house.id, "2021-04-01T00:00:00Z", { kind: "family", pocketCap: 1000 });
    await did(ids[0], leo, 20, "2021-04-10");
    expectOk(await sam.db.rpc("remove_member", { p_house: house.id, p_user: leo.userId }));
    expect(await earned(house.id)).toEqual([[ids[0], "2021-04", 20]]);
    // And Paid still pays it.
    const { data: paid } = await sam.db.rpc("pay_pocket_money", { p_house: house.id, p_kid: leo.userId, p_month: "2021-04" });
    expect(paid).toBe(20);
  });
});

describe("changes after the fact", () => {
  it("frees the cap when an admin says a John wasn't done, gives it to the next, and Undo puts it back", async () => {
    const { house, leo, ids } = await family(2);
    await rulesFrom(house.id, "2021-08-01T00:00:00Z", { kind: "family", pocketCap: 50 });
    await did(ids[0], leo, 40, "2021-08-10");
    await did(ids[1], leo, 40, "2021-08-12");
    const before = await earned(house.id);
    expect(before).toEqual([[ids[0], "2021-08", 40], [ids[1], "2021-08", 10]]);
    const action = await change(house, { kind: "result", assignmentId: ids[0], outcome: "missed" });
    expect(await earned(house.id)).toEqual([[ids[1], "2021-08", 40]]);
    await undo(house, action);
    expect(await earned(house.id)).toEqual(before);
  });

  it("pays only what's left of a month already paid when more is earned in it, and nothing when less is", async () => {
    const { house, sam, leo, ids } = await family(2);
    await rulesFrom(house.id, "2021-09-01T00:00:00Z", { kind: "family", pocketCap: 1000 });
    await did(ids[0], leo, 30, "2021-09-10");
    expect((await sam.db.rpc("pay_pocket_money", { p_house: house.id, p_kid: leo.userId, p_month: "2021-09" })).data).toBe(30);
    // A tick in September settled late, after Pay day.
    await did(ids[1], leo, 25, "2021-09-29", "2021-10-03");
    expect((await sam.db.rpc("pay_pocket_money", { p_house: house.id, p_kid: leo.userId, p_month: "2021-09" })).data).toBe(25);
    // Then the first turns out not done: paid stays paid, nothing more to pay.
    expectOk(await db.from("assignments").update({ outcome: "missed", done_at: null }).eq("id", ids[0]));
    expectRule(await sam.db.rpc("pay_pocket_money", { p_house: house.id, p_kid: leo.userId, p_month: "2021-09" }), "nothing_to_pay");
    const { data: pays } = await db.from("pocket_pays").select("amount_minor").eq("house_id", house.id);
    const earned = (await pocketEarningsOf(house.id)).reduce((t, e) => t + e.amount_minor, 0);
    expect([earned, pays!.reduce((t, p) => t + p.amount_minor, 0)]).toEqual([25, 55]);
  });
});
