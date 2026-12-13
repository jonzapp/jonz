import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as reportRoute } from "@/app/api/site/report/route";
import { receiveSiteReport, replyToReport, type Outbox } from "@/lib/moves/reports";
import { pushIn } from "@/lib/engine/shared";
import { adminClient, signedInUser, visitor, type Actor } from "@/tests/support/clients";
import { expectDenied, expectOk, expectRule } from "@/tests/support/expect";
import { passSecondFactor } from "@/tests/support/mfa";

/**
 * The site's Report a problem (docs/specs/site.md; migration
 * 20270222090000_site_notices_reports): a form with no account lands in the
 * owner's Inbox from "Site" with its screenshots and the page it came from,
 * the reply goes to the address it gave, and only the server may take one.
 * Locally there's no TURNSTILE_SECRET, so the bot check lets it through
 * (tests/unit/site-report.test.ts checks the check).
 *
 * Every search below looks for this test's own words or address, since
 * reports outlive the users that sent them here.
 */

const db = adminClient();
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);

let owner: Actor;
let words: string;
let sam: string;
const made: string[] = [];

beforeEach(async () => {
  owner = await signedInUser("Glyn Finck");
  expectOk(await db.from("app_owners").insert([{ user_id: owner.userId }]));
  await passSecondFactor(owner);
  words = `The chore split won't load ${randomUUID()}`;
  sam = `sam-${randomUUID().slice(0, 8)}@example.com`;
});

afterEach(async () => {
  const { data } = await db.from("reports").select("id, shots").in("id", made.splice(0));
  const shots = (data ?? []).flatMap((r) => r.shots);
  if (shots.length) await db.storage.from("report-shots").remove(shots);
  if (data?.length) await db.from("reports").delete().in("id", data.map((r) => r.id));
});

function send(fields: Record<string, string>, shots: number = 0) {
  const form = new FormData();
  for (const [name, value] of Object.entries({ kind: "problem", words, email: sam, token: "test", page: "/articles", ...fields })) form.set(name, value);
  for (let i = 0; i < shots; i++) form.append("shots", new File([JPEG], `shot-${i}.jpg`, { type: "image/jpeg" }));
  return reportRoute(new Request("http://localhost:3205/api/site/report", { method: "POST", body: form, headers: { "user-agent": "Firefox 140" } }));
}

const quiet = (): Outbox & { told: string[]; emails: { to: string; text: string }[] } => {
  const told: string[] = [];
  const emails: { to: string; text: string }[] = [];
  return {
    db,
    told,
    emails,
    notify: async (_to, message) => void told.push(pushIn(message, "en").title),
    email: vi.fn(async (to: string, message: { text: string }) => {
      emails.push({ to, text: message.text });
      return { sent: true as const, id: "test" };
    }) as unknown as Outbox["email"],
  };
};

describe("a report from the site", () => {
  it("lands in the Inbox from the site, with its screenshots, page and browser", async () => {
    const res = await send({ email: ` ${sam.toUpperCase()} ` }, 2);
    expect(res.status).toBe(200);
    const { id } = (await res.json()) as { id: string };
    made.push(id);

    const { data: row } = await db.from("reports").select("source, kind, words, from_email, user_id, house_id, details, shots").eq("id", id).single();
    expect(row).toMatchObject({ source: "site", kind: "problem", words, from_email: sam, user_id: null, house_id: null });
    expect(row!.details).toEqual({ pages: "/articles", app: "Site, Firefox 140" });
    expect(row!.shots).toHaveLength(2);
    expect(row!.shots.every((p) => /^site\/[0-9a-f-]{36}\.jpg$/.test(p))).toBe(true);

    const inbox = (await owner.db.rpc("owner_reports_page", { p_q: words, p_from: "site" })).data!;
    expect(inbox.map((r) => [r.id, r.email, r.source])).toEqual([[id, sam, "site"]]);
    // The owner sees the screenshots; nobody else can.
    const { data: links } = await owner.db.storage.from("report-shots").createSignedUrls(row!.shots, 60);
    expect(links!.every((l) => l.signedUrl)).toBe(true);
  });

  it("tells the owner, and their reply goes to the address it gave", async () => {
    const out = quiet();
    const made1 = await receiveSiteReport({ kind: "idea", words, email: sam, details: {}, shots: [] }, out);
    if (!("id" in made1)) throw new Error("not taken");
    made.push(made1.id);
    expect(out.told).toEqual([`${sam} sent an idea from the site`]);

    expect(await replyToReport({ db: owner.db, userId: owner.userId }, made1.id, { body: "Good idea, thanks." }, out)).toBeNull();
    expect(out.emails).toEqual([{ to: sam, text: expect.stringContaining("Good idea, thanks.") }]);
  });

  it("refuses a bad address, words or screenshot, and keeps no file for a report it refused", async () => {
    expect((await send({ email: "sam" })).status).toBe(400);
    expect((await send({ words: " " })).status).toBe(400);
    expect((await send({ kind: "rant" })).status).toBe(400);
    const badShot = new FormData();
    for (const [name, value] of Object.entries({ kind: "problem", words, email: sam, token: "test" })) badShot.set(name, value);
    badShot.append("shots", new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }));
    expect((await reportRoute(new Request("http://localhost:3205/api/site/report", { method: "POST", body: badShot }))).status).toBe(400);

    expectRule(await db.rpc("receive_site_report", { p_kind: "problem", p_words: words, p_email: sam, p_shots: ["someone/else.jpg"] }), "report_shot");
    expectRule(await db.rpc("receive_site_report", { p_kind: "problem", p_words: words, p_email: "not an address" }), "report_email");
    expect((await db.from("reports").select("id").eq("from_email", sam)).data).toEqual([]);
  });

  it("takes five a day from one address", async () => {
    for (let i = 0; i < 5; i++) {
      const taken = await db.rpc("receive_site_report", { p_kind: "question", p_words: `${words} ${i}`, p_email: sam });
      expectOk(taken);
      made.push(taken.data!);
    }
    expectRule(await db.rpc("receive_site_report", { p_kind: "question", p_words: words, p_email: sam }), "report_limit");
    const res = await send({}, 1);
    expect(res.status).toBe(409);
    expect((await db.from("reports").select("id").eq("from_email", sam)).data).toHaveLength(5);
  });

  it("is taken only by the server: not a visitor, a signed-in person or the owner", async () => {
    const args = { p_kind: "problem", p_words: words, p_email: sam };
    expectDenied(await visitor().rpc("receive_site_report", args));
    expectDenied(await owner.db.rpc("receive_site_report", args));
  });
});
