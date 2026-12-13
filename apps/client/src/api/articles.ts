import { ARTICLE_STATES, SHARE_SITE, type ArticleFields, type ArticlePage, type ArticleState, type ListAsk, type OwnerArticle, type OwnerArticleRow } from '@app/core';

import { Linking, Platform } from 'react-native';

import { callV1 } from './v1';

// The owner's Site page (docs/specs/owner-admin.md, "Site"), on /v1: every
// article a page at a time, one opened whole, saving, deleting, and keeping
// a preview for the site to draw. Each is checked as the owner with their
// code; only the owner (not support) may write.

/** Where the owner's articles sit in the cache. */
export const ARTICLES_KEY = ['owner-articles'] as const;

/** The list's search box, as the database takes it. */
export interface ArticleFilter {
  q: string;
  topic: string | null;
  state: ArticleState | null;
}

/** The search box's words and picks, as a filter. */
export function articleFilter(ask: ListAsk): ArticleFilter {
  const { topic, state } = ask.picks;
  return {
    q: ask.q,
    // Any topic the site has (Site settings names them); 'any' is every topic.
    topic: topic && topic !== 'any' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(topic) ? topic : null,
    state: (ARTICLE_STATES as readonly string[]).includes(state ?? '') ? (state as ArticleState) : null,
  };
}

/** Where the next page starts: what /v1 answered with the last one. */
export type ArticleCursor = string;

const PAGE = 50;

/** A page of every article, drafts too, the last changed first. */
export async function articlesPage(after: ArticleCursor | null, filter: ArticleFilter): Promise<{ items: OwnerArticleRow[]; more: boolean; next: ArticleCursor | null }> {
  const page = await callV1('owner_articles_page', { ...filter, limit: PAGE, startingAfter: after ?? undefined });
  return { items: page.data, more: page.hasMore, next: page.startingAfter };
}

/** How many articles match. */
export function articlesCount(filter: ArticleFilter): Promise<number> {
  return callV1('owner_articles_count', { ...filter });
}

/** One article whole, as the editor opens it; null when there's none with that id. */
export function ownerArticle(id: string): Promise<OwnerArticle | null> {
  return callV1('owner_article', { articleId: id });
}

/** Saves an article (a new one without an id); answers its id. */
export function saveArticle(id: string | null, fields: ArticleFields): Promise<string> {
  return callV1('save_article', { ...fields, articleId: id });
}

/** Deletes an article that isn't published. */
export async function deleteArticle(id: string): Promise<void> {
  await callV1('delete_article', { articleId: id });
}

/** Keeps the article as the editor has it for an hour, for the site to draw; answers where. */
export async function previewArticle(article: ArticlePage): Promise<string> {
  const id = await callV1('save_article_preview', { article });
  return `/articles/preview/${id}`;
}

/** Opens a page of the site (an article, its preview, the list) in a new tab, or the phone's browser. */
export function openOnSite(path: string): void {
  // On the web the site is on this page's own address: jonz.app, or staging's.
  void Linking.openURL(Platform.OS === 'web' ? path : `${SHARE_SITE}${path}`);
}
