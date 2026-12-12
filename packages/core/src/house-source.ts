import { z } from "zod";

// Where a new house came from (docs/specs/house-sources.md): the link that
// first brought its starter to jonz.app in that visit, kept on the device
// until they start a house, then saved with it (house_sources). Pure, so the
// web app and its tests read a link the same way.

/** The longest a tag (ref, utm_source and the rest) is kept. */
export const TAG_MAX = 100;
/** The longest a landing page's path is kept. */
export const PATH_MAX = 200;

const tag = z.string().trim().min(1).max(TAG_MAX);

/**
 * Where a browser tab keeps where its visit came from (sessionStorage): the
 * site notes it on the front door, the app on any other first page, and
 * whichever saw the tab first wins.
 */
export const FIRST_TOUCH_KEY = "jonz.first-touch";

/** Jonz's own hosts: one of these sending you on isn't where you came from. */
export const OWN_HOSTS = ["jonz.app", "staging.jonz.app", "api.jonz.app", "localhost"] as const;

/** Where page views are counted (Vercel Web Analytics): the site and staging, never a laptop's own build. */
export const COUNTED_HOSTS: readonly string[] = ["jonz.app", "staging.jonz.app"];

/** What the link said, as create_house takes it: each part only if there was one. */
export const HouseSource = z.object({
  ref: tag.optional(),
  utmSource: tag.optional(),
  utmMedium: tag.optional(),
  utmCampaign: tag.optional(),
  /** The site that sent them: its host only, never the page. */
  referrer: tag.optional(),
  /** The first page they opened here, ids and codes taken out. */
  landing: z.string().trim().min(1).max(PATH_MAX).optional(),
});
export type HouseSource = z.infer<typeof HouseSource>;

/** The query keys a link's tags are read from, and where each goes. */
const TAGS = [
  ["ref", "ref"],
  ["utm_source", "utmSource"],
  ["utm_medium", "utmMedium"],
  ["utm_campaign", "utmCampaign"],
] as const;

/** A route whose next part is a code or id that is nobody else's business, and what it reads as instead. */
const CODE_AFTER: Record<string, string> = { join: "[joinCode]", offer: "[offerCode]", approve: "[approvalId]" };

/** An id (a uuid, or a number) in a path, as the report trail leaves it out. */
export const idLike = (part: string) => /^[0-9a-f-]{16,}$/i.test(part) || /^\d+$/.test(part);

/** A path with its ids and codes swapped for what they are: "/join/AB3D5F7H" is "/join/[joinCode]". */
export function publicPath(path: string): string {
  const parts = path.split(/[?#]/)[0].split("/").filter(Boolean);
  const shown = parts.map((part, i) => CODE_AFTER[parts[i - 1]] ?? (idLike(part) ? "[id]" : part));
  return `/${shown.join("/")}`;
}

/** A tag as kept: lower case, no spaces at its ends, cut to TAG_MAX; nothing if empty. */
const cleanTag = (value: string | null | undefined): string | undefined => {
  const clean = value?.trim().toLowerCase().slice(0, TAG_MAX);
  return clean ? clean : undefined;
};

/** A referrer's host without "www.", unless it's one of ours (a page here sent them nowhere new). */
function referrerHost(referrer: string, ownHosts: readonly string[]): string | undefined {
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    return host && !ownHosts.includes(host) ? cleanTag(host) : undefined;
  } catch {
    // Not an address (an empty referrer, or an app's own scheme): no site sent them.
    return undefined;
  }
}

/**
 * Where this visit came from, read from the first page's address and the
 * referrer the browser gave: the link's ref and campaign tags, the site
 * that sent it (its host), and the page it landed on.
 */
export function firstTouch({ href, referrer, ownHosts }: { href: string; referrer: string; ownHosts: readonly string[] }): HouseSource {
  const url = new URL(href);
  const source: HouseSource = {};
  for (const [key, field] of TAGS) {
    const value = cleanTag(url.searchParams.get(key));
    if (value) source[field] = value;
  }
  const site = referrerHost(referrer, ownHosts);
  if (site) source.referrer = site;
  source.landing = publicPath(url.pathname).slice(0, PATH_MAX);
  return source;
}

/**
 * A page view's address as Vercel Web Analytics keeps it, or null to send
 * nothing: ids and codes out of the path, only the ref and campaign tags
 * left in the query, and the owner's admin pages not counted at all.
 */
export function analyticsUrl(href: string): string | null {
  const url = new URL(href);
  const path = publicPath(url.pathname);
  if (path === "/admin" || path.startsWith("/admin/")) return null;
  const kept = new URLSearchParams();
  for (const [key, value] of url.searchParams) if (key === "ref" || key.startsWith("utm_")) kept.append(key, value);
  const query = kept.toString();
  return `${url.origin}${path}${query ? `?${query}` : ""}`;
}
