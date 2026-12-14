import { sitemapXml } from "@app/core";

import { readArticles, readGuide } from "@/lib/api";
import { sitemapEntries } from "@/lib/feed";

/**
 * Drawn when it's asked for, never written out ahead. Next counts
 * /sitemap.xml as a metadata route, and Vercel serves one written out at
 * the build as a fixed file, so with a revalidate it still never changed
 * until the next deploy (a newly published article was missing from it).
 * The articles it lists are still read at most once a minute (lib/api).
 */
export const dynamic = "force-dynamic";

/** The edge keeps it a minute, then hands out the last one while it draws the next. */
const KEPT_A_MINUTE = "public, max-age=0, s-maxage=60, stale-while-revalidate=600";

/** jonz.app/sitemap.xml: every public page, the app's and the site's. Without the articles or the guide (the API not answering) it says so with a 503, so a search engine keeps the last one. */
export async function GET() {
  try {
    const [articles, guide] = await Promise.all([readArticles(), readGuide("en")]);
    return new Response(sitemapXml(sitemapEntries(articles, guide)), {
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": KEPT_A_MINUTE },
    });
  } catch {
    return new Response("", { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
}
