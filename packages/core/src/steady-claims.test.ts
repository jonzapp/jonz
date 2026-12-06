import { describe, expect, test } from "vitest";
import { check } from "./steady-checks";
import { labHouse } from "./fairness-lab";
import { wk } from "./steady-houses";
import type { ClaimRule, RunHouse, RunOptions, RunWeek } from "./steady-run-types";
import { steadyRun } from "./steady-run";

// Johns done outside the deal, in a run (steady-claims.ts): claims, help, and extras under each rule. Weeks are
// counted from 1: no clock is read.

const PEOPLE = [{ id: "you", name: "You" }, { id: "ada", name: "Ada" }, { id: "sam", name: "Sam" }];
const LIST: RunHouse["johns"] = [
  { name: "Bins", pts: 2, day: 1, sched: wk(1) },
  { name: "Kitchen", pts: 5, day: 3, sched: wk(1) },
  { name: "Bath", pts: 4, day: 5, sched: wk(2, 1) },
];
const house = (more: Partial<RunHouse> = {}): RunHouse => ({ id: "claims", name: "Claims", people: PEOPLE, johns: LIST, ...more });
const run = (h: RunHouse, opts: Partial<RunOptions> = {}) => steadyRun(h, { mode: "smart", budget: 0, weeks: 6, ...opts });
const doneIn = (w: RunWeek) => Object.fromEntries(w.end.map((e) => [e.pid, e.done]));
const holderOf = (w: RunWeek, name: string) => Object.entries(w.got).find(([, g]) => g.some((i) => i.name === name))?.[0];
const RULES: ClaimRule[] = ["own", "dealt", "next turn", "on top"];

describe("claims", () => {
  // Whoever doesn't hold the Bins in week 1 claims them; the deal is the same with or without the claim.
  const week1 = run(house()).weeks[0];
  const bins = holderOf(week1, "Bins")!;
  const claimer = PEOPLE.map((p) => p.id).find((id) => id !== bins)!;
  const claimed = house({ claims: [[1, claimer, bins, "Bins"]] });

  test("a John done for someone before it's due counts for whoever did it, and its holder isn't blamed", () => {
    const w = run(claimed, { claims: "dealt" }).weeks[0];
    expect(w.claims).toEqual([{ pid: bins, by: claimer, name: "Bins" }]);
    expect(doneIn(w)[claimer] - doneIn(week1)[claimer]).toBe(2);
    expect(doneIn(w)[bins] - doneIn(week1)[bins]).toBe(-2);
    expect(w.misses).toEqual([]);
  });

  test("today, only a John's holder says it's done: a claim changes nothing", () => {
    const w = run(claimed, { claims: "own" }).weeks[0];
    expect(w.claims).toEqual([]);
    expect(doneIn(w)).toEqual(doneIn(week1));
  });

  test("with a cap, nobody may claim once they're that many weeks of a share ahead", () => {
    // Everyone starts level, so a cap of 0 weeks refuses the claim and a cap of 1 lets it through.
    expect(run(claimed, { claims: "dealt", claimCap: 0 }).weeks[0].claims).toEqual([]);
    expect(run(claimed, { claims: "dealt", claimCap: 1 }).weeks[0].claims).toHaveLength(1);
  });

  test("a helper takes half the points, as the holder's roll call gives them today", () => {
    const w = run(house({ helps: [[1, claimer, bins, "Bins"]] })).weeks[0];
    expect(w.helps).toEqual([{ pid: bins, by: claimer, name: "Bins" }]);
    expect(doneIn(w)[claimer] - doneIn(week1)[claimer]).toBe(1);
    expect(doneIn(w)[bins] - doneIn(week1)[bins]).toBe(-1);
  });
});

describe("extras: a John nobody was handed", () => {
  // The Bath is due in weeks 1, 3 and 5. Ada does it in week 2.
  const early = house({ extras: [[2, "ada", "Bath"]] });
  const bathWeeks = (res: ReturnType<typeof run>) => res.weeks.filter((w) => holderOf(w, "Bath")).map((w) => w.w);

  test("counted as its next turn done early: that turn isn't dealt, the one after is", () => {
    const res = run(early, { claims: "next turn" });
    expect(res.weeks[1].extras).toEqual([{ by: "ada", name: "Bath", pts: 4, sharers: ["you", "ada", "sam"], kind: "next turn" }]);
    expect(bathWeeks(res)).toEqual([1, 5]);
  });

  test("counted as work on top: the list's turns don't move", () => {
    const res = run(early, { claims: "on top" });
    expect(res.weeks[1].extras.map((x) => x.kind)).toEqual(["on top"]);
    expect(bathWeeks(res)).toEqual([1, 3, 5]);
  });

  test("its points are Ada's, and everyone who shares it owes a part, as for a dealt John", () => {
    const w = run(early, { claims: "on top" }).weeks[1];
    const plain = run(house(), { claims: "on top" }).weeks[1];
    const share = (x: RunWeek) => Object.fromEntries(x.end.map((e) => [e.pid, e.share]));
    expect(doneIn(w).ada - doneIn(plain).ada).toBe(4);
    for (const id of ["you", "ada", "sam"]) expect(share(w)[id] - share(plain)[id]).toBeCloseTo(4 / 3, 9);
  });

  test("only claims of this week's Johns: a John that isn't due can't be done for points", () => {
    expect(run(early, { claims: "dealt" }).weeks[1].extras).toEqual([]);
  });

  test("a John left waiting and done anyway is that week's turn, and waits no more", () => {
    // On a budget of 2 each, three people get one John each and the other two wait.
    const tight = { budget: 2, claims: "dealt" as const };
    const more = [...LIST, { name: "Floors", pts: 3, day: 2, sched: wk(1) }, { name: "Shop", pts: 3, day: 4, sched: wk(1) }];
    const waiting = run(house({ johns: more }), tight).weeks[0].waiting;
    expect(waiting).toHaveLength(2);
    const w = run(house({ johns: more, extras: [[1, "sam", waiting[0]]] }), tight).weeks[0];
    expect(w.extras.map((x) => [x.name, x.kind])).toEqual([[waiting[0], "waiting"]]);
    expect(w.waiting).not.toContain(waiting[0]);
  });
});

test("every fairness rule still holds with claims, help and extras, under every rule, for two years", () => {
  for (let s = 1; s <= 8; s++) {
    const h = labHouse(s, 104);
    for (const claims of RULES) {
      const { fails } = check(steadyRun(h, { mode: h.mode, budget: h.budget, weeks: 104, claims }));
      expect(Object.fromEntries(Object.entries(fails).map(([k, f]) => [k, `week ${f.w}: ${f.why}`])), `${h.id} ${claims}`).toEqual({});
    }
  }
}, 60_000);
