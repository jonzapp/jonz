import { SiteResponse } from "@app/core";

import { error, json, preflight } from "@/lib/respond";
import { siteNow } from "@/lib/site";

/**
 * GET /api/site: the site's settings (core SiteSettings: the front door's
 * words, pictures and articles, the articles list's line, topics and good
 * places to start, what search results say) and the pictures they name,
 * for the site (apps/site). Anyone may ask; a setting left out is the
 * code's own. Kept a minute, as the articles are, unless ?fresh asks for
 * them as they are now.
 */
export async function GET(request: Request) {
  try {
    const response = json(request, SiteResponse.parse(await siteNow()));
    // ?fresh asks past the cache: the owner's front door preview, just after a save.
    const fresh = new URL(request.url).searchParams.has("fresh");
    response.headers.set("Cache-Control", fresh ? "no-store" : "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    return response;
  } catch {
    return error(request, 503, "The site's settings can't be read right now.");
  }
}

export const OPTIONS = preflight;
