import { ARTICLES_PATH, type Words } from "@app/core";
import { ArrowUpDownIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, SearchIcon, XIcon } from "lucide-react";

import { listHref, pagerNumbers, type ListQuery, type ListSort, type ListView, type TopicCount } from "@/lib/articles-list";

// The Articles list's pieces (docs/specs/site.md, "Articles"): the search box
// and topics in the ink top, then the toolbar, the pager and the empty
// state. Every one is a plain link or form, so the list works before (and
// without) any script, and each state has its own address.

const ICON = { size: 20, strokeWidth: 2.5, "aria-hidden": true } as const;

/** The search box: a form that reloads the list with ?q=, keeping the topic; × clears it. */
export function SearchBox({ query, words }: { query: ListQuery; words: Words }) {
  return (
    <form className="search" action={ARTICLES_PATH} role="search">
      <SearchIcon size={22} strokeWidth={2.5} aria-hidden />
      <input type="search" name="q" defaultValue={query.q} placeholder={words("site.articles.search")} aria-label={words("site.articles.search")} maxLength={80} />
      {query.topic ? <input type="hidden" name="topic" value={query.topic} /> : null}
      {query.q ? (
        <a className="clear" href={listHref({ ...query, q: "", page: 1, sort: "new" })} aria-label={words("site.articles.clear")}>
          <XIcon {...ICON} />
        </a>
      ) : null}
      <button type="submit" className="sr">
        {words("site.articles.searchGo")}
      </button>
    </form>
  );
}

/** The topics as pills with their counts, All first; the picked one amber. A phone scrolls them sideways. */
export function TopicPills({ query, topics, words }: { query: ListQuery; topics: TopicCount[]; words: Words }) {
  const total = topics.reduce((sum, t) => sum + t.count, 0);
  const pill = (id: string | null, label: string, count: number) => (
    <a key={id ?? "all"} className={`pill${query.topic === id ? " on" : ""}`} href={listHref({ ...query, topic: id, page: 1 })} aria-current={query.topic === id ? "page" : undefined}>
      {label} <span className="n">{count}</span>
    </a>
  );
  return (
    <nav className="pills scrollx" aria-label={words("site.articles.topics")}>
      {pill(null, words("site.articles.everyTopic"), total)}
      {topics.map((t) => pill(t.id, t.label, t.count))}
    </nav>
  );
}

/** The order the list can be in: newest first or A to Z, or (searching) best match first or A to Z. */
function SortMenu({ query, words }: { query: ListQuery; words: Words }) {
  const first: ListSort = query.q ? "match" : "new";
  const options = [first, "az"] as const;
  return (
    <details className="sort">
      <summary>
        <ArrowUpDownIcon size={18} strokeWidth={2.5} aria-hidden />
        {words(`site.articles.sort.${query.sort}`)}
        <ChevronDownIcon size={18} strokeWidth={2.5} aria-hidden />
      </summary>
      <div className="menupanel">
        {options.map((sort) => (
          <a key={sort} href={listHref({ ...query, sort, page: 1 })} aria-current={sort === query.sort ? "true" : undefined}>
            {words(`site.articles.sort.${sort}`)}
          </a>
        ))}
      </div>
    </details>
  );
}

/** Over the list: what it is (all, a topic, or results), the topic to take off a search, how many, and the order. */
export function Toolbar({ query, view, topic, words }: { query: ListQuery; view: ListView; topic: TopicCount | null; words: Words }) {
  const label = query.q ? words("site.articles.results") : (topic?.label ?? words("site.articles.listAll"));
  const count = query.q ? words("site.articles.matches", { count: view.total, q: query.q }) : words("site.articles.count", { count: view.total });
  return (
    <div className="toolbar">
      <div className="tcount">
        <b>{label}</b>
        {query.q && topic ? (
          <a className="chip" href={listHref({ ...query, topic: null, page: 1 })} aria-label={words("site.articles.clearTopic")}>
            {topic.label} <XIcon size={16} strokeWidth={2.5} aria-hidden />
          </a>
        ) : null}
        <span className="muted">{count}</span>
      </div>
      <SortMenu query={query} words={words} />
    </div>
  );
}

/** The pages: Previous, the numbers (a phone says "Page 3 of 8"), Next, and which articles these are. */
export function Pager({ query, view, words }: { query: ListQuery; view: ListView; words: Words }) {
  const showing = <p className="pshow muted small">{words("site.articles.showing", { total: view.total, from: view.from, to: view.to })}</p>;
  if (view.pages <= 1) return null;
  const go = (page: number) => listHref({ ...query, page });
  const ends = (page: number, children: React.ReactNode, on: boolean) =>
    on ? (
      <a className="pbtn" href={go(page)}>
        {children}
      </a>
    ) : (
      <span className="pbtn off" aria-disabled="true">
        {children}
      </span>
    );
  return (
    <>
      <nav className="pager" aria-label={words("site.articles.pageOf", { page: view.page, pages: view.pages })}>
        {ends(view.page - 1, <><ChevronLeftIcon {...ICON} /><span>{words("site.articles.previous")}</span></>, view.page > 1)}
        <div className="pnums">
          {pagerNumbers(view.page, view.pages).map((n, i) =>
            n === "gap" ? <span key={`gap${i}`} className="gap">…</span> : <a key={n} className={`pg${n === view.page ? " on" : ""}`} href={go(n)} aria-current={n === view.page ? "page" : undefined}>{n}</a>,
          )}
        </div>
        <span className="pof">{words("site.articles.pageOf", { page: view.page, pages: view.pages })}</span>
        {ends(view.page + 1, <><span>{words("site.articles.next")}</span><ChevronRightIcon {...ICON} /></>, view.page < view.pages)}
      </nav>
      {showing}
    </>
  );
}

/** A search that found nothing: what to try, and Clear search. */
export function NoMatches({ query, words }: { query: ListQuery; words: Words }) {
  return (
    <div className="empty">
      <h2 className="h2">{words("site.articles.none", { q: query.q })}</h2>
      <p className="sub muted">{words("site.articles.noneLead")}</p>
      <div className="btns">
        <a className="btn ghost" href={listHref({ ...query, q: "", page: 1, sort: "new" })}>
          {words("site.articles.clear")}
        </a>
      </div>
    </div>
  );
}

/** The articles can't be read just now: say so, with Try again. */
export function Trouble({ words, again }: { words: Words; again: string }) {
  return (
    <div className="empty">
      <h2 className="h2">{words("site.articles.trouble")}</h2>
      <p className="sub muted">{words("site.articles.troubleLead")}</p>
      <div className="btns">
        <a className="btn ghost" href={again}>
          {words("common.shell.retry")}
        </a>
      </div>
    </div>
  );
}
