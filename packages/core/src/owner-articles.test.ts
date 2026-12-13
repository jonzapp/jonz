import { describe, expect, it } from "vitest";

import { ARTICLE_STATES, ARTICLE_TOPICS } from "./articles";
import {
  ARTICLE_FACETS,
  ARTICLE_STATE_LABEL,
  articleFieldProblems,
  fieldsOf,
  newArticleFields,
  previewPage,
  slugFrom,
  type ArticleFields,
  type OwnerArticle,
} from "./owner-articles";

const fields = (more: Partial<ArticleFields> = {}): ArticleFields => ({
  slug: "split-the-bills",
  title: "How do we split the bills?",
  name: "Splitting the bills",
  meta: "Who pays what",
  about: "A plain answer for a shared house.",
  topic: "sharing",
  body: "## The short answer\n\nBy room.",
  state: "draft",
  writtenOn: "2026-12-12",
  showsUpdated: false,
  ...more,
});

describe("the admin list's filters", () => {
  it("offer every topic by its name and every state", () => {
    const [topic, state] = ARTICLE_FACETS;
    expect(topic.options.map((o) => o.value)).toEqual(["any", ...ARTICLE_TOPICS]);
    expect(topic.options[1].label).toBe("Sharing a house");
    expect(state.options.map((o) => o.value)).toEqual(["any", ...ARTICLE_STATES]);
    expect(Object.keys(ARTICLE_STATE_LABEL)).toEqual([...ARTICLE_STATES]);
  });
});

describe("a new article", () => {
  it("is an empty draft on the first topic, written today", () => {
    expect(newArticleFields("2026-12-12")).toEqual({
      slug: "",
      title: "",
      name: "",
      meta: "",
      about: "",
      topic: "sharing",
      body: "",
      state: "draft",
      writtenOn: "2026-12-12",
      showsUpdated: false,
    });
  });
});

describe("an article opened in the editor", () => {
  it("keeps every field save_article takes, and nothing else", () => {
    const opened: OwnerArticle = { id: "a1", oldSlugs: ["old"], updatedAt: "2026-12-12T10:00:00Z", ...fields({ state: "published" }), writtenOn: "2026-12-12" };
    expect(fieldsOf(opened)).toEqual(fields({ state: "published" }));
  });
});

describe("an address from a title", () => {
  it("is small letters and numbers with single dashes", () => {
    expect(slugFrom("How do we split bills?")).toBe("how-do-we-split-bills");
    expect(slugFrom("  A chore chart for 4 housemates  ")).toBe("a-chore-chart-for-4-housemates");
    expect(slugFrom("Who’s turn is it? Don't ask")).toBe("whos-turn-is-it-dont-ask");
    expect(slugFrom("Café rules: the déjà vu")).toBe("cafe-rules-the-deja-vu");
  });

  it("is empty for a title with no letters or numbers", () => {
    expect(slugFrom("")).toBe("");
    expect(slugFrom("?!")).toBe("");
  });

  it("is cut at a dash to fit", () => {
    const long = slugFrom("word ".repeat(30));
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("-")).toBe(false);
    expect(slugFrom("a".repeat(100))).toHaveLength(80);
  });
});

describe("what stops a save", () => {
  it("is nothing for a whole draft", () => {
    expect(articleFieldProblems(fields(), false)).toEqual([]);
  });

  it("names each empty field and the tab it's on", () => {
    expect(articleFieldProblems(fields({ title: " ", name: "", meta: "", about: "" }), false)).toEqual([
      "Give it a title.",
      "Give it a short name, on Sharing.",
      "Give it its one line, on Sharing.",
      "Say what it’s about for search and sharing, on Sharing.",
    ]);
  });

  it("refuses an address the site can't use, or the preview's", () => {
    for (const slug of ["", "Split", "split--bills", "-split", "split bills", "preview"]) {
      expect(articleFieldProblems(fields({ slug }), false), slug).toHaveLength(1);
    }
  });

  it("holds publishing to the house's words, but not a draft", () => {
    const loud = fields({ body: "## The short answer\n\nUse a chore app!" });
    expect(articleFieldProblems(loud, false)).toEqual([]);
    expect(articleFieldProblems(loud, true)).toEqual(['Says "chore app".', "Has an exclamation mark."]);
  });
});

describe("a preview", () => {
  it("is the article as the site draws it, written and updated today when not said", () => {
    expect(previewPage(fields({ writtenOn: null, showsUpdated: true }), "2026-12-13")).toEqual({
      slug: "split-the-bills",
      title: "How do we split the bills?",
      name: "Splitting the bills",
      meta: "Who pays what",
      about: "A plain answer for a shared house.",
      topic: "sharing",
      body: "## The short answer\n\nBy room.",
      writtenOn: "2026-12-13",
      updatedOn: "2026-12-13",
    });
    expect(previewPage(fields(), "2026-12-13")).toMatchObject({ writtenOn: "2026-12-12", updatedOn: null });
  });
});
