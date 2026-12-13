import { describe, expect, it } from "vitest";

import { monthPicture, pictureMonth, pictureReady } from "./month-picture";
import { monthReport, type ReportFacts } from "./month-report";
import type { RecordJohn, RecordWeek } from "./record";

const ZONE = "Europe/London";
const DAY = 86_400_000;

/** A Monday-start week in London, by its Monday (November and December are GMT). */
function week(startsOn: string): RecordWeek {
  const start = new Date(`${startsOn}T00:00:00Z`);
  return { id: `w-${startsOn}`, starts_on: startsOn, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * DAY).toISOString() };
}

const OCT = week("2026-10-26");
// November's last week starts on the 30th and runs to 6 December.
const NOV = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"].map(week);
const DEC = ["2026-12-07", "2026-12-14"].map(week);
const WEEKS = [OCT, ...NOV, ...DEC];

let n = 0;
function john(w: RecordWeek, userId: string, outcome: RecordJohn["outcome"] = "done"): RecordJohn {
  n += 1;
  const due = new Date(new Date(w.starts_at).getTime() + DAY).toISOString();
  return { id: `a${n}`, week_id: w.id, user_id: userId, name: "Bins", points: 2, due_at: due, done_at: null, outcome, excused: false, covered_by: null };
}

function facts(over: Partial<ReportFacts> = {}): ReportFacts {
  return {
    month: "2026-11",
    house: { name: "Flat 3", kind: "housemates", currency: "GBP", zone: ZONE },
    record: {
      weeks: WEEKS,
      shares: [],
      away: [],
      memberIds: ["priya", "ben"],
      johns: [...NOV.map((w) => john(w, "priya")), john(NOV[0], "ben"), john(NOV[1], "ben", "late"), john(NOV[2], "ben", "missed")],
    },
    names: new Map([
      ["priya", "Priya Shah"],
      ["ben", "Ben Lee"],
    ]),
    streaks: new Map([
      ["priya", 6],
      ["ben", 0],
    ]),
    parents: new Set(),
    // A picture never shows money, even for a house that plays for it.
    money: { month: new Map([["ben", -300]]), stillOwed: new Map([["ben", -300]]) },
    pocket: null,
    ...over,
  };
}

const picture = (f: ReportFacts = facts(), language: "en" | "fr" = "en") => monthPicture(monthReport(f)!, language);

describe("monthPicture", () => {
  it("says what the monthly report says, with first names", () => {
    const p = picture();
    expect(p.heading).toBe("How November went");
    expect(p.lead).toBe("Flat 3: 7 Johns done, 6 on time.");
    expect(p.lines).toEqual([
      { title: "Priya", meta: "5 Johns: all on time.", side: "6-week streak", bars: ["good", "good", "good", "good", "good"] },
      { title: "Ben", meta: "3 Johns: 1 on time, 1 late, 1 missed.", side: "No streak yet", bars: ["good", "hivis", "hazard", "faint", "faint"] },
    ]);
    expect(p.key.about).toBe("Each bar is a week, coloured by its worst John.");
    expect(p.key.items.map((i) => i.label)).toEqual(["On time", "Late", "Missed"]);
  });

  it("never names money", () => {
    const p = picture();
    expect(JSON.stringify(p)).not.toMatch(/£|owe|settle/i);
  });

  it("says it in words for someone who can't see it", () => {
    expect(picture().alt).toBe("How November went at Flat 3, a bar a week for each person. 7 Johns done, 6 on time.");
  });

  it("uses whole names where two share a first name", () => {
    const names = new Map([
      ["priya", "Jo Park"],
      ["ben", "Jo Smith"],
    ]);
    expect(picture(facts({ names })).lines.map((l) => l.title)).toEqual(["Jo Park", "Jo Smith"]);
  });

  it("calls someone whose account has gone someone who left", () => {
    const names = new Map([["priya", "Priya Shah"]]);
    expect(picture(facts({ names })).lines.map((l) => l.title)).toEqual(["Priya", "Someone who left"]);
  });

  it("speaks the language it's asked for", () => {
    const p = picture(facts(), "fr");
    expect(p.heading).toBe("Comment s’est passé novembre");
    expect(p.lead).toBe("Flat 3 : 7 Johns faits, 6 à l’heure.");
  });

  it("names its file after the house and the month, in plain letters", () => {
    expect(picture().fileName).toBe("jonz-flat-3-2026-11.png");
    expect(picture(facts({ house: { ...facts().house, name: "Chez Zoé & co" } })).fileName).toBe("jonz-chez-zoe-co-2026-11.png");
    expect(picture(facts({ house: { ...facts().house, name: "家" } })).fileName).toBe("jonz-2026-11.png");
  });
});

describe("pictureReady", () => {
  const at = (iso: string) => new Date(iso);

  it("waits for the month's last week to end, even into the next month", () => {
    // 3 December: November's last week (30 Nov to 6 Dec) is still going.
    expect(pictureReady({ weeks: WEEKS, now: at("2026-12-03T12:00:00Z"), zone: ZONE }, "2026-11")).toBe(false);
    expect(pictureReady({ weeks: WEEKS, now: at("2026-12-07T00:00:00Z"), zone: ZONE }, "2026-11")).toBe(true);
  });

  it("is never ready for this month or one to come", () => {
    expect(pictureReady({ weeks: WEEKS, now: at("2026-12-09T12:00:00Z"), zone: ZONE }, "2026-12")).toBe(false);
    expect(pictureReady({ weeks: WEEKS, now: at("2026-12-09T12:00:00Z"), zone: ZONE }, "2027-01")).toBe(false);
  });

  it("is never ready for a month with no week in it", () => {
    expect(pictureReady({ weeks: WEEKS, now: at("2026-12-09T12:00:00Z"), zone: ZONE }, "2026-09")).toBe(false);
    expect(pictureReady({ weeks: [], now: at("2026-12-09T12:00:00Z"), zone: ZONE }, "2026-11")).toBe(false);
  });

  it("goes by the house's clock", () => {
    // Weeks starting at midnight in Chicago: 7 Dec 00:00 there is 06:00 UTC.
    const chicago = WEEKS.map((w) => ({ ...w, starts_at: shift(w.starts_at, 6), ends_at: shift(w.ends_at, 6) }));
    expect(pictureReady({ weeks: chicago, now: at("2026-12-07T05:00:00Z"), zone: "America/Chicago" }, "2026-11")).toBe(false);
    expect(pictureReady({ weeks: chicago, now: at("2026-12-07T06:00:00Z"), zone: "America/Chicago" }, "2026-11")).toBe(true);
  });
});

describe("pictureMonth", () => {
  const at = (iso: string) => new Date(iso);

  it("is last month for the whole of this month's first week", () => {
    expect(pictureMonth({ weeks: WEEKS, now: at("2026-12-07T00:00:00Z"), zone: ZONE })).toBe("2026-11");
    expect(pictureMonth({ weeks: WEEKS, now: at("2026-12-13T23:59:00Z"), zone: ZONE })).toBe("2026-11");
  });

  it("is nothing while last month's own last week runs, or after this month's first", () => {
    expect(pictureMonth({ weeks: WEEKS, now: at("2026-12-03T12:00:00Z"), zone: ZONE })).toBeNull();
    expect(pictureMonth({ weeks: WEEKS, now: at("2026-12-14T00:00:00Z"), zone: ZONE })).toBeNull();
  });

  it("is nothing with no week going on, or when last month had none", () => {
    expect(pictureMonth({ weeks: WEEKS, now: at("2026-12-21T12:00:00Z"), zone: ZONE })).toBeNull();
    expect(pictureMonth({ weeks: [DEC[0]], now: at("2026-12-08T12:00:00Z"), zone: ZONE })).toBeNull();
    expect(pictureMonth({ weeks: [], now: at("2026-12-08T12:00:00Z"), zone: ZONE })).toBeNull();
  });
});

function shift(iso: string, hours: number): string {
  return new Date(Date.parse(iso) + hours * 3_600_000).toISOString();
}
