import { moveOutRecord, wordsFor, type MoveOutFacts, type RecordJohn, type RecordWeek } from "@app/core";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { drawMoveOut, pageSizeFor } from "@/lib/move-out/pdf";
import { PRINT_LONG_EDGE, shrinkForPrint } from "@/lib/move-out/photos";

// The move-out record's pages (lib/move-out): what core says, laid out as a PDF.

const now = new Date("2026-10-14T11:00:00Z");
const week = (startsOn: string): RecordWeek => {
  const start = new Date(`${startsOn}T00:00:00+01:00`);
  return { id: `w-${startsOn}`, starts_on: startsOn, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * 86_400_000).toISOString() };
};
const W = week("2026-10-05");
const john = (i: number, extra: Partial<RecordJohn> = {}): RecordJohn => ({
  id: `a${i}`,
  week_id: W.id,
  user_id: "sam",
  name: "Bathroom",
  points: 3,
  due_at: "2026-10-06T23:00:00Z",
  done_at: new Date(Date.parse("2026-10-05T08:00:00Z") + i * 60_000).toISOString(),
  outcome: "done",
  excused: false,
  covered_by: null,
  photo_path: `h/a/${i}.jpg`,
  ...extra,
});
const facts = (johns: RecordJohn[]): MoveOutFacts => ({
  house: { name: "Flat 3", zone: "Europe/London" },
  mover: { userId: "sam", joinedAt: "2026-10-01T10:00:00Z", movingOutOn: "2026-10-31" },
  names: { sam: "Sam" },
  record: { weeks: [W], johns, shares: [], away: [] },
  now,
});
const photo = async (width: number, height: number) =>
  shrinkForPrint(await sharp({ create: { width, height, channels: 3, background: "#7a8b99" } }).jpeg().toBuffer());

/** Each page's size, from the PDF's own MediaBoxes. */
const pages = (pdf: Buffer) => [...pdf.toString("latin1").matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => `${m[1]}x${m[2]}`);

describe("a move-out record's PDF", () => {
  it("is a PDF on Letter for the US and Canada and A4 elsewhere, with a page for what doesn't fit", async () => {
    expect([pageSizeFor("USD"), pageSizeFor("CAD"), pageSizeFor("GBP"), pageSizeFor("EUR")]).toEqual(["LETTER", "LETTER", "A4", "A4"]);
    const words = wordsFor("en", "housemates");
    const record = moveOutRecord(facts(Array.from({ length: 9 }, (_, i) => john(i))), words);
    const shot = await photo(1600, 1200);
    const pdf = await drawMoveOut(record, record.photos.items.map(() => shot), { size: "A4", words });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const sizes = pages(pdf);
    expect(sizes.length).toBeGreaterThan(1);
    expect(new Set(sizes)).toEqual(new Set(["595.28x841.89"]));
    const letter = await drawMoveOut(record, record.photos.items.map(() => shot), { size: "LETTER", words });
    expect(new Set(pages(letter))).toEqual(new Set(["612x792"]));
  }, 20_000);

  it("draws a photo it couldn't read as a gap that says so, and a record with no photos", async () => {
    const words = wordsFor("fr", "housemates");
    const one = moveOutRecord(facts([john(1)]), words);
    const pdf = await drawMoveOut(one, [null], { size: "A4", words });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const none = moveOutRecord(facts([john(1, { photo_path: null })]), words);
    expect((await drawMoveOut(none, [], { size: "A4", words })).subarray(0, 5).toString()).toBe("%PDF-");
  }, 20_000);

  it("shrinks a photo to fit print, the long side at most PRINT_LONG_EDGE, and never makes one bigger", async () => {
    expect(await photo(1200, 1600)).toMatchObject({ width: 675, height: PRINT_LONG_EDGE });
    expect(await photo(400, 300)).toMatchObject({ width: 400, height: 300 });
  });
});
