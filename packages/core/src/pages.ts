import { DEFAULT_RULES, type HouseKind } from "./domain";
import { guideWords, HOW_TOPICS, type GuidePage, type HowFacts, type HowTopic } from "./how-it-works";
import { LEGAL, PRIVACY_POLICY, TERMS, type LegalPage } from "./legal";
import { HELP_PAGE } from "./reports";
import type { Words } from "./words-for";

/**
 * Every page of Jonz that someone, or an assistant acting for them, can
 * read: each guide topic, Help, Privacy and Terms. One list, so the app,
 * Ask Jonz and a connected app (Claude, ChatGPT) read the same words, and a
 * new page is one entry here: list_pages and read_page offer it with no
 * other change.
 */
export const READING_PAGES = { help: HELP_PAGE, privacy: PRIVACY_POLICY, terms: TERMS } as const satisfies Record<string, LegalPage>;
type ReadingPageId = keyof typeof READING_PAGES;

export const PAGE_IDS = [...HOW_TOPICS, "help", "privacy", "terms"] as const satisfies readonly (HowTopic | ReadingPageId)[];
export type PageId = (typeof PAGE_IDS)[number];

/** What a page is, without its words: enough to choose which one to read. */
export interface PageSummary {
  id: PageId;
  title: string;
  about: string;
  /** Where people read it themselves. */
  url: string;
}

/** What a page is written from: the reader's words, the house whose numbers the guide uses, and the guide as written (the pages table). */
export interface PageFacts {
  words: Words;
  house: HowFacts;
  guide: readonly GuidePage[];
}

/** A reading page's one line, in the guide's own manner (a guide page's line). */
export const READING_ABOUT: Record<ReadingPageId, string> = {
  help: "Reaching Jonz, connecting an AI assistant, your account and your data",
  privacy: "What Jonz keeps, who sees it, who helps run Jonz, and deleting it",
  terms: "The rules for using Jonz and the House Pass",
};

const READING_PATH: Record<ReadingPageId, string> = { help: LEGAL.helpPath, privacy: LEGAL.privacyPath, terms: LEGAL.termsPath };

const isReadingPage = (id: PageId): id is ReadingPageId => id in READING_PAGES;

/** An app path or a web address, as someone outside the app can open it. */
const outside = (href: string) => (href.startsWith("/") ? `${LEGAL.site}${href}` : href);

/** A reading page as one Markdown document: its title, its date, its lead, then each section and its links. */
export function readingMarkdown(page: LegalPage): string {
  const sections = page.sections.map(({ heading, body, links }) => {
    const more = links?.length ? `\n\n${links.map((l) => `- [${l.label}](${outside(l.href)})`).join("\n")}` : "";
    return `## ${heading}\n\n${body}${more}`;
  });
  return [`# ${page.title}`, `_${page.updated}_`, page.lead, ...sections].join("\n\n");
}

/** Every page, by what it's called and what it covers: the guide's as written in the reader's language. */
export function listPages(guide: readonly GuidePage[]): PageSummary[] {
  return PAGE_IDS.flatMap((id): PageSummary[] => {
    if (isReadingPage(id)) return [{ id, title: READING_PAGES[id].title, about: READING_ABOUT[id], url: `${LEGAL.site}${READING_PATH[id]}` }];
    const page = guide.find((p) => p.id === id);
    return page ? [{ id, title: page.title, about: page.meta, url: `${LEGAL.site}/house/guide/${id}` }] : [];
  });
}

/** One page as Markdown: a guide topic with the house's own numbers, or a reading page as it stands. Null for a guide page that isn't written. */
export function pageMarkdown(id: PageId, { words, house, guide }: PageFacts): string | null {
  if (isReadingPage(id)) return readingMarkdown(READING_PAGES[id]);
  const page = guide.find((p) => p.id === id);
  return page ? `# ${page.title}\n\n${guideWords(page, house, words)}` : null;
}

/** The numbers a guide page uses when there's no house to take them from: a new house's. */
export function newHouseFacts(kind: HouseKind, timezone: string, currency: HowFacts["rules"]["currency"]): HowFacts {
  return { rules: { ...DEFAULT_RULES, timezone, currency }, family: kind === "family", awayMakeup: 100 };
}
