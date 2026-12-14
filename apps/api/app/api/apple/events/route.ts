import { APPLE_CLIENTS } from "@app/core";
import { createRemoteJWKSet } from "jose";

import { heedAppleNotice } from "@/lib/account/apple-links";
import { APPLE_ISSUER, readAppleNotice, type AppleNotice } from "@/lib/apple";
import { createAdminClient } from "@/lib/supabase/admin";

/** Apple's published signing keys, fetched once and kept while the function is warm. */
const APPLE_KEYS = createRemoteJWKSet(new URL(`${APPLE_ISSUER}/auth/keys`));

/**
 * POST /api/apple/events: Apple's server-to-server notices about someone
 * who signs in with Apple (docs/specs/apple-sign-in.md), set as the App ID's
 * endpoint on Apple's developer website. Called by Apple alone, never by the
 * app, so there's no CORS and no sign-in: Apple's signature is what proves
 * it's Apple. When someone stops using Apple with Jonz, or deletes their
 * Apple account, Jonz forgets the token it kept: Apple has ended the link
 * already. A 500 makes Apple send the notice again.
 */
export async function POST(request: Request) {
  let notice: AppleNotice;
  try {
    const body = (await request.json()) as { payload?: unknown };
    if (typeof body.payload !== "string") throw new Error("no payload");
    notice = await readAppleNotice(body.payload, APPLE_CLIENTS.app, APPLE_KEYS, new Date());
  } catch {
    return Response.json({ error: "That isn't a notice signed by Apple." }, { status: 400 });
  }
  const forgot = await heedAppleNotice(createAdminClient(), notice);
  return Response.json({ received: true, forgot });
}
