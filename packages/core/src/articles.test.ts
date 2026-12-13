import { describe, expect, it } from "vitest";

import { articleFacts, articleFromRow, articlePath, articlePlainText, articleProblems, articleSnippet, longDay, topicLabel, type ArticleRow } from "./articles";
import { chartAnchor, CHART_SIZES, chartSpreadLine, chartTable, isChartSize, movedAnchor } from "./chore-charts";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");

const ROW: ArticleRow = {
  slug: "who-takes-the-bins-out",
  title: "Who takes the bins out?",
  name: "The bins",
  meta: "The job everyone forgets",
  about: "A fair way to share the bins.",
  topic: "sharing",
  written_on: "2026-12-12",
  shows_updated: false,
  updated_at: "2026-12-20T09:30:00+00:00",
};

describe("an article from the database", () => {
  it("says when it last changed only when it's set to", () => {
    expect(articleFromRow(ROW).updatedOn).toBeNull();
    expect(articleFromRow({ ...ROW, shows_updated: true }).updatedOn).toBe("2026-12-20");
    expect(articleFromRow(ROW).writtenOn).toBe("2026-12-12");
  });

  it("is at its own address under /articles", () => {
    expect(articlePath(ROW.slug)).toBe("/articles/who-takes-the-bins-out");
  });

  it("names its topic, or reads an unknown one as its words", () => {
    expect(topicLabel("charts", words)).toBe("Chore charts");
    expect(topicLabel("money-and-bills", words)).toBe("money and bills");
  });
});

describe("a search's snippet", () => {
  const body = 'Bins are **the** job.\n\n## Who\n\n<ChoreChart size="4" show="jobs" />\n\nSee [the split](/tools/chore-split) for the bins, which go out on Tuesday nights in most streets.';

  it("reads the words without blocks, marks or link addresses, each heading a sentence", () => {
    expect(articlePlainText(body)).toBe("Bins are the job. Who. See the split for the bins, which go out on Tuesday nights in most streets.");
    expect(articlePlainText("## Why?\n\nBecause.")).toBe("Why? Because.");
  });

  it("is the words around the first match, more after it than before, cut at whole words", () => {
    expect(articleSnippet(body, "tuesday", 12)).toBe("…out on Tuesday nights in most…");
    expect(articleSnippet(body, "BINS", 8)).toBe("Bins are the…");
  });

  it("is null when the words aren't there, or nothing was looked for", () => {
    expect(articleSnippet(body, "dishwasher")).toBeNull();
    expect(articleSnippet(body, "  ")).toBeNull();
  });
});

describe("an article's diagrams in its words", () => {
  const article = { title: "T", name: "N", meta: "M", about: "A" };
  it("are fine when they exist, and a problem when they don't", () => {
    expect(articleProblems({ ...article, body: 'Words.\n\n<Diagram name="turns-vs-points" size="4" />' })).toEqual([]);
    expect(articleProblems({ ...article, body: 'Words.\n\n<Diagram name="pie" />' })).toEqual(['There\'s no diagram called "pie".']);
  });
});

describe("the numbers an article quotes", () => {
  it("are a new house's, in dollars", () => {
    const facts = articleFacts(words);
    expect(facts.stake).toBe("$20");
    expect(facts.passYearly).toBe("$39.99");
  });

  it("writes a day as the articles do", () => {
    expect(longDay("2026-12-01")).toBe("1 December 2026");
  });
});

describe("a chore chart", () => {
  it("has a chart for each size from 2 to 6, and none for others", () => {
    expect(CHART_SIZES.every(isChartSize)).toBe(true);
    expect(isChartSize(7)).toBe(false);
  });

  it("lists more jobs for a bigger house", () => {
    expect(chartTable(2, "jobs").rows.length).toBeLessThan(chartTable(6, "jobs").rows.length);
    expect(chartTable(4, "jobs").head).toEqual(["Job", "When", "Points"]);
  });

  it("gives every week's jobs to the house's own people, in day order", () => {
    for (const size of CHART_SIZES) {
      const names = chartTable(size, "points").rows.map((r) => r[0]);
      expect(names).toHaveLength(size);
      for (const week of [1, 2, 3, 4]) {
        const { rows } = chartTable(size, "week", week);
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) expect(names).toContain(row[2]);
      }
    }
  });

  it("has no jobs in a week past the month", () => {
    expect(chartTable(4, "week", 5).rows).toEqual([]);
    expect(chartTable(4, "week", 0).rows).toEqual([]);
  });

  it("says how even the month came out", () => {
    for (const size of CHART_SIZES) expect(chartSpreadLine(size)).toMatch(/^(Everyone does \d+ points|Over the month everyone does between \d+ and \d+ points)/);
  });
  it("opens each size's month at its own place in the article", () => {
    expect(chartAnchor(3)).toBe("for-3-housemates");
  });

  it("opens a size's old address on that size's month, and any other old address at the top", () => {
    expect(movedAnchor("chore-chart-for-3-housemates")).toBe("#for-3-housemates");
    expect(movedAnchor("chore-chart-for-9-housemates")).toBe("");
    expect(movedAnchor("how-to-split-chores")).toBe("");
  });
});

describe("an article's words", () => {
  const ROTA = 'Says "rota": only "cleaning rota", in the title, the lines and the first paragraph.';
  const fine = { title: "Who takes the bins out?", name: "The bins", meta: "Jobs with no set day", about: "Bins.", body: "Words.\n\n## A heading\n\n| Job | Day |\n| --- | --- |\n| Bins | Tue |\n\n![A picture](/x.png)" };

  it("keep to the house's words, a phone's line and a phone's width", () => {
    expect(articleProblems(fine)).toEqual([]);
    expect(articleProblems({ ...fine, meta: "The best chore app" })).toEqual(['Says "chore app".']);
    expect(articleProblems({ ...fine, body: "A house rota! 🧹" })).toEqual([ROTA, "Has an exclamation mark.", "Has an emoji."]);
    expect(articleProblems({ ...fine, body: "## A heading far too long for a small phone" })).toEqual(['The heading "A heading far too long for a small phone" is longer than 31 letters.']);
    expect(articleProblems({ ...fine, body: "| A | B | C | D |\n| - | - | - | - |" })).toEqual(["A table has more than 3 columns."]);
  });

  it("say cleaning rota only at the top, where British searchers look for it", () => {
    const uk = { ...fine, title: "How to make a fair cleaning rota", name: "Cleaning rota", meta: "For a cleaning rota", about: "A cleaning rota for a shared house.", body: "A cleaning rota is a chart.\n\n## The jobs\n\nWords." };
    expect(articleProblems(uk)).toEqual([]);
    expect(articleProblems({ ...uk, body: `${uk.body}\n\nPin the cleaning rota up.` })).toEqual([ROTA]);
    expect(articleProblems({ ...uk, title: "A fair rota" })).toEqual([ROTA]);
    expect(articleProblems({ ...uk, about: "Rotas for a shared house." })).toEqual([ROTA]);
  });
});
