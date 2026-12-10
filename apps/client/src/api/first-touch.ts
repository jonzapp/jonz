import type { HouseSource } from '@app/core';

// The phone apps open from the home screen, not from a link, so there's no
// visit to note (docs/specs/house-sources.md). The web build has
// first-touch.web.ts.

export function noteFirstTouch(): void {}

export function visitSource(): HouseSource | undefined {
  return undefined;
}
