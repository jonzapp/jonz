import { describe, expect, it } from "vitest";

import { MOVE_OUT_PHOTOS_MAX, moveOutPageLine, moveOutRecord, type MoveOutFacts } from "./move-out";
import type { RecordJohn, RecordWeek } from "./record";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const ZONE = "Europe/London";
// Wednesday 14 Oct 2026, noon in London.
const now = new Date("2026-10-14T11:00:00Z");

/** A Monday-start week, by its Monday. */
function week(startsOn: string): RecordWeek {
  const start = new Date(`${startsOn}T00:00:00+01:00`);
  return { id: `w-${startsOn}`, starts_on: startsOn, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * 86_400_000).toISOString() };
}

const BEFORE = week("2026-09-21"); // before Sam moved in
const W1 = week("2026-09-28"); // Sam moved in on its Wednesday
const W2 = week("2026-10-05");
const W3 = week("2026-10-12"); // this week
const NEXT = week("2026-10-19"); // not started

let n = 0;
/** A John due a day into its week; done on time unless said. */
function john(w: RecordWeek, userId: string, extra: Partial<RecordJohn> = {}): RecordJohn {
  n += 1;
  const due = new Date(Date.parse(w.starts_at) + 86_400_000);
  return {
    id: `a${n}`,
    week_id: w.id,
    user_id: userId,
    name: "Bathroom",
    points: 3,
    due_at: due.toISOString(),
    done_at: new Date(due.getTime() - 3_600_000).toISOString(),
    outcome: "done",
    excused: false,
    covered_by: null,
    ...extra,
  };
}

function facts(johns: RecordJohn[], extra: Partial<MoveOutFacts> = {}): MoveOutFacts {
  return {
    house: { name: "Flat 3", zone: ZONE },
    mover: { userId: "sam", joinedAt: "2026-09-30T10:00:00Z", movingOutOn: "2026-10-31" },
    names: { sam: "Sam", ana: "Ana", ben: "Ben" },
    record: { weeks: [W3, NEXT, BEFORE, W2, W1], johns, shares: [], away: [] },
    now,
    ...extra,
  };
}

describe("moveOutRecord", () => {
  it("covers only the weeks since they moved in that have started, newest first", () => {
    const record = moveOutRecord(facts([john(BEFORE, "ana"), john(W1, "sam"), john(W3, "ana"), john(NEXT, "ben", { done_at: null, outcome: null })]), words);
    expect(record.weeks.rows.map((r) => r[0])).toEqual(["Week of 12 Oct 2026", "Week of 5 Oct 2026", "Week of 28 Sep 2026"]);
    expect(record.totals).toBe("2 Johns done, 2 on time. None with a photo.");
    expect(record.counts).toEqual({ photos: 0, done: 2 });
  });

  it("says who, from when they moved in to their moving-out day, and when it was made", () => {
    const record = moveOutRecord(facts([]), words);
    expect(record.title).toBe("Move-out record");
    expect(record.house).toBe("Flat 3");
    expect(record.span).toBe("Sam, 30 Sep 2026 to 31 Oct 2026");
    expect(record.about[0]).toBe("Made with Jonz on 14 Oct 2026.");
    expect(record.about[1]).toContain("Anyone in the house could question a tick.");
  });

  it("runs to today when no moving-out day is set, and says a family's checks its own way", () => {
    const record = moveOutRecord(facts([], { mover: { userId: "sam", joinedAt: "2026-09-30T10:00:00Z", movingOutOn: null } }), wordsFor("en", "family"));
    expect(record.span).toBe("Sam, 30 Sep 2026 to 14 Oct 2026");
    expect(record.about[1]).toContain("A parent OK’d each kid’s tick.");
  });

  it("lists every photo-proofed John that was done, newest first, with who did it and when", () => {
    const old = john(W1, "sam", { photo_path: "h/a/1.jpg", name: "Kitchen" });
    const late = john(W2, "ana", { photo_path: "h/a/2.jpg", outcome: "late", done_at: "2026-10-07T20:30:00Z" });
    const covered = john(W3, "ben", { photo_path: "h/a/3.jpg", covered_by: "sam", outcome: "covered", done_at: "2026-10-12T09:15:00Z" });
    const struck = john(W3, "ana", { photo_path: "h/a/4.jpg", outcome: "missed" });
    const open = john(W3, "ana", { photo_path: "h/a/5.jpg", done_at: null, outcome: null });
    const record = moveOutRecord(facts([old, late, covered, struck, open]), words);
    expect(record.photos.items.map((p) => p.path)).toEqual(["h/a/3.jpg", "h/a/2.jpg", "h/a/1.jpg"]);
    expect(record.photos.items[0]).toMatchObject({ john: "Bathroom", line: "Sam, Mon 12 Oct 2026 at 10:15", mark: "On time", late: false });
    expect(record.photos.items[1]).toMatchObject({ line: "Ana, Wed 7 Oct 2026 at 21:30", mark: "Late", late: true });
    expect(record.photos.note).toBeNull();
    expect(record.totals).toBe("3 Johns done, 2 on time. 3 with a photo.");
  });

  it("names everyone on a John done together, and someone who left as the Track record does", () => {
    const shared = john(W2, "sam", { photo_path: "h/a/6.jpg", job_id: "job1" });
    const gone = john(W2, "zed", { photo_path: "h/a/7.jpg", done_at: "2026-10-05T08:00:00Z" });
    const record = moveOutRecord(
      {
        ...facts([shared, gone]),
        record: {
          ...facts([shared, gone]).record,
          crew: [
            { job_id: "job1", assignment_id: shared.id, user_id: "sam", is_helper: false, points: 1.5 },
            { job_id: "job1", assignment_id: shared.id, user_id: "ana", is_helper: true, points: 1.5 },
          ],
        },
      },
      words,
    );
    expect(record.photos.items.map((p) => p.line.split(",")[0])).toEqual(["Sam and Ana", "Someone who left"]);
  });

  it("keeps the newest MOVE_OUT_PHOTOS_MAX photos and says how many older ones it left out", () => {
    const many = Array.from({ length: MOVE_OUT_PHOTOS_MAX + 2 }, (_, i) =>
      john(W2, "sam", { photo_path: `h/p/${i}.jpg`, done_at: new Date(Date.parse(W2.starts_at) + i * 60_000).toISOString() }),
    );
    const record = moveOutRecord(facts(many), words);
    expect(record.photos.items).toHaveLength(MOVE_OUT_PHOTOS_MAX);
    expect(record.photos.items[0].path).toBe(`h/p/${MOVE_OUT_PHOTOS_MAX + 1}.jpg`);
    expect(record.photos.note).toBe("2 older photos aren’t shown here.");
    expect(record.counts.photos).toBe(MOVE_OUT_PHOTOS_MAX);
  });

  it("says so when no John in the time has a photo", () => {
    expect(moveOutRecord(facts([john(W2, "sam")]), words).photos.note).toBe("No John done in this time has a photo.");
  });

  it("counts who did what as the Track record does, the one moving out first, coverers and people who left included", () => {
    const record = moveOutRecord(
      facts([
        john(W1, "sam"),
        john(W2, "sam", { outcome: "late", done_at: "2026-10-07T20:00:00Z" }),
        john(W2, "ben", { covered_by: "ana", outcome: "covered" }),
        john(W3, "zed", { done_at: null, outcome: "missed" }),
      ]),
      words,
    );
    expect(record.people.heads).toEqual(["", "On time", "Late", "Missed", "Covered for others"]);
    // The one moving out comes first.
    expect(record.people.rows[0]).toEqual(["Sam", "1", "1", "0", "0"]);
    const byName = Object.fromEntries(record.people.rows.map((r) => [r[0], r.slice(1)]));
    expect(byName.Ana).toEqual(["0", "0", "0", "1"]);
    expect(byName.Ben).toEqual(["0", "0", "1", "0"]);
    expect(byName["Someone who left"]).toEqual(["0", "0", "1", "0"]);
  });

  it("gives each week's Johns done out of those dealt, and its photos", () => {
    const record = moveOutRecord(facts([john(W2, "sam", { photo_path: "h/a/8.jpg" }), john(W2, "ana", { done_at: null, outcome: "missed" }), john(W2, "ben")]), words);
    expect(record.weeks.heads).toEqual(["", "Done", "Photos"]);
    expect(record.weeks.rows).toContainEqual(["Week of 5 Oct 2026", "2 of 3", "1"]);
    expect(record.weeks.rows).toContainEqual(["Week of 28 Sep 2026", "0 of 0", "0"]);
  });

  it("has nothing to list for someone who moved in after the last week started", () => {
    const record = moveOutRecord(facts([john(W3, "ana")], { mover: { userId: "sam", joinedAt: "2026-10-19T10:00:00Z", movingOutOn: null } }), words);
    expect(record.weeks.rows).toEqual([]);
    expect(record.people.rows).toEqual([]);
    expect(record.totals).toBe("0 Johns done, 0 on time. None with a photo.");
  });

  it("reads in French", () => {
    const fr = wordsFor("fr", "housemates");
    const record = moveOutRecord(facts([john(W2, "sam", { photo_path: "h/a/9.jpg" })]), fr);
    expect(record.title).toBe("Dossier de départ");
    expect(record.span).toBe("Sam, du 30 sept. 2026 au 31 oct. 2026");
    expect(record.totals).toBe("1 John fait, dont 1 à l’heure. 1 avec photo.");
    expect(record.photos.items[0].mark).toBe("À l’heure");
  });
});

describe("moveOutPageLine", () => {
  it("names the house and the page", () => {
    expect(moveOutPageLine("Flat 3", { n: 2, of: 9 }, words)).toBe("Flat 3, move-out record, page 2 of 9");
    expect(moveOutPageLine("Flat 3", { n: 1, of: 1 }, wordsFor("fr", "housemates"))).toBe("Flat 3, dossier de départ, page 1 sur 1");
  });
});
