import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";

import { ArticleView } from "@/components/article-view";
import { readArticlePreview, readArticlesOrNone, readSite } from "@/lib/api";
import { SITE_VIEWPORT } from "@/lib/head";

type Params = Promise<{ id: string }>;

export const viewport: Viewport = SITE_VIEWPORT;

/** Drawn fresh every time: the editor makes a new preview with each change. */
export const dynamic = "force-dynamic";

/** Never in search results, and no link card: it's the owner's, for an hour. */
export const metadata: Metadata = { title: "Preview · Jonz", robots: { index: false, follow: false } };

/**
 * jonz.app/articles/preview/…: an article as the owner's editor has it,
 * unsaved edits and all, drawn exactly as its page will be (the editor
 * shows it beside the words on a laptop). Gone after an hour.
 */
export default async function PreviewScreen({ params }: { params: Params }) {
  const [{ article, pictures }, all, { settings }] = await Promise.all([readArticlePreview((await params).id), readArticlesOrNone(), readSite()]);
  if (!article) notFound();
  return <ArticleView article={article} pictures={pictures} all={all} settings={settings} preview />;
}
