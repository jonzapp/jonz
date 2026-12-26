import { describe, expect, it } from "vitest";

import { weekEmail, type WeekEmailFacts, type WeekEmailReader } from "./week-email";

const ZONE = "Europe/London";
const FACTS: WeekEmailFacts = {
  house: { name: "14 Elm Road", kind: "housemates" },
  weekStarts: 1,
  johns: [
    { name: "Hob", dueAt: new Date("2026-12-29T21:00:00Z") },
    { name: "Bathroom", dueAt: new Date("2027-01-02T18:00:00Z") },
  ],
  onCall: ["Bins"],
};
const BEN: WeekEmailReader = { name: "Ben Ito", zone: ZONE };

/** The email's words, a line each, without the styling. */
const lines = (facts: Partial<WeekEmailFacts> = {}, reader: Partial<WeekEmailReader> = {}) => weekEmail({ ...FACTS, ...facts }, { ...BEN, ...reader })!.text;

describe("weekEmail", () => {
  it("lists your Johns with when each is due, then what you're on call for", () => {
    const email = weekEmail(FACTS, BEN)!;
    expect(email.subject).toBe("Your Johns this week at 14 Elm Road");
    expect(email.text).toContain("Hi Ben, you have 2 Johns this week at 14 Elm Road.");
    expect(email.text).toMatch(/Hob: Tue.*21:00[\s\S]*Bathroom: Sat.*18:00[\s\S]*On call.*Bins/);
    expect(email.text).toContain("https://jonz.app/today");
  });

  it("says why it came, and stops from one link on Settings", () => {
    expect(lines()).toContain("You get this each Monday because reminders are off on your devices.");
    expect(lines()).toContain("https://jonz.app/you?stop=week-email");
    expect(lines({ weekStarts: 7 })).toContain("each Sunday");
  });

  it("says the times where the reader is", () => {
    expect(lines({}, { zone: "America/Chicago" })).toMatch(/Hob: Tue.*15:00/);
  });

  it("counts one John as one, and says so when you're only on call", () => {
    expect(lines({ johns: FACTS.johns.slice(0, 1) })).toContain("you have 1 John this week");
    expect(lines({ johns: [] })).toContain("Hi Ben, you’re on call this week at 14 Elm Road.");
  });

  it("does without a name", () => {
    expect(lines({}, { name: "  " })).toContain("You have 2 Johns this week at 14 Elm Road.");
  });

  it("is in the reader's language", () => {
    const email = weekEmail(FACTS, { ...BEN, language: "fr" })!;
    expect(email.text).toContain("Ben");
    expect(email.text).toMatch(/Hob: mar. à 21:00/);
    expect(email.subject).not.toBe(weekEmail(FACTS, BEN)!.subject);
  });

  it("isn't sent to someone with nothing this week", () => {
    expect(weekEmail({ ...FACTS, johns: [], onCall: [] }, BEN)).toBeNull();
  });
});
