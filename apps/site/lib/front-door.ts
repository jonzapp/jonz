import {
  APP_NAME,
  ARTICLES_PATH,
  articlePath,
  CHORE_SPLIT_PATH,
  codeDoorWords,
  DOOR,
  frontDoorWords,
  HOUSE_KINDS,
  HOUSE_RULES_PATH,
  LEGAL,
  OPEN_GUIDE_PATH,
  PRICING_PATH,
  SIGN_IN,
  SITE_REPORT_PATH,
  signInPath,
  siteDoorArticles,
  wordsFor,
  type ArticleSummary,
  type DoorPictureSlot,
  type HouseKind,
  type SiteLanguage,
  type SiteResponse,
  type SiteSettings,
} from "@app/core";

// What the front door says, gathered from core's words and paths and the
// site's settings (core site-settings.ts: words, pictures and articles the
// owner changes on the admin pages), so the page itself only lays it out.
// Each side (housemates, family) is ready for the switch to pick between.

/** A link with its words. */
export interface Way {
  label: string;
  href: string;
}

/** One side of the switch: its headline, its lead, Start, and the phone beside it. */
export interface DoorSide {
  headline: string;
  lead: string;
  start: Way;
  phone: string;
}

/** An article as a card: its title, its line (empty when the title says it already), sign, address, and the slug its sign's picture goes by. */
export interface ArticleCard {
  title: string;
  meta: string;
  sign: string;
  href: string;
  slug: string;
}

/** The phone pictures (public/site-assets/phones), as the README's: Glyn's pick, 11 Nov 2026. */
const PHONES: Record<DoorPictureSlot, string> = {
  hero: "/site-assets/phones/today.webp",
  ask: "/site-assets/phones/ask.webp",
  fair: "/site-assets/phones/today.webp",
  family: "/site-assets/phones/family.webp",
};

/** A phone picture: the one the settings chose from Pictures, or the code's. */
function doorPhone(site: SiteResponse, slot: DoorPictureSlot): string {
  const chosen = site.settings.doorPictures?.[slot];
  return (chosen && site.pictures[chosen]?.src) || PHONES[slot];
}

/** Start, for one side. */
function startWay(lang: SiteLanguage, kind: HouseKind): Way {
  return { label: frontDoorWords(kind, wordsFor(lang, kind)).start, href: signInPath(kind === "family" ? DOOR.startFamily : DOOR.start) };
}

function doorSide(lang: SiteLanguage, kind: HouseKind, site: SiteResponse): DoorSide {
  const coded = codeDoorWords(lang, kind);
  const own = site.settings.door?.[lang];
  const family = kind === "family";
  return {
    headline: (family ? own?.familyHeadline : own?.headline) ?? coded.headline,
    lead: (family ? own?.familyLead : own?.lead) ?? coded.lead,
    start: startWay(lang, kind),
    phone: doorPhone(site, family ? "family" : "hero"),
  };
}

/** An article as its card shows it: its sign is its short name, and a line its title already says isn't said twice. */
export function articleCard(article: ArticleSummary): ArticleCard {
  const meta = article.title.includes(article.meta) ? "" : article.meta;
  return { title: article.title, meta, sign: article.name, href: articlePath(article.slug), slug: article.slug };
}

/** The chosen articles (front door, good places to start) that are published, in their order. */
export function chosenArticles<T extends ArticleSummary>(all: readonly T[], slugs: readonly string[]): T[] {
  return slugs.flatMap((slug) => all.filter((a) => a.slug === slug));
}

/** The three articles the front door shows (the settings' choice), in English as every article is. */
export function doorArticles(all: readonly ArticleSummary[], settings: SiteSettings): ArticleCard[] {
  return chosenArticles(all, siteDoorArticles(settings)).map(articleCard);
}

/** "All 13 articles", or just "All articles" while the count isn't known. */
function allArticles(lang: SiteLanguage, count: number): Way {
  const words = wordsFor(lang, "housemates");
  return { label: count ? words("site.articles.all", { count }) : words("site.articles.listAll"), href: ARTICLES_PATH };
}

/** Start, for each side of the switch. */
export function startWays(lang: SiteLanguage): Record<HouseKind, Way> {
  return { housemates: startWay(lang, "housemates"), family: startWay(lang, "family") };
}

/** Everything the front door says, in this language, with the published articles and the site's settings. */
export function frontDoor(lang: SiteLanguage, all: readonly ArticleSummary[], site: SiteResponse) {
  const words = wordsFor(lang, "housemates");
  return {
    sides: { housemates: doorSide(lang, "housemates", site), family: doorSide(lang, "family", site) },
    switchLabel: words("house.family.switchLabel"),
    kinds: HOUSE_KINDS.map((kind) => ({ kind, label: words(`house.family.forKind.${kind}`) })),
    invite: { label: words("door.welcome.invite"), href: signInPath(DOOR.invite) },
    free: site.settings.door?.[lang]?.closing ?? codeDoorWords(lang, "housemates").closing,
    how: {
      title: words("site.how.title"),
      lead: frontDoorWords("housemates", words).points[2].body,
      cards: [
        { phone: doorPhone(site, "ask"), title: words("site.how.ask.title"), body: words("site.how.ask.body") },
        { phone: doorPhone(site, "fair"), title: words("site.how.fair.title"), body: words("site.how.fair.body") },
        { phone: doorPhone(site, "family"), title: words("site.how.family.title"), body: words("site.how.family.body") },
      ],
    },
    tools: {
      title: words("site.tools.title"),
      lead: words("site.tools.lead"),
      cards: [
        { icon: "split", title: words("door.split.title"), body: words("site.tools.split.body"), go: { label: words("site.tools.split.go"), href: CHORE_SPLIT_PATH } },
        { icon: "rules", title: words("door.rules.title"), body: words("site.tools.rules.body"), go: { label: words("site.tools.rules.go"), href: HOUSE_RULES_PATH } },
      ] as const,
    },
    articles: { title: words("door.articles.title"), all: allArticles(lang, all.length), cards: doorArticles(all, site.settings) },
  };
}

/** The bar along the top: the places to go, and the ways in. */
export function siteNav(lang: SiteLanguage) {
  const words = wordsFor(lang, "housemates");
  return {
    home: words("site.nav.home"),
    menu: words("site.nav.menu"),
    places: [
      { label: words("site.nav.how"), href: OPEN_GUIDE_PATH },
      { label: words("site.nav.pricing"), href: PRICING_PATH },
      { label: words("site.nav.tools"), href: "/#tools" },
      { label: words("site.nav.articles"), href: ARTICLES_PATH },
    ],
    signIn: { label: words("door.front.signIn"), href: SIGN_IN },
  };
}

/** The foot: what Jonz is in a line, and every page worth finding, in columns. */
export function siteFoot(lang: SiteLanguage, all: readonly ArticleSummary[], settings: SiteSettings) {
  const words = wordsFor(lang, "housemates");
  const chosen = doorArticles(all, settings);
  return {
    name: APP_NAME,
    line: words("site.foot.line"),
    columns: [
      {
        title: APP_NAME,
        links: [
          { label: words("door.welcome.start"), href: signInPath(DOOR.start) },
          { label: words("door.front.signIn"), href: SIGN_IN },
          { label: words("site.how.title"), href: OPEN_GUIDE_PATH },
          { label: words("site.pricing.title"), href: PRICING_PATH },
          { label: words("common.title.help"), href: LEGAL.helpPath },
          { label: words("common.report.report"), href: SITE_REPORT_PATH },
        ],
      },
      {
        title: words("site.tools.title"),
        links: [
          { label: words("door.split.title"), href: CHORE_SPLIT_PATH },
          { label: words("door.rules.title"), href: HOUSE_RULES_PATH },
        ],
      },
      { title: words("door.articles.title"), links: [...chosen.map((a) => ({ label: a.sign, href: a.href })), allArticles(lang, all.length)] },
    ],
    small: [
      { label: words("door.signIn.privacy"), href: LEGAL.privacyPath },
      { label: words("door.signIn.termsLink"), href: LEGAL.termsPath },
    ],
  };
}
