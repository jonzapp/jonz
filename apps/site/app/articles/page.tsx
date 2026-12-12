import { articlesPreview, siteStartArticles, wordsFor, type ArticleMatch, type SiteSettings } from "@app/core";
import type { Metadata, Viewport } from "next";

import { ArticleCardLink } from "@/components/article-card";
import { NoMatches, Pager, SearchBox, Toolbar, TopicPills, Trouble } from "@/components/articles-list";
import { Foot } from "@/components/foot";
import { PageTop } from "@/components/page-top";
import { readArticles, readSite } from "@/lib/api";
import { listHref, listQuery, listView, topicCounts, type ListQuery, type TopicCount } from "@/lib/articles-list";
import { articleCard, chosenArticles, siteFoot, siteNav, startWays } from "@/lib/front-door";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";

type Search = Promise<Record<string, string | string[] | undefined>>;

const WORDS = wordsFor("en", "housemates");

export const viewport: Viewport = SITE_VIEWPORT;

/** The list's link card: the Articles page's, or a topic's; a search's results are never a search engine's page. */
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const query = listQuery(await searchParams);
  const [all, { settings }] = await Promise.all([readArticles().catch(() => []), readSite()]);
  const topic = topicCounts(all, WORDS, settings).find((t) => t.id === query.topic) ?? null;
  const own = { title: settings.search?.articlesTitle, about: settings.search?.articlesAbout, lead: settings.articlesLead };
  const head = siteHead(articlesPreview(topic, own), { feed: true });
  return query.q ? { ...head, robots: { index: false, follow: true } } : head;
}

/** Every article, and a search's matches when there's a search; null when the API can't answer. */
async function readList(query: ListQuery): Promise<{ all: ArticleMatch[]; found: ArticleMatch[] } | null> {
  try {
    const [all, found] = await Promise.all([readArticles(), query.q ? readArticles(query.q) : null]);
    return { all, found: found ?? all };
  } catch {
    return null;
  }
}

/** The cards of a page of the list, each with its topic's name. */
function Grid({ articles, q, results, topics }: { articles: ArticleMatch[]; q: string; results: boolean; topics: TopicCount[] }) {
  return (
    <div className={`agrid${results ? " results" : ""}`}>
      {articles.map((a) => (
        <ArticleCardLink key={a.slug} article={{ ...articleCard(a), topic: topics.find((t) => t.id === a.topic)?.label ?? "", snippet: a.snippet }} q={q} />
      ))}
    </div>
  );
}

/** The list under the top: the toolbar, a page of cards and the pager; or a search's empty state and good places to start. */
function ListBody({ query, read, topics, settings }: { query: ListQuery; read: { all: ArticleMatch[]; found: ArticleMatch[] }; topics: TopicCount[]; settings: SiteSettings }) {
  const topic = topics.find((t) => t.id === query.topic) ?? null;
  const view = listView(read.found, { ...query, topic: topic?.id ?? null });
  if (query.q && view.total === 0) {
    return (
      <>
        <NoMatches query={query} words={WORDS} />
        <h2 className="h3 starthead">{WORDS("site.articles.start")}</h2>
        <Grid articles={chosenArticles(read.all, siteStartArticles(settings))} q="" results={false} topics={topics} />
      </>
    );
  }
  return (
    <>
      <Toolbar query={query} view={view} topic={topic} words={WORDS} />
      <Grid articles={view.items} q={query.q} results={Boolean(query.q)} topics={topics} />
      <Pager query={query} view={view} words={WORDS} />
    </>
  );
}

/**
 * jonz.app/articles: every article, newest first, 12 to a page, with a
 * search and topics; each search, topic and page has its own address
 * (?q=bins&topic=charts&page=2), so any of them can be shared or bookmarked.
 */
export default async function ArticlesPage({ searchParams }: { searchParams: Search }) {
  const query = listQuery(await searchParams);
  const [read, { settings }] = await Promise.all([readList(query), readSite()]);
  const topics = read ? topicCounts(read.all, WORDS, settings) : [];
  const topic = topics.find((t) => t.id === query.topic) ?? null;
  return (
    <>
      <PageTop nav={siteNav("en")} ways={startWays("en")}>
        <div className="wrap lhead">
          <div className="lrow">
            <div className="ltext">
              <h1 className="display">{WORDS("door.articles.title")}</h1>
              <p className="sub muted">{settings.articlesLead ?? WORDS("door.articles.lead")}</p>
            </div>
            <SearchBox query={query} words={WORDS} />
          </div>
          {topics.length > 1 ? <TopicPills query={{ ...query, topic: topic?.id ?? null }} topics={topics} words={WORDS} /> : null}
        </div>
      </PageTop>
      <main className="wrap listmain">
        {read ? <ListBody query={query} read={read} topics={topics} settings={settings} /> : <Trouble words={WORDS} again={listHref(query)} />}
      </main>
      <Foot foot={siteFoot("en", read?.all ?? [], settings)} />
    </>
  );
}
