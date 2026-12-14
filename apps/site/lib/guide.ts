import { guideSections, guideWords, OPEN_GUIDE_FACTS, openGuidePath, topicOfSlug, wordsFor, type GuidePage, type SiteLanguage } from "@app/core";

// The open guide (jonz.app/guide): the guide's pages as a new house of
// housemates reads them, with its numbers (core's OPEN_GUIDE_FACTS), in the
// visitor's language. Someone in a house reads their house's own, in the
// app (proxy.ts sends them there).

/** A page of the open guide as a list shows it: where it is, its title and its line. */
export interface GuideLink {
  href: string;
  title: string;
  meta: string;
}

/** The open guide's sections, each with its pages: a house of housemates', so no family page. */
export function openGuideSections(pages: readonly GuidePage[], lang: SiteLanguage): { label: string; links: GuideLink[] }[] {
  return guideSections(pages, OPEN_GUIDE_FACTS.family, wordsFor(lang, "housemates")).map(({ label, pages: listed }) => ({
    label,
    links: listed.map((p) => ({ href: openGuidePath(p.id), title: p.title, meta: p.meta })),
  }));
}

/** The page at an address of the open guide, or null for one it doesn't list (a family's page, or no page at all). */
export function openGuidePage(pages: readonly GuidePage[], slug: string, lang: SiteLanguage): GuidePage | null {
  const topic = topicOfSlug(slug);
  const listed = openGuideSections(pages, lang).flatMap((s) => s.links.map((l) => l.href));
  const page = pages.find((p) => p.id === topic);
  return page && listed.includes(openGuidePath(page.id)) ? page : null;
}

/** A page's words with a new house's numbers, in Markdown. */
export function openGuideWords(page: GuidePage, lang: SiteLanguage): string {
  return guideWords(page, OPEN_GUIDE_FACTS, wordsFor(lang, "housemates"));
}

/** The page after this one in the open guide, to read next; null after the last. */
export function nextGuideLink(pages: readonly GuidePage[], page: GuidePage, lang: SiteLanguage): GuideLink | null {
  const links = openGuideSections(pages, lang).flatMap((s) => s.links);
  const at = links.findIndex((l) => l.href === openGuidePath(page.id));
  return links[at + 1] ?? null;
}
