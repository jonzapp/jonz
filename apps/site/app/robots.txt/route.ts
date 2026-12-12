import { robotsTxt } from "@app/core";

export const dynamic = "force-static";

/** jonz.app/robots.txt: every crawler may read every page; here's the sitemap. */
export function GET() {
  return new Response(robotsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
