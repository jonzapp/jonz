import { ARTICLES_PATH, articlePath, articlePreview, longDay, topicLabel, wordsFor, type ArticlePage } from "@app/core";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata, Viewport } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { Contents } from "@/components/contents";
import { Foot } from "@/components/foot";
import { ArticleWords } from "@/components/mdx";
import { PageTop, StartButton } from "@/components/page-top";
import { Articles } from "@/components/sections";
import { readArticle, readArticlesOrNone } from "@/lib/api";
import { articleContents, listHref, moreArticles, readingMinutes, splitLead } from "@/lib/articles-list";
import { articleCard, siteFoot, siteNav, startWays } from "@/lib/front-door";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";

type Params = Promise<{ slug: string }>;

const WORDS = wordsFor("en", "housemates");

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

/** The ink head: back to the articles, its topic, its title, and when it was written and how long it takes. */
function ArticleHead({ article }: { article: ArticlePage }) {
  const written = WORDS("site.articles.written", { day: longDay(article.writtenOn), minutes: readingMinutes(article.body) });
  return (
    <div className="wrap ahead">
      <a className="back" href={ARTICLES_PATH}>
        <ArrowLeftIcon size={18} strokeWidth={2.5} aria-hidden />
        {WORDS("door.articles.title")}
      </a>
      <a className="tag" href={listHref({ q: "", topic: article.topic, page: 1, sort: "new" })}>
        {topicLabel(article.topic, WORDS)}
      </a>
      <h1 className="atitle">{article.title}</h1>
      <p className="muted">
        {written}
        {article.updatedOn ? <span className="updated">{WORDS("site.articles.updated", { day: longDay(article.updatedOn) })}</span> : null}
      </p>
    </div>
  );
}

/** Beside the words on a laptop: the contents, kept in view, and Start. */
function Rail({ sections }: { sections: { id: string; heading: string }[] }) {
  return (
    <aside className="rail">
      <Contents title={WORDS("site.articles.contents")} sections={sections} beside />
      <div className="railcta canvas">
        <h2 className="h3">{WORDS("site.articles.dealTitle")}</h2>
        <p className="muted small">{WORDS("site.articles.dealBody")}</p>
        <div className="btns">
          <StartButton ways={startWays("en")} small />
        </div>
      </div>
    </aside>
  );
}

/** jonz.app/articles/…: one article, its contents beside it, and three more to read after. */
export default async function ArticleScreen({ params }: { params: Params }) {
  const article = await findArticle((await params).slug);
  const all = await readArticlesOrNone();
  const { lead, rest } = splitLead(article.body);
  const sections = articleContents(article.body);
  const more = moreArticles(all, article).map(articleCard);
  return (
    <>
      <PageTop nav={siteNav("en")} ways={startWays("en")}>
        <ArticleHead article={article} />
      </PageTop>
      <main className="wrap">
        <div className="reading">
          <article className="prose">
            <div className="lede">
              <ArticleWords source={lead} />
            </div>
            <Contents title={WORDS("site.articles.contents")} sections={sections} />
            <ArticleWords source={rest} />
          </article>
          <Rail sections={sections} />
        </div>
      </main>
      {more.length ? <Articles articles={{ title: WORDS("site.articles.more"), all: { label: WORDS("site.articles.all", { count: all.length }), href: ARTICLES_PATH }, cards: more }} band /> : null}
      <Foot foot={siteFoot("en", all)} />
    </>
  );
}
