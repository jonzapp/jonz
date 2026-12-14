import "server-only";

import { InstagramSlide, SHARE_SITE, type InstagramPhone } from "@app/core";
import { z } from "zod";

import type { Db } from "@/lib/db/rest";

import { drawInstagramPicture, phoneOf, phonePng, type InstagramArticle } from "./draw";

/**
 * A post's picture at its public address (GET /api/instagram/[postId]/[n]),
 * which is where Instagram fetches it from when the post goes out. Anyone
 * with the post's id may see it: its id is a random UUID, and the pictures
 * are made to be public.
 */

/** A post as its pictures are drawn from it (instagram_post_to_draw). */
const ToDraw = z.object({
  slides: z.array(InstagramSlide),
  updated_at: z.string(),
  page: z.object({ slug: z.string(), title: z.string() }),
});

/** What a post's pictures show and its article, or null when there's no such post. */
async function postToDraw(db: Db, postId: string): Promise<{ slides: InstagramSlide[]; article: InstagramArticle } | null> {
  const { data, error } = await db.rpc("instagram_post_to_draw", { p_id: postId });
  if (error) throw new Error(error.message);
  if (!data) return null;
  const post = ToDraw.parse(data);
  return { slides: post.slides, article: post.page };
}

/** A phone picture from the site, where the articles show it too. */
async function sitePhone(name: InstagramPhone): Promise<Buffer> {
  const response = await fetch(`${SHARE_SITE}/site-assets/phones/${name}.webp`);
  if (!response.ok) throw new Error(`The site's ${name} phone picture answered ${response.status}`);
  return phonePng(await response.arrayBuffer());
}

/**
 * Picture `n` (from 1) of a post, as a JPEG, or null when the post or the
 * picture isn't there. `phone` fetches a phone picture by name.
 */
export async function postPicture(db: Db, ask: { postId: string; n: number }, phone = sitePhone): Promise<Buffer | null> {
  const post = await postToDraw(db, ask.postId);
  const slide = post?.slides[ask.n - 1];
  if (!post || !slide) return null;
  const named = phoneOf(slide);
  return drawInstagramPicture({ slides: post.slides, n: ask.n, article: post.article, phone: named ? await phone(named) : null });
}
