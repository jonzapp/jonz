import { describe, expect, it } from "vitest";

import { periodChoices, periodLabel, readAt, recordAt } from "./record-period";
import { recordBreakdown, trackRecord, type RecordInput, type RecordJohn, type RecordWeek } from "./record";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const ZONE = "Europe/London";
// Wednesday 14 Oct 2026, noon in London.
const now = new Date("2026-10-14T11:00:00Z");

/** A Monday-start week, by its Monday, at midnight in London (`offset` its hour from UTC: summer time is 1). */
function week(startsOn: string, offset = 1): RecordWeek {
  const start = new Date(`${startsOn}T00:00:00+0${offset}:00`);
  return { id: `w-${startsOn}`, starts_on: startsOn, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * 86_400_000).toISOString() };
}

const OLD = week("2025-11-03", 0); // last November: a year ago
const SEP = week("2026-09-21");
const LAST = week("2026-10-05");
const THIS = week("2026-10-12");
const NEXT = week("2026-10-19"); // not started

function john(w: RecordWeek, userId: string, outcome: string): RecordJohn {
  return {
    id: `${w.id}-${userId}`,
    week_id: w.id,
    user_id: userId,
    name: "Bins",
    points: 2,
    due_at: new Date(new Date(w.starts_at).getTime() + 86_400_000).toISOString(),
    done_at: null,
    outcome,
    excused: false,
    covered_by: null,
  };
}

function input(extra: Partial<RecordInput> = {}): RecordInput {
  const weeks = [OLD, SEP, LAST, THIS, NEXT];
  return {
    weeks,
    shares: weeks.flatMap((w) => [{ week_id: w.id, user_id: "ana", share: 2 }]),
    johns: [john(OLD, "ana", "missed"), john(SEP, "ana", "late"), john(LAST, "ana", "done"), john(THIS, "ana", "done")],
    away: [],
    memberIds: ["ana"],
    now,
    zone: ZONE,
    ...extra,
  };
}

describe("readAt", () => {
  it("takes a past week's first day on Week, never this week's or one to come", () => {
    expect(readAt("week", "2026-10-05", input())).toBe("2026-10-05");
    expect(readAt("week", "2026-10-12", input())).toBeNull();
    expect(readAt("week", "2026-10-19", input())).toBeNull();
    expect(readAt("week", "2026-10-06", input())).toBeNull();
  });

  it("takes a past month on Month and Year, never this one, a later one or nonsense", () => {
    expect(readAt("month", "2026-09", input())).toBe("2026-09");
    expect(readAt("year", "2025-12", input())).toBe("2025-12");
    expect(readAt("month", "2026-10", input())).toBeNull();
    expect(readAt("month", "2027-01", input())).toBeNull();
    expect(readAt("month", "2026-13", input())).toBeNull();
    expect(readAt("month", undefined, input())).toBeNull();
    expect(readAt("month", ["2026-09"], input())).toBeNull();
  });
});

describe("recordAt", () => {
  it("reads a past span as it stood at its end, so it adds up as it did", () => {
    const sept = trackRecord(recordAt(input(), "month", "2026-09"), "month", words);
    expect(sept.range).toBe("September 2026");
    expect(sept.weeks.map((w) => w.id)).toEqual([SEP.id]);
    expect(sept.rows[0].counts.late).toBe(1);
    const breakdown = recordBreakdown(recordAt(input(), "month", "2026-09"), "month", "ana", () => "Ana", words);
    expect(breakdown.lines.map((l) => [l.key, l.points])).toEqual([["share", -2], ["late", 2]]);
  });

  it("reads a past week, and a whole past year", () => {
    expect(trackRecord(recordAt(input(), "week", LAST.starts_on), "week", words).weeks).toEqual([LAST]);
    const year = trackRecord(recordAt(input(), "year", "2025-12"), "year", words);
    expect(year.weeks).toEqual([OLD]);
    expect(year.rows[0].months!.map((m) => m.month)[0]).toBe("2025-01");
  });

  it("leaves the input as it is for now, or a week it doesn't have", () => {
    const now = input();
    expect(recordAt(now, "month", null)).toBe(now);
    expect(recordAt(now, "week", "2020-01-06")).toBe(now);
  });
});

describe("periodChoices", () => {
  it("lists every week the house has had, newest first, this one by name", () => {
    expect(periodChoices("week", input(), words).map((c) => c.at)).toEqual(["", LAST.starts_on, SEP.starts_on, OLD.starts_on]);
    expect(periodChoices("week", input(), words)[0].label).toBe("This week");
    expect(periodChoices("week", input(), words)[1].label).toBe("5–11 Oct");
  });

  it("lists every month back to the first week's, gaps included", () => {
    const months = periodChoices("month", input(), words);
    expect(months[0]).toEqual({ at: "", label: "October 2026" });
    expect(months[1]).toEqual({ at: "2026-09", label: "September 2026" });
    expect(months.at(-1)).toEqual({ at: "2025-11", label: "November 2025" });
    expect(months).toHaveLength(12);
  });

  it("lists the last 12 months, then each whole year before", () => {
    expect(periodChoices("year", input(), words)).toEqual([
      { at: "", label: "Last 12 months" },
      { at: "2025-12", label: "2025" },
    ]);
  });

  it("lists nothing before the first week starts", () => {
    expect(periodChoices("month", input({ weeks: [NEXT] }), words)).toEqual([]);
  });

  it("starts with the month the week going on began in, so never an empty one", () => {
    // Friday 2 Oct: the week going on began on Monday 28 Sep, so it counts in September, and October isn't there yet.
    const sep28 = week("2026-09-28");
    const early = input({ weeks: [SEP, sep28, LAST], now: new Date("2026-10-02T11:00:00Z") });
    expect(periodChoices("month", early, words)).toEqual([{ at: "", label: "September 2026" }]);
    expect(readAt("month", "2026-09", early)).toBeNull();
  });
});

describe("periodLabel", () => {
  it("names a past span as its Select does, and nothing for now", () => {
    expect(periodLabel(periodChoices("year", input(), words), "2025-12")).toBe("2025");
    expect(periodLabel(periodChoices("month", input(), words), "2026-09")).toBe("September 2026");
    expect(periodLabel(periodChoices("month", input(), words), null)).toBeNull();
  });
});
