import "server-only";

import { picturesIn, readSiteSettings, sitePictureSrc, type ArticlePage, type SitePictures, type SiteResponse } from "@app/core";
import { z } from "zod";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The site's settings and pictures, for the site (apps/site), read as the
 * server: only the owner reads the tables themselves, and what the site
 * shows of them (the settings, and the pictures a page names) is anyone's.
 */

/** Pictures by id, for the ones that are there: one deleted or never made is left out, and its page goes without. */
async function picturesById(ids: readonly string[]): Promise<SitePictures> {
  const wanted = ids.filter((id) => z.uuid().safeParse(id).success);
  if (wanted.length === 0) return {};
  const { data, error } = await createAdminClient().from("site_pictures").select("id, path, alt, width, height").in("id", wanted);
  if (error) throw new Error(error.message);
  return Object.fromEntries(data.map((p) => [p.id, { src: sitePictureSrc(p.path), alt: p.alt, width: p.width, height: p.height }]));
}

/** The pictures an article's words show. */
export const articlePictures = (article: ArticlePage | null): Promise<SitePictures> => picturesById(article ? picturesIn(article.body) : []);

/** The settings, each that doesn't read right left out, and the front door's pictures they name. */
export async function siteNow(): Promise<SiteResponse> {
  const { data, error } = await createAdminClient().from("site_settings").select("settings").eq("id", true).maybeSingle();
  if (error) throw new Error(error.message);
  const settings = readSiteSettings(data?.settings);
  return { settings, pictures: await picturesById(Object.values(settings.doorPictures ?? {})) };
}
