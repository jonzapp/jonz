import type { EmailMessage } from "@app/core";
import { describe, expect, it } from "vitest";

import type { SendOptions, SendResult } from "@/lib/email";
import { sendWeekEmails } from "@/lib/week-email";
import { adminClient, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk } from "@/tests/support/expect";
import { addJohns, makeHouse, type House } from "@/tests/support/factories";
import { dealt, play, weekOf } from "@/tests/support/ledger-houses";

/**
 * Your Johns this week, by email (docs/specs/week-email.md): once a week is
 * dealt, the clock emails its Johns to everyone in the house whose
 * reminders are off on every device. Everything happens in one week of May
 * 2025, which no other test plays, and the clock runs at fixed moments in
 * it. Every house in the database goes past the clock, so each test looks
 * only at its own house's emails.
 */

const db = adminClient();
const WEEK = weekOf("2025-05-14");
/** Monday 12 May 2025 in London (BST). */
const HALF_SEVEN = new Date("2025-05-12T06:30:00Z");
const EIGHT = new Date("2025-05-12T07:00:00Z");
const NINE_PM = new Date("2025-05-12T20:00:00Z");

interface Sent {
  to: string;
  message: EmailMessage;
  options: SendOptions;
}

/** The clock, with a post box instead of Resend. */
async function clock(now: Date) {
  const box: Sent[] = [];
  const send = async (to: string, message: EmailMessage, options: SendOptions): Promise<SendResult> => {
    box.push({ to, message, options });
    return { sent: true, id: `fake-${box.length}` };
  };
  const run = await sendWeekEmails(db, now, { send });
  return { run, sentTo: (house: House) => box.filter((s) => s.options.idempotencyKey?.includes(house.id)) };
}

async function weekRows(house: House) {
  const { data, error } = await db.from("week_emails").select("starts_on, reader_count").eq("house_id", house.id);
  expect(error).toBeNull();
  return data!;
}

/** Ava (the admin), Ben and Cal, a John each this week: Bins, Hob and Mop. */
async function may() {
  const house = await makeHouse(["Ava", "Ben", "Cal"]);
  const [ava, ben, cal] = house.everyone;
  await addJohns(house.id, [{ name: "Bins" }, { name: "Hob" }, { name: "Mop" }], WEEK);
  const johns = await dealt(house, WEEK);
  await play([johns.Bins, johns.Hob, johns.Mop], [[ava, "open"], [ben, "open"], [cal, "open"]]);
  return { house, ava, ben, cal, johns };
}

const addresses = (sent: Sent[]) => sent.map((s) => s.to).sort();
const emailsOf = (...people: Actor[]) => people.map((p) => p.email).sort();

/** Turns reminders on for a device of theirs. */
async function addDevice(who: Actor) {
  expectOk(await db.from("push_subscriptions").insert({ user_id: who.userId, endpoint: `https://fcm.googleapis.com/fcm/send/${who.userId}`, p256dh: "p", auth: "a" }));
}

describe("your Johns each week, by email", () => {
  it("goes to each person with their own Johns, once", async () => {
    const { house, ava, ben, cal } = await may();
    const { run, sentTo } = await clock(EIGHT);
    const sent = sentTo(house);
    expect(addresses(sent)).toEqual(emailsOf(ava, ben, cal));
    expect(run.errors.filter((e) => e.includes(house.id))).toEqual([]);

    const toBen = sent.find((s) => s.to === ben.email)!;
    expect(toBen.options).toEqual({ tag: "week-email", idempotencyKey: `week-email-${house.id}-${WEEK.startsOn}-${ben.userId}` });
    expect(toBen.message.subject).toBe("Your Johns this week at Ava's house");
    expect(toBen.message.text).toContain("Hi Ben, you have 1 John this week");
    expect(toBen.message.text).toContain("Hob:");
    expect(toBen.message.text).not.toMatch(/Bins|Mop/);
    expect(await weekRows(house)).toEqual([{ starts_on: WEEK.startsOn, reader_count: 3 }]);

    // The next turn of the clock finds the week sent, and sends nothing.
    expect((await clock(NINE_PM)).sentTo(house)).toEqual([]);
  });

  it("waits for 08:00 in the house's time, and not after 21:00", async () => {
    const { house } = await may();
    expect((await clock(HALF_SEVEN)).sentTo(house)).toEqual([]);
    expect((await clock(NINE_PM)).sentTo(house)).toEqual([]);
    expect(await weekRows(house)).toEqual([]);
    // 08:00 in London is 03:00 in New York.
    expectOk(await db.from("houses").update({ timezone: "America/New_York" }).eq("id", house.id));
    expect((await clock(EIGHT)).sentTo(house)).toEqual([]);
    expectOk(await db.from("houses").update({ timezone: "Europe/London" }).eq("id", house.id));
    expect((await clock(EIGHT)).sentTo(house)).toHaveLength(3);
  });

  it("leaves out anyone with reminders on a device, and anyone who stopped it", async () => {
    const { house, ava, ben, cal } = await may();
    await addDevice(ava);
    expectOk(await stop(cal));
    expect(addresses((await clock(EIGHT)).sentTo(house))).toEqual(emailsOf(ben));
    expect(await weekRows(house)).toEqual([{ starts_on: WEEK.startsOn, reader_count: 1 }]);
  });

  it("says what you're on call for, and leaves out whoever has nothing", async () => {
    const { house, ava, ben, cal, johns } = await may();
    const [glass] = await addJohns(house.id, [{ name: "Glass", onCall: {} }], WEEK);
    expectOk(await db.from("on_call_picks").insert({ week_id: johns.Bins.week_id, house_id: house.id, john_id: glass.id, user_id: cal.userId }));
    // Ben has done his; Cal's Mop has gone to Ava, who has two.
    await play([johns.Hob], [[ben, "done"]]);
    await play([johns.Mop], [[ava, "open"]]);
    const sent = (await clock(EIGHT)).sentTo(house);
    expect(addresses(sent)).toEqual(emailsOf(ava, cal));
    expect(sent.find((s) => s.to === ava.email)!.message.text).toContain("you have 2 Johns this week");
    const toCal = sent.find((s) => s.to === cal.email)!.message.text;
    expect(toCal).toContain("you’re on call this week");
    expect(toCal).toContain("On call: Glass");
  });

  it("isn't sent for a week the house skipped", async () => {
    const { house, johns } = await may();
    expectOk(await db.from("weeks").update({ skipped_at: WEEK.startsAt.toISOString() }).eq("id", johns.Bins.week_id));
    expect((await clock(EIGHT)).sentTo(house)).toEqual([]);
  });

  it("goes to a family's parents and kids alike, each with their own", async () => {
    const house = await makeHouse(["Sam", "Leo"], "family");
    const [sam, leo] = house.everyone;
    await addJohns(house.id, [{ name: "Beds" }, { name: "Laundry" }], WEEK);
    const johns = await dealt(house, WEEK);
    await play([johns.Beds, johns.Laundry], [[leo, "open"], [sam, "open"]]);
    const sent = (await clock(EIGHT)).sentTo(house);
    expect(addresses(sent)).toEqual(emailsOf(sam, leo));
    expect(sent.find((s) => s.to === leo.email)!.message.text).toContain("Beds:");
  });

  it("keeps who gets it, and what's been sent, to the server", async () => {
    const { house, ava } = await may();
    expectDenied(await ava.db.rpc("week_email_readers", { p_house: house.id }));
    expectDenied(await ava.db.rpc("weeks_to_email", { p_now: EIGHT.toISOString() }));
    expectDenied(await ava.db.from("week_emails").select("id"));
  });
});

/** Cal stops it on Settings, keeping everything else as it was. */
function stop(who: Actor) {
  return who.db.rpc("save_notifications", {
    p_wants_reminders: true,
    p_wants_checks: true,
    p_wants_flags: true,
    p_wants_deal: true,
    p_quiet_from: 22,
    p_quiet_until: 8,
    p_timezone: "Europe/London",
    p_wants_week_email: false,
  });
}
