"use client";

import { wordsFor } from "@app/core";

import { PageTop } from "@/components/page-top";
import { siteNav, startWays } from "@/lib/front-door";

const WORDS = wordsFor("en", "housemates");

/** The articles couldn't be read (the API didn't answer): say so, with Try again. */
export default function ArticlesTrouble({ reset }: { reset: () => void }) {
  return (
    <>
      <PageTop nav={siteNav("en")} ways={startWays("en")}>
        <div className="wrap lhead">
          <h1 className="display">{WORDS("door.articles.title")}</h1>
        </div>
      </PageTop>
      <main className="wrap listmain">
        <div className="empty">
          <h2 className="h2">{WORDS("site.articles.trouble")}</h2>
          <p className="sub muted">{WORDS("site.articles.troubleLead")}</p>
          <div className="btns">
            <button type="button" className="btn ghost" onClick={reset}>
              {WORDS("common.shell.retry")}
            </button>
          </div>
        </div>
      </main>
    </>
  );
}
