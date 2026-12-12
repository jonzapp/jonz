import { SITE_LANGUAGES } from "@app/core";
import localFont from "next/font/local";
import type { CSSProperties, ReactNode } from "react";

import { FirstTouch } from "@/components/first-touch";
import { PageViews } from "@/components/page-views";
import { SITE_COLOURS } from "@/lib/look";

import "../site.css";

/** Overpass in the four weights the app uses, cut to the letters English and French need. */
const overpass = localFont({
  src: [
    { path: "../fonts/overpass-400.woff2", weight: "400" },
    { path: "../fonts/overpass-700.woff2", weight: "700" },
    { path: "../fonts/overpass-800.woff2", weight: "800" },
    { path: "../fonts/overpass-900.woff2", weight: "900" },
  ],
  variable: "--font-overpass",
  display: "swap",
});

/** Every page is written out ahead of time in each language the site has; proxy.ts picks which one a visit reads. */
export function generateStaticParams() {
  return SITE_LANGUAGES.map((lang) => ({ lang }));
}

export const dynamicParams = false;

export default async function SiteLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return (
    <html lang={lang} className={overpass.variable} style={SITE_COLOURS as CSSProperties}>
      <body>
        {children}
        <FirstTouch />
        <PageViews />
      </body>
    </html>
  );
}
