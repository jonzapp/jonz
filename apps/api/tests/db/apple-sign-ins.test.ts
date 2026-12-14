import { APPLE_CLIENTS } from "@app/core";
import { describe, expect, it, vi } from "vitest";

import { heedAppleNotice } from "@/lib/account/apple-links";
import { runDeletions, type SendEmail } from "@/lib/account/deletions";
import type { AppleApi } from "@/lib/apple";
import { adminClient, signedInUser } from "@/tests/support/clients";
import { expectDenied } from "@/tests/support/expect";
import { fromNow, rightNow } from "@/tests/support/clock";
import { problemOf, v1 } from "@/tests/support/v1";

/**
 * Apple's link to each account that signs in with Apple
 * (supabase/migrations/*_apple_sign_ins.sql, lib/account/apple-links.ts):
 * the tokens are server only, a deleted account's are revoked with Apple
 * before the account goes, and Apple's notice that someone stopped using
 * Apple with Jonz forgets theirs. Keeping a token is tests/unit/apple.test.ts.
 */

const db = adminClient();

/** Someone who signed in with Apple on both the iPhone app and the website. */
async function appleUser(name: string) {
  const person = await signedInUser(name);
  const appleSub = `001.${person.userId}`;
  const { error } = await db.from("apple_sign_ins").insert([
    { user_id: person.userId, client_id: APPLE_CLIENTS.app, apple_sub: appleSub, refresh_token: `r-app-${name}` },
    { user_id: person.userId, client_id: APPLE_CLIENTS.web, apple_sub: appleSub, refresh_token: `r-web-${name}` },
  ]);
  expect(error).toBeNull();
  return { ...person, appleSub };
}

async function tokensOf(userId: string) {
  const { data } = await db.from("apple_sign_ins").select("client_id").eq("user_id", userId).order("client_id");
  return (data ?? []).map((row) => row.client_id);
}

/** Asks to delete the account and brings the day forward, as if the 30 days were up. */
async function dueToGo(person: { db: typeof db; userId: string }) {
  await person.db.rpc("request_account_deletion");
  await db.from("account_deletions").update({ deletes_at: fromNow(-60_000).toISOString() }).eq("user_id", person.userId);
}

async function stateOf(userId: string) {
  const { data } = await db.from("account_deletions").select("state").eq("user_id", userId).single();
  return data!.state;
}

/** A pretend Apple, remembering what it was asked to revoke; `failing` answers every revoke with an error. */
function pretendApple(failing = false) {
  const revoked: [string, string][] = [];
  const apple: AppleApi = {
    redeem: vi.fn(),
    revoke: async (clientId, token) => {
      if (failing) throw new Error("Apple refused: 503 unknown");
      revoked.push([clientId, token]);
    },
  };
  return { apple, revoked };
}

/** Letters aren't what these tests are about: none is sent. */
const noEmail: SendEmail = async () => ({ sent: false, reason: "no-key" });

describe("the tokens", () => {
  it("are server only: nobody signed in reads or writes them, their own included", async () => {
    const ava = await appleUser("Ava");
    expectDenied(await ava.db.from("apple_sign_ins").select("refresh_token"));
    expectDenied(await ava.db.from("apple_sign_ins").insert({ user_id: ava.userId, client_id: APPLE_CLIENTS.app, apple_sub: "x", refresh_token: "x" }));
  });

  it("are one per person and client", async () => {
    const ben = await appleUser("Ben");
    const again = await db.from("apple_sign_ins").insert({ user_id: ben.userId, client_id: APPLE_CLIENTS.app, apple_sub: ben.appleSub, refresh_token: "r-2" });
    expect(again.error?.code).toBe("23505");
    const other = await db.from("apple_sign_ins").insert({ user_id: ben.userId, client_id: "com.other.app", apple_sub: ben.appleSub, refresh_token: "r-2" });
    expect(other.error?.code).toBe("23514");
  });
});

describe("keeping a token on /v1", () => {
  it("wants someone signed in, a code and one of Jonz's clients, and says so while Jonz has no key from Apple", async () => {
    const jo = await signedInUser("Jo");
    expect((await v1(undefined, "POST /v1/me/apple-sign-in", { code: "c-1", client: "app" })).status).toBe(401);
    expect((await problemOf(await v1(jo, "POST /v1/me/apple-sign-in", { code: "", client: "app" }))).code).not.toBe("rejected");
    expect((await problemOf(await v1(jo, "POST /v1/me/apple-sign-in", { code: "c-1", client: "android" }))).code).not.toBe("rejected");
    const res = await v1(jo, "POST /v1/me/apple-sign-in", { code: "c-1", client: "web" });
    expect(await problemOf(res)).toEqual({ code: "rejected", detail: "apple_not_set_up" });
    expect(await tokensOf(jo.userId)).toEqual([]);
  });
});

describe("deleting an account that signs in with Apple", () => {
  it("revokes every token with Apple, for its own client, then deletes the account", async () => {
    const cal = await appleUser("Cal");
    await dueToGo(cal);
    const { apple, revoked } = pretendApple();
    const run = await runDeletions(db, { stripe: null, apple, send: noEmail }, rightNow());
    expect(run.errors).toEqual([]);
    expect(revoked).toEqual(
      expect.arrayContaining([
        [APPLE_CLIENTS.app, "r-app-Cal"],
        [APPLE_CLIENTS.web, "r-web-Cal"],
      ]),
    );
    expect(await tokensOf(cal.userId)).toEqual([]);
    expect(await stateOf(cal.userId)).toBe("done");
  });

  it("waits, changing nothing, while Apple can't be told or Jonz has no key, and goes once it can", async () => {
    const dee = await appleUser("Dee");
    await dueToGo(dee);

    const down = await runDeletions(db, { stripe: null, apple: pretendApple(true).apple, send: noEmail }, rightNow());
    expect(down.errors.join()).toContain("503");
    const noKey = await runDeletions(db, { stripe: null, apple: null, send: noEmail }, rightNow());
    expect(noKey.errors.join()).toContain("APPLE_PRIVATE_KEY");
    expect(await stateOf(dee.userId)).toBe("pending");
    expect(await tokensOf(dee.userId)).toEqual([APPLE_CLIENTS.app, APPLE_CLIENTS.web]);

    const { apple } = pretendApple();
    const back = await runDeletions(db, { stripe: null, apple, send: noEmail }, rightNow());
    expect(back.errors).toEqual([]);
    expect(await stateOf(dee.userId)).toBe("done");
  });

  it("never needs Apple for an account that doesn't sign in with Apple", async () => {
    const eve = await signedInUser("Eve");
    await dueToGo(eve);
    const run = await runDeletions(db, { stripe: null, apple: null, send: noEmail }, rightNow());
    expect(run.errors).toEqual([]);
    expect(await stateOf(eve.userId)).toBe("done");
  });
});

describe("Apple's notices", () => {
  it("forget the person's tokens when they stop using Apple with Jonz, or delete their Apple account", async () => {
    const fay = await appleUser("Fay");
    const gus = await appleUser("Gus");
    expect(await heedAppleNotice(db, { kind: "consent-revoked", appleSub: fay.appleSub })).toBe(true);
    expect(await tokensOf(fay.userId)).toEqual([]);
    expect(await heedAppleNotice(db, { kind: "account-delete", appleSub: gus.appleSub })).toBe(true);
    expect(await tokensOf(gus.userId)).toEqual([]);
  });

  it("keep them when only the email forwarding changed, and touch nobody else's", async () => {
    const hal = await appleUser("Hal");
    const ivy = await appleUser("Ivy");
    expect(await heedAppleNotice(db, { kind: "email-disabled", appleSub: hal.appleSub })).toBe(false);
    expect(await heedAppleNotice(db, { kind: "consent-revoked", appleSub: "001.nobody" })).toBe(false);
    expect(await tokensOf(hal.userId)).toEqual([APPLE_CLIENTS.app, APPLE_CLIENTS.web]);
    expect(await tokensOf(ivy.userId)).toEqual([APPLE_CLIENTS.app, APPLE_CLIENTS.web]);
  });
});
