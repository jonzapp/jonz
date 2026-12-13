import { ArticleResponse } from "@app/core";

import { publishedArticle } from "@/lib/articles";
import { error, json, preflight } from "@/lib/respond";
import { articlePictures } from "@/lib/site";

/**
 * GET /api/articles/[slug]: one published article, with its words in MDX
 * and the pictures they show, for the site's page (apps/site). An address an article had before answers
 * with where it is now (`movedTo`), and one that was never an article's
 * with neither, so the site can say Not found. Anyone may ask.
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const found = await publishedArticle(slug);
    const response = json(request, ArticleResponse.parse({ ...found, pictures: await articlePictures(found.article) }));
    response.headers.set("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    return response;
  } catch {
    return error(request, 503, "This article can't be read right now.");
  }
}

export const OPTIONS = preflight;
