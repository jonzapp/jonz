"use client";

import { analyticsUrl, COUNTED_HOSTS } from "@app/core";
import { Analytics } from "@vercel/analytics/next";

/**
 * Page views, counted as the app counts them (docs/specs/house-sources.md):
 * Vercel Web Analytics, no cookies, each address without its ids and with
 * only the link's tags, and only on jonz.app and staging.
 */
export function PageViews() {
  return (
    <Analytics
      beforeSend={(view) => {
        const url = new URL(view.url);
        if (!COUNTED_HOSTS.includes(url.hostname)) return null;
        const kept = analyticsUrl(view.url);
        return kept ? { ...view, url: kept } : null;
      }}
    />
  );
}
