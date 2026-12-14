import { describe, expect, it } from "vitest";

import { DEFAULT_RULES } from "./domain";
import { guideFromRows, HOW_TOPICS, type GuideRow } from "./how-it-works";
import { LEGAL, PRIVACY_POLICY, TERMS } from "./legal";
import { listPages, newHouseFacts, PAGE_IDS, pageMarkdown, READING_PAGES, readingMarkdown } from "./pages";
import { parseDoc } from "./reply-format";
import { HELP_PAGE } from "./reports";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const house = { rules: { ...DEFAULT_RULES, timezone: "Europe/London", currency: "GBP" as const }, family: false, awayMakeup: 100 };

// The guide as the pages table might hold it: every topic, with a block of the house's numbers (the real words: apps/api/tests/db/guide.test.ts).
const rowOf = (topic: string, language: string, i: number): GuideRow => ({
  slug: topic.replace(/_/g, "-"),
  language,
  title: `${topic} (${language})`,
  meta: `About ${topic}`,
  topic: "how",
  position: i,
  shows_for: "everyone",
  body: `How ${topic} works.\n\n- The Stake is <Fact name="stake" />.<When house="family"> Never.</When>`,
});
const guide = guideFromRows(HOW_TOPICS.map((t, i) => rowOf(t, "en", i)), "en");

describe("Jonz's pages", () => {
  it("lists every guide topic, then Help, Privacy and Terms, once each, each with a title, what it covers and where to read it", () => {
    expect([...PAGE_IDS]).toEqual([...HOW_TOPICS, "help", "privacy", "terms"]);
    const pages = listPages(guide);
    expect(pages.map((p) => p.id)).toEqual([...PAGE_IDS]);
    for (const p of pages) {
      expect(p.title.trim(), p.id).not.toBe("");
      expect(p.about.trim(), p.id).not.toBe("");
      expect(p.url.startsWith(`${LEGAL.site}/`), p.id).toBe(true);
    }
    expect(pages.find((p) => p.id === "privacy")?.url).toBe(`${LEGAL.site}${LEGAL.privacyPath}`);
  });

  it("titles a guide topic as it's written in the reader's language, and leaves out one that isn't written", () => {
    const fr = guideFromRows([rowOf("stake", "fr", 1), rowOf("deal", "en", 2)], "fr");
    expect(listPages(fr).find((p) => p.id === "stake")).toMatchObject({ title: "stake (fr)", about: "About stake", url: `${LEGAL.site}/house/guide/stake` });
    expect(listPages(fr).map((p) => p.id)).toEqual(["deal", "stake", "help", "privacy", "terms"]);
  });

  it("reads every page as Markdown the app can draw", () => {
    for (const id of PAGE_IDS) {
      const md = pageMarkdown(id, { words, house, guide }) ?? "";
      expect(md, id).toMatch(/^# \S/);
      expect(parseDoc(md).length, id).toBeGreaterThan(1);
    }
  });

  it("reads a guide topic as the guide screen shows it, with the house's own numbers", () => {
    expect(pageMarkdown("stake", { words, house, guide })).toBe("# stake (en)\n\nHow stake works.\n\n- The Stake is £20.");
    const family = pageMarkdown("deal", { words: wordsFor("en", "family"), house: newHouseFacts("family", "Europe/London", "GBP"), guide });
    expect(family).toBe("# deal (en)\n\nHow deal works.\n\n- The Stake is £20. Never.");
    expect(pageMarkdown("deal", { words, house, guide: [] })).toBeNull();
  });

  it("reads Help, Privacy and Terms from the same words their screens show, so the two can't drift apart", () => {
    expect(READING_PAGES).toEqual({ help: HELP_PAGE, privacy: PRIVACY_POLICY, terms: TERMS });
    for (const [id, page] of Object.entries(READING_PAGES)) {
      const md = pageMarkdown(id as keyof typeof READING_PAGES, { words, house, guide: [] }) ?? "";
      expect(md).toBe(readingMarkdown(page));
      for (const s of page.sections) {
        expect(md, `${id}: ${s.heading}`).toContain(`## ${s.heading}\n\n${s.body}`);
        for (const l of s.links ?? []) expect(md, l.label).toContain(`[${l.label}](`);
      }
    }
  });

  it("gives an app path as a web address, for a reader outside the app", () => {
    const md = readingMarkdown(HELP_PAGE);
    expect(md).toContain(`(${LEGAL.site}/delete)`);
    expect(md).toContain(`(mailto:${LEGAL.email})`);
  });
});
