import { ArticleResponse, ArticlesResponse, GuideResponse, NoticesResponse, SiteResponse, type ArticleMatch, type ArticleResponse as ArticleAnswer, type GuidePage, type Notice, type SiteLanguage } from "@app/core";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

/**
 * The site reads the articles through Jonz's API, never the database
 * (docs/specs/site.md): GET /api/articles and /api/articles/[slug], public
 * reads that show only what's published, GET /api/guide for the open
 * guide, and GET /api/site for the site's settings. Each answer is kept
 * for a minute (Next's data cache), so a change on the admin pages shows
 * within one or two.
 */

/** How long the site keeps an answer before it asks again, in seconds. */
const ARTICLES_FRESH = 60;

/**
 * Where the API is: JONZ_API_URL when it's set (a laptop's own stack);
 * otherwise production's for a production build and staging's for the
 * staging branch's (the only other branch Vercel builds), as the app's
 * builds call.
 */
export function apiUrl(env: Record<string, string | undefined> = process.env): string {
  if (env.JONZ_API_URL) return env.JONZ_API_URL.replace(/\/+$/, "");
  if (env.VERCEL_ENV === "production") return "https://api.jonz.app";
  if (env.VERCEL_ENV === "preview") return "https://api.staging.jonz.app";
  return "http://localhost:3205";
}

async function read(path: string): Promise<unknown> {
  const response = await fetch(`${apiUrl()}${path}`, { next: { revalidate: ARTICLES_FRESH, tags: ["articles"] } });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

/** Every published article, newest first; with a search, those it matches, best first. Throws when the API can't answer. */
export async function readArticles(search?: string): Promise<ArticleMatch[]> {
  const query = search?.trim() ? `?q=${encodeURIComponent(search.trim())}` : "";
  return ArticlesResponse.parse(await read(`/api/articles${query}`)).articles;
}

/** Every published article, or none when the API can't answer: for a page that still works without them (the front door). */
export async function readArticlesOrNone(): Promise<ArticleMatch[]> {
  try {
    return await readArticles();
  } catch {
    return [];
  }
}

/** One article, or where its old address moved to. Throws when the API can't answer. */
export async function readArticle(slug: string): Promise<ArticleAnswer> {
  return ArticleResponse.parse(await read(`/api/articles/${encodeURIComponent(slug)}`));
}

/**
 * An article as the owner's editor had it, kept an hour for this page to
 * draw (GET /api/articles/preview/[id]), with the pictures it shows; its
 * article is null once it's gone. Never kept: each save in the editor makes
 * a new one.
 */
export async function readArticlePreview(id: string): Promise<ArticleAnswer> {
  const response = await fetch(`${apiUrl()}/api/articles/preview/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`the preview answered ${response.status}`);
  return ArticleResponse.parse(await response.json());
}

/**
 * The guide's published pages in a language (English where one isn't
 * written in it yet), first to last. Throws when the API can't answer, so
 * the page last written stays up, except while the site is being built: a
 * merge builds the site and the API at once, and the API may not have the
 * guide yet. Then it's none, and the guide's pages are written again within
 * a minute of going live.
 */
export async function readGuide(lang: SiteLanguage, phase = process.env.NEXT_PHASE): Promise<GuidePage[]> {
  try {
    return GuideResponse.parse(await read(`/api/guide?lang=${lang}`)).pages;
  } catch (error) {
    if (phase === PHASE_PRODUCTION_BUILD) return [];
    throw error;
  }
}

/** No settings and no pictures: the site as the code has it. */
const SITE_AS_CODED: SiteResponse = { settings: {}, pictures: {} };

/**
 * The site's settings and the front door's pictures (GET /api/site); the
 * code's own when the API can't answer, so a page never fails for them.
 * `fresh` asks past every cache, for the owner's preview just after a save.
 */
export async function readSite({ fresh = false }: { fresh?: boolean } = {}): Promise<SiteResponse> {
  try {
    if (!fresh) return SiteResponse.parse(await read("/api/site"));
    const response = await fetch(`${apiUrl()}/api/site?fresh=1`, { cache: "no-store" });
    if (!response.ok) throw new Error(`/api/site answered ${response.status}`);
    return SiteResponse.parse(await response.json());
  } catch {
    return SITE_AS_CODED;
  }
}

/** How long the site keeps the notices before it asks again, in seconds: a status about an outage shows quickly. */
const NOTICES_FRESH = 30;

/** The notices for the site (GET /api/notices?on=site), or none when the API can't answer. */
export async function readNotices(): Promise<Notice[]> {
  try {
    const response = await fetch(`${apiUrl()}/api/notices?on=site`, { next: { revalidate: NOTICES_FRESH, tags: ["notices"] } });
    if (!response.ok) return [];
    return NoticesResponse.parse(await response.json()).notices;
  } catch {
    return [];
  }
}
