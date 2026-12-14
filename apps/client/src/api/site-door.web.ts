// On the web, jonz.app's front door is the site's (apps/site,
// docs/specs/site.md), served on the same address. The app's own front door
// is reached only from inside the app (a sign's J, Back to the front door):
// then the address is loaded afresh, so the site serves it. An app opened at
// / itself (a laptop's own build, with no site in front) keeps its own door,
// so it never loads round in a circle.

/** The path this tab first loaded the app at. */
const OPENED_AT = typeof window === 'undefined' ? '/' : window.location.pathname;

/** Whether the front door is the site's: the app wasn't opened at / itself. */
export function siteDoorElsewhere(): boolean {
  return OPENED_AT !== '/';
}

/** Load the front door afresh, from the site. */
export function openSiteDoor(): void {
  window.location.assign('/');
}

/** Load one of the site's pages (the open guide) in this tab: the site serves it on this address. */
export function goToSite(path: string): void {
  window.location.assign(path);
}
