import { APPLE_CLIENTS, type AppleClient } from "@app/core";

import { AppleRefused, type AppleApi } from "@/lib/apple";
import type { AdminClient } from "@/lib/supabase/admin";

// Apple's link to each account that signs in with Apple
// (docs/specs/apple-sign-in.md, the table apple_sign_ins): kept when someone
// signs in, ended when their account is deleted (Apple's TN3194), and
// forgotten when Apple says they stopped using Apple with Jonz.

/** What someone just signed in with Apple sends: Apple's one-time code, and which of Jonz's clients it came from. */
export interface AppleSignIn {
  userId: string;
  client: AppleClient;
  code: string;
  /** The website's return address (core appleReturnUrl), which Apple checks the website's code against. */
  returnUrl: string;
}

/** Why nothing was kept: Jonz has no key from Apple yet, Apple turned the code down, or it's another Apple account's. */
export type KeepRefusal = "apple_not_set_up" | "apple_refused" | "apple_not_yours";

/**
 * Swaps the code for Apple's refresh token and keeps it, for the person's
 * own Apple sign-in only: Apple's id for whoever the code was given to must
 * be one the account signs in with. Signing in again replaces the token.
 */
export async function keepAppleSignIn(db: AdminClient, apple: AppleApi | null, given: AppleSignIn): Promise<KeepRefusal | null> {
  if (!apple) return "apple_not_set_up";
  const clientId = APPLE_CLIENTS[given.client];
  let tokens;
  try {
    tokens = await apple.redeem(clientId, given.code, given.client === "web" ? given.returnUrl : null);
  } catch (e) {
    if (e instanceof AppleRefused) {
      console.warn(`apple: code not swapped for ${given.userId}: ${e.message}`);
      return "apple_refused";
    }
    throw e;
  }
  if (!(await signsInWithApple(db, given.userId, tokens.appleSub))) return "apple_not_yours";
  const { error } = await db
    .from("apple_sign_ins")
    .upsert(
      { user_id: given.userId, client_id: clientId, apple_sub: tokens.appleSub, refresh_token: tokens.refreshToken },
      { onConflict: "user_id,client_id" },
    );
  if (error) throw new Error(`Couldn't keep the Apple sign-in: ${error.message}`);
  return null;
}

/** Whether the account has Apple's id `appleSub` among its ways in (Supabase keeps Apple's id as the identity's id). */
async function signsInWithApple(db: AdminClient, userId: string, appleSub: string): Promise<boolean> {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error) throw new Error(`Couldn't read the account: ${error.message}`);
  return (data.user?.identities ?? []).some(
    (identity) => identity.provider === "apple" && (identity.id === appleSub || identity.identity_data?.sub === appleSub),
  );
}

/**
 * Ends Apple's link to an account being deleted: each token kept for it is
 * revoked, then forgotten. Throws when Apple can't be told (no key, or
 * Apple failing), so the tick tries the deletion again next turn. Apple
 * answers 200 for a token that's already dead, so a person who stopped
 * using Apple with Jonz themselves never holds a deletion up.
 */
export async function endAppleLinks(db: AdminClient, apple: AppleApi | null, userId: string): Promise<number> {
  const { data: rows, error } = await db.from("apple_sign_ins").select("id, client_id, refresh_token").eq("user_id", userId);
  if (error) throw new Error(`Couldn't read the Apple sign-ins: ${error.message}`);
  if (!rows?.length) return 0;
  if (!apple) throw new Error("Apple's key is missing (APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY), so Apple's link can't be ended");
  for (const row of rows) {
    await apple.revoke(row.client_id, row.refresh_token);
    const { error: gone } = await db.from("apple_sign_ins").delete().eq("id", row.id);
    if (gone) throw new Error(`Couldn't forget the Apple sign-in: ${gone.message}`);
  }
  return rows.length;
}

/** The notices that end Apple's link from Apple's side: nothing is left to revoke, so Jonz forgets the tokens. */
const LINK_ENDED = new Set(["consent-revoked", "account-delete"]);

/** Acts on one of Apple's notices about a person: whether it forgot anything. */
export async function heedAppleNotice(db: AdminClient, notice: { kind: string; appleSub: string }): Promise<boolean> {
  if (!LINK_ENDED.has(notice.kind)) return false;
  const { data, error } = await db.from("apple_sign_ins").delete().eq("apple_sub", notice.appleSub).select("id");
  if (error) throw new Error(`Couldn't forget the Apple sign-ins: ${error.message}`);
  return (data?.length ?? 0) > 0;
}
