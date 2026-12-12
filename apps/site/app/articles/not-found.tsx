import { ARTICLES_PATH, siteStartArticles, wordsFor } from "@app/core";

import { ArticleCardLink } from "@/components/article-card";
import { SearchBox } from "@/components/articles-list";
import { Foot } from "@/components/foot";
import { PageTop } from "@/components/page-top";
import { readArticlesOrNone, readSite } from "@/lib/api";
import { articleCard, chosenArticles, siteFoot, siteNav, startWays } from "@/lib/front-door";

const WORDS = wordsFor("en", "housemates");

/** An address with no article: say so, offer the search, and a few good places to start. */
export default async function ArticleNotFound() {
  const [all, { settings }] = await Promise.all([readArticlesOrNone(), readSite()]);
  const start = chosenArticles(all, siteStartArticles(settings)).map(articleCard);
  return (
    <>
      <title>{`${WORDS("site.articles.notFound")} · Jonz`}</title>
      <meta name="robots" content="noindex" />
      <PageTop nav={siteNav("en")} ways={startWays("en")}>
        <div className="wrap lhead">
          <div className="lrow">
            <div className="ltext">
              <h1 className="display">{WORDS("site.articles.notFound")}</h1>
              <p className="sub muted">{WORDS("site.articles.notFoundLead")}</p>
            </div>
            <SearchBox query={{ q: "", topic: null, page: 1, sort: "new" }} words={WORDS} />
          </div>
        </div>
      </PageTop>
      <main className="wrap listmain">
        {start.length ? (
          <>
            <h2 className="h3 starthead">{WORDS("site.articles.start")}</h2>
            <div className="agrid">
              {start.map((card) => (
                <ArticleCardLink key={card.href} article={card} />
              ))}
            </div>
          </>
        ) : null}
        <div className="btns endbtns">
          <a className="btn ghost" href={ARTICLES_PATH}>
            {WORDS("site.articles.listAll")}
          </a>
        </div>
      </main>
      <Foot foot={siteFoot("en", all, settings)} />
    </>
  );
}
