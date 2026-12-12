import { DOOR, FRONT_DOOR_ARTICLES, SIGN_IN, signInPath, type SiteResponse } from "@app/core";
import { describe, expect, it } from "vitest";

import { doorArticles, frontDoor, siteFoot, siteNav } from "@/lib/front-door";

import { sampleArticles } from "./sample-articles";

const ALL = sampleArticles();
const CODED: SiteResponse = { settings: {}, pictures: {} };

describe("the front door", () => {
  it("starts a house or a family through sign-in, as the app's front door does", () => {
    const door = frontDoor("en", ALL, CODED);
    expect(door.sides.housemates.start.href).toBe(signInPath(DOOR.start));
    expect(door.sides.family.start.href).toBe(signInPath(DOOR.startFamily));
    expect(door.invite.href).toBe(signInPath(DOOR.invite));
    expect(siteNav("en").signIn.href).toBe(SIGN_IN);
  });

  it("says each side's own headline, in each language", () => {
    expect(frontDoor("en", ALL, CODED).sides.housemates.headline).toBe("Who’s on what this week.");
    expect(frontDoor("en", ALL, CODED).sides.family.headline).toBe("Chores that earn pocket money.");
    expect(frontDoor("fr", ALL, CODED).sides.housemates.headline).toBe("Qui fait quoi cette semaine.");
  });

  it("shows the three chosen articles, each as its sign, and never a line its title already says", () => {
    const cards = doorArticles(ALL, {});
    expect(cards.map((card) => card.href)).toEqual(FRONT_DOOR_ARTICLES.map((slug) => `/articles/${slug}`));
    expect(cards[1].sign).toBe("Chore chart for 4 housemates");
    for (const card of cards) if (card.meta) expect(card.title).not.toContain(card.meta);
  });

  it("leaves out a chosen article that isn't published, and says All articles while there are none to count", () => {
    expect(doorArticles(ALL.filter((a) => a.slug !== FRONT_DOOR_ARTICLES[0]), {}).map((card) => card.href)).toEqual(FRONT_DOOR_ARTICLES.slice(1).map((slug) => `/articles/${slug}`));
    expect(frontDoor("en", ALL, CODED).articles.all.label).toBe("All 5 articles");
    expect(frontDoor("en", [], CODED).articles.all.label).toBe("All articles");
    expect(frontDoor("en", [], CODED).articles.cards).toEqual([]);
  });

  it("says what the site's settings say, each language on its own, and the code's words for what they leave out", () => {
    const site: SiteResponse = {
      settings: { door: { en: { headline: "Fair shares, every week.", lead: "Jonz deals the Johns.", closing: "Free for every house." } }, doorArticles: [ALL[2]!.slug] },
      pictures: {},
    };
    const en = frontDoor("en", ALL, site);
    expect(en.sides.housemates.headline).toBe("Fair shares, every week.");
    expect(en.sides.housemates.lead).toBe("Jonz deals the Johns.");
    expect(en.sides.family.headline).toBe("Chores that earn pocket money.");
    expect(en.free).toBe("Free for every house.");
    expect(en.articles.cards.map((card) => card.href)).toEqual([`/articles/${ALL[2]!.slug}`]);
    expect(frontDoor("fr", ALL, site).sides.housemates.headline).toBe("Qui fait quoi cette semaine.");
    expect(siteFoot("en", ALL, site.settings).columns[2]!.links[0]!.href).toBe(`/articles/${ALL[2]!.slug}`);
  });

  it("shows a phone picture the settings chose from Pictures, and the code's where it's gone", () => {
    const id = "7f1c8a52-3b9e-4d2a-9c11-0a5e6f7d8b90";
    const gone = "0b6e2f8c-1d3a-4e5b-8f7a-9c0d1e2f3a4b";
    const site: SiteResponse = {
      settings: { doorPictures: { hero: id, family: gone } },
      pictures: { [id]: { src: "/files/picture/site-pictures/a.webp", alt: "Today", width: 1080, height: 2340 } },
    };
    const door = frontDoor("en", ALL, site);
    expect(door.sides.housemates.phone).toBe("/files/picture/site-pictures/a.webp");
    expect(door.sides.family.phone).toBe("/site-assets/phones/family.webp");
    expect(door.how.cards.map((card) => card.phone)).toEqual(["/site-assets/phones/ask.webp", "/site-assets/phones/today.webp", "/site-assets/phones/family.webp"]);
  });

  it("links every column of the foot somewhere", () => {
    for (const column of siteFoot("fr", ALL, {}).columns) {
      expect(column.links.length).toBeGreaterThan(0);
      for (const link of column.links) expect(link.href).toMatch(/^\//);
    }
  });
});
