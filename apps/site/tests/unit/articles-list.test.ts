import { wordsFor } from "@app/core";
import { describe, expect, it } from "vitest";

import { articleContents, highlight, listHref, listQuery, listView, moreArticles, PAGE_SIZE, pagerNumbers, readingMinutes, splitLead, topicCounts } from "@/lib/articles-list";

import { sampleArticles } from "./sample-articles";

const ALL = sampleArticles();
const WORDS = wordsFor("en", "housemates");

describe("the Articles list's address", () => {
  it("reads the search, topic, page and order, and anything else as the default", () => {
    expect(listQuery({})).toEqual({ q: "", topic: null, page: 1, sort: "new" });
    expect(listQuery({ q: " bins ", topic: "charts", page: "3", sort: "az" })).toEqual({ q: "bins", topic: "charts", page: 3, sort: "az" });
    expect(listQuery({ q: "bins" }).sort).toBe("match");
    expect(listQuery({ page: "-2", sort: "nonsense" })).toEqual({ q: "", topic: null, page: 1, sort: "new" });
    expect(listQuery({ q: "x".repeat(200) }).q).toHaveLength(80);
  });

  it("writes only what differs from the default", () => {
    expect(listHref({ q: "", topic: null, page: 1, sort: "new" })).toBe("/articles");
    expect(listHref({ q: "bins out", topic: "sharing", page: 2, sort: "az" })).toBe("/articles?q=bins+out&topic=sharing&sort=az&page=2");
    expect(listHref({ q: "bins", topic: null, page: 1, sort: "match" })).toBe("/articles?q=bins");
  });
});

describe("a page of the list", () => {
  it("counts the topics in their own order, with their names", () => {
    expect(topicCounts(ALL, WORDS, {})).toEqual([
      { id: "sharing", label: "Sharing a house", count: 3 },
      { id: "charts", label: "Chore charts", count: 1 },
      { id: "compare", label: "Comparisons", count: 1 },
    ]);
  });

  it("names and orders the topics as the site's settings do, leaving out a topic with no article", () => {
    const settings = { topics: [{ slug: "compare", name: "Other apps" }, { slug: "money", name: "Money and bills" }] };
    expect(topicCounts(ALL, WORDS, settings)).toEqual([
      { id: "compare", label: "Other apps", count: 1 },
      { id: "sharing", label: "Sharing a house", count: 3 },
      { id: "charts", label: "Chore charts", count: 1 },
    ]);
  });

  it("puts the newest first, or A to Z, in the topic picked", () => {
    expect(listView(ALL, listQuery({})).items[0]!.slug).toBe(ALL[0]!.slug);
    expect(listView(ALL, listQuery({ sort: "az" })).items[0]!.title).toBe("A cleaning checklist for a shared house");
    const sharing = listView(ALL, listQuery({ topic: "sharing" }));
    expect(sharing.total).toBe(3);
    expect(sharing.items.every((a) => a.topic === "sharing")).toBe(true);
  });

  it("cuts the list into pages of 12, and a page past the end shows the last", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...ALL[0]!, slug: `a${i}`, writtenOn: `2026-11-${String(i + 1).padStart(2, "0")}` }));
    const third = listView(many, listQuery({ page: "3" }));
    expect(third).toMatchObject({ total: 30, page: 3, pages: 3, from: 25, to: 30 });
    expect(third.items).toHaveLength(30 - 2 * PAGE_SIZE);
    expect(listView(many, listQuery({ page: "9" })).page).toBe(3);
    expect(listView([], listQuery({}))).toMatchObject({ total: 0, pages: 1, from: 0, to: 0 });
  });

  it("numbers every page up to 7, then the ends and the pages either side, with gaps", () => {
    expect(pagerNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pagerNumbers(1, 9)).toEqual([1, 2, "gap", 9]);
    expect(pagerNumbers(5, 9)).toEqual([1, "gap", 4, 5, 6, "gap", 9]);
    expect(pagerNumbers(9, 9)).toEqual([1, "gap", 8, 9]);
  });

  it("marks what was searched for, in any case", () => {
    expect(highlight("Who takes the Bins out?", "bins")).toEqual([
      { text: "Who takes the ", hit: false },
      { text: "Bins", hit: true },
      { text: " out?", hit: false },
    ]);
    expect(highlight("No match here", "")).toEqual([{ text: "No match here", hit: false }]);
  });
});

describe("an article's page", () => {
  const body = "First lines.\n\n## The chores\n\nWords.\n\n## Week 1\n\n<ChoreChart size=\"4\" show=\"week\" week=\"1\" />\n\n## Week 1\n";

  it("splits the lead from the sections, and lists the sections with the anchors their headings get", () => {
    expect(splitLead(body).lead).toBe("First lines.");
    expect(splitLead(body).rest.startsWith("## The chores")).toBe(true);
    expect(splitLead("Only a lead.")).toEqual({ lead: "Only a lead.", rest: "" });
    expect(articleContents(body)).toEqual([
      { id: "the-chores", heading: "The chores" },
      { id: "week-1", heading: "Week 1" },
      { id: "week-1-1", heading: "Week 1" },
    ]);
  });

  it("takes at least 2 minutes to read, at 220 words a minute", () => {
    expect(readingMinutes("A few words.")).toBe(2);
    expect(readingMinutes("word ".repeat(1100))).toBe(5);
  });

  it("offers the same topic's articles next, then the newest of the rest", () => {
    const after = moreArticles(ALL, ALL[0]!);
    expect(after.map((a) => a.slug)).toEqual([ALL[1]!.slug, ALL[4]!.slug, ALL[2]!.slug]);
  });
});
