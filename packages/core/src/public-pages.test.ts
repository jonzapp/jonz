import { describe, expect, it } from "vitest";

import { pageTitle, TAGLINE } from "./app";
import { signInPath, SIGN_IN } from "./auth-paths";
import { articleListMarkdown, articles } from "./article-list";
import { ARTICLES_PATH, articlePath } from "./articles";
import { CHORE_SPLIT_PATH } from "./chore-split";
import { splitMarkdown } from "./chore-split-page";
import { HOUSE_RULES_PATH, houseRulesMarkdown } from "./house-rules-maker";
import { frontDoorWords } from "./family";
import { DOOR } from "./front-door";
import { guideSections, guideTopic, HOW_TOPICS, openGuidePath } from "./how-it-works";
import { LEGAL } from "./legal";
import { READING_PAGES, readingMarkdown } from "./pages";
import {
  APP_SHELL_FILE,
  appShellHtml,
  isOpenGuideTopic,
  OPEN_GUIDE_FACTS,
  publicFile,
  publicPageHtml,
  publicPages,
  publicUrl,
  robotsTxt,
  sitemapXml,
  TEMPLATE_MARKS,
} from "./public-pages";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const pages = publicPages(words);
const page = (path: string) => pages.find((p) => p.path === path)!;

// The shape of apps/client/public/index.html after `expo export` (the client's web-files test holds the real one to it).
const TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <title>Jonz</title>
    <meta name="description" content="${TAGLINE}" />
    <meta property="og:site_name" content="Jonz" />
    <meta property="og:title" content="Jonz" />
    <meta property="og:description" content="${TAGLINE}" />
  </head>
  <body>
    ${TEMPLATE_MARKS.noScript}
    <div id="root">
      <div class="start"></div>
      ${TEMPLATE_MARKS.words}
    </div>
  <script src="/_expo/static/js/web/entry-abc.js" defer></script>
</body>
</html>`;

describe("the public pages", () => {
  it("are the front door, Help, Privacy, Terms, the two free tools, the open guide, the articles and each of their pages, once each", () => {
    const topics = guideSections(false, words).flatMap((s) => s.topics);
    expect(pages.map((p) => p.path)).toEqual([
      "/",
      "/help",
      "/privacy",
      "/terms",
      CHORE_SPLIT_PATH,
      HOUSE_RULES_PATH,
      "/guide",
      ...topics.map((t) => `/guide/${t}`),
      ARTICLES_PATH,
      ...articles(words).map((a) => articlePath(a.slug)),
    ]);
    expect(new Set(pages.map((p) => p.path)).size).toBe(pages.length);
  });

  it("each have a title as the browser tab shows it, a line for search results, and words under a heading", () => {
    for (const p of pages) {
      expect(p.title.endsWith("Jonz"), p.path).toBe(true);
      expect(p.description.trim(), p.path).not.toBe("");
      expect(p.markdown, p.path).toMatch(/^# \S/);
    }
    expect(page("/help").title).toBe(pageTitle(words("common.title.help")));
    expect(page("/guide/deal").title).toBe(pageTitle(guideTopic("deal", words).title));
  });

  it("put the front door's own words on the front door, and its three ways in", () => {
    const door = page("/");
    const sign = frontDoorWords("housemates", words);
    expect(door.title).toBe(pageTitle());
    expect(door.description).toBe(TAGLINE);
    expect(door.markdown).toContain(`# ${sign.headline}`);
    for (const { body } of sign.points) expect(door.markdown).toContain(`- ${body}`);
    expect(door.markdown).toContain(`[${sign.start}](${signInPath(DOOR.start)})`);
    expect(door.markdown).toContain(`[${words("door.welcome.invite")}](${signInPath(DOOR.invite)})`);
    expect(door.markdown).toContain(`[${words("door.front.signIn")}](${SIGN_IN})`);
  });

  it("read Help, Privacy and Terms as their screens do", () => {
    for (const id of ["help", "privacy", "terms"] as const) {
      const p = page(LEGAL[`${id}Path`]);
      expect(p.markdown).toContain(`# ${READING_PAGES[id].title}`);
      for (const { heading } of READING_PAGES[id].sections) expect(p.markdown).toContain(`## ${heading}`);
    }
  });

  it("put the chore split's example house on its page, as the tool opens", () => {
    const split = page(CHORE_SPLIT_PATH);
    expect(split.title).toBe(pageTitle(words("door.split.title")));
    expect(split.description).toBe(words("door.split.about"));
    expect(split.markdown).toBe(splitMarkdown(words));
  });

  it("put the house rules maker's example house on its page, as the tool opens", () => {
    const rules = page(HOUSE_RULES_PATH);
    expect(rules.title).toBe(pageTitle(words("door.rules.title")));
    expect(rules.description).toBe(words("door.rules.about"));
    expect(rules.markdown).toBe(houseRulesMarkdown(words));
  });

  it("list the open guide's topics by section, each linked to its page with what it covers", () => {
    const list = page("/guide");
    expect(list.description).toBe(words("door.guide.openLead"));
    for (const { label, topics } of guideSections(false, words)) {
      expect(list.markdown).toContain(`## ${label}`);
      for (const t of topics) expect(list.markdown).toContain(`[${guideTopic(t, words).title}](/guide/${t}): ${guideTopic(t, words).meta}`);
    }
  });

  it("list the articles, and read each one as its page does, with its own line for search results", () => {
    const list = page(ARTICLES_PATH);
    expect(list.title).toBe(pageTitle(words("door.articles.title")));
    expect(list.description).toBe(words("door.articles.lead"));
    expect(list.markdown).toBe(articleListMarkdown(words));
    for (const a of articles(words)) {
      const p = page(articlePath(a.slug));
      expect(p.title).toBe(pageTitle(a.title));
      expect(p.description).toBe(a.about);
      expect(p.markdown).toBe(readingMarkdown(a));
    }
  });

  it("tell each guide topic with a new house's numbers, in dollars", () => {
    expect(OPEN_GUIDE_FACTS).toMatchObject({ family: false, awayMakeup: 100, rules: { currency: "USD", stakeMinor: 2000 } });
    expect(page("/guide/stake").markdown).toContain("$20");
    expect(page("/guide/house_pass").markdown).toContain("$39.99");
  });
});

describe("the open guide's addresses", () => {
  it("are /guide and /guide/<topic>", () => {
    expect(openGuidePath()).toBe("/guide");
    expect(openGuidePath("fair_shares")).toBe("/guide/fair_shares");
  });

  it("know which topics it has: a house of housemates', not a family's", () => {
    expect(isOpenGuideTopic("deal", words)).toBe(true);
    expect(isOpenGuideTopic("stake", words)).toBe(true);
    expect(isOpenGuideTopic("family", words)).toBe(false);
    expect(isOpenGuideTopic("", words)).toBe(false);
    expect(isOpenGuideTopic("../help", words)).toBe(false);
    expect(HOW_TOPICS.filter((t) => isOpenGuideTopic(t, words))).toHaveLength(HOW_TOPICS.length - 1);
  });

  it("are written to their own folder's index.html, the front door to index.html", () => {
    expect(publicFile("/")).toBe("index.html");
    expect(publicFile("/help")).toBe("help/index.html");
    expect(publicFile("/guide/deal")).toBe("guide/deal/index.html");
    expect(publicUrl("/")).toBe("https://jonz.app/");
    expect(publicUrl("/guide")).toBe("https://jonz.app/guide");
  });
});

describe("a public page's file", () => {
  const help = publicPageHtml(TEMPLATE, page("/help"), words);

  it("names the page in its head: title, line, address and card", () => {
    expect(help).toContain(`<title>Help · Jonz</title>`);
    expect(help).toContain(`<meta name="description" content="${page("/help").description}" />`);
    expect(help).toContain('<link rel="canonical" href="https://jonz.app/help" />');
    expect(help).toContain('<meta property="og:url" content="https://jonz.app/help" />');
    expect(help).toContain('<meta property="og:title" content="Help · Jonz" />');
    expect(help).not.toContain(TAGLINE);
  });

  it("has the page's words in it, inside the app's root where the app will draw, and the way on to the others", () => {
    const root = help.slice(help.indexOf('<div id="root">'), help.indexOf("<script"));
    expect(root).toContain('<main class="words">');
    expect(root).toContain("<h1>Help</h1>");
    for (const { heading } of READING_PAGES.help.sections) expect(root).toContain(`<h2>${heading}</h2>`);
    expect(root).toContain('<a href="mailto:support@jonz.app">');
    for (const href of ["/", "/guide", CHORE_SPLIT_PATH, HOUSE_RULES_PATH, ARTICLES_PATH, "/help", "/privacy", "/terms"]) expect(root).toContain(`<a href="${href}">`);
    expect(help).not.toContain(TEMPLATE_MARKS.words);
  });

  it("keeps the app's scripts, and drops the line that says it needs them", () => {
    expect(help).toContain('<script src="/_expo/static/js/web/entry-abc.js" defer></script>');
    expect(help).not.toContain(TEMPLATE_MARKS.noScript);
  });

  it("makes words safe in HTML", () => {
    const tricky = { path: "/x", title: 'A "quote" & <tag>', description: "<b>", markdown: "# Hi <script>alert(1)</script>" };
    const html = publicPageHtml(TEMPLATE, tricky, words);
    expect(html).toContain("<title>A &quot;quote&quot; &amp; &lt;tag&gt;</title>");
    expect(html).toContain('<meta name="description" content="&lt;b&gt;" />');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)");
  });

  it("refuses a template without its marks, rather than write a page with no words", () => {
    expect(() => publicPageHtml(TEMPLATE.replace(TEMPLATE_MARKS.words, ""), page("/help"), words)).toThrow(/jonz:words/);
    expect(() => publicPageHtml(TEMPLATE.replace('<meta property="og:title" content="Jonz" />', ""), page("/help"), words)).toThrow(/og:title/);
  });
});

describe("the app's own file", () => {
  const shell = appShellHtml(TEMPLATE);

  it("is the template with no words, kept out of search results, still saying it needs JavaScript", () => {
    expect(APP_SHELL_FILE).toBe("app.html");
    expect(shell).toContain('<meta name="robots" content="noindex" />');
    expect(shell).toContain(TEMPLATE_MARKS.noScript);
    expect(shell).not.toContain(TEMPLATE_MARKS.words);
    expect(shell).not.toContain("canonical");
    expect(shell).toContain("<title>Jonz</title>");
  });
});

describe("sitemap.xml and robots.txt", () => {
  it("list every public page by its full address", () => {
    const xml = sitemapXml(pages);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')).toBe(true);
    for (const p of pages) expect(xml).toContain(`<url><loc>${publicUrl(p.path)}</loc>`);
    expect(xml.match(/<url>/g)).toHaveLength(pages.length);
  });

  it("say when an article was last written or checked, and nothing for a page that doesn't know", () => {
    const xml = sitemapXml(pages);
    for (const a of articles(words)) expect(xml).toContain(`<url><loc>${publicUrl(articlePath(a.slug))}</loc><lastmod>${a.on}</lastmod></url>`);
    expect(xml).toContain(`<url><loc>${publicUrl("/help")}</loc></url>`);
    expect(xml.match(/<lastmod>/g)).toHaveLength(articles(words).length);
  });

  it("let every crawler read everything, and say where the sitemap is", () => {
    expect(robotsTxt()).toBe("User-agent: *\nAllow: /\n\nSitemap: https://jonz.app/sitemap.xml\n");
  });
});
