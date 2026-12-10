import { describe, expect, it } from "vitest";

import { monthReport, monthReportEmail, monthReportUrl, reportMonth, type ReportFacts } from "./month-report";
import type { RecordJohn, RecordWeek } from "./record";

const ZONE = "Europe/London";

/** A Monday-start week in London, by its Monday (November is GMT). */
function week(startsOn: string): RecordWeek {
  const start = new Date(`${startsOn}T00:00:00Z`);
  return { id: `w-${startsOn}`, starts_on: startsOn, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * 86_400_000).toISOString() };
}

const OCT = week("2026-10-26"); // starts in October, so it's October's
const NOV = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"].map(week);
const DEC = week("2026-12-07");

let n = 0;
function john(w: RecordWeek, userId: string, extra: Partial<RecordJohn> = {}): RecordJohn {
  n += 1;
  return {
    id: `a${n}`,
    week_id: w.id,
    user_id: userId,
    name: "Bins",
    points: 2,
    due_at: new Date(new Date(w.starts_at).getTime() + 86_400_000).toISOString(),
    done_at: null,
    outcome: "done",
    excused: false,
    covered_by: null,
    ...extra,
  };
}

/** Ivy, Ben and Sam share a house that plays for money; November is the month. */
function facts(over: Partial<ReportFacts> = {}): ReportFacts {
  return {
    month: "2026-11",
    house: { name: "Flat 3", kind: "housemates", currency: "GBP", zone: ZONE },
    record: {
      weeks: [OCT, ...NOV, DEC],
      shares: [],
      away: [],
      memberIds: ["ivy", "ben", "sam"],
      johns: [
        john(OCT, "ben", { outcome: "missed" }), // October's: not in the report
        ...NOV.map((w) => john(w, "ivy")),
        john(NOV[0], "ben"),
        john(NOV[1], "ben", { outcome: "late" }),
        john(NOV[2], "ben", { outcome: "covered", covered_by: "ivy" }),
        john(NOV[3], "sam"),
        john(DEC, "sam", { outcome: "missed" }), // December's: not in it either
      ],
    },
    names: new Map([
      ["ivy", "Ivy Moss"],
      ["ben", "Ben"],
      ["sam", "Sam"],
    ]),
    streaks: new Map([
      ["ivy", 6],
      ["ben", 0],
      ["sam", 2],
    ]),
    parents: new Set(),
    money: {
      month: new Map([
        ["ivy", 400],
        ["sam", 50],
        ["ben", -450],
      ]),
      stillOwed: new Map([
        ["ivy", 400],
        ["sam", 50],
        ["ben", -450],
      ]),
    },
    pocket: null,
    ...over,
  };
}

const text = (f: ReportFacts, userId = "ivy", language: "en" | "fr" = "en") => {
  const report = monthReport(f);
  if (!report) throw new Error("no report");
  return monthReportEmail(report, { userId, name: f.names.get(userId) ?? null, language }).text;
};

describe("reportMonth", () => {
  it("is last month from 09:00 on the 1st in the house's zone", () => {
    expect(reportMonth(new Date("2026-12-01T08:59:00Z"), ZONE)).toBeNull();
    expect(reportMonth(new Date("2026-12-01T09:00:00Z"), ZONE)).toBe("2026-11");
    expect(reportMonth(new Date("2026-12-20T03:00:00Z"), ZONE)).toBe("2026-11");
  });

  it("goes by the house's clock, not the server's", () => {
    // 09:30 UTC on 1 Dec is 03:30 in Chicago: still the night.
    expect(reportMonth(new Date("2026-12-01T09:30:00Z"), "America/Chicago")).toBeNull();
    // Late on 31 Dec in Chicago is already 1 Jan in UTC: December isn't over there.
    expect(reportMonth(new Date("2027-01-01T03:00:00Z"), "America/Chicago")).toBe("2026-11");
    expect(reportMonth(new Date("2027-01-01T15:00:00Z"), "America/Chicago")).toBe("2026-12");
  });

  it("crosses the year", () => {
    expect(reportMonth(new Date("2027-01-01T10:00:00Z"), ZONE)).toBe("2026-12");
  });
});

describe("monthReport", () => {
  it("counts the month's weeks as the Track record's Month does", () => {
    const report = monthReport(facts())!;
    const counts = Object.fromEntries(report.people.map((p) => [p.userId, p.counts]));
    expect(counts.ivy).toMatchObject({ onTime: 5, late: 0, missed: 0, covered: 1 });
    expect(counts.ben).toMatchObject({ onTime: 1, late: 1, missed: 1 });
    expect(counts.sam).toMatchObject({ onTime: 1, late: 0, missed: 0 });
    // Done: Ivy's 5 and her cover, Ben's 2, Sam's 1. On time: 5 + 1 + 1.
    expect(report.done).toBe(9);
    expect(report.onTime).toBe(7);
  });

  it("lists the best on-time record first", () => {
    expect(monthReport(facts())!.people.map((p) => p.userId)).toEqual(["ivy", "sam", "ben"]);
  });

  it("settles up as Settle up does", () => {
    expect(monthReport(facts())!.settle).toEqual([
      { from: "ben", to: "ivy", amount: 400 },
      { from: "ben", to: "sam", amount: 50 },
    ]);
  });

  it("has nothing to say about a month with nothing dealt", () => {
    expect(monthReport(facts({ month: "2026-09" }))).toBeNull();
    expect(monthReport(facts({ record: { ...facts().record, weeks: [] } }))).toBeNull();
  });

  it("leaves out a family's parents, who hold no Johns", () => {
    const f = facts({ house: { ...facts().house, kind: "family" }, parents: new Set(["ivy", "mum"]), record: { ...facts().record, memberIds: ["mum", "ben", "sam"] } });
    expect(monthReport(f)!.people.map((p) => p.userId)).toEqual(["sam", "ben"]);
  });
});

describe("monthReportEmail", () => {
  it("tells the house's month in plain words", () => {
    const email = monthReportEmail(monthReport(facts())!, { userId: "ivy", name: "Ivy Moss" });
    expect(email.subject).toBe("How November went at Flat 3");
    expect(email.preheader).toBe("9 Johns done, 7 on time.");
    expect(email.text).toContain("Hi Ivy,");
    expect(email.text).toContain("Here’s how Flat 3 did in November 2026.");
  });

  it("says who did what, calling the reader You", () => {
    const t = text(facts());
    expect(t).toContain("You: 5 Johns: all on time. Covered 1 John for someone else.");
    expect(t).toContain("Ben: 3 Johns: 1 on time, 1 late, 1 missed.");
    expect(t).toContain("Sam: 1 John: all on time.");
    expect(text(facts(), "ben")).toContain("Ivy Moss: 5 Johns: all on time.");
  });

  it("gives everyone's streak beside their month", () => {
    const t = text(facts());
    expect(t).toContain("You: 5 Johns: all on time. Covered 1 John for someone else. 6-week streak.");
    expect(t).toContain("Ben: 3 Johns: 1 on time, 1 late, 1 missed. No streak yet.");
  });

  it("draws a bar a week as the Track record does, the last week as it ended", () => {
    // The week of 30 November ends in December: its bar is how it ended, not an outline.
    const marks = Object.fromEntries(monthReport(facts())!.people.map((p) => [p.userId, p.cells.map((c) => c.mark)]));
    expect(marks.ivy).toEqual(["clean", "clean", "covered", "clean", "clean"]);
    expect(marks.ben).toEqual(["clean", "late", "missed", "none", "none"]);
    expect(marks.sam).toEqual(["none", "none", "none", "clean", "none"]);
  });

  it("keys the colours it shows, in the Track record's words", () => {
    const report = monthReport(facts())!;
    const { html } = monthReportEmail(report, { userId: "ivy", name: "Ivy Moss" });
    expect(html).toContain("Each bar is a week, coloured by its worst John.");
    for (const word of ["On time", "Late", "Missed", "Covered for someone"]) expect(html).toContain(`>${word}</td>`);
    expect(html).not.toContain(">Away</td>");
    for (const tone of ["good", "hivis", "hazard", "ink", "faint"]) expect(html).toContain(`class="jz-bar-${tone}"`);
  });

  it("draws what the reader owes in hazard", () => {
    const report = monthReport(facts())!;
    expect(monthReportEmail(report, { userId: "ben", name: "Ben" }).html).toContain(`class="jz-owing`);
    expect(monthReportEmail(report, { userId: "ivy", name: "Ivy Moss" }).html).not.toContain(`class="jz-owing`);
  });

  it("says what the month came to and who owes whom, from the reader's side", () => {
    expect(text(facts())).toContain("What November came to: You +£4, Sam +£0.50, Ben −£4.50.");
    expect(text(facts())).toContain("Ben owes you: £4");
    expect(text(facts(), "ben")).toContain("You owe Ivy Moss: £4");
    expect(text(facts(), "sam")).toContain("Ben owes Ivy Moss: £4");
  });

  it("says when nothing cost anything and nobody owes", () => {
    const t = text(facts({ money: { month: new Map(), stillOwed: new Map() } }));
    expect(t).toContain("Nothing late or missed in November.");
    expect(t).toContain("Nobody owes anyone anything.");
  });

  it("has no money where the house doesn't play for it", () => {
    expect(text(facts({ money: null }))).not.toContain("Settle up");
  });

  it("gives a family's pocket money, in a family's words", () => {
    const f = facts({
      house: { ...facts().house, kind: "family" },
      money: null,
      parents: new Set(["ivy"]),
      pocket: new Map([
        ["sam", 250],
        ["ben", 0],
      ]),
    });
    const t = text(f);
    expect(t).toContain("Pocket money earned in November");
    expect(t).toContain("Sam: £2.50");
    expect(t).not.toContain("Ben: £0");
    expect(t).toContain("Your family has the Family Pass");
    expect(text({ ...f, pocket: new Map() })).toContain("No pocket money earned.");
  });

  it("links to the month in the app and to where it's turned off", () => {
    const t = text(facts());
    expect(t).toContain(`See November in Jonz: ${monthReportUrl("2026-11")}`);
    expect(monthReportUrl("2026-11")).toBe("https://jonz.app/week/record?span=month&at=2026-11");
    expect(t).toContain("Turn this email off in Settings: https://jonz.app/you");
    expect(t).toContain("Your house has the House Pass");
  });

  it("names someone who has left without their name", () => {
    const f = facts({ money: { month: new Map(), stillOwed: new Map([["gone", -300], ["ivy", 300]]) } });
    expect(text(f)).toContain("Someone who left owes you: £3");
    const owing = facts({ money: { month: new Map(), stillOwed: new Map([["gone", 300], ["ivy", -300]]) } });
    expect(text(owing)).toContain("You owe someone who left: £3");
  });

  it("speaks the reader's language", () => {
    const t = text(facts(), "ivy", "fr");
    expect(t).toContain("Comment s’est passé novembre");
    expect(t).toContain("Toi: 5 Johns\u00a0: tous à l’heure.");
    expect(t).toContain("1 en retard, 1 oublié.");
    expect(t).toContain("Ben te doit");
  });

  it("escapes names in the HTML", () => {
    const f = facts({ names: new Map([...facts().names, ["sam", "<b>Sam</b>"]]) });
    const report = monthReport(f)!;
    const html = monthReportEmail(report, { userId: "ivy", name: "Ivy" }).html;
    expect(html).toContain("&lt;b&gt;Sam&lt;/b&gt;");
    expect(html).not.toContain("<b>Sam</b>");
  });
});
