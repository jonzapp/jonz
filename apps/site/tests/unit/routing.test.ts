import { fileURLToPath } from "node:url";

import { validateRouting } from "@vercel/microfrontends/next/testing";
import { describe, expect, it } from "vitest";

// jonz.app is two apps on one address (apps/client/microfrontends.json): the
// site serves the front door, Report a problem, Pricing, the articles, the open guide, the sitemap and robots.txt, and
// its own files; everything else stays the app's.
const CONFIG = fileURLToPath(new URL("../../../client/microfrontends.json", import.meta.url));

describe("who serves each address on jonz.app", () => {
  it("sends the front door, the articles and the open guide to the site, and every app page to the app", () => {
    expect(() =>
      validateRouting(CONFIG, {
        "jonz-site": ["/", "/report", "/pricing", "/site-assets/_next/static/chunks/a.js", "/site-assets/phones/today.webp", "/articles", "/articles/chore-chart-for-housemates", "/articles/feed.xml", "/guide", "/guide/fair-shares", "/sitemap.xml", "/robots.txt"],
        "jonz-web": ["/today", "/signin", "/house/new", "/join/AB3D5F7H", "/house/guide", "/house/guide/deal", "/api/guide", "/guidex", "/tools/chore-split", "/help", "/api/og/join/AB3D5F7H", "/api/og/article/who-takes-the-bins-out", "/api/articles", "/api/site/report", "/v1/me", "/house/reports", "/you/reports", "/favicon.ico", "/manifest.webmanifest", "/articlesx", "/pricingx", "/house/pass"],
      }),
    ).not.toThrow();
  });
});
