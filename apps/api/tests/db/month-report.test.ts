import type { EmailMessage } from "@app/core";
import { describe, expect, it } from "vitest";

import type { SendOptions, SendResult } from "@/lib/email";
import { sendMonthReports } from "@/lib/pass/report";
import { adminClient, type Actor } from "@/tests/support/clients";
import { expectOk } from "@/tests/support/expect";
import { addJohns, makeHouse, type House } from "@/tests/support/factories";
import { dealt, play, rulesFrom, split, weekOf } from "@/tests/support/ledger-houses";

/**
 * The monthly house report (docs/specs/month-report.md): early each month
 * the clock emails each house with the House Pass how the month before
 * went, once that month can't change any more. Everything happens in March
 * 2025, a month no other test plays, and the clock runs at fixed moments
 * in April. Every house in the database goes past the clock, so each test
 * looks only at its own house's emails.
 */

const db = adminClient();
const MONTH = "2025-03";
const WEEK = weekOf("2025-03-12");
/** 1 April 2025, 11:00 in London (BST): the morning the March reports go. */
const MORNING = new Date("2025-04-01T10:00:00Z");
/** 08:00 in London the same day: too early. */
const EARLY = new Date("2025-04-01T07:00:00Z");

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
  const run = await sendMonthReports(db, now, { send });
  return { run, sentTo: (house: House) => box.filter((s) => s.options.idempotencyKey?.includes(house.id)) };
}

/** A House Pass that runs well past every moment here. */
async function givePass(house: House) {
  expectOk(await db.from("houses").update({ pass_plan: "yearly", pass_ends_at: "2099-01-01T00:00:00Z", pass_bought_by: house.admin.userId }).eq("id", house.id));
}

async function reportRows(house: House) {
  const { data, error } = await db.from("month_reports").select("month, reader_count").eq("house_id", house.id);
  expect(error).toBeNull();
  return data!;
}

/** Ava (the admin), Ben and Cal with the Pass, one week of March: Ben's Bins missed (£3), Cal's Hob late (£1), Ava's Mop done. */
async function march() {
  const house = await makeHouse(["Ava", "Ben", "Cal"]);
  const [ava, ben, cal] = house.everyone;
  await givePass(house);
  await addJohns(house.id, [{ name: "Bins" }, { name: "Hob", points: 3 }, { name: "Mop", points: 1 }], WEEK);
  const johns = await dealt(house, WEEK);
  return { house, ava, ben, cal, johns };
}

describe("the monthly house report", () => {
  it("emails everyone in a house with the Pass once March is split, and only once", async () => {
    const { house, ava, ben, cal, johns } = await march();
    await play([johns.Bins, johns.Hob, johns.Mop], [[ben, "missed"], [cal, "late"], [ava, "done"]]);
    await split(house.id, MONTH);

    const { run, sentTo } = await clock(MORNING);
    const sent = sentTo(house);
    expect(sent.map((s) => s.to).sort()).toEqual([ava.email, ben.email, cal.email].sort());
    expect(sent.map((s) => s.options)).toContainEqual({ tag: "month-report", idempotencyKey: `month-report-${house.id}-${MONTH}-${ben.userId}` });
    expect(run.errors.filter((e) => e.includes(house.id))).toEqual([]);

    const toBen = sent.find((s) => s.to === ben.email)!.message;
    expect(toBen.subject).toBe("How March went at Ava's house");
    expect(toBen.text).toContain("You: 1 John: 1 missed.");
    expect(toBen.text).toContain("Cal: 1 John: 1 late.");
    expect(toBen.text).toContain("What March came to:");
    expect(toBen.text).toContain(`/week/record?span=month&at=${MONTH}`);
    expect(await reportRows(house)).toEqual([{ month: MONTH, reader_count: 3 }]);

    // The next turn of the clock finds March sent, and sends nothing.
    expect((await clock(MORNING)).sentTo(house)).toEqual([]);
  });

  it("waits for 09:00 on the 1st in the house's time", async () => {
    const { house, ava, ben, cal, johns } = await march();
    await play([johns.Bins, johns.Hob, johns.Mop], [[ben, "done"], [cal, "done"], [ava, "done"]]);
    expect((await clock(EARLY)).sentTo(house)).toEqual([]);
    expect(await reportRows(house)).toEqual([]);
    expect((await clock(MORNING)).sentTo(house)).toHaveLength(3);
  });

  it("waits while a John due in March is open, then while its money isn't split", async () => {
    const { house, ava, ben, cal, johns } = await march();
    await play([johns.Hob, johns.Mop], [[cal, "done"], [ava, "done"]]);
    expect((await clock(MORNING)).sentTo(house)).toEqual([]);

    await play([johns.Bins], [[ben, "missed"]]);
    expect((await clock(MORNING)).sentTo(house)).toEqual([]);

    await split(house.id, MONTH);
    expect((await clock(MORNING)).sentTo(house)).toHaveLength(3);
  });

  it("waits for a week that started in March to finish, though its Johns fall due in April", async () => {
    const { house, ava, ben, cal, johns } = await march();
    await play([johns.Bins, johns.Hob, johns.Mop], [[ben, "done"], [cal, "done"], [ava, "done"]]);
    // Monday 31 March starts the month's last week; its Johns are due in April.
    const last = await dealt(house, weekOf("2025-03-31"));
    const lastJohns = [last.Bins, last.Hob, last.Mop];
    expect(lastJohns.every((j) => j.due_at >= "2025-04-01")).toBe(true);
    expect((await clock(MORNING)).sentTo(house)).toEqual([]);

    await play(lastJohns, [[ava, "done"], [ben, "done"], [cal, "done"]]);
    const sent = (await clock(MORNING)).sentTo(house);
    expect(sent).toHaveLength(3);
    expect(sent.find((s) => s.to === ben.email)!.message.text).toContain("You: 2 Johns: all on time.");
  });

  it("isn't sent to someone who turned it off in Settings", async () => {
    const { house, ava, ben, cal, johns } = await march();
    await play([johns.Bins, johns.Hob, johns.Mop], [[ben, "done"], [cal, "done"], [ava, "done"]]);
    expectOk(await turnOff(ben));

    const sent = (await clock(MORNING)).sentTo(house);
    expect(sent.map((s) => s.to).sort()).toEqual([ava.email, cal.email].sort());
    expect(await reportRows(house)).toEqual([{ month: MONTH, reader_count: 2 }]);
  });

  it("isn't sent once the Pass has ended, or for a month with nothing dealt", async () => {
    const ended = await march();
    await play([ended.johns.Bins, ended.johns.Hob, ended.johns.Mop], [[ended.ben, "done"], [ended.cal, "done"], [ended.ava, "done"]]);
    expectOk(await db.from("houses").update({ pass_plan: "yearly", pass_ends_at: "2025-03-20T00:00:00Z" }).eq("id", ended.house.id));

    const quiet = await makeHouse(["Dee", "Eve"]);
    await givePass(quiet);

    const { sentTo } = await clock(MORNING);
    expect(sentTo(ended.house)).toEqual([]);
    expect(sentTo(quiet)).toEqual([]);
    expect(await reportRows(quiet)).toEqual([]);
  });

  it("tells a house that splits the House Pass, with no Stake, who owes its buyer once March is split", async () => {
    const { house, ava, ben, cal, johns } = await march();
    expectOk(await db.from("houses").update({ stake_minor: 0, late_forfeit_minor: 0, missed_forfeit_minor: 0, splits_pass: true }).eq("id", house.id));
    await rulesFrom(house.id, "2020-01-01T00:00:00Z", { stake: 0, late: 0, missed: 0, passEndsAt: "2099-01-01T00:00:00Z", splitsPass: true });
    await play([johns.Bins, johns.Hob, johns.Mop], [[ben, "done"], [cal, "done"], [ava, "done"]]);
    // Ava's monthly Pass for March, £3.99: £1.33 each.
    expectOk(
      await db.from("pass_payments").insert({
        house_id: house.id,
        paid_by: ava.userId,
        amount_minor: 399,
        currency: "GBP",
        paid_at: "2025-03-05T09:00:00Z",
        starts_at: "2025-03-05T09:00:00Z",
        ends_at: "2025-04-05T09:00:00Z",
        stripe_invoice_id: `in_report_${house.id}`,
      }),
    );
    expect((await clock(MORNING)).sentTo(house)).toEqual([]);

    await split(house.id, MONTH);
    const toBen = (await clock(MORNING)).sentTo(house).find((s) => s.to === ben.email)!.message.text;
    expect(toBen).toContain("What March came to:");
    expect(toBen).toContain("Ava +£2.66");
    expect(toBen).toContain("You owe Ava");
    expect(toBen).toContain("£1.33");
  });

  it("goes to a family's parents, with the pocket money each kid earned", async () => {
    const house = await makeHouse(["Sam", "Leo"], "family");
    const [sam, leo] = house.everyone;
    await givePass(house);
    await rulesFrom(house.id, "2025-01-01T00:00:00Z", { kind: "family", pocketCap: 500 });
    await addJohns(house.id, [{ name: "Beds", pay: 50 }], WEEK);
    const johns = await dealt(house, WEEK);
    await play([johns.Beds], [[leo, "done"]]);
    expectOk(await db.from("assignments").update({ settled_at: johns.Beds.due_at }).eq("id", johns.Beds.id));

    const sent = (await clock(MORNING)).sentTo(house);
    expect(sent.map((s) => s.to)).toEqual([sam.email]);
    expect(sent[0].message.text).toContain("Leo: 1 John: all on time.");
    expect(sent[0].message.text).toContain("Leo: £0.50");
  });
});

/** Ben says no to the report in Settings, keeping everything else as it was. */
function turnOff(who: Actor) {
  return who.db.rpc("save_notifications", {
    p_wants_reminders: true,
    p_wants_checks: true,
    p_wants_flags: true,
    p_wants_deal: true,
    p_quiet_from: 22,
    p_quiet_until: 8,
    p_timezone: "Europe/London",
    p_wants_month_report: false,
  });
}
