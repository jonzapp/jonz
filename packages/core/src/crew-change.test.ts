import { describe, expect, it } from "vitest";

import type { BoardItem } from "./board";
import type { Crew } from "./crew";
import { adminCrewEdits, crewDoers, crewEditOf, crewForm, crewNow, crewPicked, sameCrew } from "./crew-change";

const HOUR = 3_600_000;
const now = new Date("2026-10-22T14:00:00Z");
const at = (hours: number) => new Date(now.getTime() + hours * HOUR);

/** Sam's Bins, ticked an hour ago and being checked. */
function item(overrides: Partial<BoardItem> = {}): BoardItem {
  return {
    id: "a1",
    flaggedAt: null,
    flaggedBy: null,
    carried: false,
    dealt: null,
    johnId: "j1",
    everyWeeks: 1,
    userId: "sam",
    name: "Bins",
    kindName: "Bins",
    points: 4,
    needsPhoto: false,
    dueAt: at(5),
    movedFrom: null,
    groupName: null,
    doneAt: at(-1),
    photoPath: null,
    coveredBy: null,
    outcome: null,
    status: "checking",
    standsAt: at(23),
    dispute: null,
    closesAt: at(29),
    ...overrides,
  };
}

function crew(people: [string, boolean][], tickedBy = "sam"): Crew {
  return {
    tickedFrom: "a1",
    tickedBy,
    people: people.map(([userId, isHelper]) => ({ userId, isHelper, points: 4 / people.length })),
    total: 4,
  };
}

describe("crewDoers and crewNow", () => {
  it("is whoever ticked it, alone", () => {
    expect(crewDoers(item())).toEqual(["sam"]);
    expect(crewNow(item())).toEqual(["sam"]);
  });

  it("is whoever covered or claimed it, not its holder", () => {
    expect(crewNow(item({ coveredBy: "jo", status: "claimed", claimed: true }))).toEqual(["jo"]);
  });

  it("puts whoever did it before whoever helped, whatever the order read", () => {
    const helped = item({ crew: crew([["jo", true], ["sam", false]]) });
    expect(crewDoers(helped)).toEqual(["sam"]);
    expect(crewNow(helped)).toEqual(["sam", "jo"]);
  });

  it("counts a claim's claimer as doing it, though a claim's crew are all helpers", () => {
    const claim = item({ coveredBy: "jo", claimed: true, status: "claimed", crew: crew([["priya", true], ["jo", true]], "sam") });
    expect(crewNow(claim)).toEqual(["jo", "priya"]);
  });
});

describe("crewEditOf", () => {
  it("lets whoever did it change who helped, a helper change themselves and others on, and anyone else say they helped", () => {
    const helped = item({ crew: crew([["sam", false], ["jo", true]]) });
    expect(crewEditOf(helped, "sam", [])).toBe("own");
    expect(crewEditOf(helped, "jo", [])).toBe("helper");
    expect(crewEditOf(helped, "priya", [])).toBe("join");
  });

  it("offers nothing on a John not done, settled or questioned", () => {
    expect(crewEditOf(item({ doneAt: null, status: "upcoming" }), "jo", [])).toBeNull();
    expect(crewEditOf(item({ outcome: "done", status: "done" }), "jo", [])).toBeNull();
    expect(crewEditOf(item({ status: "disputed", dispute: { id: "d", raisedBy: "jo" } as BoardItem["dispute"] }), "jo", [])).toBeNull();
  });

  it("leaves a holder a roll call left off to dispute it, not to help", () => {
    expect(crewEditOf(item({ jobId: "job" }), "jo", [{ userId: "sam" }, { userId: "jo" }])).toBeNull();
  });
});

describe("adminCrewEdits", () => {
  it("is for any John someone did, not while it's questioned or let off", () => {
    expect(adminCrewEdits(item({ outcome: "late", status: "late" }))).toBe(true);
    expect(adminCrewEdits(item({ doneAt: null, status: "missed", outcome: "missed" }))).toBe(false);
    expect(adminCrewEdits(item({ dispute: { id: "d" } as BoardItem["dispute"] }))).toBe(false);
    expect(adminCrewEdits(item({ outcome: "excused", status: "excused" }))).toBe(false);
  });
});

describe("crewForm", () => {
  const members = ["sam", "jo", "priya", "alex"];
  const helped = item({ crew: crew([["sam", false], ["jo", true]]) });

  it("keeps whoever did it on their own list, and adds from the house", () => {
    expect(crewForm(helped, "own", { viewerId: "sam", members, places: [] })).toEqual({ shown: ["sam", "jo"], start: ["sam", "jo"], locked: ["sam"], adds: true });
  });

  it("lets a helper change only themselves among who's on it", () => {
    expect(crewForm(helped, "helper", { viewerId: "jo", members, places: [] }).locked).toEqual(["sam"]);
  });

  it("starts anyone else ticked on, and changes nothing else", () => {
    expect(crewForm(helped, "join", { viewerId: "priya", members, places: [] })).toEqual({ shown: ["sam", "jo", "priya"], start: ["sam", "jo", "priya"], locked: ["sam", "jo"], adds: false });
  });

  it("shows an admin the whole house, but a Together John's holders stay and whoever its roll call left off isn't offered", () => {
    expect(crewForm(helped, "admin", { viewerId: "alex", members, places: [] })).toEqual({ shown: ["sam", "jo", "priya", "alex"], start: ["sam", "jo"], locked: [], adds: false });
    const together = crewForm(item({ jobId: "job" }), "admin", { viewerId: "alex", members, places: [{ userId: "sam" }, { userId: "priya", absentAt: at(-1) }] });
    expect(together.shown).toEqual(["sam", "jo", "alex"]);
    expect(together.locked).toEqual(["sam"]);
  });
});

describe("crewPicked and sameCrew", () => {
  const form = { shown: ["sam", "jo", "priya"], start: ["sam", "jo"], locked: [], adds: true };

  it("keeps the list's order, whoever's first did it, then anyone added", () => {
    expect(crewPicked(form, ["priya", "jo"])).toEqual(["jo", "priya"]);
    expect(crewPicked(form, ["alex", "sam"])).toEqual(["sam", "alex"]);
  });

  it("says whether it's who did it already, in any order", () => {
    expect(sameCrew(["jo", "sam"], form.start)).toBe(true);
    expect(sameCrew(["sam"], form.start)).toBe(false);
    expect(sameCrew([], [])).toBe(true);
  });
});
