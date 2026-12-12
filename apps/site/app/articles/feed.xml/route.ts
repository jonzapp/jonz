import { readArticles } from "@/lib/api";
import { articlesFeed } from "@/lib/feed";

/** Written again at most once a minute, as the list is. */
export const revalidate = 60;

/** jonz.app/articles/feed.xml: the articles' RSS feed, newest first. */
export async function GET() {
  try {
    return new Response(articlesFeed(await readArticles()), { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
  } catch {
    return new Response("", { status: 503, headers: { "Retry-After": "60" } });
  }
}
