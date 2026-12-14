import { articlePath, ARTICLES_PATH, type ArticleState } from "./articles";
import { LEGAL } from "./legal";
import { publicUrl } from "./public-pages";

// IndexNow (indexnow.org): tells Bing, and the other search engines that
// share what it's told, which of jonz.app's pages changed, so a newly
// published article is read in minutes rather than when a crawler next
// comes by. The key is public by design: the file at jonz.app/<key>.txt
// (apps/client/public) says the site is ours, and nothing else needs it.

/** jonz.app's IndexNow key: the file apps/client/public/<key>.txt holds it, at the site's root, so it covers every page. */
export const INDEXNOW_KEY = "a6d5bfc115758eb84e7ba8f0c452f1b3";

/** Where the addresses go: IndexNow's own, which passes them to every search engine taking part. */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

/** An article as it was before a save, or is after one: where it is, and whether it shows. */
export interface ArticleWhere {
  slug: string;
  state: ArticleState;
}

/**
 * The pages a save changed for readers, in full: the article's address and
 * the list it's on, when it shows now or showed before (published, changed,
 * taken off, or moved, with its old address too). None for a draft that
 * never showed.
 */
export function changedPages(before: ArticleWhere | null, after: ArticleWhere): string[] {
  const showed = before?.state === "published";
  if (!showed && after.state !== "published") return [];
  const slugs = new Set([after.slug, ...(showed ? [before.slug] : [])]);
  return [...[...slugs].map(articlePath), ARTICLES_PATH].map(publicUrl);
}

/** What IndexNow is sent for these pages: the site, its key, and the addresses. */
export function indexNowRequest(pages: readonly string[]) {
  return { host: new URL(LEGAL.site).host, key: INDEXNOW_KEY, urlList: [...pages] };
}
