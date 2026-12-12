// The phone apps keep their own front door; the web build has site-door.web.ts.

/** Whether the front door is the site's, elsewhere on this address: never in the phone apps. */
export function siteDoorElsewhere(): boolean {
  return false;
}

export function openSiteDoor(): void {}
