import { SITE_LANGUAGES, type SiteLanguage } from "@app/core";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";

import { FrontDoorView } from "@/components/front-door-view";
import { readArticlesOrNone, readSite } from "@/lib/api";
import { SITE_VIEWPORT } from "@/lib/head";

export const viewport: Viewport = SITE_VIEWPORT;

/** Drawn fresh every time, with the settings as just saved. */
export const dynamic = "force-dynamic";

/** Never in search results, and no link card: it's the owner's. */
export const metadata: Metadata = { title: "Preview · Jonz", robots: { index: false, follow: false } };

/**
 * jonz.app/articles/preview/door/en (or fr): the front door with the site's
 * settings as just saved, for the owner's Site settings page to show beside
 * the form on a laptop. It sits under /articles because that's the site's
 * on jonz.app, and the front door itself sends someone signed in to /today.
 */
export default async function DoorPreview({ params }: { params: Promise<{ lang: string }> }) {
  const lang = (await params).lang;
  if (!(SITE_LANGUAGES as readonly string[]).includes(lang)) notFound();
  const [all, site] = await Promise.all([readArticlesOrNone(), readSite({ fresh: true })]);
  return <FrontDoorView lang={lang as SiteLanguage} all={all} site={site} />;
}
