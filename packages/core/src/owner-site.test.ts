import { describe, expect, it } from "vitest";

import { ARTICLE_TOPICS } from "./articles";
import { ARTICLE_FACETS, articleFacets } from "./owner-articles";
import { fileSize, newTopic, PICTURE_FACETS, pictureName, pictureShape, siteSettingsProblem, tidySettings } from "./owner-site";

describe("the pictures list", () => {
  it("filters by whether a page shows the picture", () => {
    expect(PICTURE_FACETS[0].options.map((o) => o.value)).toEqual(["any", "yes", "no"]);
  });

  it("says a file's size and shape in words", () => {
    expect(fileSize(0)).toBe("1 KB");
    expect(fileSize(640 * 1024)).toBe("640 KB");
    expect(fileSize(1024 * 1024 - 1)).toBe("1024 KB");
    expect(fileSize(1.25 * 1024 * 1024)).toBe("1.3 MB");
    expect(pictureShape({ width: 1080, height: 2340 })).toBe("1080 × 2340");
  });

  it("names a new picture after its file, without the folder, the ending or the dashes", () => {
    expect(pictureName("today-on-a-phone.png")).toBe("today on a phone");
    expect(pictureName("C:\\shots\\Ask_Jonz  setup.WEBP")).toBe("Ask Jonz setup");
    expect(pictureName(".png")).toBe("Picture");
    expect(pictureName(`${"a".repeat(100)}.jpg`)).toHaveLength(80);
  });
});

describe("the site settings form", () => {
  it("takes out every line left empty, so the site says the code's own there", () => {
    expect(
      tidySettings({
        door: { en: { headline: "  Fair shares.  ", lead: " " }, fr: { closing: "" } },
        doorArticles: ["a", ""],
        articlesLead: "",
        search: { doorTitle: "" },
      }),
    ).toEqual({ door: { en: { headline: "Fair shares." } }, doorArticles: ["a"] });
    expect(tidySettings({})).toEqual({});
  });

  it("won't save two topics with one name, or a line the site can't take", () => {
    expect(siteSettingsProblem({ topics: [{ slug: "a", name: "Money" }, { slug: "b", name: "money " }] })).toBe("topicTwice");
    expect(siteSettingsProblem({ articlesLead: "x".repeat(400) })).toBe("unreadable");
    expect(siteSettingsProblem({ topics: [{ slug: "money", name: "Money and bills" }] })).toBeNull();
  });

  it("makes a new topic's address from its name, once, never one already taken", () => {
    expect(newTopic(" Money and bills ", [])).toEqual({ slug: "money-and-bills", name: "Money and bills" });
    expect(newTopic("Money and bills", ["money-and-bills"]).slug).toBe("money-and-bills-2");
    expect(newTopic("!!!", []).slug).toBe("topic");
  });

  it("offers the site's topics as the articles list's filter, by their names, in their order", () => {
    const [topic, state] = articleFacets([{ slug: "money", name: "Money and bills" }, { slug: "sharing", name: "Sharing a house" }]);
    expect(topic.options.map((o) => o.label)).toEqual(["Any topic", "Money and bills", "Sharing a house"]);
    expect(state.key).toBe("state");
    expect(ARTICLE_FACETS[0].options.slice(1).map((o) => o.value)).toEqual([...ARTICLE_TOPICS]);
  });
});
