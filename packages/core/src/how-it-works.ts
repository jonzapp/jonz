/**
 * How Jonz works: the guide's pages (each topic, in the pages table, with
 * the house's numbers as blocks filled in as it's read: page-blocks.ts),
 * and what every assistant that helps someone with Jonz is told first. The
 * app's guide, Ask Jonz, read_page over MCP and the open guide on the site
 * read the same pages, so reading and asking agree.
 */
import { z } from "zod";

import type { HouseRules } from "./domain";
import type { Language } from "./locales";
import { pageForHouse } from "./page-blocks";
import type { Words } from "./words-for";

export const HOW_TOPICS = [
  "today",
  "week",
  "house",
  "settings",
  "fair_shares",
  "deal",
  "points",
  "late_and_missed",
  "covering",
  "stake",
  "settle_up",
  "house_pass",
  "time_away",
  "on_call",
  "swaps",
  "ticks_and_questions",
  "history_and_resets",
  "family",
] as const;
export type HowTopic = (typeof HOW_TOPICS)[number];

/**
 * How Jonz works, in brief, for any assistant that helps someone with it:
 * Ask Jonz's own prompt, and the instructions an app connected over MCP
 * (Claude, ChatGPT) reads before its first tool. The detail, with a house's
 * own numbers, is the guide (read_page).
 */
export const HOW_JONZ_WORKS = `- A chore is called a John. The house's John list says what needs doing, how often, on which day, and how much effort it is in points.
- Each week the app deals the Johns out fairly between the people at home, weighted by points and by who has done more or less so far (fair shares). A group's Johns (a John only that group shares) are evened out within the group, apart from the rest of the house's, so a group John never changes anyone's turn at the rest. Time away is left out of the deal. Smart deal balances points; Classic takes turns, and whoever's turn it is may go up to half the weekly budget over.
- People tick a John when it's done; housemates can question a tick. A John not done by its due time is late, and later still missed; in a house with a Stake, late and missed Johns cost money at the end of the month. Someone else can cover an overdue John.
- On-call Johns (the bin when it's full) are done when someone flags them, by whoever is on call that week.
- Swaps: you can ask someone to swap one of your Johns for one of theirs.
- Most moves can be undone for a while (house_history says which; in the app, from the move's post on the Wall or its John). Admins can put mistakes right (resets).
- In a family, admins are called parents and members kids; a kid's tick waits for a parent's OK (with no answer in 3 days it counts as OK), and Johns can earn pocket money.
- The app already handles time away, fairness, swaps and reminders, so never add Johns for those.`;

/**
 * How to change or draft a house's John list, for Ask Jonz and for an app
 * connected over MCP alike: who moving in or out touches, and what a new
 * house's first list looks like.
 */
export const JOHN_LIST_ADVICE = `- If someone is moving out or in, the deal already deals between whoever lives there, so only change Johns that name them or a group they're in, and say so.
- Kinds (Kitchen, Garden…) sort the John list and give each John its lid colour; they change nothing in the deal, and they aren't groups. A John in none of the house's kinds sits in No kind, the list's last section; No kind isn't a kind, so it can't be renamed or deleted and no kind can take its name. Deleting a kind moves its Johns to another kind, or else to No kind.
- Setting up a new house (the list is empty): draft the Johns this house needs, usually 6 to 15, covering the usual (kitchen, bathroom, bins, floors) and anything they mention. Sort each John into a kind as you add it. A new house has no kinds yet, so name a few short ones that fit it (usually 3 to 6, such as Kitchen, Bathroom, Bins, Floors), in the person's language, using the same names across the Johns: each is made with its first John. Leave a John in No kind only when no kind fits. If the first message says enough, draft straight away; otherwise ask one short question at a time, at most two before the first draft, then draft anyway and say what you assumed. Spread Johns across the week; bins go out the night before collection; bigger jobs suit the weekend. Similar jobs get similar points. Use exactly the period they ask for (quarterly is everyMonths 3, not every 4 weeks). Groups only when some people share something the others don't (two bathrooms, one per floor); “me” in a group is the person writing.`;

/** What the pieces need to know about the house to use its own numbers. */
export interface HowFacts {
  rules: HouseRules;
  family: boolean;
  /** houses.away_makeup: 100 in full, 50 by half, 0 not at all. */
  awayMakeup: number;
}

/** The guide anyone can read, on the site at jonz.app/guide. In a house, the guide is the house's own (/house/guide). */
export const OPEN_GUIDE_PATH = "/guide";

/** A page of the open guide, or its list: jonz.app/guide/fair-shares. */
export function openGuidePath(topic?: HowTopic): string {
  return topic ? `${OPEN_GUIDE_PATH}/${guideSlug(topic)}` : OPEN_GUIDE_PATH;
}

/** A guide page's address: its topic in the pages table's manner, fair_shares as fair-shares. */
export function guideSlug(topic: HowTopic): string {
  return topic.replace(/_/g, "-");
}

/** The topic at a guide page's address (fair-shares, or the app's fair_shares), or null. */
export function topicOfSlug(slug: string): HowTopic | null {
  const topic = slug.replace(/-/g, "_");
  return isHowTopic(topic) ? topic : null;
}

/** Whether a guide address names a topic. */
export function isHowTopic(topic: string): topic is HowTopic {
  return (HOW_TOPICS as readonly string[]).includes(topic);
}

/** The guide's sections, first to last, each labelled door.guide.section.<key>. */
export const GUIDE_SECTIONS = ["start", "how", "money", "family"] as const;
export type GuideSection = (typeof GUIDE_SECTIONS)[number];

/** The languages a page can be written in. A reader in any other reads English. */
export const PAGE_LANGUAGES = ["en", "fr"] as const;
export type PageLanguage = (typeof PAGE_LANGUAGES)[number];

/** The language someone reading Jonz in `language` reads the pages in. */
export function pageLanguage(language: Language | string): PageLanguage {
  return (PAGE_LANGUAGES as readonly string[]).includes(language) ? (language as PageLanguage) : "en";
}

/** Which houses list a guide page: every house, or only housemates' (the Stake) or a family's. */
export const SHOWS_FOR = ["everyone", "housemates", "family"] as const;

/**
 * A guide page as it's written: its title and line in the guide's list,
 * its section and place there, which houses list it, and its words in MDX
 * with the house's numbers as blocks (guideWords fills them in).
 */
export const GuidePage = z.object({
  id: z.enum(HOW_TOPICS),
  language: z.enum(PAGE_LANGUAGES),
  title: z.string(),
  meta: z.string(),
  section: z.enum(GUIDE_SECTIONS),
  position: z.int(),
  showsFor: z.enum(SHOWS_FOR),
  body: z.string(),
});
export type GuidePage = z.infer<typeof GuidePage>;

/** GET /api/guide's answer: the guide in one language, for the site's open guide. */
export const GuideResponse = z.object({ pages: z.array(GuidePage) });
export type GuideResponse = z.infer<typeof GuideResponse>;

/** A guide page's row in the pages table, as the API reads it. */
export interface GuideRow {
  slug: string;
  language: string;
  title: string;
  meta: string;
  topic: string;
  position: number;
  shows_for: string;
  body: string;
}

/**
 * The guide in one language, first to last: each page in `language`, or
 * in English where it isn't written in it yet. A row that isn't a guide
 * topic, or is in a language the guide doesn't have, is left out.
 */
export function guideFromRows(rows: readonly GuideRow[], language: PageLanguage): GuidePage[] {
  const pages = new Map<HowTopic, GuidePage>();
  for (const row of rows) {
    const read = GuidePage.safeParse({ ...row, id: topicOfSlug(row.slug), section: row.topic, showsFor: row.shows_for });
    if (!read.success || (read.data.language !== language && read.data.language !== "en")) continue;
    const had = pages.get(read.data.id);
    if (!had || (had.language !== language && read.data.language === language)) pages.set(read.data.id, read.data);
  }
  return [...pages.values()].sort((a, b) => a.position - b.position);
}

/** The guide's sections for this kind of house: a family has no Stake to settle, and only a family reads about families. */
export function guideSections(pages: readonly GuidePage[], family: boolean, words: Words): { label: string; pages: GuidePage[] }[] {
  const listed = pages.filter((p) => p.showsFor === "everyone" || p.showsFor === (family ? "family" : "housemates"));
  return GUIDE_SECTIONS.map((key) => ({ label: words(`door.guide.section.${key}`), pages: listed.filter((p) => p.section === key) })).filter(
    (s) => s.pages.length > 0,
  );
}

/** A guide page's words for one house, in Markdown, its numbers filled in: what the app and the site draw, and Jonz reads. */
export function guideWords(page: GuidePage, facts: HowFacts, words: Words): string {
  return pageForHouse(page.body, facts, words);
}
