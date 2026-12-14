import { APPLE_CLIENTS } from "@app/core";
import { decodeJwt, importPKCS8, jwtVerify, SignJWT, type JWTVerifyGetKey } from "jose";

// The few calls Jonz makes to Sign in with Apple's REST API
// (docs/specs/apple-sign-in.md), behind one small interface so the moves and
// the tick can be tested against a stand-in. Apple is optional: without the
// key (APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY) people still sign in
// with Apple through Supabase, and nothing is kept to end the link with.

export const APPLE_ISSUER = "https://appleid.apple.com";

/** Jonz's key for Apple's REST API: its developer team, the key's id, and the key file (.p8) as text. */
export interface AppleKey {
  teamId: string;
  keyId: string;
  privateKey: string;
}

/** What swapping a one-time code gives: the lasting token, and who Apple says it's for. */
interface AppleTokens {
  refreshToken: string;
  /** Apple's id for the person (the identity token's `sub`), the same on every client of Jonz's team. */
  appleSub: string;
}

/** Why Apple said no, in its own word (`invalid_grant`, `invalid_client`), with its HTTP status. */
export class AppleRefused extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`Apple refused: ${status} ${reason}`);
  }
}

export interface AppleApi {
  /**
   * Swaps the one-time code Apple's sign-in gave the app for a refresh
   * token. `returnUrl` is the website's (the box was opened with it); the
   * iPhone app's code has none.
   */
  redeem(clientId: string, code: string, returnUrl: string | null): Promise<AppleTokens>;
  /** Ends Apple's link between the person and Jonz, for the client the token was issued to. */
  revoke(clientId: string, refreshToken: string): Promise<void>;
}

/** The key as Vercel holds it: a .p8 pasted on one line keeps its line breaks as \n. */
export function appleKeyFrom(teamId?: string, keyId?: string, privateKey?: string): AppleKey | null {
  if (!teamId || !keyId || !privateKey) return null;
  return { teamId: teamId.trim(), keyId: keyId.trim(), privateKey: privateKey.replace(/\\n/g, "\n").trim() };
}

/** How long a client secret lasts: Apple allows six months, and each is made for one call. */
const SECRET_SECONDS = 300;

/** Apple's client secret: a JWT signed with Jonz's key, saying which client is calling (Apple's "Creating a client secret"). */
export async function clientSecret(key: AppleKey, clientId: string, now: Date): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: key.keyId })
    .setIssuer(key.teamId)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SECRET_SECONDS)
    .setAudience(APPLE_ISSUER)
    .setSubject(clientId)
    .sign(await importPKCS8(key.privateKey, "ES256"));
}

/** Apple's REST API with Jonz's key, or null without one. `clock` and `send` are the real ones in the app. */
export function appleApi(key: AppleKey | null, clock: () => Date, send: typeof fetch = fetch): AppleApi | null {
  if (!key) return null;
  const post = async (path: string, clientId: string, fields: Record<string, string>) => {
    const body = new URLSearchParams({ client_id: clientId, client_secret: await clientSecret(key, clientId, clock()), ...fields });
    const answer = await send(`${APPLE_ISSUER}${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!answer.ok) throw new AppleRefused(answer.status, await refusalWord(answer));
    return answer;
  };
  return {
    async redeem(clientId, code, returnUrl) {
      const answer = await post("/auth/token", clientId, {
        grant_type: "authorization_code",
        code,
        ...(returnUrl ? { redirect_uri: returnUrl } : {}),
      });
      const tokens = (await answer.json()) as { refresh_token?: string; id_token?: string };
      if (!tokens.refresh_token || !tokens.id_token) throw new AppleRefused(answer.status, "no_refresh_token");
      // Straight from Apple over TLS, in answer to Jonz's own signed call: who it's for needs no second check.
      const sub = decodeJwt(tokens.id_token).sub;
      if (!sub) throw new AppleRefused(answer.status, "no_sub");
      return { refreshToken: tokens.refresh_token, appleSub: sub };
    },
    async revoke(clientId, refreshToken) {
      await post("/auth/revoke", clientId, { token: refreshToken, token_type_hint: "refresh_token" });
    },
  };
}

async function refusalWord(answer: Response): Promise<string> {
  try {
    const body = (await answer.json()) as { error?: unknown };
    return typeof body.error === "string" ? body.error : "unknown";
  } catch {
    return "unknown";
  }
}

/** The kinds of notice Apple sends about a person (Apple's "Processing changes for Sign in with Apple accounts"). */
type AppleNoticeKind = "email-disabled" | "email-enabled" | "consent-revoked" | "account-delete";

export interface AppleNotice {
  kind: AppleNoticeKind | string;
  appleSub: string;
}

/**
 * One of Apple's server-to-server notices, checked: signed by Apple's keys
 * (`keys`, Apple's published set in the app), for Jonz's App ID (Apple sends
 * them to the App ID's endpoint), and not expired at `now`. Throws on
 * anything else.
 */
export async function readAppleNotice(payload: string, keys: JWTVerifyGetKey, now: Date): Promise<AppleNotice> {
  const { payload: claims } = await jwtVerify(payload, keys, { issuer: APPLE_ISSUER, audience: APPLE_CLIENTS.app, currentDate: now });
  const raw = claims.events;
  const events = (typeof raw === "string" ? JSON.parse(raw) : raw) as { type?: unknown; sub?: unknown } | undefined;
  if (!events || typeof events.type !== "string" || typeof events.sub !== "string") throw new Error("Apple's notice names no event");
  return { kind: events.type, appleSub: events.sub };
}
