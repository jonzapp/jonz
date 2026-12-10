import { randomUUID } from "node:crypto";

import type { Overview } from "@app/core";
import { beforeAll, describe, expect, it } from "vitest";

import { adminClient, signedInUser, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { makeHouse, ZONE } from "@/tests/support/factories";
import { passSecondFactor } from "@/tests/support/mfa";
import { track } from "@/tests/support/scope";

/**
 * Where new houses come from (docs/specs/house-sources.md): create_house
 * keeps the link, site and landing page that brought its starter, and their
 * answer to "How did you find Jonz?", in a table only the server reads; the
 * owner's Overview counts the span's new houses by each.
 *
 * Other suites share this stack, so each test tags its houses with its own
 * names and checks only those, as at least.
 */

const db = adminClient();
const tag = () => randomUUID().slice(0, 8);

/** Start a house as a new person, telling create_house what it's given. */
async function start(told: { p_source?: Record<string, string>; p_found_by?: string } = {}) {
  const who = await signedInUser("Starter");
  const res = await who.db.rpc("create_house", {
    p_name: `Sources ${tag()}`,
    p_timezone: ZONE,
    p_currency: "GBP",
    p_week_starts: 1,
    ...told,
  });
  expectOk(res);
  track.house(res.data!);
  return { who, id: res.data! };
}

async function sourceOf(houseId: string) {
  const { data, error } = await db.from("house_sources").select("*").eq("house_id", houseId);
  expect(error).toBeNull();
  return data!;
}

describe("create_house", () => {
  it("keeps where its starter came from, tidied: tags in small letters, cut to length", async () => {
    const { id } = await start({
      p_source: {
        ref: " Reddit ",
        utmSource: "Reddit",
        utmMedium: "Social",
        utmCampaign: "x".repeat(150),
        referrer: "News.YCombinator.com",
        landing: "/Guide/Fair",
      },
      p_found_by: "reddit",
    });
    const [row] = await sourceOf(id);
    expect(row).toMatchObject({
      ref: "reddit",
      utm_source: "reddit",
      utm_medium: "social",
      utm_campaign: "x".repeat(100),
      referrer_host: "news.ycombinator.com",
      // A path keeps its own letters.
      landing_path: "/Guide/Fair",
      found_by: "reddit",
    });
  });

  it("keeps an answer on its own, and nothing when told nothing", async () => {
    const answered = await start({ p_found_by: "someone" });
    expect(await sourceOf(answered.id)).toMatchObject([{ ref: null, referrer_host: null, found_by: "someone" }]);
    const quiet = await start();
    expect(await sourceOf(quiet.id)).toEqual([]);
  });

  it("refuses an answer it doesn't know, and starts no house", async () => {
    const who = await signedInUser("Odd");
    const name = `Odd answer ${tag()}`;
    expectRule(
      await who.db.rpc("create_house", { p_name: name, p_timezone: ZONE, p_currency: "GBP", p_week_starts: 1, p_found_by: "telly" }),
      "house_sources_found_by_check",
    );
    const { data } = await db.from("houses").select("id").eq("name", name);
    expect(data).toEqual([]);
  });

  it("is read by nobody in the house, not even its starter", async () => {
    const { who, id } = await start({ p_found_by: "search" });
    expectDenied(await who.db.from("house_sources").select("*").eq("house_id", id));
  });
});

describe("Overview's new houses by source", () => {
  let owner: Actor;

  beforeAll(async () => {
    owner = await signedInUser("Glyn Finck");
    expectOk(await db.from("app_owners").insert({ user_id: owner.userId }));
    await passSecondFactor(owner);
  });

  it("counts this span's new houses by link, site, straight here, moving on and not known, and by what they said", async () => {
    const ref = `poster-${tag()}`;
    const site = `${tag()}.example.com`;
    await start({ p_source: { ref, referrer: "google.com", landing: "/" }, p_found_by: "someone" });
    await start({ p_source: { utmSource: ref }, p_found_by: "someone" });
    await start({ p_source: { referrer: site, landing: "/" } });
    await start({ p_source: { landing: "/" }, p_found_by: "ai" });
    // Moving on: Ben leaves a house and starts the next one from it.
    const old = await makeHouse(["Ava", "Ben"]);
    const ben = old.members[0];
    expectOk(await ben.db.rpc("remove_member", { p_house: old.id, p_user: ben.userId }));
    const moved = await ben.db.rpc("start_house_from", {
      p_from: old.id,
      p_name: `Moved ${tag()}`,
      p_timezone: ZONE,
      p_currency: "GBP",
      p_week_starts: 1,
    });
    expectOk(moved);
    track.house(moved.data as string);

    const res = await owner.db.rpc("owner_overview", { p_span: "week", p_zone: "UTC" });
    expectOk(res);
    const { sources, said } = res.data as unknown as Overview;
    const find = (kind: string, name: string | null = null) => sources.find((s) => s.kind === kind && s.name === name);

    // A ref and a utm_source with the same name are one link; a link wins over the site that sent it.
    expect(find("link", ref)?.houses).toBe(2);
    expect(find("site", site)?.houses).toBe(1);
    expect(find("site", "google.com")).toBeUndefined();
    expect(find("direct")?.houses).toBeGreaterThanOrEqual(1);
    expect(find("moving")?.houses).toBeGreaterThanOrEqual(1);
    expect(find("unknown")?.houses).toBeGreaterThanOrEqual(1);
    // Most first.
    const counts = sources.filter((s) => s.kind !== "others").map((s) => s.houses);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));

    const answer = (a: string | null) => said.find((s) => s.answer === a)?.houses ?? 0;
    expect(answer("someone")).toBeGreaterThanOrEqual(2);
    expect(answer("ai")).toBeGreaterThanOrEqual(1);
    // The house started from the site, and the one made by the test factory, didn't say: last, however many.
    expect(answer(null)).toBeGreaterThanOrEqual(2);
    expect(said.at(-1)?.answer).toBeNull();
  });
});
