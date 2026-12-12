import { pagePreview, TAGLINE, type SiteLanguage } from "@app/core";
import type { Metadata, Viewport } from "next";

import { ForKind } from "@/components/door-kind";
import { Foot } from "@/components/foot";
import { Hero } from "@/components/hero";
import { Articles, Cta, How, Tools } from "@/components/sections";
import { readArticlesOrNone } from "@/lib/api";
import { frontDoor, siteFoot, siteNav } from "@/lib/front-door";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";

export const metadata: Metadata = siteHead({ ...pagePreview("/"), description: TAGLINE });

export const viewport: Viewport = SITE_VIEWPORT;

/** Written out ahead of time, then again at most once a minute, so a newly published article reaches the front door. */
export const revalidate = 60;

/** jonz.app's front door: what Jonz is, the ways in, the free tools and three articles. */
export default async function FrontDoor({ params }: { params: Promise<{ lang: string }> }) {
  const lang = (await params).lang as SiteLanguage;
  const all = await readArticlesOrNone();
  const door = frontDoor(lang, all);
  const start = (
    <ForKind
      housemates={<a className="btn amber" href={door.sides.housemates.start.href}>{door.sides.housemates.start.label}</a>}
      family={<a className="btn amber" href={door.sides.family.start.href}>{door.sides.family.start.label}</a>}
    />
  );
  return (
    <>
      <Hero door={door} nav={siteNav(lang)} />
      <main>
        <How how={door.how} />
        <Tools tools={door.tools} />
        {door.articles.cards.length ? <Articles articles={door.articles} /> : null}
      </main>
      <Cta free={door.free} start={start} />
      <Foot foot={siteFoot(lang, all)} />
    </>
  );
}
