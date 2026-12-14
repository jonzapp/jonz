import { APP_NAME, OPEN_GUIDE_PATH, pagePreview, wordsFor, type SiteLanguage } from "@app/core";
import type { Metadata, Viewport } from "next";

import { GuideList } from "@/components/guide-view";
import { readArticlesOrNone, readGuide, readSite } from "@/lib/api";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";

type Props = { params: Promise<{ lang: string }> };

/** Its title and line, in the visitor's language. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const words = wordsFor((await params).lang as SiteLanguage, "housemates");
  return siteHead({ ...pagePreview(OPEN_GUIDE_PATH), title: `${words("door.guide.title")} · ${APP_NAME}`, description: words("door.guide.openLead") });
}

export const viewport: Viewport = SITE_VIEWPORT;

/** Read again at most once a minute, so a page changed on the admin pages shows soon after it's saved. */
export const revalidate = 60;

/**
 * jonz.app/guide: how Jonz works, page by page, with a new house's numbers,
 * in the visitor's language (proxy.ts picks it; someone in a house is sent
 * to their house's guide in the app). The pages are the app's guide, from
 * the pages table (GET /api/guide).
 */
export default async function OpenGuidePage({ params }: Props) {
  const lang = (await params).lang as SiteLanguage;
  const [pages, all, { settings }] = await Promise.all([readGuide(lang), readArticlesOrNone(), readSite()]);
  return <GuideList lang={lang} pages={pages} all={all} settings={settings} />;
}
