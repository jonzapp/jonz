import { describe, expect, it } from "vitest";

import { wordsFor } from "./words-for";
import {
  markTourSeen,
  placeTourCard,
  offersTour,
  stepCount,
  TOUR_BODY_MAX,
  TOUR_IDS,
  TOUR_MAX_STEPS,
  TOUR_SPOTS,
  TOUR_TITLE_MAX,
  tourForPage,
  tourLength,
  TOURS,
  toursFor,
  toursSaved,
  toursSettings,
  tourStepWords,
  tourSteps,
  type Tour,
  type TourFacts,
} from "./tours";

const everyone: TourFacts = { admin: false, wide: false, toCheck: false, hasJohns: true };
const all: TourFacts[] = [false, true].flatMap((admin) =>
  [false, true].flatMap((wide) =>
    [false, true].flatMap((toCheck) => [false, true].map((hasJohns) => ({ admin, wide, toCheck, hasJohns }))),
  ),
);

const housemates = wordsFor("en", "housemates");
const family = wordsFor("en", "family");

// A fixed pretend clock: these never read the real time.
const NOW = new Date("2027-02-09T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 24 * 60 * 60 * 1000);

describe("every tour", () => {
  for (const id of TOUR_IDS) {
    const tour: Tour = TOURS[id];
    it(`${id}: short, and only real spots`, () => {
      expect(tour.steps.length).toBeGreaterThan(0);
      expect(tour.steps.length).toBeLessThanOrEqual(TOUR_MAX_STEPS);
      // Each step as both kinds of house read it.
      for (const step of tour.steps.flatMap((s) => [housemates, family].map((w) => ({ spot: s.spot, ...tourStepWords(id, s, w) })))) {
        expect(TOUR_SPOTS).toContain(step.spot);
        expect(step.title.length).toBeLessThanOrEqual(TOUR_TITLE_MAX);
        expect(step.body.length).toBeLessThanOrEqual(TOUR_BODY_MAX);
        // Plain words: a full stop at the end, no " · " joins, no "rota".
        expect(step.body).toMatch(/[.?]$/);
        expect(step.body).not.toContain(" · ");
        expect(step.body.toLowerCase()).not.toContain("rota");
        // Sentence case: only the first letter (and names) in capitals.
        expect(step.title[0]).toBe(step.title[0].toUpperCase());
      }
    });
    it(`${id}: no spot twice in a row, and something to show whoever can take it`, () => {
      for (const facts of all) {
        const steps = tourSteps(id, facts, housemates);
        steps.slice(1).forEach((s, i) => expect(s.spot === steps[i].spot && s.page === steps[i].page).toBe(false));
        if (tour.forWhom !== "admin" || facts.admin) expect(steps.length).toBeGreaterThanOrEqual(2);
      }
    });
  }
});

describe("tourSteps", () => {
  it("leaves out the steps whose when doesn't hold, and fills in each step's page", () => {
    const quiet = tourSteps("today", { ...everyone, toCheck: false, hasJohns: false }, housemates).map((s) => s.spot);
    expect(quiet).toEqual(["today.nextUp", "shell.tabs", "shell.help"]);
    const busy = tourSteps("today", { ...everyone, toCheck: true }, housemates).map((s) => s.spot);
    expect(busy).toEqual(["today.nextUp", "today.needsYou", "today.rest", "shell.tabs", "shell.help"]);
    expect(tourSteps("today", everyone, housemates).every((s) => s.page === "/today")).toBe(true);
  });

  it("shows House's four parts on a phone and a laptop alike, all on the one page", () => {
    const steps = ["house.table", "house.history", "house.setup", "shell.help"];
    expect(tourSteps("house", everyone, housemates).map((s) => s.spot)).toEqual(steps);
    expect(tourSteps("house", { ...everyone, wide: true }, housemates).map((s) => s.spot)).toEqual(steps);
  });

  it("shows a person's breakdown in Track record's tour on a laptop only, where it opens beside the grid, then each week's Johns", () => {
    expect(tourSteps("record", everyone, housemates).map((s) => s.spot)).toEqual(["record.span", "record.grid", "record.johns"]);
    expect(tourSteps("record", { ...everyone, wide: true }, housemates).map((s) => s.spot)).toEqual(["record.span", "record.grid", "record.person", "record.johns"]);
    expect(tourSteps("record", everyone, housemates).every((s) => s.page === "/week/record")).toBe(true);
  });

  it("walks the admin's tour across pages", () => {
    expect(tourSteps("setUp", { ...everyone, admin: true }, housemates).map((s) => s.page)).toEqual([
      "/house/johns",
      "/house/rules",
      "/week",
      "/today",
    ]);
  });
});

describe("toursFor", () => {
  it("lists the admin's tour for admins only", () => {
    expect(toursFor(everyone)).toEqual(["today", "week", "house", "record"]);
    expect(toursFor({ ...everyone, admin: true })).toEqual(["today", "week", "house", "record", "setUp"]);
  });
});

describe("tourForPage", () => {
  it("finds the tab's tour and Track record's, and none for another page pushed under a tab", () => {
    expect(tourForPage("/today")).toBe("today");
    expect(tourForPage("/")).toBe("today");
    expect(tourForPage("/week/")).toBe("week");
    expect(tourForPage("/week/record")).toBe("record");
    expect(tourForPage("/house")).toBe("house");
    expect(tourForPage("/house/johns")).toBeNull();
    expect(tourForPage("/week/record/someone")).toBeNull();
  });
});

describe("words", () => {
  it("counts steps", () => {
    expect(stepCount(1, 4, housemates)).toBe("2 of 4");
    expect(tourLength(4, housemates)).toBe("4 steps, about a minute");
    expect(tourLength(1, housemates)).toBe("1 step");
  });
});

describe("what's saved", () => {
  it("reads what the account keeps about tours, ignoring anything it doesn't know", () => {
    expect(toursSaved({})).toEqual({ seen: [], offerDone: false });
    expect(toursSaved({ look: "dark" })).toEqual({ seen: [], offerDone: false });
    expect(toursSaved({ toursSeen: ["today", "gone", "today"], tourOfferAnswered: true })).toEqual({
      seen: ["today"],
      offerDone: true,
    });
  });

  it("keeps what's saved about tours as the account's settings", () => {
    expect(toursSettings({ seen: ["week"], offerDone: true })).toEqual({ toursSeen: ["week"], tourOfferAnswered: true });
    expect(toursSaved(toursSettings({ seen: ["today", "week"], offerDone: false }))).toEqual({ seen: ["today", "week"], offerDone: false });
  });

  it("marks a tour seen once, and the offer done", () => {
    const once = markTourSeen({ seen: [], offerDone: false }, "week");
    expect(once).toEqual({ seen: ["week"], offerDone: true });
    expect(markTourSeen(once, "week")).toEqual(once);
  });
});

describe("offersTour", () => {
  const fresh = { seen: [], offerDone: false };
  it("offers Today's tour to someone new, once", () => {
    expect(offersTour(fresh, daysAgo(0), NOW)).toBe(true);
    expect(offersTour(fresh, daysAgo(13), NOW)).toBe(true);
    expect(offersTour(fresh, daysAgo(14), NOW)).toBe(false);
    expect(offersTour({ seen: [], offerDone: true }, daysAgo(1), NOW)).toBe(false);
    expect(offersTour({ seen: ["today"], offerDone: false }, daysAgo(1), NOW)).toBe(false);
    expect(offersTour(fresh, null, NOW)).toBe(false);
  });
});

describe("placeTourCard", () => {
  const phone = { width: 390, height: 844 };
  const laptop = { width: 1440, height: 900 };
  const card = { width: 360, height: 160 };
  const opts = { gap: 12, edge: 16, wide: false };

  it("puts the card under the spot on a phone, across the window", () => {
    expect(placeTourCard({ x: 16, y: 100, width: 358, height: 200 }, phone, card, opts)).toEqual({ x: 16, y: 312, width: 358 });
  });

  it("puts it over the spot when there's no room under", () => {
    expect(placeTourCard({ x: 0, y: 760, width: 390, height: 70 }, phone, card, opts)).toEqual({ x: 16, y: 588, width: 358 });
  });

  it("sits at the foot over a spot taller than the window", () => {
    expect(placeTourCard({ x: 16, y: 40, width: 358, height: 800 }, phone, card, opts)).toEqual({ x: 16, y: 668, width: 358 });
  });

  it("goes beside the spot on a laptop, right first, then left", () => {
    const wide = { ...opts, wide: true };
    expect(placeTourCard({ x: 300, y: 120, width: 600, height: 300 }, laptop, card, wide)).toEqual({ x: 912, y: 120, width: 360 });
    expect(placeTourCard({ x: 900, y: 120, width: 500, height: 300 }, laptop, card, wide)).toEqual({ x: 528, y: 120, width: 360 });
    // Too wide for either side: under it, lined up with it.
    expect(placeTourCard({ x: 240, y: 60, width: 1190, height: 300 }, laptop, card, wide)).toEqual({ x: 240, y: 372, width: 360 });
  });

  it("keeps the card in the window while the spot is still being looked for", () => {
    expect(placeTourCard(null, phone, card, opts)).toEqual({ x: 16, y: 668, width: 358 });
    expect(placeTourCard(null, laptop, card, { ...opts, wide: true })).toEqual({ x: 540, y: 724, width: 360 });
  });

  it("keeps the card in the window when the spot is outside it", () => {
    // Below the window (the page hadn't scrolled to it): over it would be off screen too.
    expect(placeTourCard({ x: 16, y: 1500, width: 358, height: 200 }, phone, card, opts)).toEqual({ x: 16, y: 668, width: 358 });
    // Above it.
    expect(placeTourCard({ x: 16, y: -600, width: 358, height: 200 }, phone, card, opts)).toEqual({ x: 16, y: 668, width: 358 });
  });

  it("never puts the card above the window's top, even when it's taller than the window", () => {
    const short = { width: 390, height: 300 };
    expect(placeTourCard({ x: 16, y: 40, width: 358, height: 200 }, short, { width: 360, height: 400 }, opts).y).toBe(16);
  });
});
