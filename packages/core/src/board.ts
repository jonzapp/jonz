import { crewByJob, jobKey, tableInputs, type Crew, type CrewRow } from "./crew";
import type { Database, Json } from "./db-types";
import type { DealWhy } from "./deal";
import type { Currency, HouseRules, IsoDow, JohnWhen, Outcome } from "./domain";
import { closesAt, liveStatus, standsAt, type LiveStatus } from "./outcome";
import { standings, type TableRow } from "./points";
import { timesAYear } from "./repeat";

/** Weeks in an average year, for turning how often a John comes round into a week's worth. */
const WEEKS_A_YEAR = 365.25 / 7;

// The week as both apps show it, built from the rows they each read through
// RLS (the web on the server, the native app on the phone), so the two can't
// disagree about what a John's status is.

export type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

/** One John on the house's list, as House shows and edits it (the shape of a JohnDraft). */
export interface JohnDef {
  id: string;
  name: string;
  /** Its kind on the house's list (kinds.ts), null for none; absent on a new John not given one yet. */
  kindId?: string | null;
  points: number;
  /** Every N weeks, for a John that repeats in weeks (repeat.ts). */
  everyWeeks: number;
  /** Every N months (12 a year), or null for a John that repeats in weeks. */
  everyMonths: number | null;
  /** Which of its due day in the month (1 to 4, or 5 the last), for a John that repeats in months. */
  weekOfMonth: number | null;
  /** A month it lands in (repeat.ts monthIndex); null on a weekly John, or a monthly one not saved yet. */
  anchorMonth: number | null;
  /** The week a weekly John counts from; absent on one not saved yet. */
  anchorWeek?: number;
  dueWeekday: IsoDow;
  /** "21:00": the database's time, to the minute. */
  dueTime: string;
  needsPhoto: boolean;
  /** The group that shares it; null means the whole house. */
  groupId: string | null;
  /** On a set day (`day`), or on call: whenever someone flags it (`johns.kind`). */
  when: JohnWhen;
  /** On call: how long whoever is on call has to do it once it's flagged, in hours. */
  respondHours: number;
  /** On call: about how many times a week it needs doing, which is what the deal weighs it as. */
  perWeek: number;
  /** Done by: how many do it together (1 to 6), or 0 for everyone home (crew.ts). Its points are per person. */
  crewCount: number;
  /** Keeps its day: always dealt, on its own day, whatever the budget (steady.ts). Never on call. */
  keepsDay: boolean;
  /** In a family: what it earns a kid, in minor units (pocket money); 0 or absent earns nothing. */
  payMinor?: number;
  /** In a family: how old a kid has to be to be dealt it (johns.min_age), or null for anyone. */
  minAge?: number | null;
}

/** Where a new John starts in the editor: a weekly John, due Sunday night, for the whole house. */
export const NEW_JOHN: Omit<JohnDef, "id"> = {
  name: "",
  points: 2,
  everyWeeks: 1,
  everyMonths: null,
  weekOfMonth: null,
  anchorMonth: null,
  dueWeekday: 7,
  dueTime: "21:00",
  needsPhoto: false,
  groupId: null,
  when: "day",
  respondHours: 12,
  perWeek: 2,
  crewCount: 1,
  keepsDay: false,
  payMinor: 0,
  minAge: null,
};

/** A John on the list, from its row (a read without the on-call or monthly columns gets a weekly John due on a day). */
export function johnDef(
  row: Pick<Row<"johns">, "id" | "name" | "points" | "every_weeks" | "due_weekday" | "due_time" | "needs_photo" | "group_id"> &
    Partial<
      Pick<Row<"johns">, "john_kind_id" | "kind" | "respond_hours" | "per_week" | "every_months" | "week_of_month" | "anchor_month" | "anchor_week" | "crew_count" | "keeps_day" | "pay_minor" | "min_age">
    >,
): JohnDef {
  return {
    id: row.id,
    name: row.name,
    ...(row.john_kind_id !== undefined ? { kindId: row.john_kind_id } : {}),
    points: row.points,
    everyWeeks: row.every_weeks,
    everyMonths: row.every_months ?? null,
    weekOfMonth: row.week_of_month ?? null,
    anchorMonth: row.anchor_month ?? null,
    ...(row.anchor_week !== undefined ? { anchorWeek: row.anchor_week } : {}),
    dueWeekday: row.due_weekday as IsoDow,
    dueTime: row.due_time.slice(0, 5),
    needsPhoto: row.needs_photo,
    groupId: row.group_id,
    when: row.kind === "on_call" ? "on_call" : "day",
    respondHours: row.respond_hours ?? NEW_JOHN.respondHours,
    perWeek: row.per_week ?? NEW_JOHN.perWeek,
    crewCount: row.kind === "on_call" ? 1 : (row.crew_count ?? 1),
    keepsDay: row.kind !== "on_call" && (row.keeps_day ?? false),
    payMinor: row.pay_minor ?? 0,
    minAge: row.min_age ?? null,
  };
}

/** A group of housemates, as House shows and edits it. */
export interface GroupDef {
  id: string;
  name: string;
  memberIds: string[];
}

/** A group from its row, with who is in it. */
export function groupDef(row: Pick<Row<"groups">, "id" | "name"> & { group_members: { user_id: string }[] | null }): GroupDef {
  return { id: row.id, name: row.name, memberIds: (row.group_members ?? []).map((m) => m.user_id) };
}

/**
 * How much effort the list asks of the house in an average week: a
 * fortnightly John counts half, a quarterly one a thirteenth, an on-call one
 * as often as it needs doing, and one done together once per person (for
 * everyone home, `people`: the house).
 */
export function weeklyEffort(
  johns: readonly (Pick<JohnDef, "points" | "everyWeeks"> & Partial<Pick<JohnDef, "when" | "perWeek" | "everyMonths" | "crewCount">>)[],
  people = 1,
): number {
  return johns.reduce((sum, j) => {
    const each =
      j.when === "on_call"
        ? j.points * (j.perWeek ?? 1)
        : j.everyMonths
          ? (j.points * timesAYear({ everyWeeks: j.everyWeeks, everyMonths: j.everyMonths })) / WEEKS_A_YEAR
          : j.points / j.everyWeeks;
    const crew = j.when === "on_call" ? 1 : (j.crewCount ?? 1);
    return sum + each * (crew === 0 ? Math.max(1, people) : crew);
  }, 0);
}

/** The house's rules, from its row. */
export function rulesOf(
  house: Pick<
    Row<"houses">,
    | "timezone"
    | "currency"
    | "week_starts"
    | "stake_minor"
    | "late_forfeit_minor"
    | "missed_forfeit_minor"
    | "dispute_hours"
    | "cover_grace_hours"
    | "late_hours"
    | "deal_mode"
    | "deal_budget"
  > & { next_week_starts?: number | null },
): HouseRules {
  return {
    timezone: house.timezone,
    currency: house.currency as Currency,
    weekStarts: house.week_starts as IsoDow,
    ...(house.next_week_starts ? { weekStartsNext: house.next_week_starts as IsoDow } : {}),
    stakeMinor: house.stake_minor,
    lateForfeitMinor: house.late_forfeit_minor,
    missedForfeitMinor: house.missed_forfeit_minor,
    disputeHours: house.dispute_hours,
    coverGraceHours: house.cover_grace_hours,
    lateHours: house.late_hours,
    dealMode: house.deal_mode === "classic" ? "classic" : "smart",
    dealBudget: house.deal_budget,
  };
}

export type WeekRow = Pick<Row<"weeks">, "id" | "starts_on" | "starts_at" | "ends_at">;

export type AssignmentRow = Pick<
  Row<"assignments">,
  | "id"
  | "user_id"
  | "name"
  | "points"
  | "needs_photo"
  | "due_at"
  | "original_due_at"
  | "group_name"
  | "done_at"
  | "photo_path"
  | "outcome"
  | "excused"
  | "covered_by"
> & {
  /** The John on the list it was dealt from: null once that John is deleted, absent when not read. */
  john_id?: string | null;
  /** That John's kind as the list has it now, when the read says (house_today): its name and lid colour. */
  kind_name?: string | null;
  kind_colour?: string | null;
  /** That John as the list has it now (`johns(every_weeks, every_months)`), when the read embeds it. */
  johns?: { every_weeks: number; every_months?: number | null } | null;
  /** The week it was dealt or flagged in, when read: a flag can outlast its week. */
  week_id?: string;
  /** On a flag: when it was raised, and by whom (null: opened again after a miss). */
  flagged_at?: string | null;
  flagged_by?: string | null;
  /** On a John due on a day: when it turns missed (null on one dealt before the late window), when read. */
  closes_at?: string | null;
  /** Why the deal gave it to whom it did (deal.ts DealWhy), when read; null on a flag or one dealt before the deal kept it. */
  dealt?: Json | null;
  /** On a Together John's place: the job its places share (crew.ts), when read. */
  job_id?: string | null;
  /** When a roll call left its holder off, when read. */
  absent_at?: string | null;
  /** Done by covered_by before its cover opened (claims.md), when read. */
  claimed?: boolean;
  /** Who did it, on the place a roll call was ticked from (`crew(user_id, is_helper, points)`), when read. */
  crew?: CrewRow[] | null;
  /** When its holder planned to do it (Plan it), when read. */
  planned_at?: string | null;
  /** Until when its owner holds covers off ("I'm on it", hold_cover), when read. */
  cover_hold_ends_at?: string | null;
  /** In a family: a kid's tick waiting for a parent's OK, when read. */
  awaits_ok?: boolean;
  /** In a family: what it earns a kid (pocket money), when read. */
  pay_minor?: number;
};

/** An open dispute, with its votes: `disputes` and `dispute_votes` as read. */
export interface DisputeRow {
  id: string;
  assignment_id: string;
  raised_by: string | null;
  reason: string;
  closes_at: string;
  dispute_votes: { user_id: string; upholds: boolean }[] | null;
  /** A photo whoever ticked it answered with (answer_dispute). Absent when the read didn't ask. */
  photo_path?: string | null;
}

export interface DisputeView {
  id: string;
  assignmentId: string;
  raisedBy: string | null;
  reason: string;
  closesAt: Date;
  uphold: number;
  reject: number;
  /** How the viewer voted, or null if they haven't. */
  myVote: boolean | null;
  /** Whoever ticked it answered with a photo. */
  answered?: boolean;
}

export interface BoardItem {
  id: string;
  /** The John on the list it was dealt from; null once that John is deleted, or when the read didn't say. */
  johnId: string | null;
  /** How often that John comes round, from the list; null when the read didn't embed it or the John is gone. */
  everyWeeks: number | null;
  /** Every N months instead, when it repeats in months; null or absent otherwise, or when the read didn't say. */
  everyMonths?: number | null;
  userId: string;
  name: string;
  /** Its John's kind on the list now and its lid colour; null when not read or the John is gone, '' for no kind. */
  kindName?: string | null;
  kindColour?: string | null;
  points: number;
  needsPhoto: boolean;
  dueAt: Date;
  /** Set when time away pulled the due date forward: when it was due before. */
  movedFrom: Date | null;
  /** The group it belongs to, as dealt; null for everyone's. */
  groupName: string | null;
  doneAt: Date | null;
  photoPath: string | null;
  /** The housemate who covered it, when it was done by someone other than `userId`. */
  coveredBy: string | null;
  /** Done by `coveredBy` before its cover opened, so `userId` isn't blamed (claims.md). */
  claimed?: boolean;
  outcome: Outcome | null;
  status: LiveStatus;
  /** When a tick in the dispute window stands, if nothing changes; null while it waits for a parent's OK. */
  standsAt: Date | null;
  /** In a family: a kid's tick waiting for a parent's OK (no closing time). */
  awaitsOk?: boolean;
  /** In a family: what it earns a kid, in minor units (0 earns nothing). */
  payMinor?: number;
  dispute: DisputeView | null;
  /** On a flag (an on-call John someone said needs doing): when, and who said so. */
  flaggedAt: Date | null;
  flaggedBy: string | null;
  /** When it turns missed if nobody does it (outcome.ts closesAt). */
  closesAt: Date;
  /** A John from last week that is still open (a flag, or one due late on its last day): it stays its holder's, and isn't on this week's Table. */
  carried: boolean;
  /** Why the deal gave it to whom it did; null on a flag, or a John dealt before the deal kept it. */
  dealt: DealWhy | null;
  /** On a Together John: the job its places share (crew.ts); null on a John done by one. */
  jobId?: string | null;
  /** Everyone with a place in its job on the board, its holder among them, in the board's order; null on a John done by one. */
  together?: string[] | null;
  /** When the roll call left its holder off: a miss once that stands. */
  absentAt?: Date | null;
  /** Who did it, once a roll call ticked it: on every place it settled. */
  crew?: Crew | null;
  /** When its holder planned to do it (Plan it): they're reminded then. */
  plannedAt?: Date | null;
  /** Until when its owner holds covers off ("I'm on it"): nobody can cover it before then. Set once. */
  heldUntil?: Date | null;
}

export interface WeekBoard {
  week: { id: string; startsOn: string; startsAt: Date; endsAt: Date } | null;
  items: BoardItem[];
  table: TableRow[];
  /** Nothing has ever been dealt in this house. */
  notStarted: boolean;
  /**
   * Whether photo receipts are open to the house (a House Pass extra).
   * Without them no John asks for a photo, and none can be added; absent
   * reads as open.
   */
  photos?: boolean;
}

/** What the board is built from. */
interface BoardInput {
  week: WeekRow | null;
  assignments: readonly AssignmentRow[];
  disputes: readonly DisputeRow[];
  memberIds: readonly string[];
  /** Whose votes count as "mine". */
  userId: string;
  everDealt: boolean;
  disputeHours: number;
  now: Date;
  /** In a family: the kids, whose Johns earn what they say (pocket money). Absent, nothing earns. */
  earners?: readonly string[];
  /** Whether photo receipts are open (the House Pass): without them, no John needs a photo. Absent, they are. */
  photos?: boolean;
}

/** The open disputes by job. A job has one check, raised on one of its places: every place shows it. */
function disputesByJob(input: BoardInput): Map<string, DisputeView> {
  const jobOf = new Map(input.assignments.map((a) => [a.id, jobKey({ id: a.id, jobId: a.job_id })]));
  const disputeBy = new Map<string, DisputeView>();
  for (const d of input.disputes) {
    const votes = d.dispute_votes ?? [];
    disputeBy.set(jobOf.get(d.assignment_id) ?? d.assignment_id, {
      id: d.id,
      assignmentId: d.assignment_id,
      raisedBy: d.raised_by,
      reason: d.reason,
      closesAt: new Date(d.closes_at),
      uphold: votes.filter((v) => v.upholds).length,
      reject: votes.filter((v) => !v.upholds).length,
      myVote: votes.find((v) => v.user_id === input.userId)?.upholds ?? null,
      answered: Boolean(d.photo_path),
    });
  }
  return disputeBy;
}

/** What every John on the board is read against. */
interface BoardSetting {
  input: BoardInput;
  week: WeekRow;
  photos: boolean;
  disputeBy: Map<string, DisputeView>;
  crews: ReturnType<typeof crewByJob>;
  /** The week's Johns in the board's order. */
  sorted: readonly AssignmentRow[];
}

/** One John on the board, from its row: its live status, its dispute and who it's done with. */
/** Done in its holder's place before its cover opened (claims.md). */
const claimedRow = (a: AssignmentRow) => a.claimed === true && a.covered_by !== null;

function boardItem(a: AssignmentRow, at: BoardSetting): BoardItem {
  const { input, week } = at;
  const job = jobKey({ id: a.id, jobId: a.job_id });
  const dispute = at.disputeBy.get(job) ?? null;
  const doneAt = a.done_at ? new Date(a.done_at) : null;
  const absentAt = a.absent_at ? new Date(a.absent_at) : null;
  const outcome = a.outcome as Outcome | null;
  const dueAt = new Date(a.due_at);
  const flaggedAt = a.flagged_at ? new Date(a.flagged_at) : null;
  // Weeks follow on from each other, so last week ended when this one started.
  const carried = a.week_id !== undefined && a.week_id !== week.id;
  const facts = {
    dueAt,
    doneAt,
    excused: a.excused,
    disputeOpen: dispute !== null,
    awaitsOk: a.awaits_ok ?? false,
    weekEndsAt: new Date(carried ? week.starts_at : week.ends_at),
    flaggedAt,
    closesAt: a.closes_at ? new Date(a.closes_at) : null,
    absentAt,
  };
  const status = liveStatus({ ...facts, outcome, coveredBy: a.covered_by, claimed: claimedRow(a) }, input.now, input.disputeHours);
  const checkedFrom = doneAt ?? absentAt;
  return {
    id: a.id,
    johnId: a.john_id ?? null,
    everyWeeks: a.johns?.every_weeks ?? null,
    everyMonths: a.johns?.every_months ?? null,
    userId: a.user_id,
    name: a.name,
    points: a.points,
    needsPhoto: a.needs_photo && at.photos,
    dueAt,
    movedFrom: a.original_due_at ? new Date(a.original_due_at) : null,
    groupName: a.group_name,
    doneAt,
    photoPath: a.photo_path,
    coveredBy: a.covered_by,
    ...(claimedRow(a) ? { claimed: true } : {}),
    outcome,
    status,
    standsAt: checkedFrom && !outcome && !facts.awaitsOk ? standsAt(checkedFrom, input.disputeHours) : null,
    awaitsOk: facts.awaitsOk && !outcome,
    // Only a kid's earns: a parent's own Johns earn nothing.
    ...(a.pay_minor && input.earners?.includes(a.covered_by ?? a.user_id) ? { payMinor: a.pay_minor } : {}),
    dispute,
    flaggedAt,
    flaggedBy: a.flagged_by ?? null,
    closesAt: closesAt(facts),
    carried,
    dealt: readDealt(a.dealt),
    jobId: a.job_id ?? null,
    together: a.job_id ? at.sorted.filter((x) => x.job_id === a.job_id).map((x) => x.user_id) : null,
    absentAt,
    crew: at.crews.get(job) ?? null,
    plannedAt: a.planned_at ? new Date(a.planned_at) : null,
    heldUntil: a.cover_hold_ends_at ? new Date(a.cover_hold_ends_at) : null,
  };
}

/**
 * This week's board: every John with its live status and any open dispute
 * on it, and the week's table. `week` is null when this week hasn't been
 * dealt; `everDealt` says whether any week ever has.
 */
export function buildWeekBoard(input: BoardInput): WeekBoard {
  const { week, memberIds } = input;
  const photos = input.photos ?? true;
  if (!week) return { week: null, items: [], table: standings([], memberIds), notStarted: !input.everDealt, photos };

  const sorted = [...input.assignments].sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const setting: BoardSetting = { input, week, photos, disputeBy: disputesByJob(input), crews: crewByJob(input.assignments), sorted };
  // Each with its John's kind as the list has it now.
  const items = sorted.map((a) => ({ ...boardItem(a, setting), kindName: a.kind_name ?? null, kindColour: a.kind_colour ?? null }));

  const { rows, jobs } = tableInputs(items.filter((i) => !i.carried));
  return {
    week: { id: week.id, startsOn: week.starts_on, startsAt: new Date(week.starts_at), endsAt: new Date(week.ends_at) },
    items,
    table: standings(rows, memberIds, jobs),
    notStarted: false,
    photos,
  };
}

const DEALT_BY: ReadonlySet<string> = new Set(["only", "behind", "fewer", "draw", "back", "oneEach", "mostRoom", "turn", "nextInLine"]);
const MOVED: ReadonlySet<string> = new Set(["taken", "suits", "away", "gone"]);

/** A stored DealWhy, or null when there is none or it isn't one (a shape this build doesn't know). */
export function readDealt(json: Json | null | undefined): DealWhy | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const { to, by, weighed, away, mode, budget, waited, stretched, again, moved, passedFrom } = json;
  if (typeof to !== "string" || typeof by !== "string" || !DEALT_BY.has(by)) return null;
  if (!Array.isArray(weighed) || !Array.isArray(away)) return null;
  const people: DealWhy["weighed"] = [];
  for (const w of weighed) {
    if (!w || typeof w !== "object" || Array.isArray(w)) return null;
    if (typeof w.userId !== "string" || typeof w.standing !== "number") return null;
    people.push({
      userId: w.userId,
      standing: w.standing,
      ...(w.last === true ? { last: true as const } : {}),
      ...(w.full === true ? { full: true as const } : {}),
      ...(typeof w.room === "number" ? { room: w.room } : {}),
      ...(typeof w.place === "number" ? { place: w.place } : {}),
    });
  }
  return {
    to,
    by: by as DealWhy["by"],
    weighed: people,
    away: away.filter((id): id is string => typeof id === "string"),
    ...(mode === "smart" || mode === "classic" ? { mode } : {}),
    ...(typeof budget === "number" ? { budget } : {}),
    ...(typeof waited === "number" && waited > 0 ? { waited } : {}),
    ...(stretched === true ? { stretched: true as const } : {}),
    ...(again === true ? { again: true as const } : {}),
    ...(typeof passedFrom === "string" ? { passedFrom } : {}),
    ...(typeof moved === "string" && MOVED.has(moved) ? { moved: moved as DealWhy["moved"] } : {}),
  };
}
