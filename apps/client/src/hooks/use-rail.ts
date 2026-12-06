import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { authStorage } from '@/api/storage';
import { RAIL, RAIL_SLIM } from '@/theme';

/**
 * Whether the side bar down a laptop's left (the house's rail, and the
 * owner's) is folded to its slim width, kept on this device as the look is:
 * in the browser's localStorage, or on a phone or tablet beside the session.
 * One setting for both rails, read once and shared by every screen, so the
 * page beside the rail and the rail itself never disagree. Open until
 * someone folds it.
 */
const KEY = 'rail';
let folded: boolean | null = null;
const listeners = new Set<() => void>();

function read(): boolean {
  if (folded === null) {
    try {
      folded = authStorage?.getItem(KEY) === 'folded';
    } catch {
      folded = false;
    }
  }
  return folded;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Folds the side bar, or opens it, and remembers which on this device. */
export function foldRail(next: boolean): void {
  folded = next;
  try {
    authStorage?.setItem(KEY, next ? 'folded' : 'open');
  } catch {
    // Not remembered (private browsing, say); it still holds until the page closes.
  }
  listeners.forEach((listener) => listener());
}

/** Whether the side bar is folded on this device. */
export function useRailFolded(): boolean {
  return useSyncExternalStore(subscribe, read, read);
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
      foldRail(!read());
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [on]);
}
