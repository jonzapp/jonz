import { pageTitle } from "./app";
import { ARTICLE_SLUGS } from "./articles";
import { BEING_CHECKED, languageOf, TEST_LANGUAGE, type Language } from "./locales";
import { wordsFor } from "./words-for";

// The site (apps/site): jonz.app's front door, served apart from the app on
// the same address (docs/specs/site.md). What the site and the app must
// agree on lives here, so neither can drift from the other.

/**
 * The cookie the app keeps while someone is signed in on this browser. It
 * says only that: the session itself stays in the app's own storage. The
 * site reads it to send someone signed in from the front door to /today, as
 * the app always has.
 */
export const SIGNED_IN_COOKIE = "jonz-in";

/** How long the cookie lasts without the app renewing it: 400 days, the most a browser keeps one. */
export const SIGNED_IN_MAX_AGE = 400 * 24 * 60 * 60;

/** The languages the site is written in: the app's, less the test language and any still being checked. */
/** The site's Report a problem page, for anyone without the app (docs/specs/site.md). */
export const SITE_REPORT_PATH = "/report";

/** The site's Pricing page: what's free, what the House Pass adds and what it costs (docs/specs/site.md). */
export const PRICING_PATH = "/pricing";

export const SITE_LANGUAGES = ["en", "fr"] as const satisfies readonly Language[];
export type SiteLanguage = (typeof SITE_LANGUAGES)[number];

/**
 * The language to read a page in, from a phone's or a browser's language tag
 * ("fr-CA"), as one Jonz has: English where it hasn't got that one, and never
 * the test language or one still being checked, which are only ever picked
 * in Settings.
 */
export function everydayLanguage(tag: string | null | undefined): Language {
  const language = languageOf(tag);
  return language === TEST_LANGUAGE || BEING_CHECKED.includes(language) ? "en" : language;
}

/**
 * The language for the site's front door, from the browser's Accept-Language
 * header: its first language, as the app takes a phone's first.
 */
export function siteLanguage(acceptLanguage: string | null | undefined): SiteLanguage {
  const first = acceptLanguage?.split(",")[0]?.split(";")[0]?.trim();
  const language = everydayLanguage(first);
  return (SITE_LANGUAGES as readonly Language[]).includes(language) ? (language as SiteLanguage) : "en";
}

/**
 * The front door's title, in a search result and the browser's tab: what
 * Jonz does, in the words people search for it (Glyn's pick over "Jonz"
 * alone, 13 December 2026). Site settings can say otherwise.
 */
export function doorTitle(lang: SiteLanguage = "en"): string {
  return pageTitle(wordsFor(lang, "housemates")("site.door.title"));
}

/** The three articles the front door shows: a how-to, a chore chart and the comparison. */
export const FRONT_DOOR_ARTICLES = [ARTICLE_SLUGS.splitFairly, ARTICLE_SLUGS.chart, ARTICLE_SLUGS.compare] as const;

/**
 * The articles a search that finds nothing, and an address with no article,
 * offer instead ("Good places to start"): chosen, never the most read, as
 * the site counts no one's reading.
 */
export const START_ARTICLES = [ARTICLE_SLUGS.splitFairly, ARTICLE_SLUGS.checklist, ARTICLE_SLUGS.chart, ARTICLE_SLUGS.compare] as const;
