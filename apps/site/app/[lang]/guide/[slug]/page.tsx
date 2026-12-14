import { APP_NAME, openGuidePath, pagePreview, type SiteLanguage } from "@app/core";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";

import { GuidePageView } from "@/components/guide-view";
import { readArticlesOrNone, readGuide, readSite } from "@/lib/api";
import { openGuidePage } from "@/lib/guide";
import { SITE_VIEWPORT, siteHead } from "@/lib/head";

type Props = { params: Promise<{ lang: string; slug: string }> };

export const viewport: Viewport = SITE_VIEWPORT;

/** Each page is written out the first time it's asked for, then again at most once a minute, so a change shows soon after it's saved. */
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

/** Any address under /guide is asked about: one the guide doesn't list is not found. */
export const dynamicParams = true;

/** The guide in the visitor's language, and the page at this address, or not found. */
async function findPage(params: Props["params"]) {
  const { lang: language, slug } = await params;
  const lang = language as SiteLanguage;
  const pages = await readGuide(lang);
  const page = openGuidePage(pages, slug, lang);
  if (!page) notFound();
  return { lang, pages, page };
}

/** Its title and line. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page } = await findPage(params);
  return siteHead({ ...pagePreview(openGuidePath(page.id)), title: `${page.title} · ${APP_NAME}`, description: page.meta });
}

/** jonz.app/guide/<page>: one page of the open guide, with a new house's numbers. */
export default async function OpenGuideTopic({ params }: Props) {
  const { lang, pages, page } = await findPage(params);
  const [all, { settings }] = await Promise.all([readArticlesOrNone(), readSite()]);
  return <GuidePageView lang={lang} pages={pages} page={page} all={all} settings={settings} />;
}
