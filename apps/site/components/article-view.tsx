import { ARTICLES_PATH, longDay, siteTopicName, wordsFor, type ArticleMatch, type ArticlePage, type SitePictures, type SiteSettings } from "@app/core";
import { ArrowLeftIcon } from "lucide-react";

import { Contents } from "@/components/contents";
import { Foot } from "@/components/foot";
import { ArticleWords } from "@/components/mdx";
import { PageTop, StartButton } from "@/components/page-top";
import { RoadSignPost } from "@/components/road-sign";
import { Articles } from "@/components/sections";
import { articleContents, listHref, moreArticles, readingMinutes, splitLead } from "@/lib/articles-list";
import { articleCard, siteFoot, siteNav, startWays } from "@/lib/front-door";

const WORDS = wordsFor("en", "housemates");

/** The ink head: back to the articles, its topic, its title, and when it was written and how long it takes. */
function ArticleHead({ article, settings }: { article: ArticlePage; settings: SiteSettings }) {
  const written = WORDS("site.articles.written", { day: longDay(article.writtenOn), minutes: readingMinutes(article.body) });
  return (
    <div className="wrap ahead">
      <a className="back" href={ARTICLES_PATH}>
        <ArrowLeftIcon size={18} strokeWidth={2.5} aria-hidden />
        {WORDS("door.articles.title")}
      </a>
      <a className="tag" href={listHref({ q: "", topic: article.topic, page: 1, sort: "new" })}>
        {siteTopicName(article.topic, settings, WORDS)}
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

/** What an article's page draws: the article, the pictures it shows, every article (for More articles and the foot) and the site's settings. */
export interface ArticleViewProps {
  article: ArticlePage;
  pictures: SitePictures;
  all: ArticleMatch[];
  settings: SiteSettings;
  preview?: boolean;
}

/**
 * One article as the site shows it: its ink head, its words with the
 * contents beside them, and three more to read after. The article's own
 * page and the editor's preview both draw it, so a preview is exactly the
 * page. A preview says so above everything else.
 */
export function ArticleView({ article, pictures, all, settings, preview = false }: ArticleViewProps) {
  const { lead, rest } = splitLead(article.body);
  const sections = articleContents(article.body);
  const more = moreArticles(all, article).map(articleCard);
  return (
    <>
      {preview ? (
        <p className="preview" role="status">
          {WORDS("site.articles.preview")}
        </p>
      ) : null}
      <PageTop nav={siteNav("en")} ways={startWays("en")}>
        <ArticleHead article={article} settings={settings} />
      </PageTop>
      <main className="wrap">
        <div className="reading">
          <article className="prose">
            {process.env.DRAFT_HERO ? <RoadSignPost slug={article.slug} words={article.name} line={article.meta} /> : null}
            <div className="lede">
              <ArticleWords source={lead} pictures={pictures} />
            </div>
            <Contents title={WORDS("site.articles.contents")} sections={sections} />
            <ArticleWords source={rest} pictures={pictures} />
          </article>
          <Rail sections={sections} />
        </div>
      </main>
      {more.length ? <Articles articles={{ title: WORDS("site.articles.more"), all: { label: WORDS("site.articles.all", { count: all.length }), href: ARTICLES_PATH }, cards: more }} band /> : null}
      <Foot foot={siteFoot("en", all, settings)} />
    </>
  );
}
