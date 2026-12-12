import { SIGNED_IN_COOKIE, SIGNED_IN_MAX_AGE } from '@app/core';

// jonz.app's front door is the site's (apps/site, docs/specs/site.md), and
// it can't read the app's session: the session stays in the app's own
// storage. So the app keeps a cookie saying only that someone is signed in on
// this browser, and the site sends them on from the front door to /today, as
// the app always has. Lax and, on https, Secure; never the session itself.

/** Set or clear the signed-in cookie as the session comes and goes. */
export function markSignedIn(signedIn: boolean): void {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    const value = signedIn ? `1; Max-Age=${SIGNED_IN_MAX_AGE}` : '; Max-Age=0';
    document.cookie = `${SIGNED_IN_COOKIE}=${value}; Path=/; SameSite=Lax${secure}`;
  } catch {
    // A browser that won't keep it shows the front door to someone signed in; Sign in takes them on.
  }
}
