import "server-only";

import { removeSitePicture } from "@/lib/files";
import type { Caller, Refusal } from "@/lib/moves/disputes";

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
