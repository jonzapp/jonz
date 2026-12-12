import type { SiteLanguage } from "@app/core";
import localFont from "next/font/local";
import type { CSSProperties, ReactNode } from "react";

import { SITE_COLOURS } from "@/lib/look";

import { FirstTouch } from "./first-touch";
import { PageViews } from "./page-views";
import { SiteNotice } from "./site-notice";

import "../app/site.css";

/** Overpass in the four weights the app uses, cut to the letters English and French need. */
const overpass = localFont({
  src: [
    { path: "../app/fonts/overpass-400.woff2", weight: "400" },
    { path: "../app/fonts/overpass-700.woff2", weight: "700" },
    { path: "../app/fonts/overpass-800.woff2", weight: "800" },
    { path: "../app/fonts/overpass-900.woff2", weight: "900" },
  ],
  variable: "--font-overpass",
  display: "swap",
});

/**
 * Every page's html and body: the site's colours and font, the owner's
 * notices at the very top, and what each visit notes (where it came from,
 * and the page view). The front door and
 * the articles are each a root layout of their own (one per language, and
 * English), and both draw this.
 */
export function Shell({ lang, children }: { lang: SiteLanguage; children: ReactNode }) {
  return (
    <html lang={lang} className={overpass.variable} style={SITE_COLOURS as CSSProperties}>
      <body>
        <SiteNotice lang={lang} />
        {children}
        <FirstTouch />
        <PageViews />
      </body>
    </html>
  );
}
