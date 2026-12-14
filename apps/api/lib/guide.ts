import "server-only";

import { guideFromRows, pageLanguage, type Database, type GuidePage, type GuideRow } from "@app/core";
import type { SupabaseClient } from "@supabase/supabase-js";

import { visitorDb } from "@/lib/visitor-db";

/**
 * The guide's pages, from the pages table (kind guide). The app's guide and
 * the site's open guide draw them (GET /api/guide); Ask Jonz, an app
 * connected over MCP (read_page, list_pages), the support agent and the
 * owner's Ask Jonz read them. Each reads the published pages in the
 * reader's language, English where one isn't written in it yet, and fills
 * in the house's numbers itself (core's guideWords).
 */

const COLUMNS = "slug, language, title, meta, topic, position, shows_for, body";

/** The guide's published pages in `language` (English where one isn't written in it), first to last, as `db` may read them. */
export async function readGuide(db: SupabaseClient<Database>, language: string): Promise<GuidePage[]> {
  const lang = pageLanguage(language);
  const read = await db
    .from("pages")
    .select(COLUMNS)
    .eq("kind", "guide")
    .eq("state", "published")
    .in("language", [...new Set([lang, "en"])]);
  if (read.error) throw new Error(`guide: ${read.error.message}`);
  return guideFromRows(read.data as GuideRow[], lang);
}

/** The guide as anyone reads it, signed in or not: the app's guide and the site's open guide. */
export function publishedGuide(language: string): Promise<GuidePage[]> {
  return readGuide(visitorDb(), language);
}

/** What Jonz's own assistants read for a guide page with no row (one taken out of the pages table by hand). */
export const PAGE_NOT_WRITTEN = "That page isn't written yet.";
