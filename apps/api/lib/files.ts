import "server-only";

import { proofPath } from "@app/core";
import { Problem } from "@app/server";
import { randomUUID } from "node:crypto";

import { createAdminClient } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/user";

// Files through our own addresses (docs/specs/api.md, C3): the app never
// talks to Supabase Storage. The API asks Storage as the person, so the
// buckets' own rules still decide who may put or see what, then hands back
// a link on the site: /files/up/… takes the bytes, /files/see/… shows a
// private picture for an hour, /files/photo/… shows someone's photo.
// Storage's own signed token rides along in the link, so the route needs no
// secret of ours and a link stops working when Storage's token runs out.

/** The buckets, as each kind of file lives in one. */
export const BUCKETS = { proof: "proofs", shot: "report-shots", photo: "avatars", picture: "site-pictures" } as const;
type Kind = keyof typeof BUCKETS;

/**
 * Where a move-out record waits for a day (lib/move-out): a PDF the server
 * draws, keeps and signs a link to, after the operation's checks. The bucket
 * has no rules for anyone else, so only the server reaches it.
 */
export const RECORDS_BUCKET = "move-out-records";

/** How long a private picture's link works. */
export const SEE_SECONDS = 60 * 60;

/** The site's address for a file route: `${site}/files/${what}/${bucket}/${path}`. */
export const fileUrl = (site: string, what: "up" | "see" | "photo" | "picture", bucket: string, path: string, token?: string) =>
  `${site}/files/${what}/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}${token ? `?token=${encodeURIComponent(token)}` : ""}`;

/** Storage's token from one of its signed addresses. */
export const tokenOf = (signed: string) => new URL(signed).searchParams.get("token");

/** Where a new file goes, for each kind, and as what. */
function newPath(kind: Kind, who: string, type: string, place?: { houseId: string; assignmentId: string }): string {
  if (kind === "proof") return proofPath(place!.houseId, place!.assignmentId, randomUUID());
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  // The site's pictures sit at the bucket's top, by a name nobody can guess (supabase/migrations, "site_pictures").
  if (kind === "picture") return `${randomUUID()}.${ext}`;
  return kind === "shot" ? `${who}/${randomUUID()}.${ext}` : `${who}/photo-${randomUUID()}.${ext}`;
}

/**
 * A place to upload one new file, as the person: Storage refuses here when
 * its rules don't let them put a file there (someone else's John, another
 * person's folder).
 */
export async function uploadLink(
  token: string,
  who: string,
  site: string,
  kind: Kind,
  type: string,
  place?: { houseId: string; assignmentId: string },
): Promise<{ path: string; upload: string; link: string | null }> {
  const bucket = BUCKETS[kind];
  const path = newPath(kind, who, type, place);
  const { data, error } = await userClient(token).storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) throw new Problem("forbidden", "You can’t put a picture there.");
  return {
    path,
    upload: fileUrl(site, "up", bucket, path, data.token),
    link: kind === "photo" || kind === "picture" ? fileUrl(site, kind, bucket, path) : null,
  };
}

/** Links to see private pictures, as the person: only the ones they may see come back. */
export async function seeLinks(token: string, site: string, kind: "proof" | "shot", paths: readonly string[]): Promise<Record<string, string>> {
  const bucket = BUCKETS[kind];
  const { data } = await userClient(token).storage.from(bucket).createSignedUrls([...paths], SEE_SECONDS);
  const links: Record<string, string> = {};
  for (const one of data ?? []) {
    const signed = one.signedUrl ? tokenOf(one.signedUrl) : null;
    if (one.path && signed) links[one.path] = fileUrl(site, "see", bucket, one.path, signed);
  }
  return links;
}

/**
 * Puts a site picture's file in its bucket with the server's key, for a
 * picture the API fetched itself (a link, site_picture_from_link), after the
 * operation's checks said the caller may (site:write).
 */
export async function putSitePicture(path: string, file: { bytes: Buffer; type: string }): Promise<void> {
  const { error } = await createAdminClient().storage.from(BUCKETS.picture).upload(path, file.bytes, { contentType: file.type, upsert: false });
  if (error) throw new Problem("internal", "The picture couldn't be kept. Try again.");
}

/**
 * Takes a site picture's file away once nothing needs it (deleted, or
 * replaced by a new one): with the server's key, as Storage only lets its
 * own API delete a file. A file that's already gone is fine.
 */
export async function removeSitePicture(path: string): Promise<void> {
  const { error } = await createAdminClient().storage.from(BUCKETS.picture).remove([path]);
  if (error) console.error(`files: couldn't remove the site picture ${path}: ${error.message}`);
}
