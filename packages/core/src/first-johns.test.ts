import { describe, expect, it } from "vitest";

import { firstJohns, firstJohnsLead, neverHadJohn, saidPrefs } from "./first-johns";
import type { RecordInput } from "./record";
import { NO_PREFS } from "./steady-prefs";
import type { NextUpState } from "./today";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");

const week = { id: "w1", starts_on: "2026-12-21", starts_at: "2026-12-21T06:00:00Z", ends_at: "2026-12-28T06:00:00Z" };
const john = (user_id: string) => ({ id: `j-${user_id}`, week_id: "w1", user_id }) as unknown as RecordInput["johns"][number];
const rows = { weeks: [week], johns: [john("sam")] };

const clear: NextUpState = { kind: "clear", until: new Date("2026-12-28T06:00:00Z"), nothingYours: true };

describe("neverHadJohn", () => {
  it("is true once the house has weeks and none of its Johns was ever yours", () => {
    expect(neverHadJohn(rows, "megan")).toBe(true);
    expect(neverHadJohn(rows, "sam")).toBe(false);
  });

  it("says nothing without any weeks to go by", () => {
    expect(neverHadJohn({ weeks: [], johns: [] }, "megan")).toBe(false);
  });
});

describe("firstJohns", () => {
  const read = { rows, reading: false };

  it("is before the house's first deal, for everyone but who deals", () => {
    const waiting: NextUpState = { kind: "waiting", admin: "Sam" };
    expect(firstJohns(waiting, { rows: null, reading: true }, "megan")).toBe(waiting);
    expect(firstJohns({ kind: "setup" }, read, "megan")).toBeNull();
  });

  it("is a week with nothing in it for someone who has never had a John, not a week off", () => {
    expect(firstJohns(clear, read, "megan")).toBe(clear);
    expect(firstJohns(clear, read, "sam")).toBeNull();
  });

  it("isn't a week whose Johns are all done", () => {
    expect(firstJohns({ ...clear, nothingYours: false }, read, "megan")).toBeNull();
  });

  it("waits for the record before it says either, and leaves the plain card when it can't be read", () => {
    expect(firstJohns(clear, { rows: null, reading: true }, "megan")).toBe("reading");
    expect(firstJohns(clear, { rows: null, reading: false }, "megan")).toBeNull();
  });
});

describe("firstJohnsLead", () => {
  it("names the day in the zone it's shown in, or who deals", () => {
    expect(firstJohnsLead({ ...clear }, "America/Chicago", words)).toBe("Your first Johns come Mon 28 Dec");
    expect(firstJohnsLead({ kind: "waiting", admin: "Sam" }, "UTC", words)).toBe("Your first Johns come once Sam deals them");
    expect(firstJohnsLead({ kind: "waiting", admin: null }, "UTC", words)).toBe("Your first Johns come once an admin deals them");
  });
});

describe("today.first.left", () => {
  it("counts what's left to do, in words", () => {
    expect([3, 2, 1, 0].map((left) => words("today.first.left", { left }))).toEqual([
      "Three quick things before then.",
      "Two quick things before then.",
      "One quick thing before then.",
      "You’re all set until then.",
    ]);
  });
});

describe("saidPrefs", () => {
  it("is a day, a time or a John either way", () => {
    expect(saidPrefs(NO_PREFS)).toBe(false);
    expect(saidPrefs({ ...NO_PREFS, days: [2] })).toBe(true);
    expect(saidPrefs({ ...NO_PREFS, bestTime: "morning" })).toBe(true);
    expect(saidPrefs({ ...NO_PREFS, rather: { bins: -1 } })).toBe(true);
  });
});
