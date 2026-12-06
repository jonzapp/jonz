import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Whether the device asks for reduced motion (Reduce Motion on a phone, the
 * browser's prefers-reduced-motion): known at once on the web, and on a
 * phone from its first answer, asked as the app starts, long before a page
 * has anything to move. Everything that moves (docs/style/states.md,
 * "Motion") holds still while it's on, and follows the setting if it changes.
 */
let reduce = readWeb() ?? false;
const listeners = new Set<() => void>();

function readWeb(): boolean | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function follow(on: boolean) {
  if (on === reduce) return;
  reduce = on;
  listeners.forEach((listener) => listener());
}

AccessibilityInfo.addEventListener?.('reduceMotionChanged', follow);
void AccessibilityInfo.isReduceMotionEnabled?.()?.then(follow, () => undefined);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Whether to hold still, from a component's first render, following the setting as it changes. */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribe, () => reduce, () => reduce);
}
