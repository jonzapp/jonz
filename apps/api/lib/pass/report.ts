import {
  hasPass,
  houseKind,
  languageOf,
  monthReport,
  monthReportEmail,
  monthWindow,
  passOf,
  reportMonth,
  type Currency,
  type ReportFacts,
} from "@app/core";

import { sendEmail } from "@/lib/email";
import { must } from "@/lib/engine/shared";
import type { AdminClient } from "@/lib/supabase/admin";

// The monthly house report (docs/specs/month-report.md), a House Pass
// extra: early each month, the clock emails each house with the Pass how
// the month before went. A house's report waits until that month can't
// change any more (every John due in it settled, and its money split if it
// had any), then goes once: month_reports is written just before sending,
// so a second clock finds it and leaves it, and each email carries an
// idempotency key besides.

/** How the clock sends the reports: Resend in the app, a fake in tests. */
export type SendEmail = typeof sendEmail;

/** What one turn of the clock did. */
export interface ReportRun {
  /** Houses whose report went this turn. */
  houses: number;
  /** Emails Resend took. One that fails is logged and never holds the rest up. */
  emailed: number;
  /** One line for each house that failed; the next turn tries it again. */
  errors: string[];
}

interface Due {
  house: HouseRow;
  /** `yyyy-MM`: the month the report is about. */
  month: string;
}

interface HouseRow {
  id: string;
  name: string;
  kind: string;
  currency: string;
  timezone: string;
  stake_minor: number;
  splits_pass: boolean;
  pass_plan: string;
  pass_ends_at: string | null;
  pass_bought_by: string | null;
}

/**
 * Sends every report that's due, house by house, until `until` (a time in
 * ms) has passed; the next turn carries on.
 */
export async function sendMonthReports(
  db: AdminClient,
  now: Date,
  { send = sendEmail, until = Infinity }: { send?: SendEmail; until?: number } = {},
): Promise<ReportRun> {
  const run: ReportRun = { houses: 0, emailed: 0, errors: [] };
  for (const { house, month } of await dueHouses(db, now)) {
    if (Date.now() > until) break;
    try {
      const emailed = await sendHouseReport(db, { house, month }, send);
      if (emailed !== null) {
        run.houses += 1;
        run.emailed += emailed;
      }
    } catch (e) {
      run.errors.push(`${house.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return run;
}

/** Houses with the Pass whose last month's report hasn't gone. */
async function dueHouses(db: AdminClient, now: Date): Promise<Due[]> {
  const { data: houses, error } = await db
    .from("houses")
    .select("id, name, kind, currency, timezone, stake_minor, splits_pass, pass_plan, pass_ends_at, pass_bought_by")
    .or(`pass_plan.eq.founding,pass_ends_at.gt.${now.toISOString()}`);
  if (error) throw new Error(`Couldn't read the houses: ${error.message}`);
  const due = (houses ?? [])
    .filter((h) => hasPass(passOf(h), now))
    .map((house) => ({ house, month: reportMonth(now, house.timezone) }))
    .filter((d): d is Due => d.month !== null);
  if (due.length === 0) return [];
  const { data: sent, error: unread } = await db
    .from("month_reports")
    .select("house_id, month")
    .in("month", [...new Set(due.map((d) => d.month))]);
  if (unread) throw new Error(`Couldn't read the reports sent: ${unread.message}`);
  const done = new Set((sent ?? []).map((r) => `${r.house_id} ${r.month}`));
  return due.filter((d) => !done.has(`${d.house.id} ${d.month}`));
}

/**
 * One house's report: nothing yet while its month can still change, nothing
 * ever for a month with nothing dealt in it. Returns how many it emailed,
 * or null when it sent nothing this turn.
 */
async function sendHouseReport(db: AdminClient, due: Due, send: SendEmail): Promise<number | null> {
  const { house, month } = due;
  const weekIds = await monthWeeks(db, due);
  if (weekIds.length === 0 || !(await settled(db, due, weekIds))) return null;
  const report = monthReport(await readFacts(db, due));
  if (!report) return null;
  const readers = must(await db.rpc("month_report_readers", { p_house: house.id }), "who gets it");
  // Taken before sending: a second clock's insert fails here, and it sends nothing.
  const { error: taken } = await db.from("month_reports").insert({ house_id: house.id, month, reader_count: readers.length });
  if (taken?.code === "23505") return null;
  if (taken) throw new Error(`taking the report: ${taken.message}`);
  let emailed = 0;
  for (const r of readers) {
    const message = monthReportEmail(report, { userId: r.user_id, name: r.name, language: languageOf(r.language) });
    const result = await send(r.email, message, { tag: "month-report", idempotencyKey: `month-report-${house.id}-${month}-${r.user_id}` });
    if (result.sent) emailed += 1;
  }
  return emailed;
}

/** The weeks that started in the month: a quiet month has none, and no report. */
async function monthWeeks(db: AdminClient, { house, month }: Due): Promise<string[]> {
  const { startsAt, endsAt } = monthWindow(month, house.timezone);
  const weeks = must(
    await db.from("weeks").select("id").eq("house_id", house.id).gte("starts_at", startsAt.toISOString()).lt("starts_at", endsAt.toISOString()),
    "weeks",
  );
  return weeks.map((w) => w.id);
}

/**
 * Whether the month can't change any more: every John in a week that started
 * in it settled (the Track record's month, so its last week can run on into
 * the next), every John due in it settled (its money), and, if any of them
 * cost money or the house split the House Pass's cost in it, the month split
 * (closeMonths, engine/close.ts).
 */
async function settled(db: AdminClient, { house, month }: Due, weekIds: readonly string[]): Promise<boolean> {
  const { startsAt, endsAt } = monthWindow(month, house.timezone);
  const open = () => db.from("assignments").select("id", { count: "exact", head: true }).eq("house_id", house.id).is("outcome", null);
  const [inWeeks, dueIn] = await Promise.all([
    open().in("week_id", [...weekIds]),
    open().gte("due_at", startsAt.toISOString()).lt("due_at", endsAt.toISOString()),
  ]);
  for (const r of [inWeeks, dueIn]) if (r.error) throw new Error(`unsettled: ${r.error.message}`);
  if ((inWeeks.count ?? 0) > 0 || (dueIn.count ?? 0) > 0) return false;
  const [fees, pass] = await Promise.all([db.rpc("house_ledger_fees", { p_house: house.id }), db.rpc("house_ledger_pass", { p_house: house.id })]);
  const costs = must(fees, "fees").some((f) => f.month === month && !f.let_off) || must(pass, "pass").some((p) => p.month === month);
  if (!costs) return true;
  const closed = must(await db.from("month_closes").select("month").eq("house_id", house.id).eq("month", month), "month closes");
  return closed.length > 0;
}

/** What the report is made from, as the app reads it (house_record, house_ledger_money, house_pocket). */
async function readFacts(db: AdminClient, { house, month }: Due): Promise<ReportFacts> {
  const kind = houseKind(house.kind);
  const [weeks, johns, crew, members, money, pocket] = await Promise.all([
    db.from("weeks").select("id, starts_on, starts_at, ends_at, skipped_at").eq("house_id", house.id),
    db
      .from("assignments")
      .select("id, week_id, user_id, name, points, due_at, done_at, outcome, excused, covered_by, changed_by, job_id, absent_at, claimed, done_early")
      .eq("house_id", house.id),
    db.from("crew_members").select("job_id, assignment_id, user_id, is_helper, points").eq("house_id", house.id),
    db.from("members").select("user_id, role, streak, joined_at").eq("house_id", house.id).order("joined_at"),
    kind === "family" || !playsForMoney(house) ? null : db.rpc("house_ledger_money", { p_house: house.id }),
    kind === "family" ? db.rpc("house_pocket_earnings", { p_house: house.id }) : null,
  ]);
  const living = must(members, "members");
  const moneyRows = money ? must(money, "money") : null;
  const names = await namesOf(db, [...living.map((m) => m.user_id), ...(moneyRows ?? []).map((r) => r.user_id)]);
  return {
    month,
    house: { name: house.name, kind, currency: house.currency as Currency, zone: house.timezone },
    // Shares and time away only colour the Track record's squares, which a report doesn't draw.
    record: { weeks: must(weeks, "weeks"), johns: must(johns, "johns"), crew: must(crew, "crew"), shares: [], away: [], memberIds: living.map((m) => m.user_id) },
    names,
    streaks: new Map(living.map((m) => [m.user_id, m.streak])),
    parents: new Set(kind === "family" ? living.filter((m) => m.role === "admin").map((m) => m.user_id) : []),
    money: moneyRows && {
      month: new Map(moneyRows.map((r) => [r.user_id, Number((r.months as Record<string, number>)[month] ?? 0)])),
      stillOwed: new Map(moneyRows.map((r) => [r.user_id, Number(r.still_owed)])),
    },
    pocket: pocket ? sumByPerson(must(pocket, "pocket money").filter((p) => p.month === month)) : null,
  };
}

/** A house with money in its months: a Stake, or the House Pass's cost split (Split the Pass). */
function playsForMoney(house: HouseRow): boolean {
  return house.stake_minor > 0 || house.splits_pass;
}

/** Everyone's name, living here or moved out; an account deleted has none. */
async function namesOf(db: AdminClient, ids: string[]): Promise<Map<string, string>> {
  const rows = must(await db.from("profiles").select("id, display_name, deleted_at").in("id", [...new Set(ids)]), "names");
  return new Map(rows.filter((p) => !p.deleted_at).map((p) => [p.id, p.display_name]));
}

function sumByPerson(rows: readonly { user_id: string; amount_minor: number }[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.user_id, (sums.get(r.user_id) ?? 0) + r.amount_minor);
  return sums;
}
