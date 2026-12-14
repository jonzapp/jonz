import { describe, expect, it } from "vitest";

import { DEFAULT_RULES, type HouseRules } from "./domain";
import {
  guideFromRows,
  guideSections,
  guideSlug,
  guideWords,
  HOW_TOPICS,
  isHowTopic,
  pageLanguage,
  topicOfSlug,
  type GuideRow,
  type HowFacts,
} from "./how-it-works";
import { formatMoney } from "./money";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");

const rules: HouseRules = {
  ...DEFAULT_RULES,
  timezone: "Europe/London",
  currency: "GBP",
};
const facts: HowFacts = { rules, family: false, awayMakeup: 100 };

// A few rows as the pages table holds them; the guide's own words are the database's (apps/api/tests/db/guide.test.ts).
const row = (slug: string, language: string, position: number, more: Partial<GuideRow> = {}): GuideRow => ({
  slug,
  language,
  title: `${slug} in ${language}`,
  meta: `What ${slug} covers`,
  topic: "how",
  position,
  shows_for: "everyone",
  body: `Words for ${slug}.`,
  ...more,
});
const ROWS: GuideRow[] = [
  row("today", "en", 1, { topic: "start" }),
  row("today", "fr", 1, { topic: "start" }),
  row("fair-shares", "en", 3),
  row("stake", "en", 2, { topic: "money", shows_for: "housemates" }),
  row("stake", "fr", 2, { topic: "money", shows_for: "housemates" }),
  row("family", "en", 4, { topic: "family", shows_for: "family" }),
];

describe("the guide as written", () => {
  it("reads each page in the reader's language, in English where it isn't written in theirs, first to last", () => {
    const fr = guideFromRows(ROWS, "fr");
    expect(fr.map((p) => [p.id, p.language])).toEqual([
      ["today", "fr"],
      ["stake", "fr"],
      ["fair_shares", "en"],
      ["family", "en"],
    ]);
    expect(guideFromRows([...ROWS].reverse(), "fr").map((p) => p.language)).toEqual(["fr", "fr", "en", "en"]);
    expect(guideFromRows(ROWS, "en").every((p) => p.language === "en")).toBe(true);
  });

  it("leaves out a row that isn't a guide topic, or isn't in a language the guide has", () => {
    const odd = [row("not-a-topic", "en", 9), row("deal", "de", 9), row("deal", "en", 9, { topic: "nowhere" }), row("points", "en", 9)];
    expect(guideFromRows(odd, "en").map((p) => p.id)).toEqual(["points"]);
  });

  it("lists a house's pages by section, labelled in its words: the Stake for housemates, families for a family", () => {
    const pages = guideFromRows(ROWS, "en");
    const housemates = guideSections(pages, false, words);
    expect(housemates.map((s) => s.label)).toEqual([words("door.guide.section.start"), words("door.guide.section.how"), words("door.guide.section.money")]);
    expect(housemates.flatMap((s) => s.pages.map((p) => p.id))).toEqual(["today", "fair_shares", "stake"]);
    const family = guideSections(pages, true, wordsFor("en", "family"));
    expect(family.flatMap((s) => s.pages.map((p) => p.id))).toEqual(["today", "fair_shares", "family"]);
    expect(family.at(-1)?.label).toBe(wordsFor("en", "family")("door.guide.section.family"));
  });

  it("fills in a page's blocks with the house's own numbers", () => {
    const [page] = guideFromRows([row("stake", "en", 1, { topic: "money", body: 'The Stake is <Fact name="stake" />.<When house="family"> Never.</When>' })], "en");
    expect(guideWords(page, { ...facts, rules: { ...rules, stakeMinor: 1500 } }, words)).toBe(`The Stake is ${formatMoney(1500, "GBP", words)}.`);
  });

  it("reads anyone in a language the pages aren't written in in English", () => {
    expect(pageLanguage("fr")).toBe("fr");
    expect(pageLanguage("en-XA")).toBe("en");
    expect(pageLanguage("de")).toBe("en");
  });
});

describe("a guide page's address", () => {
  it("is its topic in the pages table's manner, and back", () => {
    expect(guideSlug("fair_shares")).toBe("fair-shares");
    expect(guideSlug("deal")).toBe("deal");
    for (const t of HOW_TOPICS) expect(topicOfSlug(guideSlug(t))).toBe(t);
    expect(topicOfSlug("fair_shares")).toBe("fair_shares");
    expect(topicOfSlug("nope")).toBeNull();
  });

  it("knows a topic from anything else in an address", () => {
    expect(isHowTopic("covering")).toBe(true);
    expect(isHowTopic("nope")).toBe(false);
  });
});
