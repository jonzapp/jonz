import type { WordId } from '@app/core';
import {
  router,
  useNavigationContainerRef,
  useRootNavigationState,
  useUnstableGlobalHref,
  type Href,
} from 'expo-router';
import { NavigationRouteContext } from 'expo-router/react-navigation';
import { useContext, useEffect, useSyncExternalStore } from 'react';

import { useWords } from '@/hooks/use-words';

/**
 * Where a title bar's back goes: to the page you came from, whichever tab
 * that is (docs/style/layout.md, "Back goes where you came from"). Track
 * record opened on House goes back to House, on Week to Week, on Today to
 * Today; a housemate's own track record goes back to them. A page nothing
 * opened (a link, a refresh) goes to the page above it, the one it names
 * as `back`.
 *
 * The root layout follows each page as it comes into view
 * (`useFollowPages`): which page was showing when it first came, its
 * opener, and the address it was at last. A page that took another's
 * place (the John list opened from the chat with Jonz) goes back to
 * whatever opened the page it replaced, so back never lands on a page
 * that's gone. Title bars give their page's name (`useNamePage`), so back
 * says where it goes: "Back to House", "Back to Ivy".
 */

/** A page that has come into view, by its route's key. */
interface Seen {
  /** Its address when it was last showing, with its search (`?span=year`). */
  href: string;
  /** The page showing when it first came into view; null if it was the first. */
  opener: string | null;
  /** Whether it's still somewhere in the app's navigators. */
  live: boolean;
}

interface Pages {
  seen: ReadonlyMap<string, Seen>;
  names: ReadonlyMap<string, string>;
  showing: string | null;
}

/** Pages remembered at most: dead ones go first, oldest first. */
const REMEMBERED = 64;
/** The tabs' own pages, which back names as the tabs do. */
const TAB_HOMES: Record<string, WordId> = {
  '/today': 'common.section.today',
  '/week': 'common.section.week',
  '/house': 'common.section.house',
  '/you': 'common.section.you',
};

const NONE: Pages = { seen: new Map(), names: new Map(), showing: null };
let pages = NONE;
const listeners = new Set<() => void>();

function publish(next: Pages) {
  pages = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A navigator's state, as much of it as back reads. */
interface NavState {
  key: string;
  type: string;
  index: number;
  routes: readonly { key: string; state?: unknown }[];
}

function nested(state: unknown): NavState | undefined {
  return state && typeof state === 'object' && 'routes' in state ? (state as NavState) : undefined;
}

/** Every route's key, in every navigator, open or behind. */
function liveKeys(state: NavState | undefined, keys = new Set<string>()): Set<string> {
  for (const route of state?.routes ?? []) {
    keys.add(route.key);
    liveKeys(nested(route.state), keys);
  }
  return keys;
}

/** The route showing: the focused route of the focused route, down to a page. */
function focusedKey(state: NavState | undefined): string | null {
  const route = state?.routes[state.index ?? state.routes.length - 1];
  if (!route) return null;
  return focusedKey(nested(route.state)) ?? route.key;
}

/**
 * Notes a change in the app's navigators: which pages are still there,
 * the page showing now, and where it is. A page coming into view for the
 * first time (or again, after it went) takes the page showing before it as
 * its opener; one coming back into view (its tab tapped again) keeps the
 * one it had.
 */
function follow(state: NavState | undefined, href: string) {
  const key = focusedKey(state);
  if (key == null) return;
  const live = liveKeys(state);
  const was = pages.seen.get(key);
  const seen = new Map<string, Seen>();
  for (const [k, page] of pages.seen) seen.set(k, { ...page, live: live.has(k) });
  const fresh = !was?.live;
  if (fresh) seen.delete(key);
  const opener = fresh && pages.showing !== key ? pages.showing : (was?.opener ?? null);
  seen.set(key, { href, opener, live: true });
  publish({ ...pages, seen: forgetOldest(seen), showing: key });
}

function forgetOldest(seen: Map<string, Seen>): Map<string, Seen> {
  for (const [key, page] of seen) {
    if (seen.size <= REMEMBERED) break;
    if (!page.live) seen.delete(key);
  }
  return seen;
}

/**
 * Follows every page as it comes into view, for back to know where each
 * came from. The root layout calls it, once, round every route.
 */
export function useFollowPages() {
  const state = nested(useRootNavigationState());
  // The address showing, with its search (`/week/record?span=year`): Expo Router's own.
  const href = useUnstableGlobalHref();
  // The app starts with no pages behind it (the names its title bars gave as they came are kept).
  useEffect(() => {
    publish({ ...NONE, names: pages.names });
    return () => publish(NONE);
  }, []);
  useEffect(() => {
    follow(state, href);
  }, [state, href]);
}

/** The page a component is on: its route's key, or null outside any (a page drawn on its own, in a test). */
function usePageKey(): string | null {
  return useContext(NavigationRouteContext)?.key ?? null;
}

/** A title bar gives its page's name, for the back of a page it opens to say. */
export function useNamePage(title: string) {
  const key = usePageKey();
  useEffect(() => {
    if (key == null || pages.names.get(key) === title) return;
    publish({ ...pages, names: new Map(pages.names).set(key, title) });
  }, [key, title]);
}

/**
 * Where a page's back goes, if something opened it: its opener, or the
 * first one still there in its opener's openers. Only a tab's home or a
 * page with a title bar counts: a route that only sends you on (an old
 * link's `Redirect`) is passed over, so back never lands on one.
 */
function openerOf(from: Pages, key: string): { key: string; page: Seen } | null {
  const passed = new Set([key]);
  let at = from.seen.get(key)?.opener ?? null;
  while (at != null && !passed.has(at)) {
    const page = from.seen.get(at);
    if (!page) return null;
    if (page.live && (from.names.has(at) || pathOf(page.href) in TAB_HOMES)) return { key: at, page };
    passed.add(at);
    at = page.opener;
  }
  return null;
}

function pathOf(href: Href | string): string {
  const path = typeof href === 'string' ? href : href.pathname;
  return path.split('?')[0];
}

/** Each navigator from the root down to a route, with where the route's branch is in it. */
function branchTo(state: NavState | undefined, key: string): { state: NavState; index: number }[] | null {
  if (!state) return null;
  for (const [index, route] of state.routes.entries()) {
    if (route.key === key) return [{ state, index }];
    const below = branchTo(nested(route.state), key);
    if (below) return [{ state, index }, ...below];
  }
  return null;
}

/** A tab's home, from an address in it: /week for /week/record. */
function tabHome(path: string): Href {
  return `/${path.split('/')[1] ?? ''}` as Href;
}

type Dispatch = (action: { type: string; payload?: object; target?: string }) => void;

/** Two pages by their routes' keys, and where the second was last. */
interface Move {
  here: string;
  to: string;
  href: string;
}

/**
 * Goes from the page showing back to its opener. In the same stack (or a
 * stack the opener sits in, below this page) the pages above the opener
 * come off it. In another tab, this tab goes back to how it was first
 * (this page off its stack, or the tab's home in place of it), then the
 * opener's tab shows, on the opener. False if either isn't there.
 */
function goBack(root: NavState | undefined, move: Move, dispatch: Dispatch): boolean {
  const from = branchTo(root, move.here);
  const toward = branchTo(root, move.to);
  if (!from || !toward) return false;
  let i = 0;
  while (i < from.length - 1 && from[i].index === toward[i]?.index) i++;
  const shared = from[i].state;
  if (shared.type === 'stack' && toward[i].index < from[i].index) {
    dispatch({ type: 'POP', payload: { count: from[i].index - toward[i].index }, target: shared.key });
    return true;
  }
  const own = from[from.length - 1].state;
  if (own.type === 'stack' && own.routes.length > 1) router.dismiss();
  else router.dismissTo(tabHome(pathOf(pages.seen.get(move.here)?.href ?? '/')));
  router.navigate(move.href as Href);
  return true;
}

/**
 * A title bar's back: where it goes in words ("House"), and the press that
 * goes there. `back` is the page above this one, where back goes when
 * nothing opened it (opened from a link) or when its opener is that page
 * (it goes there with `back`'s own search, as Track record's span).
 */
export function useBack(back: Href | undefined, backLabel: string): { place: string; go: () => void } {
  const words = useWords();
  const key = usePageKey();
  const now = useSyncExternalStore(subscribe, () => pages);
  const navigation = useNavigationContainerRef();
  const opener = key == null ? null : openerOf(now, key);
  const above = () => {
    if (back != null) router.dismissTo(back);
  };
  if (key == null || !opener || (back != null && pathOf(back) === pathOf(opener.page.href))) return { place: backLabel, go: above };
  const tab = TAB_HOMES[pathOf(opener.page.href)];
  const place = tab ? words(tab) : now.names.get(opener.key)!;
  const move = { here: key, to: opener.key, href: opener.page.href };
  const go = () => {
    if (!goBack(nested(navigation.getRootState()), move, (action) => navigation.dispatch(action as never))) above();
  };
  return { place, go };
}
