import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { runDeletions } from "@/lib/account/deletions";
import { appleApi } from "@/lib/apple";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { tickAll } from "@/lib/engine/tick";
import { clearOldRecords } from "@/lib/move-out/store";
import { sendOutbox } from "@/lib/moves/messages";
import { stopCarriedPasses } from "@/lib/pass/moves";
import { sendMonthReports } from "@/lib/pass/report";
import { passStripe } from "@/lib/pass/stripe";
import { pushNotifier } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWeekEmails } from "@/lib/week-email";

/**
 * The clock's endpoint. pg_cron calls it every ten minutes through pg_net
 * (supabase/migrations/*_tick_schedule.sql) with the shared secret; Vercel
 * Cron can call it too, with the same header. It is the only caller that
 * sends pushes.
 */
function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function tick(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const db = createAdminClient();
  const now = new Date();
  const results = await tickAll(db, now, pushNotifier(db));
  // A House Pass its buyer left behind or carried too long stops renewing (lib/pass/moves.ts).
  const stripe = passStripe();
  if (stripe) {
    try {
      await stopCarriedPasses(db, stripe, now);
    } catch (e) {
      results.push({ houseId: "moving_pass", error: e instanceof Error ? e.message : String(e) });
    }
  }
  // Accounts being deleted: their Pass stops (or starts again), and on the day they go, Apple's link ends (lib/account/deletions.ts).
  try {
    const run = await runDeletions(db, { stripe, apple: appleApi(env.appleKey(), () => new Date()) }, now);
    for (const error of run.errors) results.push({ houseId: "deletions", error });
  } catch (e) {
    results.push({ houseId: "deletions", error: e instanceof Error ? e.message : String(e) });
  }
  // Move-out records kept for more than a day (lib/move-out/store.ts).
  try {
    await clearOldRecords(db, now);
  } catch (e) {
    results.push({ houseId: "move_out_records", error: e instanceof Error ? e.message : String(e) });
  }
  // The owner's messages still to push and email, for up to 20 seconds (lib/moves/messages.ts).
  try {
    await sendOutbox({ db, notify: pushNotifier(db), email: sendEmail }, { until: Date.now() + 20_000 });
  } catch (e) {
    results.push({ houseId: "messages", error: e instanceof Error ? e.message : String(e) });
  }
  // Last month's report to each house with the House Pass, for up to 15 seconds (lib/pass/report.ts).
  try {
    const reports = await sendMonthReports(db, now, { until: Date.now() + 15_000 });
    for (const error of reports.errors) results.push({ houseId: "month_reports", error });
  } catch (e) {
    results.push({ houseId: "month_reports", error: e instanceof Error ? e.message : String(e) });
  }
  // The week just dealt, to everyone with reminders off, for up to 15 seconds (lib/week-email.ts).
  try {
    const weeks = await sendWeekEmails(db, now, { until: Date.now() + 15_000 });
    for (const error of weeks.errors) results.push({ houseId: "week_emails", error });
  } catch (e) {
    results.push({ houseId: "week_emails", error: e instanceof Error ? e.message : String(e) });
  }
  const failed = results.filter((r) => r.error);
  return NextResponse.json(
    { houses: results.length, failed: failed.length, errors: failed.slice(0, 5) },
    { status: failed.length ? 500 : 200 },
  );
}

export const POST = tick;
export const GET = tick;
