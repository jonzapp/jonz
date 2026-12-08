import { readDealt } from "@app/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { adminClient } from "@/tests/support/clients";
import { addJohns, deal, makeHouse, thisWeek } from "@/tests/support/factories";
import { problemOf, v1 } from "@/tests/support/v1";
import { rightNow } from "@/tests/support/clock";

/**
 * Why the deal gave one John to whom it did (20270201090000_deal_why.sql):
 * the John sheet reads it for a John from an earlier week, as the Track
 * record doesn't carry it. Anyone in the house may read it; nobody else.
 */

const db = adminClient();
const savedOrigins = process.env.ALLOWED_ORIGINS;

beforeAll(() => {
  process.env.ALLOWED_ORIGINS = "http://localhost:8211";
});

afterAll(() => {
  process.env.ALLOWED_ORIGINS = savedOrigins;
});

describe("deal_why", () => {
  it("gives anyone in the house what the deal kept for one John, and refuses anyone else", async () => {
    const house = await makeHouse(["Ava", "Ben", "Cal"]);
    await addJohns(house.id, [{ name: "Bins", points: 4 }], thisWeek());
    const { assignments } = await deal(house.id, thisWeek(), rightNow());
    const john = assignments[0];
    const { data: row } = await db.from("assignments").select("dealt").eq("id", john.id).single();
    expect(readDealt(row!.dealt)).toMatchObject({ to: john.user_id });

    const someone = [house.admin, ...house.members].find((m) => m.userId !== john.user_id)!;
    const { data, error } = await someone.db.rpc("deal_why", { p_assignment: john.id });
    expect(error).toBeNull();
    expect(data).toEqual(row!.dealt);

    const answer = await v1(someone, `GET /v1/assignments/${john.id}/why`);
    expect(answer.status).toBe(200);
    expect(readDealt(await answer.json())).toMatchObject({ to: john.user_id });

    const outsider = (await makeHouse(["Dee"])).admin;
    const { error: refused } = await outsider.db.rpc("deal_why", { p_assignment: john.id });
    expect(refused?.code).toBe("42501");
    const turnedAway = await v1(outsider, `GET /v1/assignments/${john.id}/why`);
    expect(turnedAway.status).toBe(404);
    expect((await problemOf(turnedAway)).code).toBe("not_found");
  });

  it("says null for a John the deal kept nothing about", async () => {
    const house = await makeHouse(["Ava", "Ben"]);
    await addJohns(house.id, [{ name: "Bins", points: 4 }], thisWeek());
    const { assignments } = await deal(house.id, thisWeek(), rightNow());
    await db.from("assignments").update({ dealt: null }).eq("id", assignments[0].id);
    const { data, error } = await house.admin.db.rpc("deal_why", { p_assignment: assignments[0].id });
    expect(error).toBeNull();
    expect(data).toBeNull();
  });
});
