import { DOOR, FRONT_DOOR_ARTICLES, SIGN_IN, signInPath } from "@app/core";
import { describe, expect, it } from "vitest";

import { doorArticles, frontDoor, siteFoot, siteNav } from "@/lib/front-door";

describe("the front door", () => {
  it("starts a house or a family through sign-in, as the app's front door does", () => {
    const door = frontDoor("en");
    expect(door.sides.housemates.start.href).toBe(signInPath(DOOR.start));
    expect(door.sides.family.start.href).toBe(signInPath(DOOR.startFamily));
    expect(door.invite.href).toBe(signInPath(DOOR.invite));
    expect(siteNav("en").signIn.href).toBe(SIGN_IN);
  });

  it("says each side's own headline, in each language", () => {
    expect(frontDoor("en").sides.housemates.headline).toBe("Who’s on what this week.");
    expect(frontDoor("en").sides.family.headline).toBe("Chores that earn pocket money.");
    expect(frontDoor("fr").sides.housemates.headline).toBe("Qui fait quoi cette semaine.");
  });

  it("shows the three chosen articles, each as its sign, and never a line its title already says", () => {
    const cards = doorArticles();
    expect(cards.map((card) => card.href)).toEqual(FRONT_DOOR_ARTICLES.map((slug) => `/articles/${slug}`));
    expect(cards[1].sign).toBe("Chore chart for 4 housemates");
    for (const card of cards) if (card.meta) expect(card.title).not.toContain(card.meta);
  });

  it("links every column of the foot somewhere", () => {
    for (const column of siteFoot("fr").columns) {
      expect(column.links.length).toBeGreaterThan(0);
      for (const link of column.links) expect(link.href).toMatch(/^\//);
    }
  });
});
