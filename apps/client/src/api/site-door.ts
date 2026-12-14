import { SHARE_SITE } from '@app/core';
import { Linking } from 'react-native';

// The phone apps keep their own front door; the web build has site-door.web.ts.

/** Whether the front door is the site's, elsewhere on this address: never in the phone apps. */
export function siteDoorElsewhere(): boolean {
  return false;
}

export function openSiteDoor(): void {}

/** Open one of the site's pages (the open guide) in the browser: the phone apps have no site inside them. */
export function goToSite(path: string): void {
  void Linking.openURL(`${SHARE_SITE}${path}`);
}
