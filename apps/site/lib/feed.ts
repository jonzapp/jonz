import { APP_NAME, ARTICLES_PATH, articlePath, escapeHtml, OPEN_GUIDE_PATH, PRICING_PATH, publicPages, publicUrl, wordsFor, type ArticleSummary, type GuidePage, type SitemapEntry } from "@app/core";

import { openGuideSections } from "@/lib/guide";

// What the site's own files say: sitemap.xml (every public page of the app,
// the open guide's, the articles list and each article) and the articles'
// RSS feed.

/** sitemap.xml's pages: the app's public pages, Pricing, the open guide and each of its pages, the articles list, and each article with the day it last changed. */
export function sitemapEntries(articles: readonly ArticleSummary[], guide: readonly GuidePage[]): SitemapEntry[] {
  const pages = publicPages(wordsFor("en", "housemates")).map((p) => ({ path: p.path }));
  const guidePages = openGuideSections(guide, "en").flatMap((s) => s.links.map((l) => ({ path: l.href })));
  return [
    ...pages,
    { path: PRICING_PATH },
    { path: OPEN_GUIDE_PATH },
    ...guidePages,
    { path: ARTICLES_PATH },
    ...articles.map((a) => ({ path: articlePath(a.slug), lastmod: a.updatedOn ?? a.writtenOn })),
  ];
}

/** A day (2026-12-12) as RSS writes it: Sat, 12 Dec 2026 00:00:00 GMT. */
function rssDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toUTCString();
}

/** The articles' RSS feed, newest first, each with its title, address, day and line. */
export function articlesFeed(articles: readonly ArticleSummary[]): string {
  const words = wordsFor("en", "housemates");
  const items = articles.map((a) =>
    [
      "    <item>",
      `      <title>${escapeHtml(a.title)}</title>`,
      `      <link>${publicUrl(articlePath(a.slug))}</link>`,
      `      <guid isPermaLink="true">${publicUrl(articlePath(a.slug))}</guid>`,
      `      <pubDate>${rssDay(a.writtenOn)}</pubDate>`,
      `      <description>${escapeHtml(a.about)}</description>`,
      "    </item>",
    ].join("\n"),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeHtml(`${words("door.articles.title")} · ${APP_NAME}`)}</title>`,
    `    <link>${publicUrl(ARTICLES_PATH)}</link>`,
    `    <atom:link href="${publicUrl(`${ARTICLES_PATH}/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    `    <description>${escapeHtml(words("door.articles.lead"))}</description>`,
    "    <language>en</language>",
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
