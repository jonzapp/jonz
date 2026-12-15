import "server-only";

import { instagramPictureUrl } from "@app/core";
import { z } from "zod";

import type { Caller, Refusal } from "@/lib/moves/disputes";
import { LIVE_IO, publishCarousel, type GraphIo } from "@/lib/instagram/graph";
import { instagramAccount } from "@/lib/instagram/token";
import { createAdminClient } from "@/lib/supabase/admin";

// Posting a draft on Jonz's Instagram (post_to_instagram, docs/specs/instagram.md).
// The database function takes the post as the owner, holding it until the
// operation ends so it can't go out twice, and logs it; this sends it, then
// says how it went (instagram_post_sent), in the same transaction. A post
// Instagram refuses is kept as failed, with why, and can be tried again: a
// refusal here would roll that back, so it's an answer, not an error.

/** The post as post_to_instagram takes it. */
const Taken = z.object({ id: z.uuid(), slides: z.array(z.unknown()).min(2), caption: z.string(), updated_at: z.string() });

export interface Sent {
  state: "posted" | "failed";
  permalink: string | null;
  failure: string | null;
}

const said = (e: unknown) => (e instanceof Error ? e.message : "Instagram couldn't be reached.").slice(0, 500);

/** Sends one post, and keeps how it went. */
export async function postToInstagram(caller: Caller, ask: { postId: string; now: Date }, io: GraphIo = LIVE_IO): Promise<{ refusal: Refusal } | Sent> {
  const { data, error } = await caller.db.rpc("post_to_instagram", { p_id: ask.postId });
  if (error) return { refusal: error };
  const post = Taken.parse(data);
  const server = createAdminClient();
  let sent: { mediaId: string | null; permalink: string | null; failure: string | null };
  try {
    const account = await instagramAccount(server, { now: ask.now, io });
    const pictures = post.slides.map((_, i) => instagramPictureUrl(post.id, i + 1, post.updated_at));
    sent = { ...(await publishCarousel(account, { pictures, caption: post.caption }, io)), failure: null };
  } catch (e) {
    console.error("instagram post failed", said(e));
    sent = { mediaId: null, permalink: null, failure: said(e) };
  }
  const kept = await server.rpc("instagram_post_sent", { p_id: post.id, p_media_id: sent.mediaId, p_permalink: sent.permalink, p_failure: sent.failure });
  if (kept.error) return { refusal: kept.error };
  return { state: sent.mediaId ? "posted" : "failed", permalink: sent.permalink, failure: sent.failure };
}
