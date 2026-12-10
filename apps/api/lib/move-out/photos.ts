import "server-only";

import sharp from "sharp";

import { BUCKETS } from "@/lib/files";
import { userClient } from "@/lib/supabase/user";

/**
 * A move-out record's photos, fetched as the person (the `proofs` bucket's
 * own rules decide, as for any photo they look at) and shrunk for print: a
 * receipt is kept at 1600 pixels, which a page two to a row doesn't need.
 */

/** The longest side a photo keeps in the PDF: about 200 dots an inch at half a page's width. */
export const PRINT_LONG_EDGE = 900;
const PRINT_QUALITY = 72;
/** Photos fetched at once. */
const AT_ONCE = 8;

/** A photo ready to draw: its JPEG bytes and size, or null when it couldn't be read. */
export type PrintPhoto = { jpeg: Buffer; width: number; height: number } | null;

/** One photo's bytes, shrunk to PRINT_LONG_EDGE as a JPEG, turned the way the camera held it. */
export async function shrinkForPrint(bytes: Buffer): Promise<{ jpeg: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(bytes)
    .rotate()
    .resize({ width: PRINT_LONG_EDGE, height: PRINT_LONG_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: PRINT_QUALITY })
    .toBuffer({ resolveWithObject: true });
  return { jpeg: data, width: info.width, height: info.height };
}

/** Each path's photo, in the same order, AT_ONCE at a time: one that can't be read is null, and the rest go on. */
export async function fetchPhotos(token: string, paths: readonly string[]): Promise<PrintPhoto[]> {
  const bucket = userClient(token).storage.from(BUCKETS.proof);
  const out: PrintPhoto[] = new Array(paths.length).fill(null);
  let next = 0;
  async function worker() {
    while (next < paths.length) {
      const i = next++;
      try {
        const { data, error } = await bucket.download(paths[i]);
        if (error || !data) continue;
        out[i] = await shrinkForPrint(Buffer.from(await data.arrayBuffer()));
      } catch (e) {
        console.error(`move-out record: photo ${i}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, paths.length) }, worker));
  return out;
}
