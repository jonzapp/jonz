import "server-only";

import { figureLine } from "@app/core";
import { randomUUID } from "node:crypto";

import { putSitePicture, removeSitePicture } from "@/lib/files";
import type { Caller, Refusal } from "@/lib/moves/disputes";
import { fetchPicture, fitPicture } from "@/lib/picture-link";

// The site's pictures (docs/specs/owner-admin.md, "Site"): the database
// keeps each one and says which file a change leaves behind; the API takes
// that file away, as only Storage's own API may delete one.

/** A picture as the Pictures page saves it: a new one without an id, or a new name, words or file. */
export interface PictureSave {
  pictureId: string | null;
  path: string;
  name: string;
  alt: string;
  width: number;
  height: number;
}

/** Keep a picture, or change it; a replaced file is deleted once the new one is in its place. */
export async function savePicture(caller: Caller, picture: PictureSave): Promise<{ refusal: Refusal } | { id: string; replaced: string | null }> {
  const { data, error } = await caller.db.rpc("save_site_picture", {
    p_id: picture.pictureId,
    p_path: picture.path,
    p_name: picture.name,
    p_alt: picture.alt,
    p_width: picture.width,
    p_height: picture.height,
  });
  if (error) return { refusal: error };
  const saved = data as { id: string; replaced: string | null };
  if (saved.replaced) await removeSitePicture(saved.replaced);
  return { id: saved.id, replaced: saved.replaced };
}

/** Delete a picture nothing uses, and its file. */
export async function deletePicture(caller: Caller, id: string): Promise<Refusal | null> {
  const { data: path, error } = await caller.db.rpc("delete_site_picture", { p_id: id });
  if (error) return error;
  if (path) await removeSitePicture(path);
  return null;
}

/** A picture from a link, as a connected app (Claude) asks for one: a new picture, or a new file for one. */
export interface PictureLink {
  url: string;
  name: string;
  alt: string;
  pictureId?: string | null;
}

/** What the picture became: its id, file and size, and the line that puts it in an article. */
export interface LinkedPicture {
  id: string;
  path: string;
  width: number;
  height: number;
  bytes: number;
  figure: string;
}

/**
 * Fetches the link's picture (lib/picture-link.ts), makes it fit, puts its
 * file in the bucket and keeps it as a picture, as the Pictures page does.
 * A refused save takes the new file away again.
 */
export async function pictureFromLink(caller: Caller, link: PictureLink): Promise<{ refusal: Refusal } | LinkedPicture> {
  const fitted = await fitPicture(await fetchPicture(link.url));
  const path = `${randomUUID()}.${fitted.ext}`;
  await putSitePicture(path, fitted);
  const saved = await savePicture(caller, { pictureId: link.pictureId ?? null, path, name: link.name, alt: link.alt, width: fitted.width, height: fitted.height });
  if ("refusal" in saved) {
    await removeSitePicture(path);
    return saved;
  }
  return { id: saved.id, path, width: fitted.width, height: fitted.height, bytes: fitted.bytes.length, figure: figureLine(saved.id) };
}
