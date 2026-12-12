import { ArticleResponse } from "@app/core";

import { articlePreview } from "@/lib/articles";
import { error, json, preflight } from "@/lib/respond";

/**
 * GET /api/articles/preview/[id]: an article as the owner's editor had it,
 * kept an hour, for the site to draw at /articles/preview/<id> exactly as it
 * will look. Anyone with the id may ask (it can't be guessed); after the
 * hour it answers with neither an article nor a move, as an address that
 * was never one does. Never cached: each save makes a new one.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const response = json(request, ArticleResponse.parse({ article: await articlePreview(id, new Date()), movedTo: null }));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return error(request, 503, "This preview can't be read right now.");
  }
}

export const OPTIONS = preflight;
