import { z } from "zod";

import { ARTICLE_TOPICS, SitePictures, topicLabel } from "./articles";
import { frontDoorWords } from "./family";
import { FRONT_DOOR_ARTICLES, START_ARTICLES, type SiteLanguage } from "./site";
import type { HouseKind } from "./domain";
import { wordsFor, type Words } from "./words-for";

// The site's settings (docs/specs/site.md, "Settings"): what the owner
// changes over time without a release, in one record of settings by name
// (site_settings.settings), as account_settings has it, so a new setting is
// a new name here and nothing else. A setting left out is the code's own
// words or choice, so the site reads the same before anything is set.

/**
 * The front door's phone pictures, by where each shows: beside the
 * headline, then the three cards under it (set up in plain words, fair week
 * after week, families too). The family side's headline shows `family`.
 */
export const DOOR_PICTURE_SLOTS = ["hero", "ask", "fair", "family"] as const;
export type DoorPictureSlot = (typeof DOOR_PICTURE_SLOTS)[number];

/** The longest each setting may be: a headline on one or two lines at 320, a search result's title and its line. */
export const SITE_MOST = { headline: 40, closing: 40, lead: 160, topic: 28, title: 60, about: 160 } as const;

const Line = (most: number) => z.string().trim().min(1).max(most);
const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80);

/** The front door's own words in one language; each left out is the code's. */
export const DoorWords = z
  .object({
    headline: Line(SITE_MOST.headline).describe("The big words at the top, for a shared house"),
    lead: Line(SITE_MOST.lead).describe("The words under the headline, for a shared house"),
    familyHeadline: Line(SITE_MOST.headline).describe("The big words at the top, for a family"),
    familyLead: Line(SITE_MOST.lead).describe("The words under the headline, for a family"),
    closing: Line(SITE_MOST.closing).describe("The closing line over Start, near the foot"),
  })
  .partial();

export type DoorWords = z.infer<typeof DoorWords>;

/** The front door's words as the code has them, for one side in one language: what a setting left out says. */
export function codeDoorWords(lang: SiteLanguage, kind: HouseKind): { headline: string; lead: string; closing: string } {
  const words = wordsFor(lang, kind);
  const sign = frontDoorWords(kind, words);
  return { headline: words("site.hero.headline"), lead: `${sign.points[0].body} ${sign.points[1].body}`, closing: words("site.free") };
}

/** A topic the articles list groups by: its address part and its name. */
export const SiteTopic = z.object({ slug: Slug.max(40), name: Line(SITE_MOST.topic) });
export type SiteTopic = z.infer<typeof SiteTopic>;

/** Each setting by name. One left out is the code's own. */
export const SiteSettings = z.object({
  door: z.object({ en: DoorWords, fr: DoorWords }).partial().describe("The front door's words, in English and French").optional(),
  doorPictures: z
    .object({ hero: z.uuid(), ask: z.uuid(), fair: z.uuid(), family: z.uuid() })
    .partial()
    .describe("The front door's phone pictures, each a picture's id from Pictures")
    .optional(),
  doorArticles: z.array(Slug).max(3).describe("The three articles on the front door, by address").optional(),
  articlesLead: Line(SITE_MOST.lead).describe("The line under ARTICLES at the top of the list").optional(),
  startArticles: z.array(Slug).max(4).describe("Good places to start: offered when a search finds nothing").optional(),
  topics: z.array(SiteTopic).max(20).describe("The topics, in the order the list shows them").optional(),
  search: z
    .object({
      doorTitle: Line(SITE_MOST.title),
      doorAbout: Line(SITE_MOST.about),
      articlesTitle: Line(SITE_MOST.title),
      articlesAbout: Line(SITE_MOST.about),
    })
    .partial()
    .describe("What search results and link cards say for the front door and the articles list")
    .optional(),
});
export type SiteSettings = z.infer<typeof SiteSettings>;

/**
 * Settings as they were saved, each one that doesn't read right left out
 * rather than losing the rest: one an older site wrote, or one since taken out.
 */
export function readSiteSettings(saved: unknown): SiteSettings {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  const named = saved as Record<string, unknown>;
  const read = Object.entries(SiteSettings.shape).flatMap(([name, schema]) => {
    const one = schema.safeParse(named[name]);
    return one.success && one.data !== undefined ? [[name, one.data] as const] : [];
  });
  return Object.fromEntries(read) as SiteSettings;
}

/** GET /api/site: the settings, and the pictures they name. */
export const SiteResponse = z.object({ settings: SiteSettings, pictures: SitePictures });
export type SiteResponse = z.infer<typeof SiteResponse>;

/** The topics in the list's order, with their names: the settings' own first, then any of the code's they leave out. */
export function siteTopics(settings: SiteSettings, words: Words): SiteTopic[] {
  const chosen = settings.topics ?? [];
  const named = new Set(chosen.map((t) => t.slug));
  const rest = ARTICLE_TOPICS.filter((slug) => !named.has(slug)).map((slug) => ({ slug, name: topicLabel(slug, words) }));
  return [...chosen, ...rest];
}

/** One topic's name: the settings' if they name it, otherwise the code's. */
export function siteTopicName(slug: string, settings: SiteSettings, words: Words): string {
  return settings.topics?.find((t) => t.slug === slug)?.name ?? topicLabel(slug, words);
}

/** The front door's articles, by address: the settings' choice, or the code's. */
export const siteDoorArticles = (settings: SiteSettings): readonly string[] => settings.doorArticles ?? FRONT_DOOR_ARTICLES;

/** Good places to start, by address: the settings' choice, or the code's. */
export const siteStartArticles = (settings: SiteSettings): readonly string[] => settings.startArticles ?? START_ARTICLES;

/** The pictures an article's words name (<Figure picture="<id>" />), each once. */
export function picturesIn(body: string): string[] {
  return [...new Set([...body.matchAll(/picture="([0-9a-f-]{36})"/g)].map((m) => m[1]))];
}

/** The line that puts a picture in an article, to copy into its words. */
export function figureLine(pictureId: string): string {
  return `<Figure picture="${pictureId}" caption="" />`;
}

/** Where a picture's file is read, on the site's own address (the API serves it from the site-pictures bucket). */
export function sitePictureSrc(path: string): string {
  return `/files/picture/site-pictures/${path}`;
}
