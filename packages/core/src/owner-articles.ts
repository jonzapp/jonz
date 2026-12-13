import type { ListFacet } from "./admin-list";
import { ARTICLE_MOST, ARTICLE_TOPICS, ArticleDraft, articleProblems, topicLabel, type ArticlePage, type ArticleState } from "./articles";
import { wordsFor } from "./words-for";

// The owner's Site page (docs/specs/owner-admin.md, "Site"): the list of
// every article, drafts too, and the editor's fields, the checks they pass
// before a save, and the page the preview draws from them. The database
// checks the same again (save_article); these say it first, in a sentence.

const EN = wordsFor("en", "housemates");

/** An article as the admin list shows it (owner_articles_page). */
export interface OwnerArticleRow {
  id: string;
  slug: string;
  title: string;
  name: string;
  meta: string;
  topic: string;
  state: string;
  writtenOn: string;
  updatedAt: string;
}

/** An article as the editor opens it (owner_article): every field, and the addresses it had before. */
export interface OwnerArticle extends OwnerArticleRow {
  oldSlugs: string[];
  about: string;
  body: string;
  showsUpdated: boolean;
}

/** What each state is called on the admin pages. */
export const ARTICLE_STATE_LABEL: Record<ArticleState, string> = { draft: "Draft", published: "Published", archived: "Archived" };

/**
 * The list's filters: its topic (the site's, as Site settings names and
 * orders them: core siteTopics), and whether it's a draft, on the site or
 * put away.
 */
export function articleFacets(topics: readonly { slug: string; name: string }[]): ListFacet[] {
  return [{ key: "topic", label: "Topic", options: [{ value: "any", label: "Any topic" }, ...topics.map((t) => ({ value: t.slug, label: t.name, words: [t.slug] }))] }, STATE_FACET];
}

const STATE_FACET: ListFacet = {
  key: "state",
  label: "State",
  options: [
    { value: "any", label: "Any state" },
    { value: "draft", label: "Draft", words: ["draft", "unpublished", "writing"] },
    { value: "published", label: "Published", words: ["published", "live", "on"] },
    { value: "archived", label: "Archived", words: ["archived", "off", "old"] },
  ],
};

/** The filters with the code's own topics, before the site's settings are read. */
export const ARTICLE_FACETS: readonly ListFacet[] = articleFacets(ARTICLE_TOPICS.map((t) => ({ slug: t, name: topicLabel(t, EN) })));

/** The editor's fields: everything save_article takes but the id. */
export type ArticleFields = Omit<ArticleDraft, "articleId">;

/** A new article: a draft on the first topic, written today, with nothing in it yet. */
export function newArticleFields(today: string): ArticleFields {
  return { slug: "", title: "", name: "", meta: "", about: "", topic: ARTICLE_TOPICS[0], body: "", state: "draft", writtenOn: today, showsUpdated: false };
}

/** An article's fields as the editor opens them. */
export function fieldsOf(article: OwnerArticle): ArticleFields {
  const { slug, title, name, meta, about, topic, body, writtenOn, showsUpdated } = article;
  return { slug, title, name, meta, about, topic, body, state: article.state as ArticleState, writtenOn, showsUpdated };
}

/**
 * An address made from a title, for a new article before its address is
 * set by hand: "How do we split bills?" is how-do-we-split-bills. Small
 * letters and numbers, single dashes, cut at a dash to fit.
 */
export function slugFrom(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= ARTICLE_MOST.slug) return slug;
  const cut = slug.slice(0, ARTICLE_MOST.slug + 1);
  return cut.slice(0, cut.lastIndexOf("-") > 0 ? cut.lastIndexOf("-") : ARTICLE_MOST.slug);
}

/**
 * What stops the editor saving these fields, a sentence each, naming the
 * tab to fix it on: an empty field, or an address the site can't use; and
 * when publishing, anything the house's words don't allow
 * (articleProblems). Empty when it can be saved.
 */
export function articleFieldProblems(fields: ArticleFields, publishing: boolean): string[] {
  const problems: string[] = [];
  if (!fields.title.trim()) problems.push("Give it a title.");
  if (!fields.name.trim()) problems.push("Give it a short name, on Sharing.");
  if (!fields.meta.trim()) problems.push("Give it its one line, on Sharing.");
  if (!fields.about.trim()) problems.push("Say what it’s about for search and sharing, on Sharing.");
  if (!ArticleDraft.shape.slug.safeParse(fields.slug).success) {
    problems.push("Its address can only have small letters, numbers and single dashes, on Settings.");
  }
  return publishing ? [...problems, ...articleProblems(fields)] : problems;
}

/** These fields as the site draws an article, for a preview of what isn't saved yet. */
export function previewPage(fields: ArticleFields, today: string): ArticlePage {
  const { slug, title, name, meta, about, topic, body } = fields;
  return { slug, title, name, meta, about, topic, body, writtenOn: fields.writtenOn ?? today, updatedOn: fields.showsUpdated ? today : null };
}
