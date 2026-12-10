import { SplitChore } from '@app/core';
import { z } from 'zod';

import { authStorage } from '@/api/storage';

/** Where the chore split's "Start this house" leaves its chores on this device, for starting the house to pick up. */
const KEY = 'jonz.chore-split';

/** How long the chores wait for the house: a few days covers signing up, not a visit months later. */
const KEPT_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const Carried = z.object({ chores: z.array(SplitChore).min(1), savedAt: z.number() });

/**
 * Keep the split's chores on this device while its person signs in and names
 * the house. A device that can't store them (a private window) starts the
 * house without them, as Start a house always has.
 */
export function carrySplit(chores: readonly SplitChore[], now: Date): void {
  try {
    authStorage?.setItem(KEY, JSON.stringify({ chores, savedAt: now.getTime() }));
  } catch {
    // Nothing to do: the house starts with an empty list, and the John list takes them by hand.
  }
}

/** The chores waiting to come with a new house, or null: none, too old, or not readable. */
export function carriedSplit(now: Date): SplitChore[] | null {
  try {
    const parsed = Carried.safeParse(JSON.parse(authStorage?.getItem(KEY) ?? 'null'));
    if (!parsed.success || now.getTime() - parsed.data.savedAt > KEPT_DAYS * DAY_MS) return null;
    return parsed.data.chores;
  } catch {
    return null;
  }
}

/** Forget the chores: they're in the house now, or were left out. */
export function dropSplit(): void {
  try {
    authStorage?.removeItem(KEY);
  } catch {
    // Nothing to do: they're forgotten after KEPT_DAYS anyway.
  }
}
