import "server-only";

import { moveOutRecord, wordsFor } from "@app/core";
import type { HandlerContext } from "@app/server";

import { readMoveOut } from "@/lib/move-out/facts";
import { drawMoveOut, pageSizeFor } from "@/lib/move-out/pdf";
import { fetchPhotos } from "@/lib/move-out/photos";
import { keepRecord } from "@/lib/move-out/store";
import { createAdminClient } from "@/lib/supabase/admin";

/** What the app is told once the record is made: its link, and what it holds. */
export interface MadeRecord {
  url: string;
  photos: number;
  johns: number;
}

/**
 * The move-out record (docs/specs/house-pass.md): read as the person, its
 * photos fetched as them, drawn, then kept a day where only the server
 * reaches it, with a link that works for an hour. The executor has already
 * checked they're in the house, may read its weeks, and that it has the
 * House Pass. Null when they aren't in the house.
 */
export async function makeMoveOutRecord(ctx: HandlerContext, site: string): Promise<MadeRecord | null> {
  const houseId = ctx.input.houseId as string;
  const read = await readMoveOut(ctx.tx, { houseId, userId: ctx.claims.sub, now: ctx.now });
  if (!read) return null;
  const words = wordsFor(read.language, read.kind);
  const record = moveOutRecord(read.facts, words);
  const photos = await fetchPhotos(ctx.token, record.photos.items.map((p) => p.path));
  const pdf = await drawMoveOut(record, photos, { size: pageSizeFor(read.currency), words });
  const url = await keepRecord(createAdminClient(), { site, userId: ctx.claims.sub }, pdf);
  return { url, photos: record.counts.photos, johns: record.counts.done };
}
