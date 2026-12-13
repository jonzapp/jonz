import type { ArticleSummary, SiteLanguage, SiteResponse } from "@app/core";

import { ForKind } from "@/components/door-kind";
import { Foot } from "@/components/foot";
import { Hero } from "@/components/hero";
import { Articles, Cta, How, Tools } from "@/components/sections";
import { frontDoor, siteFoot, siteNav } from "@/lib/front-door";

/**
 * The front door, laid out: what Jonz is, the ways in, the free tools and
 * three articles. jonz.app's own front door and the owner's Site settings
 * preview both draw it, so the preview is exactly the page.
 */
export function FrontDoorView({ lang, all, site }: { lang: SiteLanguage; all: readonly ArticleSummary[]; site: SiteResponse }) {
  const door = frontDoor(lang, all, site);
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
      <Foot foot={siteFoot(lang, all, site.settings)} />
    </>
  );
}
