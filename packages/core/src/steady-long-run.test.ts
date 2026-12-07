import { describe, expect, test } from "vitest";
import { check } from "./steady-checks";
import { HOUSES } from "./steady-houses";
import type { RunWeek } from "./steady-run-types";
import { steadyRun } from "./steady-run";
import { steadyWeek } from "./steady";
import type { SteadyInput, SteadyJohn, SteadyMember } from "./steady-types";

// What a house looks like over months when the same thing keeps happening: someone misses the same John every time
// they have it, or someone is away for weeks. Every weekly rule can hold while the house gets far less done (the
// game logic review of 29 November 2026), so these runs watch the months. Weeks are counted from 1: no clock is read.

const MODES = ["smart", "classic"] as const;
const BUDGETS = [6, 4, 0];
const OVEN = "Oven clean";
const house = (id: string) => HOUSES.find((h) => h.id === id)!;
const year = (id: string, mode: (typeof MODES)[number], budget: number) => steadyRun(house(id), { mode, budget, weeks: 52 });
const each = (fn: (mode: (typeof MODES)[number], budget: number) => void) => MODES.forEach((mode) => BUDGETS.forEach((b) => fn(mode, b)));

/** Who had the oven clean each week, and how it went: null in a week it wasn't dealt. */
const ovenOf = (wk: RunWeek) => {
  for (const [pid, g] of Object.entries(wk.got)) {
    const it = g.find((x) => x.name === OVEN);
    if (it) return { pid, missed: !!it.missed, back: !!it.back, passed: !!it.passed };
  }
  return null;
};
/** The oven clean's weeks in a row, one list per turn: its usual week, then any week it came back or was handed on. */
const turnsOf = (weeks: RunWeek[]) => {
  const turns: NonNullable<ReturnType<typeof ovenOf>>[][] = [];
  weeks.forEach((wk, i) => {
    const at = ovenOf(wk);
    if (!at) return;
    if (i > 0 && ovenOf(weeks[i - 1])?.missed && (at.back || at.passed)) turns[turns.length - 1].push(at);
    else turns.push([at]);
  });
  return turns;
};

describe("a John missed over and over", () => {
  test("one person never does it: back to them once, then to someone else, who does it", () => {
    each((mode, budget) => {
      const res = year("neverdoes", mode, budget);
      const turns = turnsOf(res.weeks);
      const label = `${mode} ${budget}`;
      expect(check(res).fails, label).toEqual({});
      for (const turn of turns.slice(0, -1)) {
        // Ada's turns go: missed, back and missed, handed on and done. Anyone else's: done.
        expect(turn.map((t) => (t.missed ? "missed" : "done")), label).toEqual(turn[0].pid === "ada" ? ["missed", "missed", "done"] : ["done"]);
        if (turn.length === 3) expect(turn.map((t) => t.pid === "ada"), label).toEqual([true, true, false]);
      }
      // A year of it is two misses a month at the very most, where it used to come back every week (43 misses).
      const misses = res.weeks.reduce((n, wk) => n + wk.misses.length, 0);
      expect(misses, label).toBeLessThanOrEqual(24);
      expect(misses, label).toBe(2 * turns.filter((turn) => turn[0].pid === "ada").length);
    });
  });

  test("nobody does it: three misses a turn at most, and the third is someone else's", () => {
    each((mode, budget) => {
      const res = year("nobodydoes", mode, budget);
      const label = `${mode} ${budget}`;
      expect(check(res).fails, label).toEqual({});
      for (const turn of turnsOf(res.weeks)) {
        expect(turn.length, label).toBeLessThanOrEqual(3);
        expect(turn.map((t) => (t.back ? "back" : t.passed ? "handed on" : "usual")), label).toEqual(["usual", "back", "handed on"].slice(0, turn.length));
        if (turn.length === 3) expect(turn[2].pid, label).not.toBe(turn[0].pid);
      }
      // It waits for its next turn after that: the month's other weeks have no oven clean at all.
      expect(res.weeks.filter((wk) => ovenOf(wk)).length, label).toBeLessThanOrEqual(36);
    });
  });

  test("the points still add up, and whoever missed it is the one left behind when it's handed on", () => {
    const { weeks } = year("neverdoes", "smart", 6);
    const end = weeks[weeks.length - 1];
    expect(Math.abs(end.bal.you + end.bal.ada + end.bal.sam + end.missedTotal)).toBeLessThan(1e-9);
    const handedOn = weeks.find((wk) => ovenOf(wk)?.passed)!;
    expect(handedOn.w).toBe(3);
    expect(handedOn.bal.ada).toBeLessThan(Math.min(handedOn.bal.you, handedOn.bal.sam) - 1);
  });
});

describe("someone away for weeks", () => {
  const TRIP = [5, 16] as const;
  const during = (weeks: RunWeek[]) => weeks.filter((wk) => wk.w >= TRIP[0] && wk.w <= TRIP[1]);

  test.each([1, 0.5, 0])("whoever is home is dealt their usual week, whatever the make-up (%s)", (makeup) => {
    const res = steadyRun({ ...house("longtrip"), makeup }, { mode: "smart", budget: 8, weeks: 40 });
    expect(check(res).fails).toEqual({});
    // It used to be a week off in 9 of the 12 weeks, and 4.5 points a week, with make-up in full.
    for (const wk of during(res.weeks)) {
      expect(wk.weekOff, `week ${wk.w}`).toEqual([]);
      expect(wk.target.you, `week ${wk.w}`).toBe(8);
      expect(wk.dealt.you, `week ${wk.w}`).toBeGreaterThanOrEqual(6);
    }
    expect(during(res.weeks).reduce((sum, wk) => sum + wk.dealt.you, 0) / 12).toBeGreaterThan(6.5);
  });

  test("three of you: the two at home are compared with each other, not with whoever is away", () => {
    const three = { ...house("longtrip"), people: house("neverdoes").people };
    const res = steadyRun(three, { mode: "smart", budget: 5, weeks: 40 });
    expect(check(res).fails).toEqual({});
    for (const wk of during(res.weeks)) {
      expect(wk.weekOff, `week ${wk.w}`).toEqual([]);
      expect(wk.target.you + wk.target.sam, `week ${wk.w}`).toBeCloseTo(10, 9);
      expect(Math.abs(wk.bal.you - wk.bal.sam), `week ${wk.w}`).toBeLessThanOrEqual(5);
    }
  });

  test("the one who was away still owes their make-up, and catches up once back", () => {
    const { weeks } = steadyRun(house("longtrip"), { mode: "smart", budget: 8, weeks: 40 });
    expect(weeks[TRIP[1] - 1].bal.ada).toBeLessThan(-30);
    const after = weeks.slice(TRIP[1], TRIP[1] + 12);
    const dealt = (id: string) => after.reduce((sum, wk) => sum + wk.dealt[id], 0);
    expect(dealt("ada")).toBeGreaterThan(2 * dealt("you"));
    expect(weeks[39].bal.ada).toBeGreaterThan(-5);
  });
});

// ---- One week, straight into steadyWeek ----

const john = (johnId: string, over: Partial<SteadyJohn> = {}): SteadyJohn => ({
  johnId,
  points: 2,
  period: 1,
  day: 3,
  keepsDay: false,
  crew: 1,
  onCall: false,
  sharers: ["a", "b", "c"],
  home: ["a", "b", "c"],
  due: false,
  waited: 0,
  back: null,
  lastBy: ["a"],
  since: 1,
  ahead: Array(12).fill(true),
  ...over,
});
const member = (userId: string, over: Partial<SteadyMember> = {}): SteadyMember => ({ userId, balance: 0, homeDays: [1, 2, 3, 4, 5, 6, 7], suits: [], rather: {}, ...over });
const week = (over: Partial<SteadyInput>): SteadyInput => ({ mode: "smart", budget: 4, johns: [], members: ["a", "b", "c"].map((id) => member(id)), turns: null, seed: "h:2026-11-30", makeup: 1, ...over });

describe("someone moves in a year on", () => {
  // One of the three misses a John every other week, so all three drift far behind their share; Dee moves in at week 53.
  const lived = (mode: (typeof MODES)[number], budget: number) => steadyRun(house("latecomer"), { mode, budget, weeks: 78 }).weeks;
  const THREE = ["you", "ada", "sam"];
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  test("the three who were there all along are far behind their share, and close to each other", () => {
    each((mode, budget) => {
      const before = lived(mode, budget)[51].bal;
      for (const id of THREE) expect(before[id], `${mode} ${budget} ${id}`).toBeLessThan(-4);
      const average = mean(THREE.map((id) => before[id]));
      // Against the house they read as they are: within a John or two of level, not a year's misses behind.
      for (const id of THREE) expect(Math.abs(before[id] - average), `${mode} ${budget} ${id}`).toBeLessThan(8);
    });
  });

  test("she starts level with them, not at 0 and far ahead", () => {
    each((mode, budget) => {
      const weeks = lived(mode, budget);
      const dee = weeks[52].people.find((p) => p.id === "dee")!;
      expect(dee.joined, `${mode} ${budget}`).toBe(true);
      expect(dee.bal, `${mode} ${budget}`).toBeCloseTo(mean(THREE.map((id) => weeks[51].bal[id])), 9);
      expect(dee.rel, `${mode} ${budget}`).toBeCloseTo(0, 9);
    });
  });

  test("so Smart deals her a usual week from her first Monday: no weeks off, and about what the others get", () => {
    // Started at 0 she was 17 points ahead of them, and Smart dealt her about a point a week for two months, with
    // most weeks off. (Classic goes by turns, so it dealt her the same either way.)
    each((mode, budget) => {
      const first = lived(mode, budget).slice(52, 60);
      const dealt = (id: string) => mean(first.map((wk) => wk.dealt[id] ?? 0));
      const others = mean(THREE.map(dealt));
      if (mode === "smart") expect(dealt("dee"), `${mode} ${budget}: dee ${dealt("dee")}, others ${others}`).toBeGreaterThan(others * 0.9);
      for (const wk of first) expect(wk.weekOff, `${mode} ${budget} week ${wk.w}`).not.toContain("dee");
    });
  });

  test("every weekly rule holds through the move", () => {
    each((mode, budget) => {
      const { fails } = check(steadyRun(house("latecomer"), { mode, budget, weeks: 78 }));
      expect(Object.fromEntries(Object.entries(fails).map(([k, f]) => [k, `week ${f.w}: ${f.why}`])), `${mode} ${budget}`).toEqual({});
    });
  });
});

describe("a John missed twice running, in one week's deal", () => {
  test("goes to someone else ahead of everything, even with whoever missed it furthest behind, and says who it came from", () => {
    each((mode, budget) => {
      const members = [member("a", { balance: -9 }), member("b"), member("c")];
      const r = steadyWeek(week({ mode, budget, members, johns: [john("oven", { passed: "a" }), john("k", { due: true, lastBy: [] })] }));
      const oven = r.places.find((p) => p.johnId === "oven")!;
      expect(r.order[0], `${mode} ${budget}`).toBe("oven");
      expect(oven.userId, `${mode} ${budget}`).not.toBe("a");
      expect(oven.why.passedFrom, `${mode} ${budget}`).toBe("a");
      expect(oven.back, `${mode} ${budget}`).toBeUndefined();
    });
  });

  test("Classic: the next in its line who didn't miss it, and they go to the back", () => {
    const r = steadyWeek(week({ mode: "classic", johns: [john("oven", { passed: "a" })], turns: { oven: ["a", "c", "b"] } }));
    expect(r.places).toMatchObject([{ johnId: "oven", userId: "c", why: { by: "turn", passedFrom: "a" } }]);
    expect(r.turns).toEqual({ oven: ["a", "b", "c"] });
  });

  test("with nobody else home to take it, it isn't handed on: it waits for its usual turn", () => {
    const alone = [member("a"), member("b", { homeDays: [] }), member("c", { homeDays: [] })];
    const waits = steadyWeek(week({ members: alone, johns: [john("oven", { passed: "a", home: ["a"] })] }));
    expect(waits.places).toEqual([]);
    expect(waits.waiting).toEqual({});
    const usual = steadyWeek(week({ members: alone, johns: [john("oven", { passed: "a", home: ["a"], due: true })] }));
    expect(usual.places).toMatchObject([{ userId: "a" }]);
    expect(usual.places[0].why.passedFrom).toBeUndefined();
  });

  test("a John that keeps its day is handed on, on its day", () => {
    const r = steadyWeek(week({ johns: [john("bins", { passed: "b", keepsDay: true, day: 5, due: true })] }));
    expect(r.places).toHaveLength(1);
    expect(r.places[0]).toMatchObject({ day: 5, why: { passedFrom: "b" } });
    expect(r.places[0].userId).not.toBe("b");
  });
});

describe("behind or ahead, in one week's deal", () => {
  test("is against the people home this week: someone away and far behind moves nobody's target", () => {
    const home = [member("a", { balance: 2 }), member("b", { balance: -2 })];
    const all = steadyWeek(week({ members: [...home, member("c", { balance: -60, homeDays: [] })] }));
    expect(all.people.map((p) => [p.userId, p.target, p.weekOff])).toEqual([["a", 2, false], ["b", 6, false], ["c", 6, false]]);
    expect(steadyWeek(week({ members: home })).people.map((p) => p.target)).toEqual([2, 6]);
  });

  test("is against everyone once they're back", () => {
    const r = steadyWeek(week({ members: [member("a", { balance: 2 }), member("b", { balance: -2 }), member("c", { balance: -60 })] }));
    expect(r.people.map((p) => [p.userId, p.target, p.weekOff])).toEqual([["a", 2, true], ["b", 2, true], ["c", 6, false]]);
  });

  test("a group's Johns too: the average is of the group's people who are home", () => {
    const pools = (main: number, rest: number) => ({ balance: main + rest, pools: { main, "": rest } });
    const members = [member("a", pools(3, 0)), member("b", pools(-3, 0)), member("c", { ...pools(-30, 0), homeDays: [] })];
    const bath = john("bath", { pool: "main", due: true, lastBy: [], home: ["a", "b"] });
    const r = steadyWeek(week({ members, johns: [bath] }));
    expect(r.places[0].userId).toBe("b");
    expect(r.places[0].why.weighed).toEqual([{ userId: "b", standing: -3, room: 6 }, { userId: "a", standing: 3, room: 2 }]);
  });
});
