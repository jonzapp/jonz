import { fileURLToPath } from "node:url";

import { validateRouting } from "@vercel/microfrontends/next/testing";
import { describe, expect, it } from "vitest";

// jonz.app is two apps on one address (apps/client/microfrontends.json): the
// site serves the front door and its own files; everything else stays the app's.
const CONFIG = fileURLToPath(new URL("../../../client/microfrontends.json", import.meta.url));

describe("who serves each address on jonz.app", () => {
  it("sends the front door to the site, and every app page to the app", () => {
    expect(() =>
      validateRouting(CONFIG, {
        "jonz-site": ["/", "/site-assets/_next/static/chunks/a.js", "/site-assets/phones/today.webp"],
        "jonz-web": ["/today", "/signin", "/house/new", "/join/AB3D5F7H", "/guide", "/tools/chore-split", "/articles", "/help", "/api/og/join/AB3D5F7H", "/v1/me", "/favicon.ico", "/manifest.webmanifest", "/sitemap.xml"],
      }),
    ).not.toThrow();
  });
});
