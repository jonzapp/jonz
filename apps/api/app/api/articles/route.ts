import { ArticlesResponse } from "@app/core";

import { publishedArticles } from "@/lib/articles";
import { error, json, preflight } from "@/lib/respond";

/**
 * GET /api/articles: every published article, newest first, for the site's
 * list (apps/site). With ?q=, only those the words match, best first, each
 * with a few words around the match. Anyone may ask.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q");
  try {
    const response = json(request, ArticlesResponse.parse({ articles: await publishedArticles(q) }));
    // The site keeps its own copy for a minute too: a change shows within two.
    response.headers.set("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    return response;
  } catch {
    return error(request, 503, "Articles can't be read right now.");
  }
}

export const OPTIONS = preflight;
