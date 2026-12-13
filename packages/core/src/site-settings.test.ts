import { describe, expect, it } from "vitest";

import { FRONT_DOOR_ARTICLES, START_ARTICLES } from "./site";
import {
  figureLine,
  picturesIn,
  readSiteSettings,
  SiteSettings,
  siteDoorArticles,
  sitePictureSrc,
  siteStartArticles,
  siteTopicName,
  siteTopics,
} from "./site-settings";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const PICTURE = "0b9f8c2e-4a1d-4c3b-9e2f-1a2b3c4d5e6f";

describe("the site's settings", () => {
  it("start with nothing set, so the site reads as the code has it", () => {
    expect(readSiteSettings({})).toEqual({});
    expect(readSiteSettings(null)).toEqual({});
    expect(readSiteSettings([1, 2])).toEqual({});
    expect(siteDoorArticles({})).toEqual(FRONT_DOOR_ARTICLES);
    expect(siteStartArticles({})).toEqual(START_ARTICLES);
  });

  it("keep every setting that reads right and leave out one that doesn't", () => {
    const saved = { articlesLead: "Plain answers.", doorArticles: ["Not An Address"], gone: true, startArticles: ["a", "b"] };
    expect(readSiteSettings(saved)).toEqual({ articlesLead: "Plain answers.", startArticles: ["a", "b"] });
  });

  it("refuse more than the front door has room for", () => {
    expect(SiteSettings.safeParse({ doorArticles: ["a", "b", "c", "d"] }).success).toBe(false);
    expect(SiteSettings.safeParse({ door: { en: { headline: "x".repeat(61) } } }).success).toBe(false);
    expect(SiteSettings.safeParse({ door: { fr: { closing: "  " } } }).success).toBe(false);
    expect(SiteSettings.safeParse({ doorPictures: { hero: "not-an-id" } }).success).toBe(false);
    expect(SiteSettings.safeParse({ door: { en: { headline: "Fair shares." } }, doorPictures: { ask: PICTURE } }).success).toBe(true);
  });

  it("use the chosen articles once set", () => {
    expect(siteDoorArticles({ doorArticles: ["a"] })).toEqual(["a"]);
    expect(siteStartArticles({ startArticles: [] })).toEqual([]);
  });
});

describe("topics", () => {
  it("are the code's three, in its order, with nothing set", () => {
    expect(siteTopics({}, words)).toEqual([
      { slug: "sharing", name: "Sharing a house" },
      { slug: "charts", name: "Chore charts" },
      { slug: "compare", name: "Comparisons" },
    ]);
  });

  it("put the settings' own first, renamed or new, then the code's they leave out", () => {
    const settings = { topics: [{ slug: "money", name: "Money and bills" }, { slug: "charts", name: "Charts" }] };
    expect(siteTopics(settings, words).map((t) => t.name)).toEqual(["Money and bills", "Charts", "Sharing a house", "Comparisons"]);
    expect(siteTopicName("charts", settings, words)).toBe("Charts");
    expect(siteTopicName("compare", settings, words)).toBe("Comparisons");
    expect(siteTopicName("moving-out", settings, words)).toBe("moving out");
  });
});

describe("pictures in an article", () => {
  it("are found by their Figure lines, each once", () => {
    const body = `Intro.\n\n${figureLine(PICTURE)}\n\nMore.\n\n<Figure picture="${PICTURE}" caption="Again" />\n<Figure src="/old.png" />`;
    expect(picturesIn(body)).toEqual([PICTURE]);
    expect(picturesIn("No pictures here.")).toEqual([]);
  });

  it("are read from the site's own address", () => {
    expect(figureLine(PICTURE)).toBe(`<Figure picture="${PICTURE}" caption="" />`);
    expect(sitePictureSrc(`${PICTURE}.png`)).toBe(`/files/picture/site-pictures/${PICTURE}.png`);
  });
});
