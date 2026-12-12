import { ArticleResponse, ArticlesResponse, type ArticleMatch, type ArticlePage, type ArticleResponse as ArticleAnswer } from "@app/core";

/**
 * The site reads the articles through Jonz's API, never the database
 * (docs/specs/site.md): GET /api/articles and /api/articles/[slug], public
 * reads that show only what's published. Each answer is kept for a minute
 * (Next's data cache), so a change on the admin pages shows within one or two.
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
 * draw (GET /api/articles/preview/[id]); null once it's gone. Never kept:
 * each save in the editor makes a new one.
 */
export async function readArticlePreview(id: string): Promise<ArticlePage | null> {
  const response = await fetch(`${apiUrl()}/api/articles/preview/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`the preview answered ${response.status}`);
  return ArticleResponse.parse(await response.json()).article;
}
