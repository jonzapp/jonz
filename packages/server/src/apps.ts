// Connected apps (MCP clients signed in through Supabase's OAuth server), as
// the executor checks them before anything else runs: which app a token is,
// whether it's allowed at all, what the person let it do, and whether the
// owner let it use the admin pages (docs/specs/operation-registry.md, "MCP").

import type { Operation } from "@app/core";

import type { Claims } from "./auth";
import { clientAllowed } from "./clients";
import type { Sql } from "./db";
import { Problem } from "./problem";

/**
 * What a connected app (a token with a client_id) may do, read as the API
 * before anything else runs (connected_apps, set on the consent page or
 * under Connected apps). It changes nothing unless the person let it read
 * and change (no row is read only), so a read-only app can't even ask for
 * an approval. And when the owner turned on its switch with their code
 * (set_app_owner), its calls count as having passed the code (aal2): the
 * database still asks, on every call, that the person holds the owner role
 * and that the app's connection is the one they had then (my_app_role).
 * Answers the claims to run the call with.
 */
export async function appGrant(sql: Sql, claims: Claims, effect: "read" | "write"): Promise<Claims> {
  if (typeof claims.client_id !== "string") return claims;
  const [row] = await sql<{ access: string; owner: boolean }[]>`
    select access, owner_granted_at is not null as owner
    from public.connected_apps where user_id = ${claims.sub}::uuid and client_id = ${claims.client_id}`;
  if (effect === "write" && row?.access !== "write") {
    throw new Problem("forbidden", "This app can only read. To let it make changes, open You in Jonz, then Connected apps.");
  }
  return row?.owner ? { ...claims, aal: "aal2" } : claims;
}

/**
 * A connected app's token names it (client_id). Supabase Auth before v2.198
 * let an app's token add a second factor and come back as aal2 without its
 * client_id, under the same session, so for such a token (no client_id, but
 * aal2: only owners add a factor) the session row says which app it is.
 * Answers the claims with the app's client_id put back.
 */
export async function withApp(sql: Sql, claims: Claims): Promise<Claims> {
  if (typeof claims.client_id === "string" || claims.aal !== "aal2" || typeof claims.session_id !== "string") return claims;
  const [row] = await sql<{ app: string | null }[]>`select public.session_app(${claims.session_id}) as app`;
  return row?.app ? { ...claims, client_id: row.app } : claims;
}

/** A connected app that isn't on the allow-list (MCP_CLIENT_IDS) is turned away, whatever its token says. */
export function onlyListedApps(claims: Claims, allowed: readonly string[] | null) {
  const clientId = typeof claims.client_id === "string" ? claims.client_id : null;
  if (!clientAllowed(clientId, allowed)) throw new Problem("forbidden", "This app isn't allowed to connect to Jonz.");
}

/**
 * What's only for the person in Jonz itself (`firstParty`): approving a
 * connected app's request, and Jonz's own AI, which Jonz pays for. A
 * connected app does its own thinking, with house_guide and the reads.
 */
export function onlyInJonz(claims: Claims, op: Operation) {
  if (op.firstParty && typeof claims.client_id === "string") {
    throw new Problem("forbidden", "Only you can do this, in Jonz itself. Connected apps can't.");
  }
}

/** The connected app a token is, as approvals keep it; null for Jonz itself (or a call through /mcp without one). */
export const appOf = (claims: Claims) => (typeof claims.client_id === "string" ? claims.client_id.slice(0, 100) : null);
