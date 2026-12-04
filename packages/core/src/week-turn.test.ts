import { beforeAll, describe, expect, test } from "vitest";

import { rulesOf } from "./board";
import type { IsoDow } from "./domain";
import { rulesDraft, rulesRows } from "./setup";
import { dealsNow, weekTurn, weekWindow, type WeekWindow } from "./week";
import { wordsFor } from "./words-for";

// Changing the day a house's week starts on (the game logic review of 29 November 2026, finding 4): the week in
// hand runs to its end, and the next one starts on the new day nearest to that. These runs tick a pretend clock
// through every change there is, as the engine does (lib/engine/tick.ts), and read the weeks it dealt.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const ZONES = ["Europe/London", "America/Regina", "Pacific/Auckland"];

/** A house as the clock and Rules keep it: its week start, a new one that waits, and the weeks dealt so far. */
interface House {
  zone: string;
  weekStarts: IsoDow;
  next: IsoDow | null;
  weeks: WeekWindow[];
}

/** One tick of the clock (takeUpWeekStart then ensureCurrentWeek). */
function tick(house: House, now: Date) {
  const last = house.weeks.at(-1) ?? null;
  const turn = weekTurn(now, house, last);
  if (turn.weekStarts !== house.weekStarts) Object.assign(house, { weekStarts: turn.weekStarts, next: null });
  if (turn.deals && !house.weeks.some((w) => w.startsOn === turn.deals!.startsOn)) house.weeks.push(turn.deals);
}

/** An admin picks a day in Rules (the hold_week_start trigger): it waits while a week is running. */
function pick(house: House, day: IsoDow, now: Date) {
  const running = house.weeks.some((w) => w.endsAt.getTime() > now.getTime());
  if (day === house.weekStarts) house.next = null;
  else if (running) house.next = day;
  else Object.assign(house, { weekStarts: day, next: null });
}

/** Nine weeks from a fixed moment, a tick every twelve hours, with the start day changed `after` hours in. `at`: the last week dealt before the change. */
function run(zone: string, from: IsoDow, to: IsoDow, after: number) {
  const house: House = { zone, weekStarts: from, next: null, weeks: [] };
  const start = Date.parse("2026-03-09T12:00:00Z");
  let at = 0;
  for (let h = 0; h <= 63 * 24; h += 12) {
    const now = new Date(start + h * HOUR);
    if (h === after) {
      at = house.weeks.length - 1;
      pick(house, to, now);
    }
    tick(house, now);
  }
  return { house, at, label: `${zone} ${from}→${to} +${after}h` };
}

const dowOf = (startsOn: string) => (new Date(`${startsOn}T12:00:00Z`).getUTCDay() || 7) as IsoDow;
// Every zone, every pair of days, and the change made early, mid-week, at a week's edge and weeks in: run once, read by each test.
let runs: ReturnType<typeof run>[] = [];
// Made before the tests, with room for a slow machine: 630 runs of nine weeks each, which no one test should carry.
beforeAll(() => {
  runs = ZONES.flatMap((zone) => DAYS.flatMap((from) => DAYS.filter((to) => to !== from).flatMap((to) => [12, 60, 108, 156, 324].map((after) => run(zone, from, to, after)))));
}, 120_000);
const each = (fn: (r: ReturnType<typeof run>) => void) => {
  expect(runs).toHaveLength(630);
  runs.forEach(fn);
};

describe("changing the day the week starts on", () => {
  test("no week is ever dealt over another, whatever day it changes from and to, and whenever", () => {
    each(({ house: { weeks }, at, label }) => {
      for (let i = 1; i < weeks.length; i++) {
        // Only the hand-over is short or late: every other week begins as the one before it ends.
        if (i === at + 1) expect(weeks[i].startsAt.getTime(), label).toBeGreaterThanOrEqual(weeks[i - 1].endsAt.getTime() - 3.5 * DAY);
        else expect(weeks[i].startsAt.getTime(), `${label}, week ${weeks[i].startsOn}`).toBe(weeks[i - 1].endsAt.getTime());
      }
    });
  });

  test("the week in hand keeps its day and runs to its end; every week after the hand-over starts on the new day", () => {
    each(({ house, at, label }) => {
      const [from, to] = label.split(" ")[1].split("→").map(Number);
      for (const w of house.weeks.slice(0, at + 1)) expect(dowOf(w.startsOn), `${label}, week ${w.startsOn}`).toBe(from);
      const later = house.weeks.slice(at + 1);
      expect(later.length, label).toBeGreaterThanOrEqual(6);
      for (const w of later) expect(dowOf(w.startsOn), `${label}, week ${w.startsOn}`).toBe(to);
      expect(house, label).toMatchObject({ weekStarts: to, next: null });
    });
  });

  test("the hand-over is never more than three days short, and never more than three days with nothing dealt", () => {
    each(({ house, at, label }) => {
      const [from, to] = label.split(" ")[1].split("→").map(Number);
      const [inHand, first] = [house.weeks[at], house.weeks[at + 1]];
      // Above zero: the first new week began before the old one ended, and is dealt from that end on. Below: days with nothing dealt.
      const short = (inHand.endsAt.getTime() - first.startsAt.getTime()) / DAY;
      expect(Math.abs(short), label).toBeLessThanOrEqual(3 + 1 / 24);
      // The new day nearest to the old week's end, whichever side of it that is.
      expect(Math.abs(Math.round(short)), label).toBe(Math.min((to - from + 7) % 7, (from - to + 7) % 7));
    });
  });

  test("Monday to Thursday: three quiet days, then Thursday weeks; Monday to Sunday: a week a day short", () => {
    const thursday = run("Europe/London", 1, 4, 60).house.weeks.map((w) => w.startsOn);
    expect(thursday.slice(0, 4)).toEqual(["2026-03-09", "2026-03-19", "2026-03-26", "2026-04-02"]);
    const sunday = run("Europe/London", 1, 7, 60).house.weeks.map((w) => w.startsOn);
    expect(sunday.slice(0, 4)).toEqual(["2026-03-09", "2026-03-15", "2026-03-22", "2026-03-29"]);
    // Thursday back to Monday, changed on the Saturday: Monday's week is dealt on the Thursday, three days in.
    const monday = run("Europe/London", 4, 1, 120).house.weeks.map((w) => w.startsOn);
    expect(monday.slice(0, 4)).toEqual(["2026-03-05", "2026-03-12", "2026-03-16", "2026-03-23"]);
  });

  test("picking the day it already is drops a change that was waiting", () => {
    const house: House = { zone: "Europe/London", weekStarts: 1, next: null, weeks: [] };
    const at = (iso: string) => new Date(iso);
    tick(house, at("2026-03-09T12:00:00Z"));
    pick(house, 4, at("2026-03-11T12:00:00Z"));
    expect(house).toMatchObject({ weekStarts: 1, next: 4 });
    pick(house, 1, at("2026-03-12T12:00:00Z"));
    expect(house).toMatchObject({ weekStarts: 1, next: null });
    for (let d = 0; d < 21; d++) tick(house, new Date(Date.parse("2026-03-12T12:00:00Z") + d * DAY));
    expect(house.weeks.map((w) => w.startsOn)).toEqual(["2026-03-09", "2026-03-16", "2026-03-23", "2026-03-30"]);
  });

  test("with no week running, a new day is the house's day at once", () => {
    const house: House = { zone: "Europe/London", weekStarts: 1, next: null, weeks: [] };
    pick(house, 6, new Date("2026-03-11T12:00:00Z"));
    expect(house).toMatchObject({ weekStarts: 6, next: null });
    tick(house, new Date("2026-03-11T12:00:00Z"));
    expect(house.weeks.map((w) => w.startsOn)).toEqual(["2026-03-07"]);
  });
});

describe("weekTurn, one moment at a time", () => {
  const LONDON = "Europe/London";
  const monday = weekWindow(new Date("2026-03-11T12:00:00Z"), LONDON, 1);

  test("week after week: the next is dealt the moment the last ends, and not before", () => {
    expect(weekTurn(new Date(monday.endsAt.getTime() - 1), { zone: LONDON, weekStarts: 1 }, monday)).toEqual({ weekStarts: 1, deals: null });
    expect(weekTurn(monday.endsAt, { zone: LONDON, weekStarts: 1 }, monday)).toMatchObject({ weekStarts: 1, deals: { startsOn: "2026-03-16" } });
  });

  test("a house's first week is dealt part-way through, whenever that is", () => {
    expect(weekTurn(new Date("2026-03-15T22:00:00Z"), { zone: LONDON, weekStarts: 1 }, null).deals?.startsOn).toBe("2026-03-09");
  });

  test("a day that waits changes nothing while the week in hand runs", () => {
    expect(weekTurn(new Date("2026-03-14T12:00:00Z"), { zone: LONDON, weekStarts: 1, next: 4 }, monday)).toEqual({ weekStarts: 1, deals: null });
  });

  test("once it has ended, a new day too far gone waits for its next turn, with nothing dealt on the old day", () => {
    // Thursday's week began four days before Monday's ended.
    expect(weekTurn(monday.endsAt, { zone: LONDON, weekStarts: 1, next: 4 }, monday)).toEqual({ weekStarts: 1, deals: null });
    expect(weekTurn(new Date("2026-03-18T23:59:00Z"), { zone: LONDON, weekStarts: 1, next: 4 }, monday)).toEqual({ weekStarts: 1, deals: null });
    expect(weekTurn(new Date("2026-03-19T00:00:00Z"), { zone: LONDON, weekStarts: 1, next: 4 }, monday)).toMatchObject({ weekStarts: 4, deals: { startsOn: "2026-03-19" } });
  });

  test("a new day that began up to three days before is taken up at once, and its week dealt part-way", () => {
    // Friday's week began three days before Monday's ended.
    expect(weekTurn(monday.endsAt, { zone: LONDON, weekStarts: 1, next: 5 }, monday)).toMatchObject({ weekStarts: 5, deals: { startsOn: "2026-03-13" } });
  });

  test("a move to another time zone never deals the week in hand again", () => {
    // London to Auckland on Wednesday: still the week that began on Monday the 9th, and it is already dealt.
    const turn = weekTurn(new Date("2026-03-11T12:00:00Z"), { zone: "Pacific/Auckland", weekStarts: 1 }, monday);
    expect(turn.deals).toBeNull();
    expect(dealsNow(weekWindow(new Date("2026-03-11T12:00:00Z"), "Pacific/Auckland", 1), monday)).toBe(false);
    // At the week's edge Auckland's Monday comes thirteen hours early: the next week is dealt then, and only once.
    const early = weekTurn(new Date("2026-03-15T12:00:00Z"), { zone: "Pacific/Auckland", weekStarts: 1 }, monday);
    expect(early.deals?.startsOn).toBe("2026-03-16");
    expect(weekTurn(new Date("2026-03-16T12:00:00Z"), { zone: "Pacific/Auckland", weekStarts: 1 }, early.deals).deals).toBeNull();
  });
});

describe("a day that waits, as Rules reads it", () => {
  const words = wordsFor("en", "housemates");
  const row = { timezone: "Europe/London", currency: "GBP", week_starts: 1, stake_minor: 2000, late_forfeit_minor: 100, missed_forfeit_minor: 300, dispute_hours: 24, cover_grace_hours: 3, late_hours: 24, deal_mode: "smart", deal_budget: 4 };

  test("the house keeps its day, and the new one is named after it", () => {
    const rules = rulesOf({ ...row, next_week_starts: 4 });
    expect(rules).toMatchObject({ weekStarts: 1, weekStartsNext: 4 });
    expect(rulesRows(rules, 100, words).slice(-2)).toEqual([
      { label: "Weeks start", value: "Monday, London time", about: "When each week’s Johns are dealt." },
      { label: "After this week", value: "Thursday" },
    ]);
    // The form opens on the day that was asked for, so saving anything else keeps it.
    expect(rulesDraft("Home", rules, 100).weekStarts).toBe(4);
  });

  test("with nothing waiting there is no such row, whether the column is there yet or not", () => {
    for (const house of [row, { ...row, next_week_starts: null }]) {
      const rules = rulesOf(house);
      expect(rules.weekStartsNext).toBeUndefined();
      expect(rulesRows(rules, 100, words).map((r) => r.label)).not.toContain("After this week");
      expect(rulesDraft("Home", rules, 100).weekStarts).toBe(1);
    }
  });
});
