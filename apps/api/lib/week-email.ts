import { houseKind, languageOf, weekEmail } from "@app/core";

import { sendEmail } from "@/lib/email";
import { must } from "@/lib/engine/shared";
import type { AdminClient } from "@/lib/supabase/admin";

// Your Johns this week, by email (docs/specs/week-email.md): once a house's
// week is dealt, the clock emails its Johns to everyone living there whose
// reminders are off on every device. A week goes once: week_emails is
// written just before sending, so a second clock finds it and leaves it,
// and each email carries an idempotency key besides.

/** How the clock sends them: Resend in the app, a fake in tests. */
export type SendEmail = typeof sendEmail;

/** What one turn of the clock did. */
export interface WeekEmailRun {
  /** Houses whose week went this turn. */
  houses: number;
  /** Emails Resend took. One that fails is logged and never holds the rest up. */
  emailed: number;
  /** One line for each house that failed; the next turn tries it again. */
  errors: string[];
}

interface Due {
  house_id: string;
  name: string;
  kind: string;
  timezone: string;
  week_starts: number;
  week_id: string;
  starts_on: string;
}

/**
 * Sends every week that's due (`weeks_to_email`: dealt, and it's daytime
 * where the house is), house by house, until `until` (a time in ms) has
 * passed; the next turn carries on.
 */
export async function sendWeekEmails(
  db: AdminClient,
  now: Date,
  { send = sendEmail, until = Infinity }: { send?: SendEmail; until?: number } = {},
): Promise<WeekEmailRun> {
  const run: WeekEmailRun = { houses: 0, emailed: 0, errors: [] };
  for (const week of must(await db.rpc("weeks_to_email", { p_now: now.toISOString() }), "weeks to email")) {
    if (Date.now() > until) break;
    try {
      const emailed = await sendHouseWeek(db, week, send);
      if (emailed !== null) {
        run.houses += 1;
        run.emailed += emailed;
      }
    } catch (e) {
      run.errors.push(`${week.house_id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return run;
}

/** One house's week, to each reader with something in it. Returns how many it emailed, or null when another clock has it. */
async function sendHouseWeek(db: AdminClient, week: Due, send: SendEmail): Promise<number | null> {
  const [readers, johns, onCall] = await Promise.all([
    db.rpc("week_email_readers", { p_house: week.house_id }),
    db.from("assignments").select("user_id, name, due_at").eq("week_id", week.week_id).is("done_at", null).is("outcome", null).order("due_at").order("name"),
    db.from("on_call_picks").select("user_id, john:johns!inner(name, archived_at)").eq("week_id", week.week_id).is("john.archived_at", null),
  ]);
  const theirs = must(johns, "johns");
  const picks = must(onCall, "on call");
  const emails = must(readers, "who gets it").flatMap((r) => {
    const facts = {
      house: { name: week.name, kind: houseKind(week.kind) },
      weekStarts: week.week_starts,
      johns: theirs.filter((j) => j.user_id === r.user_id).map((j) => ({ name: j.name, dueAt: new Date(j.due_at) })),
      onCall: picks.filter((p) => p.user_id === r.user_id).map((p) => p.john.name).sort(),
    };
    const message = weekEmail(facts, { name: r.name, language: languageOf(r.language), zone: r.timezone ?? week.timezone });
    return message ? [{ to: r, message }] : [];
  });
  // Taken before sending: a second clock's insert fails here, and it sends nothing.
  const { error: taken } = await db.from("week_emails").insert({ house_id: week.house_id, starts_on: week.starts_on, reader_count: emails.length });
  if (taken?.code === "23505") return null;
  if (taken) throw new Error(`taking the week: ${taken.message}`);
  let emailed = 0;
  for (const { to, message } of emails) {
    const result = await send(to.email, message, { tag: "week-email", idempotencyKey: `week-email-${week.house_id}-${week.starts_on}-${to.user_id}` });
    if (result.sent) emailed += 1;
  }
  return emailed;
}
