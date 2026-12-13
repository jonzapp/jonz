import { doorTitle, pagePreview, TAGLINE, type SiteLanguage } from "@app/core";
import type { Metadata, Viewport } from "next";

import { FrontDoorView } from "@/components/front-door-view";
import { readArticlesOrNone, readSite } from "@/lib/api";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";

/** The front door's link card and search result: what the site settings say for it, or the code's, in the reader's language. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const [{ search }, lang] = await Promise.all([readSite().then((site) => site.settings), params.then((p) => p.lang as SiteLanguage)]);
  return siteHead({ ...pagePreview("/"), title: search?.doorTitle ?? doorTitle(lang), description: search?.doorAbout ?? TAGLINE });
}

export const viewport: Viewport = SITE_VIEWPORT;

/** Written out ahead of time, then again at most once a minute, so a newly published article reaches the front door. */
export const revalidate = 60;

/** jonz.app's front door: what Jonz is, the ways in, the free tools and three articles. */
export default async function FrontDoor({ params }: { params: Promise<{ lang: string }> }) {
  const lang = (await params).lang as SiteLanguage;
  const [all, site] = await Promise.all([readArticlesOrNone(), readSite()]);
  return <FrontDoorView lang={lang} all={all} site={site} />;
}
