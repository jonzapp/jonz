import { OPEN_GUIDE_PATH, openGuidePath, wordsFor, type ArticleMatch, type GuidePage, type SiteLanguage, type SiteSettings } from "@app/core";
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";

import { Foot } from "@/components/foot";
import { ArticleWords } from "@/components/mdx";
import { PageTop, StartButton } from "@/components/page-top";
import { siteFoot, siteNav, startWays } from "@/lib/front-door";
import { nextGuideLink, openGuideSections, openGuideWords, type GuideLink } from "@/lib/guide";

// The open guide's two pages (jonz.app/guide and /guide/<page>): how Jonz
// works, page by page, with a new house's numbers, in the site's look, the
// list's rows and an article's reading column.

/** What both pages draw from: the guide in the visitor's language, every article (for the foot) and the site's settings. */
interface GuideOf {
  lang: SiteLanguage;
  pages: GuidePage[];
  all: ArticleMatch[];
  settings: SiteSettings;
}

/** A section's pages as rows: each its title, and its line under it. */
function GuideRows({ links }: { links: GuideLink[] }) {
  return (
    <ul className="glist">
      {links.map((l) => (
        <li key={l.href}>
          <a href={l.href}>
            <b>{l.title}</b>
            <span className="muted">{l.meta}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** jonz.app/guide: the lead, then each section's pages. */
export function GuideList({ lang, pages, all, settings }: GuideOf) {
  const words = wordsFor(lang, "housemates");
  return (
    <>
      <PageTop nav={siteNav(lang)} ways={startWays(lang)}>
        <div className="wrap lhead">
          <div className="ltext">
            <h1 className="display">{words("door.guide.title")}</h1>
            <p className="sub muted">{words("door.guide.openLead")}</p>
          </div>
        </div>
      </PageTop>
      <main className="wrap listmain gsections">
        {openGuideSections(pages, lang).map((s) => (
          <section key={s.label}>
            <h2 className="h3">{s.label}</h2>
            <GuideRows links={s.links} />
          </section>
        ))}
      </main>
      <Foot foot={siteFoot(lang, all, settings)} />
    </>
  );
}

/** jonz.app/guide/<page>: back to the guide, the page's title and line, its words, and the next page; the guide's pages beside it on a laptop. */
export function GuidePageView({ lang, pages, all, settings, page }: GuideOf & { page: GuidePage }) {
  const words = wordsFor(lang, "housemates");
  const next = nextGuideLink(pages, page, lang);
  const at = openGuidePath(page.id);
  const here = openGuideSections(pages, lang).find((s) => s.links.some((l) => l.href === at));
  return (
    <>
      <PageTop nav={siteNav(lang)} ways={startWays(lang)}>
        <div className="wrap ahead">
          <a className="back" href={OPEN_GUIDE_PATH}>
            <ArrowLeftIcon size={18} strokeWidth={2.5} aria-hidden />
            {words("door.guide.title")}
          </a>
          <h1 className="atitle">{page.title}</h1>
          <p className="muted">{page.meta}</p>
        </div>
      </PageTop>
      <main className="wrap">
        <div className="reading">
          <article className="prose">
            <ArticleWords source={openGuideWords(page, lang)} />
            {next ? (
              <a className="more" href={next.href}>
                {words("site.guide.next", { title: next.title })}
                <ArrowRightIcon size={18} strokeWidth={2.5} aria-hidden />
              </a>
            ) : null}
          </article>
          <aside className="rail">
            {here ? (
              <nav className="toc" aria-label={words("site.guide.pages")}>
                <h2>{here.label}</h2>
                {here.links.map((l) => (
                  <a key={l.href} href={l.href} className={l.href === at ? "on" : undefined} aria-current={l.href === at ? "page" : undefined}>
                    {l.title}
                  </a>
                ))}
              </nav>
            ) : null}
            <div className="railcta canvas">
              <h2 className="h3">{words("site.articles.dealTitle")}</h2>
              <p className="muted small">{words("site.articles.dealBody")}</p>
              <div className="btns">
                <StartButton ways={startWays(lang)} small />
              </div>
            </div>
          </aside>
        </div>
      </main>
      <Foot foot={siteFoot(lang, all, settings)} />
    </>
  );
}
