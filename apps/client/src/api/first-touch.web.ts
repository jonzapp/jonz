import { firstTouch, HouseSource } from '@app/core';

// Where this visit to jonz.app came from (docs/specs/house-sources.md): the
// first page's link tags, the site that sent it and the page it landed on,
// noted once per tab and kept only for that tab (sessionStorage), so it
// lasts through signing in with Google and is gone when the tab closes. It
// leaves the browser only with a new house, on Start your house.

const KEY = 'jonz.first-touch';

/** Jonz's own hosts: one of these sending you on isn't where you came from. */
const OWN_HOSTS = ['jonz.app', 'staging.jonz.app', 'api.jonz.app', 'localhost'];

/** Note where this visit came from, once per tab. The root layout calls it before the router moves the address. */
export function noteFirstTouch(): void {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const source = firstTouch({ href: window.location.href, referrer: document.referrer, ownHosts: OWN_HOSTS });
    sessionStorage.setItem(KEY, JSON.stringify(source));
  } catch {
    // A tab that can't keep it (storage switched off) starts its house as "not known".
  }
}

/** Where this visit came from, as noted; nothing if it wasn't. */
export function visitSource(): HouseSource | undefined {
  try {
    const kept = HouseSource.safeParse(JSON.parse(sessionStorage.getItem(KEY) ?? 'null'));
    return kept.success ? kept.data : undefined;
  } catch {
    // Unreadable is the same as never noted.
    return undefined;
  }
}
