import { DOOR_KIND_KEY, kindParam, type HouseKind } from '@app/core';

import { authStorage } from '@/api/storage';

/**
 * The front door's last choice on this device, so Start a house opens with
 * it already picked. Null when nothing was chosen, or storage can't be read
 * (a private window): the door then shows housemates.
 */
export function rememberedKind(): HouseKind | null {
  try {
    return kindParam(authStorage?.getItem(DOOR_KIND_KEY));
  } catch {
    return null;
  }
}

/** Keep the front door's choice; a device that can't store it simply forgets. */
export function rememberKind(kind: HouseKind): void {
  try {
    authStorage?.setItem(DOOR_KIND_KEY, kind);
  } catch {
    // Nothing to do: the choice is a convenience.
  }
}
