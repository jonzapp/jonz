import { Marked } from "marked";

import { pageTitle, TAGLINE } from "./app";
import { articleListMarkdown, articles } from "./article-list";
import { ARTICLES_PATH, articlePath, type Article } from "./articles";
import { signInPath, SIGN_IN } from "./auth-paths";
import { CHORE_SPLIT_PATH } from "./chore-split";
import { splitMarkdown } from "./chore-split-page";
import { DOOR } from "./front-door";
import { frontDoorWords } from "./family";
import { HOUSE_RULES_PATH, houseRulesMarkdown } from "./house-rules-maker";
import { guideMarkdown, guideSections, guideTopic, howItWorks, OPEN_GUIDE_PATH, openGuidePath, type HowFacts, type HowTopic } from "./how-it-works";
import { LEGAL } from "./legal";
import { listPages, newHouseFacts, READING_PAGES, readingMarkdown } from "./pages";
import { escapeHtml } from "./share";
import type { Words } from "./words-for";

/**
 * The pages anyone can open on jonz.app without signing in, with their words
 * written into the page itself. The web app draws itself with JavaScript, and
 * AI assistants' crawlers (ChatGPT's, Claude's, Perplexity's) don't run it,
 * so without these they read only the app's name. The web build
 * (apps/client/scripts/prerender.ts) writes each one as its own file, which
 * also lists it in sitemap.xml; the app takes over as soon as it starts, so
 * people with JavaScript see the app as ever.
 *
 * A new public page is one entry in publicPages, beside its screen in the
 * app. Its words come from where the screen's do, so the two never disagree.
 */
export interface PublicPage {
  /** Its address on jonz.app: "/", "/help". */
  path: string;
  /** The browser tab's title, as the screen's PageTitle sets it ("Help · Jonz"). */
  title: string;
  /** One line on what it says, for search results and a pasted link's card. */
  description: string;
  /** Its words, in Markdown. */
  markdown: string;
  /** The day its words last changed (2026-12-12), where a page says so (an article): the sitemap's lastmod. */
  lastmod?: string;
}

/**
 * The numbers the open guide uses: a new house's, as Start your house sets
 * it up (a $20 Stake, its usual hours), in dollars, as the House Pass is
 * priced. A house's own guide uses its own.
 */
export const OPEN_GUIDE_FACTS: HowFacts = newHouseFacts("housemates", "America/New_York", "USD");

/** The open guide's sections: a house of housemates', as the front door starts one. */
export function openGuideSections(words: Words): { label: string; topics: HowTopic[] }[] {
  return guideSections(OPEN_GUIDE_FACTS.family, words);
}

/** Whether the open guide has this topic. */
export function isOpenGuideTopic(topic: string, words: Words): topic is HowTopic {
  return openGuideSections(words).some((s) => (s.topics as string[]).includes(topic));
}

/** The front door: the headline, its three sentences and the ways in. */
function frontDoor(words: Words): PublicPage {
  const sign = frontDoorWords("housemates", words);
  const ways = [
    [sign.start, signInPath(DOOR.start)],
    [words("door.welcome.invite"), signInPath(DOOR.invite)],
    [words("door.front.signIn"), SIGN_IN],
  ];
  return {
    path: "/",
    title: pageTitle(),
    description: TAGLINE,
    markdown: [`# ${sign.headline}`, sign.points.map((p) => `- ${p.body}`).join("\n"), ...ways.map(([label, href]) => `[${label}](${href})`)].join("\n\n"),
  };
}

/** The open guide's list: its lead, then each section's topics with what each covers. */
function guideList(words: Words): PublicPage {
  const sections = openGuideSections(words).map(
    ({ label, topics }) =>
      `## ${label}\n\n${topics
        .map((topic) => {
          const { title, meta } = guideTopic(topic, words);
          return `- [${title}](${openGuidePath(topic)}): ${meta}`;
        })
        .join("\n")}`,
  );
  const title = words("door.guide.title");
  return {
    path: OPEN_GUIDE_PATH,
    title: pageTitle(title),
    description: words("door.guide.openLead"),
    markdown: [`# ${title}`, words("door.guide.openLead"), ...sections].join("\n\n"),
  };
}

/** One topic of the open guide, told with a new house's numbers. */
function guidePage(topic: HowTopic, words: Words): PublicPage {
  const { title, meta } = guideTopic(topic, words);
  return {
    path: openGuidePath(topic),
    title: pageTitle(title),
    description: meta,
    markdown: `# ${title}\n\n${guideMarkdown(howItWorks(topic, OPEN_GUIDE_FACTS, words))}`,
  };
}

/** Help, the Privacy Policy and the Terms, as their screens read. */
function readingPages(words: Words): PublicPage[] {
  const about = new Map(listPages(words).map((p) => [p.id, p.about]));
  const tabs = { help: "common.title.help", privacy: "common.title.privacy", terms: "common.title.terms" } as const;
  return (["help", "privacy", "terms"] as const).map((id) => ({
    path: LEGAL[`${id}Path`],
    title: pageTitle(words(tabs[id])),
    description: about.get(id) ?? "",
    markdown: readingMarkdown(READING_PAGES[id]),
  }));
}

/** The free chore split, as the screen opens: its example house split. */
function choreSplit(words: Words): PublicPage {
  return {
    path: CHORE_SPLIT_PATH,
    title: pageTitle(words("door.split.title")),
    description: words("door.split.about"),
    markdown: splitMarkdown(words),
  };
}

/** The free house rules maker, as the screen opens: its example house's rules. */
function houseRules(words: Words): PublicPage {
  return {
    path: HOUSE_RULES_PATH,
    title: pageTitle(words("door.rules.title")),
    description: words("door.rules.about"),
    markdown: houseRulesMarkdown(words),
  };
}

/** The list of articles, by group, each with its line. */
function articleList(words: Words): PublicPage {
  return {
    path: ARTICLES_PATH,
    title: pageTitle(words("door.articles.title")),
    description: words("door.articles.lead"),
    markdown: articleListMarkdown(words),
  };
}

/** One article, as its page reads: its title, its date, its lead and its sections. */
function articlePage(article: Article): PublicPage {
  return { path: articlePath(article.slug), title: pageTitle(article.title), description: article.about, markdown: readingMarkdown(article), lastmod: article.on };
}

/** Every public page, the front door first. */
export function publicPages(words: Words): PublicPage[] {
  const topics = openGuideSections(words).flatMap((s) => s.topics);
  return [
    frontDoor(words),
    ...readingPages(words),
    choreSplit(words),
    houseRules(words),
    guideList(words),
    ...topics.map((topic) => guidePage(topic, words)),
    articleList(words),
    ...articles(words).map(articlePage),
  ];
}

/** A page's address in full: https://jonz.app/help, https://jonz.app/. */
export function publicUrl(path: string): string {
  return `${LEGAL.site}${path}`;
}

/** The file the web build writes a page to: the front door is index.html, every other page its folder's. */
export function publicFile(path: string): string {
  return path === "/" ? "index.html" : `${path.slice(1)}/index.html`;
}

/**
 * The file every other address opens: the app with nothing written into
 * it, which draws the page (or its own not-found) once it starts. Search
 * engines leave these out: they're sign-in, a house's own pages, and links
 * made for one person.
 */
export const APP_SHELL_FILE = "app.html";

/** What the page template marks, for the web build to fill (apps/client/public/index.html). */
export const TEMPLATE_MARKS = {
  /** Where a page's words go: inside the app's root, after the J sign, so the app replaces them. */
  words: "<!-- jonz:words -->",
  /** The line people without JavaScript see on the app's own pages. */
  noScript: "<noscript>Jonz needs JavaScript.</noscript>",
} as const;

// Words only: any HTML typed into a page's Markdown shows as the characters typed.
const markdown = new Marked({ gfm: true, renderer: { html: ({ text }) => escapeHtml(text) } });

/** Each page's way on to the others, at its foot: the front door, the guide, the two free tools, the articles, Help and the two policies. */
function footLinks(words: Words): string {
  const links: [string, string][] = [
    [pageTitle(), "/"],
    [words("door.guide.helpLabel"), OPEN_GUIDE_PATH],
    [words("door.split.title"), CHORE_SPLIT_PATH],
    [words("door.rules.title"), HOUSE_RULES_PATH],
    [words("door.articles.title"), ARTICLES_PATH],
    [words("common.title.help"), LEGAL.helpPath],
    [words("door.signIn.privacy"), LEGAL.privacyPath],
    [words("door.signIn.termsLink"), LEGAL.termsPath],
  ];
  return links.map(([label, href]) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join("\n");
}

/** Replaces exactly one copy of `mark` in the template, or says the template has changed. */
function fill(html: string, mark: string, by: string): string {
  const at = html.indexOf(mark);
  if (at < 0 || html.indexOf(mark, at + mark.length) >= 0) throw new Error(`The page template should have "${mark}" exactly once`);
  return html.slice(0, at) + by + html.slice(at + mark.length);
}

/** A tag in the template with its content swapped: `<meta name="description" content="…" />`. */
function retag(html: string, meta: string, value: string): string {
  const pattern = new RegExp(`<meta ${meta} content="[^"]*" />`);
  if (!pattern.test(html)) throw new Error(`The page template should have <meta ${meta}>`);
  return html.replace(pattern, `<meta ${meta} content="${escapeHtml(value)}" />`);
}

/**
 * A public page's file: the built app's index.html with the page's title,
 * line and address in its head, and its words written in where the app will
 * draw. With JavaScript, the template's style keeps the words hidden and the
 * J sign showing until the app replaces both, so nobody sees them flash.
 */
export function publicPageHtml(template: string, page: PublicPage, words: Words): string {
  const url = publicUrl(page.path);
  let html = template.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(page.title)}</title>`);
  html = retag(html, 'name="description"', page.description);
  html = retag(html, 'property="og:title"', page.title);
  html = retag(html, 'property="og:description"', page.description);
  html = fill(
    html,
    '<meta property="og:site_name"',
    `<link rel="canonical" href="${escapeHtml(url)}" />\n    <meta property="og:url" content="${escapeHtml(url)}" />\n    <meta property="og:site_name"`,
  );
  html = fill(html, TEMPLATE_MARKS.noScript, "");
  const body = markdown.parse(page.markdown, { async: false });
  return fill(html, TEMPLATE_MARKS.words, `<main class="words">\n${body}</main>\n      <nav class="words">\n${footLinks(words)}\n</nav>`);
}

/** The app's own file: the template as it is, kept out of search results. */
export function appShellHtml(template: string): string {
  const html = fill(template, TEMPLATE_MARKS.words, "");
  return fill(html, '<meta name="description"', '<meta name="robots" content="noindex" />\n    <meta name="description"');
}

/** sitemap.xml: every public page, for search engines to find. */
export function sitemapXml(pages: readonly PublicPage[]): string {
  // A lastmod only where the page knows when its words changed: Google uses it only when it's always right.
  const urls = pages.map((p) => `  <url><loc>${escapeHtml(publicUrl(p.path))}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ""}</url>`);
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, "</urlset>", ""].join("\n");
}

/**
 * robots.txt: every crawler may read every page, AI assistants' included,
 * and here's the list. Nothing is shut off: a link-preview bot reads a join
 * link's picture under /api/og, and the app's own pages say noindex
 * themselves (APP_SHELL_FILE).
 */
export function robotsTxt(): string {
  return ["User-agent: *", "Allow: /", "", `Sitemap: ${LEGAL.site}/sitemap.xml`, ""].join("\n");
}
