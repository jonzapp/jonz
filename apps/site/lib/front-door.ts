import {
  APP_NAME,
  ARTICLES_PATH,
  articlePath,
  CHORE_SPLIT_PATH,
  DOOR,
  FRONT_DOOR_ARTICLES,
  frontDoorWords,
  HOUSE_KINDS,
  HOUSE_RULES_PATH,
  LEGAL,
  OPEN_GUIDE_PATH,
  SIGN_IN,
  signInPath,
  wordsFor,
  type ArticleSummary,
  type HouseKind,
  type SiteLanguage,
} from "@app/core";

// What the front door says, gathered from core's words and paths, so the
// page itself only lays it out. Each side (housemates, family) is ready for
// the switch to pick between.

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

/** An article as a card: its title, its line (empty when the title says it already), sign and address. */
export interface ArticleCard {
  title: string;
  meta: string;
  sign: string;
  href: string;
}

/** The phone pictures (public/site-assets/phones), as the README's: Glyn's pick, 11 Nov 2026. */
const PHONES = {
  today: "/site-assets/phones/today.webp",
  ask: "/site-assets/phones/ask.webp",
  family: "/site-assets/phones/family.webp",
} as const;

function doorSide(lang: SiteLanguage, kind: HouseKind): DoorSide {
  const words = wordsFor(lang, kind);
  const sign = frontDoorWords(kind, words);
  return {
    headline: words("site.hero.headline"),
    lead: `${sign.points[0].body} ${sign.points[1].body}`,
    start: { label: sign.start, href: signInPath(kind === "family" ? DOOR.startFamily : DOOR.start) },
    phone: kind === "family" ? PHONES.family : PHONES.today,
  };
}

/** An article as its card shows it: its sign is its short name, and a line its title already says isn't said twice. */
export function articleCard(article: ArticleSummary): ArticleCard {
  const meta = article.title.includes(article.meta) ? "" : article.meta;
  return { title: article.title, meta, sign: article.name, href: articlePath(article.slug) };
}

/** The chosen articles (front door, good places to start) that are published, in their order. */
export function chosenArticles<T extends ArticleSummary>(all: readonly T[], slugs: readonly string[]): T[] {
  return slugs.flatMap((slug) => all.filter((a) => a.slug === slug));
}

/** The three articles the front door shows, in English as every article is. */
export function doorArticles(all: readonly ArticleSummary[]): ArticleCard[] {
  return chosenArticles(all, FRONT_DOOR_ARTICLES).map(articleCard);
}

/** "All 13 articles", or just "All articles" while the count isn't known. */
function allArticles(lang: SiteLanguage, count: number): Way {
  const words = wordsFor(lang, "housemates");
  return { label: count ? words("site.articles.all", { count }) : words("site.articles.listAll"), href: ARTICLES_PATH };
}

/** Start, for each side of the switch. */
export function startWays(lang: SiteLanguage): Record<HouseKind, Way> {
  return { housemates: doorSide(lang, "housemates").start, family: doorSide(lang, "family").start };
}

/** Everything the front door says, in this language, with the published articles. */
export function frontDoor(lang: SiteLanguage, all: readonly ArticleSummary[]) {
  const words = wordsFor(lang, "housemates");
  return {
    sides: { housemates: doorSide(lang, "housemates"), family: doorSide(lang, "family") },
    switchLabel: words("house.family.switchLabel"),
    kinds: HOUSE_KINDS.map((kind) => ({ kind, label: words(`house.family.forKind.${kind}`) })),
    invite: { label: words("door.welcome.invite"), href: signInPath(DOOR.invite) },
    free: words("site.free"),
    how: {
      title: words("site.how.title"),
      lead: frontDoorWords("housemates", words).points[2].body,
      cards: [
        { phone: PHONES.ask, title: words("site.how.ask.title"), body: words("site.how.ask.body") },
        { phone: PHONES.today, title: words("site.how.fair.title"), body: words("site.how.fair.body") },
        { phone: PHONES.family, title: words("site.how.family.title"), body: words("site.how.family.body") },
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
    articles: { title: words("door.articles.title"), all: allArticles(lang, all.length), cards: doorArticles(all) },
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
      { label: words("site.nav.tools"), href: "/#tools" },
      { label: words("site.nav.articles"), href: ARTICLES_PATH },
    ],
    signIn: { label: words("door.front.signIn"), href: SIGN_IN },
  };
}

/** The foot: what Jonz is in a line, and every page worth finding, in columns. */
export function siteFoot(lang: SiteLanguage, all: readonly ArticleSummary[]) {
  const words = wordsFor(lang, "housemates");
  const chosen = doorArticles(all);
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
          { label: words("common.title.help"), href: LEGAL.helpPath },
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
