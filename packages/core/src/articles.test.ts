import { describe, expect, it } from "vitest";

import { chartHouse, chartSpread, CHART_SIZES } from "./article-charts";
import { articleGroups, articleListMarkdown, articles, findArticle } from "./article-list";
import { ARTICLE_GROUPS, ARTICLE_SLUGS, articleFacts, articlePath, ARTICLES_PATH, chartSlug, longDay, writtenOn } from "./articles";
import { SIGN_IN } from "./auth-paths";
import { CHORE_SPLIT_PATH, splitChores } from "./chore-split";
import { HOUSE_RULES_PATH } from "./house-rules-maker";
import { publicPages } from "./public-pages";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const all = articles(words);

/** Every piece of an article a reader sees. */
function text(a: (typeof all)[number]): string[] {
  return [a.title, a.about, a.name, a.meta, a.updated, a.lead, ...a.sections.flatMap((s) => [s.heading, s.body, ...(s.links ?? []).map((l) => l.label)])];
}

/** Every link in an article: in its words and under its sections. */
function links(a: (typeof all)[number]): string[] {
  const inWords = [a.lead, ...a.sections.map((s) => s.body)].flatMap((body) => [...body.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!));
  return [...inWords, ...a.sections.flatMap((s) => (s.links ?? []).map((l) => l.href))];
}

describe("the articles", () => {
  it("are thirteen, each at its own address in the words people search", () => {
    expect(all).toHaveLength(13);
    expect(new Set(all.map((a) => a.slug)).size).toBe(all.length);
    for (const a of all) expect(a.slug, a.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)+$/);
    for (const slug of Object.values(ARTICLE_SLUGS)) expect(findArticle(slug, words)?.slug).toBe(slug);
    for (const size of CHART_SIZES) expect(findArticle(chartSlug(size), words)?.title).toBe(`A fair chore chart for ${size} housemates`);
  });

  it("each say when they were written, or when their facts were checked", () => {
    for (const a of all) expect(a.updated, a.slug).toMatch(/^(Written|Checked) \d{1,2} [A-Z][a-z]+ \d{4}$/);
    expect(writtenOn("2026-12-12")).toBe("Written 12 December 2026");
    expect(longDay("2027-01-05")).toBe("5 January 2027");
    for (const a of all) {
      expect(a.on, a.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(a.updated, a.slug).toContain(longDay(a.on));
    }
    expect(findArticle(ARTICLE_SLUGS.compare, words)?.updated).toMatch(/^Checked /);
  });

  it("each have a row in the list that keeps to one line: a short name and line", () => {
    for (const a of all) {
      expect(a.name.length, a.slug).toBeLessThanOrEqual(24);
      expect(a.meta.length, a.slug).toBeLessThanOrEqual(37);
    }
    expect(findArticle(chartSlug(4), words)?.meta).toBe(`${chartHouse(4).chores.length} jobs over four weeks`);
  });

  it("each answer in a line short enough for a search result, then a lead, then sections with short headings", () => {
    for (const a of all) {
      expect(a.about.length, a.slug).toBeGreaterThan(40);
      expect(a.about.length, a.slug).toBeLessThanOrEqual(160);
      expect(a.lead.trim(), a.slug).not.toBe("");
      expect(a.sections.length, a.slug).toBeGreaterThanOrEqual(3);
      for (const s of a.sections) {
        expect(s.body.trim(), `${a.slug}: ${s.heading}`).not.toBe("");
        // A section's heading is one line on a 320 phone, as Help's longest is.
        expect(s.heading.length, `${a.slug}: ${s.heading}`).toBeLessThanOrEqual(31);
      }
    }
  });

  it("keep every table to three columns, so it reads on a 320 phone", () => {
    for (const a of all) {
      for (const s of a.sections) {
        for (const line of s.body.split("\n").filter((l) => l.startsWith("|"))) {
          expect(line.split("|").length - 2, `${a.slug}: ${s.heading}`).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it("keep to the house's words: no chore app, no rota, no exclamation marks, no emoji", () => {
    for (const a of all) {
      for (const line of text(a)) {
        expect(line, a.slug).not.toMatch(/chore app/i);
        expect(line, a.slug).not.toMatch(/\brotas?\b/i);
        expect(line, a.slug).not.toContain("!");
        expect(line, a.slug).not.toMatch(/\p{Extended_Pictographic}/u);
      }
    }
  });

  it("link only to pages anyone can open, or to signing in, and name their sources", () => {
    const open = new Set(publicPages(words).map((p) => p.path));
    for (const a of all) {
      for (const href of links(a)) {
        if (href.startsWith("/")) expect(open.has(href) || href.split("?")[0] === SIGN_IN, `${a.slug}: ${href}`).toBe(true);
        else expect(href, a.slug).toMatch(/^(https:\/\/|mailto:)/);
      }
    }
    for (const slug of [ARTICLE_SLUGS.notDoing, ARTICLE_SLUGS.compare]) {
      expect(links(findArticle(slug, words)!).some((href) => href.startsWith("https://")), slug).toBe(true);
    }
  });

  it("each give a way to start: a house in Jonz, or a free tool that carries its chores into one", () => {
    const starts = (href: string) => href.startsWith(SIGN_IN) || href === CHORE_SPLIT_PATH || href === HOUSE_RULES_PATH;
    for (const a of all) expect(links(a).some(starts), a.slug).toBe(true);
  });

  it("find nothing at an address that isn't one", () => {
    expect(findArticle("", words)).toBeNull();
    expect(findArticle("chore-chart-for-7-housemates", words)).toBeNull();
    expect(findArticle("../help", words)).toBeNull();
  });
});

describe("the list of articles", () => {
  it("puts every article in one group, in the list's order", () => {
    const groups = articleGroups(words);
    expect(groups.map((g) => g.group)).toEqual([...ARTICLE_GROUPS]);
    expect(groups.flatMap((g) => g.articles)).toEqual(all);
    for (const g of groups) expect(g.articles.length, g.group).toBeGreaterThan(0);
    expect(groups.map((g) => g.label)).toEqual(["Sharing a house", "Chore charts", "Comparisons"]);
  });

  it("reads as Markdown with each article linked and its line beside it", () => {
    const md = articleListMarkdown(words);
    expect(md.startsWith(`# ${words("door.articles.title")}\n\n${words("door.articles.lead")}`)).toBe(true);
    for (const a of all) expect(md).toContain(`- [${a.title}](${articlePath(a.slug)}): ${a.about}`);
    expect(articlePath("x-y")).toBe(`${ARTICLES_PATH}/x-y`);
  });
});

describe("the chore charts", () => {
  it("grow with the house: more people, more jobs", () => {
    const counts = CHART_SIZES.map((size) => chartHouse(size).chores.length);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]!);
    for (const size of CHART_SIZES) expect(chartHouse(size).people).toHaveLength(size);
  });

  it("share the points out within a couple of points over four weeks, whatever the size", () => {
    for (const size of CHART_SIZES) {
      const { most, fewest } = chartSpread(splitChores(chartHouse(size), words));
      expect(most - fewest, `${size} housemates`).toBeLessThanOrEqual(2);
      expect(fewest, `${size} housemates`).toBeGreaterThan(0);
    }
  });

  it("say the spread the chart shows", () => {
    const four = findArticle(chartSlug(4), words)!;
    const { most, fewest } = chartSpread(splitChores(chartHouse(4), words));
    expect(four.sections.map((s) => s.body).join("\n")).toContain(String(most));
    expect(four.sections.map((s) => s.body).join("\n")).toContain(String(fewest));
  });

  it("spread nothing between nobody's totals", () => {
    expect(chartSpread([{ id: "a", name: "A", total: 5 } as never])).toEqual({ most: 5, fewest: 5 });
  });
});

describe("the numbers the articles quote", () => {
  it("are a new house's, in dollars, as the open guide gives them", () => {
    expect(articleFacts(words)).toEqual({
      stake: "$20",
      late: "$1",
      missed: "$3",
      passYearly: "$39.99",
      exampleOwed: "$4",
      exampleEach: "$1.33",
    });
    const money = findArticle(ARTICLE_SLUGS.money, words)!;
    expect(money.sections.map((s) => s.body).join("\n")).toContain("$1.33");
  });
});
