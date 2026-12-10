import { analyticsUrl } from '@app/core';
import { inject } from '@vercel/analytics';

// Page views on jonz.app, counted by Vercel Web Analytics: no cookies,
// nothing kept on the device, no one identified (docs/specs/house-sources.md).
// Each view's address loses its ids, codes and every query but the link's
// tags first, and the owner's admin pages aren't counted.

/** Where views are counted: the site and staging, never a laptop's own build. */
const COUNTED_HOSTS = ['jonz.app', 'staging.jonz.app'];

/**
 * Start counting page views, once, from the root layout. The counter's own
 * addresses come from Vercel at build time (scripts/build-web.mjs), so ad
 * blockers that know only /_vercel/insights don't stop it; a build without
 * them uses that.
 */
export function startWebAnalytics(): void {
  if (__DEV__ || !COUNTED_HOSTS.includes(window.location.hostname)) return;
  const basePath = process.env.EXPO_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH;
  inject(
    {
      mode: 'production',
      ...(basePath ? { basePath } : {}),
      beforeSend: (view) => {
        const url = analyticsUrl(view.url);
        return url ? { ...view, url } : null;
      },
    },
    process.env.EXPO_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG,
  );
}
