import type { AccountSettings } from '@app/core';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { changeSettings, currentSettings, useSettings } from '@/hooks/account-settings';
import { RAIL, RAIL_SLIM } from '@/theme';

/**
 * Whether the side bar down a laptop's left (the house's rail, and the
 * owner's) is folded to its slim width: your setting (hooks/account-settings.ts),
 * the same on every computer you sign in on. One setting for both rails,
 * so the page beside the rail and the rail itself never disagree. Open
 * until someone folds it.
 */
const isFolded = (settings: AccountSettings) => settings.railFolded === true;

/** Folds the side bar, or opens it. */
export function foldRail(next: boolean): void {
  changeSettings({ railFolded: next });
}

/** Whether the side bar is folded. */
export function useRailFolded(): boolean {
  return isFolded(useSettings());
}

/** How wide the side bar is on a laptop now: RAIL open, RAIL_SLIM folded. */
export function useRailWidth(): number {
  return useRailFolded() ? RAIL_SLIM : RAIL;
}

/**
 * Ctrl B (⌘B on a Mac) folds the side bar and opens it again, on the web,
 * while a rail is showing (`on`): shadcn's sidebar key. Heard on the way
 * down, before a text box keeps the keys to itself, as Ctrl K is.
 */
export function useFoldKey(on: boolean): void {
  useEffect(() => {
    if (!on || Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'b') return;
      event.preventDefault();
      foldRail(!isFolded(currentSettings()));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [on]);
}
