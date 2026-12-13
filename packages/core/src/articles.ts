/**
 * Articles at jonz.app/articles: plain answers to what people who share a
 * house ask search engines and AI assistants ("how do we split chores
 * fairly?", "a chore chart for four"), so Jonz is the page that answers them
 * (marketing plan B's guides and comparisons; the search and AI answers
 * strategy). English only, as the policies are.
 *
 * They live in the database (`articles`, docs/specs/articles.md), in MDX:
 * Markdown, plus the site's blocks: <Fact name="stake" />, a number read
 * from the code (articleFacts), so an article never quotes an old price, and
 * <ChoreChart size="4" show="week" week="1" />, a chart worked out by the
 * deal (chore-charts.ts), and <Diagram name="turns-vs-points" size="4" />, a
 * diagram worked out the same way (article-diagrams.ts). The API serves the published ones
 * (GET /api/articles), and the site (apps/site) shows them.
 */
import { z } from "zod";

import { isArticleDiagram } from "./article-diagrams";
import { DEFAULT_RULES } from "./domain";
import { formatMoney } from "./money";
import { PASS_PRICES } from "./pass";
import type { Words } from "./words-for";

/** Where an article is: a draft, published for everyone, or put away. */
export const ARTICLE_STATES = ["draft", "published", "archived"] as const;
export type ArticleState = (typeof ARTICLE_STATES)[number];

/** The topics the list groups them by: how-tos, chore charts, and comparisons with other apps. */
export const ARTICLE_TOPICS = ["sharing", "charts", "compare"] as const;
export type ArticleTopic = (typeof ARTICLE_TOPICS)[number];

const TOPIC_LABEL = {
  sharing: "door.articles.group.sharing",
  charts: "door.articles.group.charts",
  compare: "door.articles.group.compare",
} as const satisfies Record<ArticleTopic, string>;

/** A topic's name in the list ("Chore charts"); one it doesn't know reads as its own words. */
export function topicLabel(topic: string, words: Words): string {
  return topic in TOPIC_LABEL ? words(TOPIC_LABEL[topic as ArticleTopic]) : topic.replaceAll("-", " ");
}

/** The list of articles, at jonz.app/articles. */
export const ARTICLES_PATH = "/articles";

/** One article's address: jonz.app/articles/split-chores-fairly-with-housemates. */
export function articlePath(slug: string): string {
  return `${ARTICLES_PATH}/${slug}`;
}

/** The addresses the code names an article by (the front door's three, and the list's good places to start). */
export const ARTICLE_SLUGS = {
  splitFairly: "split-chores-fairly-with-housemates",
  checklist: "shared-house-cleaning-checklist",
  chartFor4: "chore-chart-for-4-housemates",
  compare: "jonz-vs-flatastic-sweepy-tody",
} as const;

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * An article as a list shows it: its address, title, the words on its sign
 * (`name`), one line under it (`meta`), the line search results and link
 * cards show (`about`), its topic, when it was written, and when it last
 * changed if it says so.
 */
export const ArticleSummary = z.object({
  slug: z.string(),
  title: z.string(),
  name: z.string(),
  meta: z.string(),
  about: z.string(),
  topic: z.string(),
  writtenOn: Day,
  updatedOn: Day.nullable(),
});
export type ArticleSummary = z.infer<typeof ArticleSummary>;

/** A search's match: the article, and a few words of it around what was looked for. */
export const ArticleMatch = ArticleSummary.extend({ snippet: z.string().nullable() });
export type ArticleMatch = z.infer<typeof ArticleMatch>;

/** One article, with its words in MDX. */
export const ArticlePage = ArticleSummary.extend({ body: z.string() });
export type ArticlePage = z.infer<typeof ArticlePage>;

/** GET /api/articles: every published article, newest first (or those matching ?q=). */
export const ArticlesResponse = z.object({ articles: z.array(ArticleMatch) });
export type ArticlesResponse = z.infer<typeof ArticlesResponse>;

/** A picture as a page draws it: where it is, what it shows, and its shape, so the page keeps its place while it loads. */
export const SitePicture = z.object({ src: z.string(), alt: z.string(), width: z.int(), height: z.int() });
export type SitePicture = z.infer<typeof SitePicture>;

/** The site's pictures by their id, as an article (<Figure picture="<id>" />) or the front door names them. */
export const SitePictures = z.record(z.string(), SitePicture);
export type SitePictures = z.infer<typeof SitePictures>;

/** GET /api/articles/{slug}: the article and the pictures it shows, or where it moved to (an old address), or neither. */
export const ArticleResponse = z.object({ article: ArticlePage.nullable(), movedTo: z.string().nullable(), pictures: SitePictures.default({}) });
export type ArticleResponse = z.infer<typeof ArticleResponse>;

/** An address or a topic as the database takes them: small letters and numbers, joined by single dashes. */
const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
/** A line that must say something, no longer than the database holds. */
const Line = (most: number) => z.string().trim().min(1).max(most);

/** The longest each part of an article may be, as the database holds it (supabase/migrations, "articles"). */
export const ARTICLE_MOST = { slug: 80, title: 90, name: 28, meta: 37, about: 160, topic: 40, body: 100_000 } as const;

/**
 * An article as the editor saves it (save_article): a new one without an
 * id. A new address keeps the old one leading to it.
 */
export const ArticleDraft = z.object({
  articleId: z.uuid().nullable(),
  // /articles/preview/<id> is the editor's preview, so no article may be at /articles/preview.
  slug: Slug.max(ARTICLE_MOST.slug).refine((slug) => slug !== "preview", "That address is the editor's preview."),
  title: Line(ARTICLE_MOST.title),
  name: Line(ARTICLE_MOST.name),
  meta: Line(ARTICLE_MOST.meta),
  about: Line(ARTICLE_MOST.about),
  topic: Slug.max(ARTICLE_MOST.topic),
  body: z.string().max(ARTICLE_MOST.body),
  state: z.enum(ARTICLE_STATES),
  writtenOn: z.iso.date().nullable(),
  showsUpdated: z.boolean(),
});
export type ArticleDraft = z.infer<typeof ArticleDraft>;

/** A row of `articles`, as the API reads it. */
export interface ArticleRow {
  slug: string;
  title: string;
  name: string;
  meta: string;
  about: string;
  topic: string;
  written_on: string;
  shows_updated: boolean;
  updated_at: string;
}

/** A row as the list shows it: its last change only when it says so, as a day. */
export function articleFromRow(row: ArticleRow): ArticleSummary {
  return {
    slug: row.slug,
    title: row.title,
    name: row.name,
    meta: row.meta,
    about: row.about,
    topic: row.topic,
    writtenOn: row.written_on,
    updatedOn: row.shows_updated ? row.updated_at.slice(0, 10) : null,
  };
}

/** The words of an article's MDX as plain text: its blocks, marks and links taken out, each heading a sentence of its own. For a search's snippet. */
export function articlePlainText(body: string): string {
  return body
    .replace(/<[A-Z][^>]*\/>/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#+\s+(.*?)\s*$/gm, (_, heading: string) => (/[.?!:]$/.test(heading) ? heading : `${heading}.`))
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, "")
    .replace(/^\|.*\|$/gm, " ")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A few words of an article around the first place a search's words appear, or null when they don't. */
export function articleSnippet(body: string, query: string, room = 70): string | null {
  const text = articlePlainText(body);
  const at = text.toLowerCase().indexOf(query.trim().toLowerCase());
  if (at < 0 || !query.trim()) return null;
  // Less before the match than after it, so a list's three lines still reach it.
  const from = Math.max(0, text.lastIndexOf(" ", Math.max(0, at - Math.ceil(room / 2))) + 1);
  const end = text.indexOf(" ", Math.min(text.length, at + query.length + room));
  const to = end < 0 ? text.length : end;
  return `${from > 0 ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A day (2026-12-12) as the articles write it: 12 December 2026. */
export function longDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

/**
 * The numbers an article can quote (<Fact name="stake" />), as a new house
 * starts (core's DEFAULT_RULES) and in dollars, as the open guide gives
 * them, so an article and the guide never disagree.
 */
export interface ArticleFacts {
  stake: string;
  late: string;
  missed: string;
  passYearly: string;
  /** The Stake's worked example, as the guide's: one late John and one missed, shared between three. */
  exampleOwed: string;
  exampleEach: string;
}

export function articleFacts(words: Words): ArticleFacts {
  const usd = (minor: number) => formatMoney(minor, "USD", words);
  const owed = DEFAULT_RULES.lateForfeitMinor + DEFAULT_RULES.missedForfeitMinor;
  return {
    stake: usd(DEFAULT_RULES.stakeMinor),
    late: usd(DEFAULT_RULES.lateForfeitMinor),
    missed: usd(DEFAULT_RULES.missedForfeitMinor),
    passYearly: usd(PASS_PRICES.USD.yearly),
    exampleOwed: usd(owed),
    exampleEach: usd(Math.round(owed / 3)),
  };
}

/** The longest a section's heading may be: one line on a 320 phone, as Help's longest is. */
export const HEADING_MOST = 31;

/** The most columns a table may have, so it reads on a 320 phone without scrolling. */
export const TABLE_COLUMNS_MOST = 3;

type ArticleWords = Pick<ArticlePage, "title" | "name" | "meta" | "about" | "body">;

/**
 * Whether an article says "rota" where it mustn't. Most British sharers
 * search for a "cleaning rota", so an article written for them may say just
 * that in its title, its lines and its first paragraph, where a search
 * matches it (Glyn's pick, 13 December 2026). Anywhere else, and any other
 * rota, is the app's plain "take turns" (docs/style/feel.md).
 */
function saysRota(article: ArticleWords): boolean {
  const [first = "", ...rest] = article.body.split(/\n\s*\n/);
  const top = [article.title, article.name, article.meta, article.about, first].join("\n").replace(/\bcleaning rotas?\b/gi, "");
  return /\brotas?\b/i.test(`${top}\n${rest.join("\n")}`);
}

/**
 * What an article does that the house's words don't allow (docs/style/words.md):
 * "chore app", "rota" (but for "cleaning rota" at its top), an exclamation
 * mark, an emoji, a section heading too long for a phone's line, a table
 * too wide for one, or a diagram that doesn't exist. Empty when there's
 * nothing; the admin pages refuse to publish until it is.
 */
export function articleProblems(article: ArticleWords): string[] {
  const problems: string[] = [];
  const words = [article.title, article.name, article.meta, article.about, article.body.replace(/!\[/g, "[")].join("\n");
  if (/chore app/i.test(words)) problems.push('Says "chore app".');
  if (saysRota(article)) problems.push('Says "rota": only "cleaning rota", in the title, the lines and the first paragraph.');
  if (words.includes("!")) problems.push("Has an exclamation mark.");
  if (/\p{Extended_Pictographic}/u.test(words)) problems.push("Has an emoji.");
  for (const [, heading] of article.body.matchAll(/^#{2,3} (.+)$/gm)) {
    if (heading!.trim().length > HEADING_MOST) problems.push(`The heading "${heading!.trim()}" is longer than ${HEADING_MOST} letters.`);
  }
  for (const line of article.body.split("\n").filter((l) => /^\|.*\|\s*$/.test(l.trim()))) {
    if (line.trim().split("|").length - 2 > TABLE_COLUMNS_MOST) problems.push(`A table has more than ${TABLE_COLUMNS_MOST} columns.`);
  }
  for (const [, name] of article.body.matchAll(/<Diagram\s+name="([^"]*)"/g)) {
    if (!isArticleDiagram(name!)) problems.push(`There's no diagram called "${name}".`);
  }
  return [...new Set(problems)];
}
