import { articlePath, articlePreview, type ArticlePage } from "@app/core";
import type { Metadata, Viewport } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { ArticleView } from "@/components/article-view";
import { readArticle, readArticlesOrNone } from "@/lib/api";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";

type Params = Promise<{ slug: string }>;

export const viewport: Viewport = SITE_VIEWPORT;

/** Each article is written out the first time it's asked for, then again at most once a minute, so a change shows soon after it's saved. */
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

/** The article, or where its old address went, or not found. */
async function findArticle(slug: string): Promise<ArticlePage> {
  const { article, movedTo } = await readArticle(slug);
  if (movedTo) permanentRedirect(articlePath(movedTo));
  if (!article) notFound();
  return article;
}

/** The article's link card: its title, line and own sign, named for its last change so a chat fetches the new one. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const article = await findArticle((await params).slug);
  return siteHead(articlePreview(article, article.updatedOn ?? article.writtenOn), { feed: true });
}

/** jonz.app/articles/…: one article, its contents beside it, and three more to read after. */
export default async function ArticleScreen({ params }: { params: Params }) {
  const article = await findArticle((await params).slug);
  return <ArticleView article={article} all={await readArticlesOrNone()} />;
}
