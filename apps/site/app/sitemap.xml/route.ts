import { sitemapXml } from "@app/core";

import { readArticles } from "@/lib/api";
import { sitemapEntries } from "@/lib/feed";

/** Written again at most once a minute, so a newly published article is listed soon after. */
export const revalidate = 60;

/** jonz.app/sitemap.xml: every public page, the app's and the site's. Without the articles (the API not answering) it says so with a 503, so a search engine keeps the last one. */
export async function GET() {
  try {
    const articles = await readArticles();
    return new Response(sitemapXml(sitemapEntries(articles)), { headers: { "Content-Type": "application/xml; charset=utf-8" } });
  } catch {
    return new Response("", { status: 503, headers: { "Retry-After": "60" } });
  }
}
