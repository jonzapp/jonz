import { GuideResponse } from "@app/core";

import { publishedGuide } from "@/lib/guide";
import { error, json, preflight } from "@/lib/respond";

/**
 * GET /api/guide?lang=fr: the guide's published pages in a language,
 * English where one isn't written in it yet, first to last, their house
 * numbers still blocks: the app's guide fills in the reader's house's, and
 * the site's open guide (apps/site) a new house's. Anyone may ask.
 */
export async function GET(request: Request) {
  const lang = new URL(request.url).searchParams.get("lang") ?? "en";
  try {
    const response = json(request, GuideResponse.parse({ pages: await publishedGuide(lang) }));
    // The site keeps its own copy for a minute too: a change shows within two.
    response.headers.set("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    return response;
  } catch {
    return error(request, 503, "The guide can't be read right now.");
  }
}

export const OPTIONS = preflight;
