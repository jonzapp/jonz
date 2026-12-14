import {
  DEFAULT_RULES,
  formatMoney,
  guideFromRows,
  guideSections,
  guideWords,
  HOW_TOPICS,
  PASS_PRICES,
  pageBlockProblems,
  TOURS,
  tourStepWords,
  wordsFor,
  type GuidePage,
  type GuideRow,
  type HouseRules,
  type HowFacts,
  type HowTopic,
} from "@app/core";

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { adminClient, signedInUser, visitor, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk } from "@/tests/support/expect";
import { passSecondFactor } from "@/tests/support/mfa";

/**
 * The guide's pages, in the pages table since 14 December 2026 (kind
 * guide): every topic in English and French, published, read by anyone,
 * written by the server only, and kept out of the admin pages' articles
 * until the Site page shows a page's type. Their words hold the house's
 * numbers as blocks, filled in for each house as it reads them, so these
 * read them as a house would.
 */

const db = adminClient();
const COLUMNS = "slug, language, title, meta, topic, position, shows_for, body";
let rows: GuideRow[] = [];
let en: GuidePage[] = [];
let fr: GuidePage[] = [];

const words = wordsFor("en", "housemates");
const rules: HouseRules = { ...DEFAULT_RULES, timezone: "Europe/London", currency: "GBP" };
const facts: HowFacts = { rules, family: false, awayMakeup: 100 };

/** A topic's words for a house, as its guide shows them. */
const said = (topic: HowTopic, at: HowFacts = facts, as = at.family ? wordsFor("en", "family") : words) => guideWords(en.find((p) => p.id === topic)!, at, as);

beforeAll(async () => {
  const read = await visitor().from("pages").select(COLUMNS).eq("kind", "guide");
  rows = (read.data ?? []) as GuideRow[];
  en = guideFromRows(rows, "en");
  fr = guideFromRows(rows, "fr");
});

describe("the guide's pages", () => {
  it("are every topic, in English and in French, published, one place each", async () => {
    expect(en.map((p) => p.id).sort()).toEqual([...HOW_TOPICS].sort());
    expect(fr.every((p) => p.language === "fr")).toBe(true);
    expect(fr).toHaveLength(HOW_TOPICS.length);
    const { data } = await db.from("pages").select("state").eq("kind", "guide");
    expect(new Set(data!.map((r) => r.state))).toEqual(new Set(["published"]));
    expect(new Set(en.map((p) => p.position)).size).toBe(en.length);
  });

  it("hold only blocks that fill in, in both languages", () => {
    for (const row of rows) expect(pageBlockProblems(row.body), `${row.slug} ${row.language}`).toEqual([]);
  });

  it("say something real for every topic, in every kind of house", () => {
    for (const currency of ["GBP", "USD", "EUR", "CAD"] as const)
      for (const family of [false, true])
        for (const awayMakeup of [0, 50, 100])
          for (const stakeMinor of [0, 2000])
            for (const lang of ["en", "fr"] as const)
              for (const page of lang === "en" ? en : fr) {
                const text = guideWords(page, { rules: { ...rules, currency, stakeMinor }, family, awayMakeup }, wordsFor(lang, family ? "family" : "housemates"));
                expect(text.length, page.id).toBeGreaterThan(30);
                expect(text, page.id).not.toMatch(/undefined|NaN|null|\[object|<\/?(Fact|When|Tour|Words)\b/);
              }
  });

  it("use the house's own Stake, forfeits and hours", () => {
    const own = { ...facts, rules: { ...rules, stakeMinor: 1500, lateForfeitMinor: 50, missedForfeitMinor: 200, lateHours: 12, coverGraceHours: 2 } };
    for (const m of [1500, 50, 200, 250]) expect(said("stake", own)).toContain(formatMoney(m, "GBP", words));
    expect(said("late_and_missed", own)).toContain("12 hours");
    expect(said("late_and_missed", own)).toContain("2 hours");
    expect(said("late_and_missed", own)).toContain("comes back once to whoever missed it");
  });

  it("say there is nothing to pay in a house with no Stake", () => {
    const none = { ...facts, rules: { ...rules, stakeMinor: 0 } };
    expect(said("stake", none)).toMatch(/no Stake/);
    expect(said("late_and_missed", none)).not.toMatch(/£/);
    expect(said("covering", none)).not.toMatch(/forfeit/);
  });

  it("give the Pass's real prices in the house's currency, and its split for housemates only", () => {
    for (const currency of ["GBP", "USD"] as const) {
      const pass = said("house_pass", { ...facts, rules: { ...rules, currency } });
      expect(pass).toContain(formatMoney(PASS_PRICES[currency].yearly, currency, words));
      expect(pass).toContain(formatMoney(PASS_PRICES[currency].monthly, currency, words));
      expect(pass).toMatch(/Where the money goes|servers/);
    }
    expect(said("house_pass")).toMatch(/split/i);
    expect(said("house_pass", { ...facts, family: true })).not.toMatch(/split it/i);
  });

  it("say how time away is made up, as the house has it", () => {
    expect(said("time_away", { ...facts, awayMakeup: 0 })).toContain("not at all");
    expect(said("fair_shares", { ...facts, awayMakeup: 50 })).toContain("by half");
  });

  it("only talk about parents and kids in a family", () => {
    expect(said("family")).toMatch(/not a family/);
    expect(said("family", { ...facts, family: true })).toMatch(/parent’s OK/);
  });

  it("read each tab's page from its tour, so the guide and the tours say the same", () => {
    for (const step of TOURS.today.steps) expect(said("today")).toContain(tourStepWords("today", step, words).body);
    expect(said("house")).toContain(tourStepWords("setUp", TOURS.setUp.steps[0], words).body);
    for (const step of TOURS.record.steps) expect(said("house")).toContain(tourStepWords("record", step, words).body);
  });

  it("start with a page for each of the four tabs, Settings last, and list the Stake for housemates and families for a family", () => {
    const housemates = guideSections(en, false, words);
    expect(housemates[0].pages.map((p) => p.id)).toEqual(["today", "week", "house", "settings"]);
    const listed = (family: boolean) => guideSections(en, family, words).flatMap((s) => s.pages.map((p) => p.id));
    expect(listed(false)).toContain("stake");
    expect(listed(false)).not.toContain("family");
    expect(listed(true)).toContain("family");
    expect(listed(true)).not.toContain("settle_up");
  });

  it("never talk about the tools Jonz reads with", () => {
    for (const page of en) expect(said(page.id), page.id).not.toMatch(/\bread\b gives|why_john|settle_up\)|\(see /);
  });
});

describe("who reads and writes the guide's pages", () => {
  let owner: Actor;
  let housemate: Actor;

  // Each test's people are removed after it (tests/db/setup.ts), so each gets its own.
  beforeEach(async () => {
    owner = await signedInUser("Owner");
    housemate = await signedInUser("Housemate");
    expectOk(await db.from("app_owners").insert({ user_id: owner.userId }));
    await passSecondFactor(owner);
  });

  it("anyone reads them, signed in or not", async () => {
    for (const reader of [visitor(), housemate.db]) {
      const { data } = await reader.from("pages").select("slug").eq("kind", "guide").eq("language", "en");
      expect(data, "a reader").toHaveLength(HOW_TOPICS.length);
    }
  });

  it("nobody but the server writes them, the owner included until the Site page shows a page's type", async () => {
    const [stake] = (await db.from("pages").select("id").eq("kind", "guide").eq("slug", "stake").eq("language", "en")).data!;
    for (const writer of [visitor(), housemate.db, owner.db]) expectDenied(await writer.from("pages").update({ title: "Changed" }).eq("id", stake.id));
    expect((await owner.db.rpc("owner_page", { p_id: stake.id })).data).toBeNull();
    const saved = await owner.db.rpc("save_page", {
      p_id: stake.id, p_slug: "stake", p_title: "Changed", p_name: "Changed", p_meta: "Changed", p_about: "Changed",
      p_topic: "money", p_body: "Words.", p_state: "published", p_written_on: "2026-12-14", p_shows_updated: false,
    });
    expect(saved.error?.message).toBe("not_found");
    expect((await owner.db.rpc("delete_page", { p_id: stake.id })).error?.message).toBe("not_found");
    const { data } = await owner.db.rpc("owner_pages_page", { p_q: "stake" });
    expect((data ?? []).map((r) => r.slug)).not.toContain("stake");
  });

  it("an article may take a guide page's address: they live apart", async () => {
    const res = await db.from("pages").insert({ slug: "stake", title: "x", name: "x", meta: "x", about: "x", topic: "money", body: "x", written_on: "2026-12-14" }).select("id").single();
    expectOk(res);
    await db.from("pages").delete().eq("id", res.data!.id);
  });
});
