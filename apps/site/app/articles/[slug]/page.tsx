import { articlePath, articlePreview, movedAnchor, type ArticlePage, type SitePictures } from "@app/core";
import type { Metadata, Viewport } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { ArticleView } from "@/components/article-view";
import { readArticle, readArticlesOrNone, readSite } from "@/lib/api";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";

type Params = Promise<{ slug: string }>;

export const viewport: Viewport = SITE_VIEWPORT;

/** Each article is written out the first time it's asked for, then again at most once a minute, so a change shows soon after it's saved. */
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

/** The article and the pictures it shows, or where its old address went (a chore chart for one size to that size in the chore chart), or not found. */
async function findArticle(slug: string): Promise<{ article: ArticlePage; pictures: SitePictures }> {
  const { article, movedTo, pictures } = await readArticle(slug);
  if (movedTo) permanentRedirect(articlePath(movedTo) + movedAnchor(slug));
  if (!article) notFound();
  return { article, pictures };
}

/** The article's link card: its title, line and own sign, named for its last change so a chat fetches the new one. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { article } = await findArticle((await params).slug);
  return siteHead(articlePreview(article, article.updatedOn ?? article.writtenOn), { feed: true });
}

/** jonz.app/articles/…: one article, its contents beside it, and three more to read after. */
export default async function ArticleScreen({ params }: { params: Params }) {
  const { article, pictures } = await findArticle((await params).slug);
  const [all, { settings }] = await Promise.all([readArticlesOrNone(), readSite()]);
  return <ArticleView article={article} pictures={pictures} all={all} settings={settings} />;
}
