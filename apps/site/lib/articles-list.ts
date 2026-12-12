import { ARTICLES_PATH, siteTopics, topicLabel, type ArticleMatch, type ArticleSummary, type SiteSettings, type Words } from "@app/core";
import GithubSlugger from "github-slugger";


// What the Articles list and an article's page work out from the articles
// the API gives, so the pages only lay it out: the search, topic and page
// in the address, the topics with their counts, a page of 12, the pager,
// and an article's contents, reading time and the articles after it.

/** Articles on a page of the list. */
export const PAGE_SIZE = 12;

/** How the list is ordered: newest first, A to Z, or (searching) best match first. */
export type ListSort = "new" | "az" | "match";

/** The list's state, from its address: /articles?q=bins&topic=charts&page=2&sort=az. */
export interface ListQuery {
  q: string;
  topic: string | null;
  page: number;
  sort: ListSort;
}

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** The list's state from its address's query; anything it doesn't know is the default. */
export function listQuery(params: Params): ListQuery {
  const q = one(params.q).trim().slice(0, 80);
  const topic = one(params.topic).trim() || null;
  const page = Number.parseInt(one(params.page), 10);
  const sort = one(params.sort);
  return { q, topic, page: Number.isFinite(page) && page > 0 ? page : 1, sort: sort === "az" ? "az" : q ? "match" : "new" };
}

/** The list's address for a state: only what differs from the default is in it, and a new search or topic starts at page 1. */
export function listHref(query: ListQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.topic) params.set("topic", query.topic);
  if (query.sort === "az") params.set("sort", "az");
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `${ARTICLES_PATH}?${search}` : ARTICLES_PATH;
}

/** A topic with its name and how many articles it has. */
export interface TopicCount {
  id: string;
  label: string;
  count: number;
}

/**
 * Every topic with an article, with its name and count: in the site
 * settings' order (core siteTopics), then any others A to Z.
 */
export function topicCounts(articles: readonly ArticleSummary[], words: Words, settings: SiteSettings): TopicCount[] {
  const counts = new Map<string, number>();
  for (const a of articles) counts.set(a.topic, (counts.get(a.topic) ?? 0) + 1);
  const known = siteTopics(settings, words).filter((t) => counts.has(t.slug));
  const named = new Set(known.map((t) => t.slug));
  const others = [...counts.keys()].filter((id) => !named.has(id)).sort();
  const topics = [...known.map((t) => ({ id: t.slug, label: t.name })), ...others.map((id) => ({ id, label: topicLabel(id, words) }))];
  return topics.map((t) => ({ ...t, count: counts.get(t.id) ?? 0 }));
}

/** The list as it shows: this page's articles, how many there are, and the pages. */
export interface ListView {
  items: ArticleMatch[];
  total: number;
  page: number;
  pages: number;
  /** The first and last place on this page, counted from 1 (0 and 0 when there are none). */
  from: number;
  to: number;
}

const byTitle = (a: ArticleSummary, b: ArticleSummary) => a.title.localeCompare(b.title, "en");
const byNewest = (a: ArticleSummary, b: ArticleSummary) => b.writtenOn.localeCompare(a.writtenOn) || byTitle(a, b);

/**
 * One page of the list: the articles (or a search's matches, in the API's
 * best-first order), in the topic if one's picked, in the order asked, cut
 * to the page. A page past the end shows the last.
 */
export function listView(found: readonly ArticleMatch[], query: ListQuery): ListView {
  const inTopic = query.topic ? found.filter((a) => a.topic === query.topic) : [...found];
  const ordered = query.sort === "az" ? inTopic.sort(byTitle) : query.sort === "new" ? inTopic.sort(byNewest) : inTopic;
  const total = ordered.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  const items = ordered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  return { items, total, page, pages, from, to: from === 0 ? 0 : from + items.length - 1 };
}

/** The pager's numbers: every page when there are 7 or fewer, else the first, the last and the two either side of this one, with gaps. */
export function pagerNumbers(page: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const shown = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return shown.flatMap((n, i) => (i > 0 && n - shown[i - 1]! > 1 ? (["gap", n] as const) : [n]));
}

/** An article's words split at its first section: the lead (its first lines) and the rest. */
export function splitLead(body: string): { lead: string; rest: string } {
  const at = body.search(/^## /m);
  return at < 0 ? { lead: body.trim(), rest: "" } : { lead: body.slice(0, at).trim(), rest: body.slice(at) };
}

/** An article's sections, as "In this article" lists them: each heading and the anchor its page gives it. */
export function articleContents(body: string): { id: string; heading: string }[] {
  const slugger = new GithubSlugger();
  return [...body.matchAll(/^## (.+)$/gm)].map((m) => {
    const heading = m[1]!.trim();
    return { id: slugger.slug(heading), heading };
  });
}

/** How long an article takes to read, in whole minutes (220 words a minute), at least 2. */
export function readingMinutes(body: string): number {
  const words = body.replace(/<[A-Z][^>]*\/>/g, " ").split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.round(words / 220));
}

/** The articles to read next: others from its topic first (newest first), then the newest of the rest. */
export function moreArticles<T extends ArticleSummary>(all: readonly T[], article: ArticleSummary, count = 3): T[] {
  const others = all.filter((a) => a.slug !== article.slug).sort(byNewest);
  return [...others.filter((a) => a.topic === article.topic), ...others.filter((a) => a.topic !== article.topic)].slice(0, count);
}

/** A piece of a title or snippet, and whether it's what was searched for. */
export interface Piece {
  text: string;
  hit: boolean;
}

/** Text in pieces, the searched-for words (any case) marked, so the list can highlight them. */
export function highlight(text: string, q: string): Piece[] {
  const query = q.trim().toLowerCase();
  if (!query) return [{ text, hit: false }];
  const pieces: Piece[] = [];
  const lower = text.toLowerCase();
  let from = 0;
  for (let at = lower.indexOf(query); at >= 0; at = lower.indexOf(query, from)) {
    if (at > from) pieces.push({ text: text.slice(from, at), hit: false });
    pieces.push({ text: text.slice(at, at + query.length), hit: true });
    from = at + query.length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), hit: false });
  return pieces;
}
