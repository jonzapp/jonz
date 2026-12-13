import { SITE_LANGUAGES, type SiteLanguage } from "@app/core";
import type { ReactNode } from "react";

import { Shell } from "@/components/shell";

/** Every page is written out ahead of time in each language the site has; proxy.ts picks which one a visit reads. */
export function generateStaticParams() {
  return SITE_LANGUAGES.map((lang) => ({ lang }));
}

export const dynamicParams = false;

export default async function SiteLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <Shell lang={lang as SiteLanguage}>{children}</Shell>;
}
