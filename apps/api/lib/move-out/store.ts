import "server-only";

import { randomUUID } from "node:crypto";

import { fileUrl, RECORDS_BUCKET, SEE_SECONDS, tokenOf } from "@/lib/files";
import type { AdminClient } from "@/lib/supabase/admin";

/**
 * Where a move-out record waits for its link to be opened: the private
 * `move-out-records` bucket, in a folder of the person's own
 * (`<user>/<file>.pdf`), written and signed only by the server, after the
 * operation has checked who is asking. Its link works for an hour; the
 * clock clears it after a day (`clearOldRecords`), and deleting an account
 * clears its folder.
 */

/** How long a record is kept: a day, well past its link's hour. */
const RECORD_KEEP_MS = 86_400_000;

/** Keeps the PDF and answers with its link on the site, which works for an hour. */
export async function keepRecord(db: AdminClient, place: { site: string; userId: string }, pdf: Buffer): Promise<string> {
  const bucket = db.storage.from(RECORDS_BUCKET);
  const path = `${place.userId}/${randomUUID()}.pdf`;
  const { error } = await bucket.upload(path, pdf, { contentType: "application/pdf", upsert: false });
  if (error) throw new Error(`move-out record: ${error.message}`);
  const { data, error: unsigned } = await bucket.createSignedUrl(path, SEE_SECONDS);
  const token = data?.signedUrl ? tokenOf(data.signedUrl) : null;
  if (unsigned || !token) throw new Error(`move-out record: ${unsigned?.message ?? "no link"}`);
  return fileUrl(place.site, "see", RECORDS_BUCKET, path, token);
}

/** Every record kept for longer than RECORD_KEEP_MS goes, a folder at a time: the clock's. */
export async function clearOldRecords(db: AdminClient, now: Date): Promise<number> {
  const bucket = db.storage.from(RECORDS_BUCKET);
  const { data: folders, error } = await bucket.list("", { limit: 1000 });
  if (error) throw new Error(`move-out records: ${error.message}`);
  let cleared = 0;
  for (const folder of folders ?? []) {
    const { data: files, error: unread } = await bucket.list(folder.name, { limit: 1000 });
    if (unread) throw new Error(`move-out records: ${unread.message}`);
    const old = (files ?? [])
      .filter((f) => f.created_at && now.getTime() - Date.parse(f.created_at) > RECORD_KEEP_MS)
      .map((f) => `${folder.name}/${f.name}`);
    if (old.length === 0) continue;
    const { error: kept } = await bucket.remove(old);
    if (kept) throw new Error(`move-out records: ${kept.message}`);
    cleared += old.length;
  }
  return cleared;
}
