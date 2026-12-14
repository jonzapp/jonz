import { APPLE_CLIENTS } from "@app/core";
import { createLocalJWKSet, exportJWK, exportPKCS8, generateKeyPair, jwtVerify, SignJWT, type JWK } from "jose";
import { describe, expect, it, vi } from "vitest";

import { keepAppleSignIn } from "@/lib/account/apple-links";
import { APPLE_ISSUER, AppleRefused, appleApi, appleKeyFrom, clientSecret, readAppleNotice, type AppleApi } from "@/lib/apple";
import type { AdminClient } from "@/lib/supabase/admin";

// Sign in with Apple's REST API (lib/apple.ts) against a pretend Apple: the
// client secret Jonz signs, the code swap and the revoke it sends, and the
// notices it believes. Ending the link on account deletion and forgetting on
// a notice are tests/db/apple-sign-ins.test.ts.

const NOW = new Date("2026-12-14T18:00:00Z");
const clock = () => NOW;

async function appleKey() {
  const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
  return { key: { teamId: "TEAM123456", keyId: "KEY1234567", privateKey: await exportPKCS8(privateKey) }, publicKey };
}

/** An identity token as Apple signs one, for `sub` (only its payload is read: it comes straight from Apple). */
async function idToken(sub: string) {
  const { privateKey } = await generateKeyPair("ES256");
  return new SignJWT({}).setProtectedHeader({ alg: "ES256" }).setSubject(sub).setIssuer(APPLE_ISSUER).sign(privateKey);
}

/** A pretend Apple answering every call with `status` and `body`, keeping what it was sent. */
function pretendApple(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

const sentFields = (send: ReturnType<typeof pretendApple>, call = 0) => {
  const [url, init] = send.mock.calls[call];
  return { url: String(url), fields: Object.fromEntries(new URLSearchParams(String(init?.body))) };
};

describe("the key", () => {
  it("needs all three parts, and takes a .p8 pasted on one line", () => {
    expect(appleKeyFrom("T", "K", undefined)).toBeNull();
    expect(appleKeyFrom("", "K", "P")).toBeNull();
    expect(appleKeyFrom(" T ", "K", "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----")).toEqual({
      teamId: "T",
      keyId: "K",
      privateKey: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    });
  });

  it("makes no API without one", () => {
    expect(appleApi(null, clock)).toBeNull();
  });
});

describe("the client secret", () => {
  it("is signed with the key, from the team, for the client calling, and lasts five minutes", async () => {
    const { key, publicKey } = await appleKey();
    const secret = await clientSecret(key, APPLE_CLIENTS.web, NOW);
    const { payload, protectedHeader } = await jwtVerify(secret, publicKey, { currentDate: NOW });
    expect(protectedHeader).toEqual({ alg: "ES256", kid: "KEY1234567" });
    expect(payload).toEqual({
      iss: "TEAM123456",
      sub: "app.jonz.web",
      aud: "https://appleid.apple.com",
      iat: NOW.getTime() / 1000,
      exp: NOW.getTime() / 1000 + 300,
    });
  });
});

describe("swapping a code", () => {
  it("posts the code with the client's secret, and the website's return address only for the website", async () => {
    const { key } = await appleKey();
    const send = pretendApple(200, { refresh_token: "r-1", id_token: await idToken("001.apple") });
    const apple = appleApi(key, clock, send)!;

    expect(await apple.redeem(APPLE_CLIENTS.web, "c-web", "https://jonz.app/signin")).toEqual({ refreshToken: "r-1", appleSub: "001.apple" });
    const web = sentFields(send);
    expect(web.url).toBe("https://appleid.apple.com/auth/token");
    expect(web.fields).toMatchObject({ client_id: "app.jonz.web", grant_type: "authorization_code", code: "c-web", redirect_uri: "https://jonz.app/signin" });
    expect(web.fields.client_secret.split(".")).toHaveLength(3);

    await apple.redeem(APPLE_CLIENTS.app, "c-app", null);
    expect(sentFields(send, 1).fields).not.toHaveProperty("redirect_uri");
    expect(sentFields(send, 1).fields.client_id).toBe("app.jonz");
  });

  it("says why Apple turned it down", async () => {
    const { key } = await appleKey();
    const apple = appleApi(key, clock, pretendApple(400, { error: "invalid_grant" }))!;
    await expect(apple.redeem(APPLE_CLIENTS.app, "used", null)).rejects.toMatchObject({ status: 400, reason: "invalid_grant" });
  });

  it("refuses an answer with no refresh token", async () => {
    const { key } = await appleKey();
    const apple = appleApi(key, clock, pretendApple(200, { id_token: await idToken("001.apple") }))!;
    await expect(apple.redeem(APPLE_CLIENTS.app, "c", null)).rejects.toBeInstanceOf(AppleRefused);
  });
});

describe("revoking", () => {
  it("sends the refresh token for the client it was issued to", async () => {
    const { key } = await appleKey();
    const send = pretendApple(200, {});
    await appleApi(key, clock, send)!.revoke(APPLE_CLIENTS.web, "r-1");
    const { url, fields } = sentFields(send);
    expect(url).toBe("https://appleid.apple.com/auth/revoke");
    expect(fields).toMatchObject({ client_id: "app.jonz.web", token: "r-1", token_type_hint: "refresh_token" });
  });

  it("throws when Apple fails, so the deletion waits a turn", async () => {
    const { key } = await appleKey();
    await expect(appleApi(key, clock, pretendApple(503, {}))!.revoke(APPLE_CLIENTS.app, "r-1")).rejects.toMatchObject({ status: 503 });
  });
});

describe("Apple's notices", () => {
  async function apple() {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const jwk: JWK = { ...(await exportJWK(publicKey)), kid: "apple-1", alg: "ES256" };
    const sign = (claims: Record<string, unknown>, aud: string = APPLE_CLIENTS.app, key = privateKey) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "ES256", kid: "apple-1" })
        .setIssuer(APPLE_ISSUER)
        .setAudience(aud)
        .setIssuedAt(NOW.getTime() / 1000)
        .setExpirationTime(NOW.getTime() / 1000 + 3600)
        .sign(key);
    return { keys: createLocalJWKSet({ keys: [jwk] }), sign };
  }
  const events = (type: string, sub = "001.apple") => ({ events: JSON.stringify({ type, sub, event_time: NOW.getTime() }) });

  it("reads one signed by Apple for Jonz's App ID", async () => {
    const { keys, sign } = await apple();
    expect(await readAppleNotice(await sign(events("consent-revoked")), APPLE_CLIENTS.app, keys, NOW)).toEqual({ kind: "consent-revoked", appleSub: "001.apple" });
  });

  it("believes nothing signed by anyone else, for another app, or out of date", async () => {
    const { keys, sign } = await apple();
    const stranger = (await generateKeyPair("ES256")).privateKey;
    await expect(readAppleNotice(await sign(events("account-delete"), APPLE_CLIENTS.app, stranger), APPLE_CLIENTS.app, keys, NOW)).rejects.toThrow();
    await expect(readAppleNotice(await sign(events("account-delete"), "com.other.app"), APPLE_CLIENTS.app, keys, NOW)).rejects.toThrow();
    const later = new Date(NOW.getTime() + 2 * 3600_000);
    await expect(readAppleNotice(await sign(events("account-delete")), APPLE_CLIENTS.app, keys, later)).rejects.toThrow();
    await expect(readAppleNotice(await sign({}), APPLE_CLIENTS.app, keys, NOW)).rejects.toThrow("names no event");
  });
});

describe("keeping a sign-in", () => {
  /** A stand-in for the service role: the account's identities, and what was kept. */
  function pretendDb(identities: { provider: string; id: string }[]) {
    const kept: unknown[] = [];
    const db = {
      auth: { admin: { getUserById: async () => ({ data: { user: { identities } }, error: null }) } },
      from: () => ({
        upsert: async (row: unknown, options: unknown) => {
          kept.push({ row, options });
          return { error: null };
        },
      }),
    } as unknown as AdminClient;
    return { db, kept };
  }
  const swaps = (appleSub: string): AppleApi => ({ redeem: vi.fn(async () => ({ refreshToken: "r-1", appleSub })), revoke: vi.fn() });
  const given = { userId: "u-1", client: "web" as const, code: "c-1", returnUrl: "https://jonz.app/signin" };

  it("keeps the token for the person's own Apple sign-in, one per client", async () => {
    const { db, kept } = pretendDb([{ provider: "google", id: "g" }, { provider: "apple", id: "001.apple" }]);
    const apple = swaps("001.apple");
    expect(await keepAppleSignIn(db, apple, given)).toBeNull();
    expect(apple.redeem).toHaveBeenCalledWith("app.jonz.web", "c-1", "https://jonz.app/signin");
    expect(kept).toEqual([
      { row: { user_id: "u-1", client_id: "app.jonz.web", apple_sub: "001.apple", refresh_token: "r-1" }, options: { onConflict: "user_id,client_id" } },
    ]);
  });

  it("sends the iPhone app's code with no return address", async () => {
    const apple = swaps("001.apple");
    await keepAppleSignIn(pretendDb([{ provider: "apple", id: "001.apple" }]).db, apple, { ...given, client: "app" });
    expect(apple.redeem).toHaveBeenCalledWith("app.jonz", "c-1", null);
  });

  it("keeps nothing for an Apple account the person doesn't sign in with", async () => {
    const { db, kept } = pretendDb([{ provider: "apple", id: "001.mine" }]);
    expect(await keepAppleSignIn(db, swaps("001.someone-else"), given)).toBe("apple_not_yours");
    expect(kept).toEqual([]);
  });

  it("says so without Jonz's key, or when Apple turns the code down", async () => {
    const { db } = pretendDb([{ provider: "apple", id: "001.apple" }]);
    expect(await keepAppleSignIn(db, null, given)).toBe("apple_not_set_up");
    const refusing: AppleApi = { redeem: async () => Promise.reject(new AppleRefused(400, "invalid_grant")), revoke: vi.fn() };
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await keepAppleSignIn(db, refusing, given)).toBe("apple_refused");
    quiet.mockRestore();
  });
});
