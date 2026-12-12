import { withMicrofrontends } from "@vercel/microfrontends/next/config";
import type { NextConfig } from "next";

import { SECURITY_HEADERS, STAGING_HOST } from "./lib/headers";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Staging is for trying things out, never for search results.
      { source: "/:path*", has: [{ type: "host", value: STAGING_HOST }], headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};

// The site shares jonz.app with the app (apps/client/microfrontends.json):
// this gives its own files their own prefix, /site-assets, so they reach it.
export default withMicrofrontends(nextConfig);
