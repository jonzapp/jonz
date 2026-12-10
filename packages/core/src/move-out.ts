/**
 * The move-out record (docs/specs/house-pass.md, "Move-out record"): one PDF
 * of the house's record since someone moved in, with every photo-proofed
 * John, for a landlord or the next house. A House Pass extra, offered once
 * someone sets a moving-out date.
 *
 * This works out what it says from the Track record's rows (house_record);
 * apps/api reads them as the person, draws the pages and fetches the photos.
 * Pure: the caller passes `now`.
 */

import { andNames } from "./crew";
import { dateIn, localDay } from "./format";
import { recordRows, type RecordInput, type RecordJohn, type RecordWeek } from "./record";
import { startedWeeks } from "./record-range";
import { localDate } from "./week";
import type { Words } from "./words-for";

/**
 * The most photos one record holds, newest first: a year of a few photo
 * Johns a week, and few enough to fetch and draw well inside a request.
 * Older ones stay in the app.
 */
export const MOVE_OUT_PHOTOS_MAX = 300;

/** What a record is made from: the house, who it's for, the names it can give, and the house's record rows. */
export interface MoveOutFacts {
  house: { name: string; zone: string };
  /** Who it's for: when they moved in, and the day they move out (null when it isn't set). */
  mover: { userId: string; joinedAt: string; movingOutOn: string | null };
  /** Names by user id: everyone in the house, and anyone who moved out (the Wall's word for them). */
  names: Readonly<Record<string, string>>;
  record: Omit<RecordInput, "memberIds" | "now" | "zone">;
  now: Date;
}

/** One photo-proofed John: the photo's path in the `proofs` bucket, the John, and who did it when. */
export interface MoveOutPhoto {
  path: string;
  john: string;
  /** "Sam, Tue 6 Oct 2026 at 18:40". */
  line: string;
  /** "On time" or "Late". */
  mark: string;
  late: boolean;
}

/** A table: its heading, its column heads (the first is the row's name) and its rows, each a line of cells. */
export interface MoveOutTable {
  title: string;
  heads: string[];
  rows: string[][];
}

export interface MoveOutRecord {
  title: string;
  house: string;
  /** "Sam, 3 Mar 2026 to 30 Jun 2027". */
  span: string;
  /** "Made with Jonz on 10 Dec 2026." and what the record is. */
  about: string[];
  /** "142 Johns done, 128 on time. 36 with a photo." */
  totals: string;
  people: MoveOutTable;
  weeks: MoveOutTable;
  photos: { title: string; items: MoveOutPhoto[]; note: string | null };
  /** How many photos it holds, and how many Johns were done: what the app says once it's made. */
  counts: { photos: number; done: number };
}

/** The weeks since they moved in that have started, newest first. */
function weeksSince(facts: MoveOutFacts): RecordWeek[] {
  const joined = Date.parse(facts.mover.joinedAt);
  return startedWeeks(facts.record.weeks, facts.now)
    .filter((w) => Date.parse(w.ends_at) > joined)
    .reverse();
}

/** Who did a John: its roll call's people, whoever covered or claimed it, or whoever held it. */
function doersOf(facts: MoveOutFacts, j: RecordJohn): string[] {
  const crew = (facts.record.crew ?? []).filter((c) => c.job_id === (j.job_id ?? j.id)).map((c) => c.user_id);
  if (crew.length > 0) return [...new Set(crew)];
  return [j.covered_by ?? j.user_id];
}

const isLate = (j: RecordJohn) => j.outcome === "late" || (j.done_at !== null && Date.parse(j.done_at) > Date.parse(j.due_at));

/** A John that was done, by anyone: ticked, and not struck since. */
const wasDone = (j: RecordJohn) => j.done_at !== null && j.outcome !== "missed";

function nameOf(facts: MoveOutFacts, userId: string, words: Words): string {
  return facts.names[userId] ?? words("week.record.someoneGone");
}

/** Every photo-proofed John done in those weeks, newest first, up to MOVE_OUT_PHOTOS_MAX. */
function photosOf(facts: MoveOutFacts, johns: readonly RecordJohn[], words: Words): MoveOutRecord["photos"] {
  const zone = facts.house.zone;
  const proofed = johns.filter((j) => j.photo_path && wasDone(j)).sort((a, b) => Date.parse(b.done_at!) - Date.parse(a.done_at!));
  const items = proofed.slice(0, MOVE_OUT_PHOTOS_MAX).map((j): MoveOutPhoto => {
    const at = new Date(j.done_at!);
    const late = isLate(j);
    return {
      path: j.photo_path!,
      john: j.name,
      line: words("house.moveOut.pdf.photoLine", {
        who: andNames(doersOf(facts, j).map((id) => nameOf(facts, id, words)), words),
        day: dateIn(at, "weekdayDayMonthYear", zone, words),
        time: dateIn(at, "time", zone, words),
      }),
      mark: late ? words("week.record.parts.late") : words("week.record.parts.clean"),
      late,
    };
  });
  const left = proofed.length - items.length;
  const note = proofed.length === 0 ? words("house.moveOut.pdf.noPhotos") : left > 0 ? words("house.moveOut.pdf.morePhotos", { n: left }) : null;
  return { title: words("house.moveOut.pdf.photos"), items, note };
}

/**
 * Who did what in those weeks, as the Track record counts it: each person who held or covered a John, the one
 * moving out first, then best on time first.
 */
function peopleOf(facts: MoveOutFacts, weeks: readonly RecordWeek[], words: Words): MoveOutTable {
  const ids = new Set(weeks.map((w) => w.id));
  const held = facts.record.johns.filter((j) => ids.has(j.week_id));
  const memberIds = [...new Set([...held.map((j) => j.user_id), ...held.flatMap((j) => (j.covered_by ? [j.covered_by] : []))])];
  const input: RecordInput = { ...facts.record, memberIds, now: facts.now, zone: facts.house.zone };
  const rows = recordRows(input, weeks, "month");
  const mover = rows.filter((r) => r.userId === facts.mover.userId);
  return {
    title: words("house.moveOut.pdf.people"),
    heads: ["", words("week.record.parts.clean"), words("week.record.parts.late"), words("week.record.parts.missed"), words("week.record.lines.covered")],
    rows: [...mover, ...rows.filter((r) => r.userId !== facts.mover.userId)].map((r) => [
      nameOf(facts, r.userId, words),
      String(r.counts.onTime),
      String(r.counts.late),
      String(r.counts.missed),
      String(r.counts.covered),
    ]),
  };
}

/** Each week since they moved in, newest first: how many of its Johns were done, and how many with a photo. */
function weeksOf(facts: MoveOutFacts, weeks: readonly RecordWeek[], words: Words): MoveOutTable {
  const rows = weeks.map((w) => {
    const johns = facts.record.johns.filter((j) => j.week_id === w.id);
    const done = johns.filter(wasDone);
    return [
      words("house.moveOut.pdf.weekOf", { day: dateIn(new Date(w.starts_at), "dayMonthYear", facts.house.zone, words) }),
      words("house.moveOut.pdf.doneOf", { done: done.length, dealt: johns.length }),
      String(done.filter((j) => j.photo_path).length),
    ];
  });
  return {
    title: words("house.moveOut.pdf.weeks"),
    heads: ["", words("house.moveOut.pdf.doneHead"), words("house.moveOut.pdf.photosHead")],
    rows,
  };
}

/** The move-out record's words and photos, for one person, from the house's record rows. */
export function moveOutRecord(facts: MoveOutFacts, words: Words): MoveOutRecord {
  const { house, mover, now } = facts;
  const weeks = weeksSince(facts);
  const ids = new Set(weeks.map((w) => w.id));
  const johns = facts.record.johns.filter((j) => ids.has(j.week_id));
  const done = johns.filter(wasDone);
  const photos = photosOf(facts, johns, words);
  const from = localDate(new Date(mover.joinedAt), house.zone);
  const to = mover.movingOutOn ?? localDate(now, house.zone);
  return {
    title: words("house.moveOut.title"),
    house: house.name,
    span: words("house.moveOut.pdf.span", {
      who: nameOf(facts, mover.userId, words),
      from: localDay(from, "dayMonthYear", words),
      to: localDay(to, "dayMonthYear", words),
    }),
    about: [words("house.moveOut.pdf.made", { day: dateIn(now, "dayMonthYear", house.zone, words) }), words("house.moveOut.pdf.about")],
    totals: words("house.moveOut.pdf.totals", {
      done: done.length,
      onTime: done.filter((j) => !isLate(j)).length,
      photos: done.filter((j) => j.photo_path).length,
    }),
    people: peopleOf(facts, weeks, words),
    weeks: weeksOf(facts, weeks, words),
    photos,
    counts: { photos: photos.items.length, done: done.length },
  };
}

/** The footer on each page: "Flat 3, move-out record, page 2 of 9". */
export function moveOutPageLine(house: string, page: { n: number; of: number }, words: Words): string {
  return words("house.moveOut.pdf.page", { house, n: page.n, of: page.of });
}
