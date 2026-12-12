import { APP_NAME, LEGAL, pagePreview, SITE_REPORT_PATH, wordsFor, type SiteLanguage } from "@app/core";
import type { Metadata, Viewport } from "next";

import { Foot } from "@/components/foot";
import { PageTop } from "@/components/page-top";
import { ReportForm } from "@/components/report-form";
import { readArticlesOrNone, readSite } from "@/lib/api";
import { siteFoot, siteNav, startWays } from "@/lib/front-door";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";
import { reportWords } from "@/lib/report";

type Props = { params: Promise<{ lang: string }> };

/** Its own title and line; kept out of search results, which are for the articles. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const words = wordsFor((await params).lang as SiteLanguage, "housemates");
  const title = `${words("common.report.report")} · ${APP_NAME}`;
  return { ...siteHead({ ...pagePreview(SITE_REPORT_PATH), title, description: words("site.report.lead") }), robots: { index: false } };
}

export const viewport: Viewport = SITE_VIEWPORT;

export const revalidate = 60;

/**
 * jonz.app/report: Report a problem for anyone, signed in or not, with no
 * app (docs/specs/site.md). It lands in the owner's Inbox from "Site"; the
 * reply comes by email. Someone with a house is pointed to Help in the app,
 * which sends the page they were on and their house with it.
 */
export default async function ReportPage({ params }: Props) {
  const lang = (await params).lang as SiteLanguage;
  const words = wordsFor(lang, "housemates");
  const [all, { settings }] = await Promise.all([readArticlesOrNone(), readSite()]);
  return (
    <>
      <PageTop nav={siteNav(lang)} ways={startWays(lang)}>
        <div className="wrap lhead">
          <div className="ltext">
            <h1 className="display">{words("common.report.report")}</h1>
            <p className="sub muted">{words("site.report.lead")}</p>
          </div>
        </div>
      </PageTop>
      <main className="wrap reportmain">
        <ReportForm words={reportWords(lang)} />
        <aside className="railcta reportaside">
          <p>{words("site.report.house")}</p>
          <div className="btns">
            <a className="btn ghost sm" href={LEGAL.helpPath}>
              {words("site.report.houseGo")}
            </a>
          </div>
        </aside>
      </main>
      <Foot foot={siteFoot(lang, all, settings)} />
    </>
  );
}
