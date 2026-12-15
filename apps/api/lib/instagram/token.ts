import "server-only";

import { z } from "zod";

import type { Db } from "@/lib/db/rest";
import { env } from "@/lib/env";

import { accountId, graph, InstagramError, renewToken, type Account, type GraphIo } from "./graph";

/**
 * Which token posts for Jonz's Instagram. The first is INSTAGRAM_TOKEN,
 * from the Meta app's dashboard; Instagram's tokens last 60 days, so once
 * one is a week old the API renews it and keeps the new one
 * (instagram_tokens, the server's only). The kept one is tried first, and
 * INSTAGRAM_TOKEN after it, so a new token put in the environment takes
 * over when the kept one stops working.
 */

/** How old a token gets before it's renewed: weekly posts keep it well inside its 60 days. */
const RENEW_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

interface Token {
  token: string;
  /** When Instagram gave it, or null for INSTAGRAM_TOKEN, which could be any age. */
  issuedAt: Date | null;
}

const Kept = z.array(z.object({ token: z.string(), issued_at: z.string() }));

async function tokens(server: Db): Promise<Token[]> {
  const { data, error } = await server.rpc("instagram_token");
  if (error) throw new Error(error.message);
  const kept = Kept.parse(data ?? []).map((t) => ({ token: t.token, issuedAt: new Date(t.issued_at) }));
  const first = env.instagramToken();
  return [...kept, ...(first && !kept.some((k) => k.token === first) ? [{ token: first, issuedAt: null }] : [])];
}

/** The token renewed if it's due, and kept; when renewing fails (a token under a day old can't be), the token as it is. */
async function renewed(server: Db, token: Token, ask: { now: Date; io: GraphIo }): Promise<string> {
  if (token.issuedAt && ask.now.getTime() - token.issuedAt.getTime() < RENEW_AFTER_MS) return token.token;
  try {
    const fresh = await renewToken(graph(token.token, ask.io));
    const { error } = await server.rpc("keep_instagram_token", { p_token: fresh, p_issued_at: ask.now.toISOString() });
    if (error) throw new Error(error.message);
    return fresh;
  } catch (e) {
    console.error("instagram token not renewed", e instanceof Error ? e.message : e);
    return token.token;
  }
}

/** The account, with the first token that works, renewed when due. Throws when none does, or there's none. */
export async function instagramAccount(server: Db, ask: { now: Date; io: GraphIo }): Promise<Account> {
  const all = await tokens(server);
  if (all.length === 0) throw new InstagramError("Jonz's Instagram isn't set up yet: INSTAGRAM_TOKEN isn't in the API's environment.", null);
  let refused: unknown = null;
  for (const token of all) {
    try {
      const user = await accountId(graph(token.token, ask.io));
      return { call: graph(await renewed(server, token, ask), ask.io), user };
    } catch (e) {
      refused = e;
    }
  }
  throw refused;
}
