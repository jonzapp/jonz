import { APP_NAME, BIN_NIGHT, SHARE_IMAGE, type SharePreview } from "@app/core";
import type { Metadata, Viewport } from "next";

// What every page puts in its head, as the app's own pages do
// (apps/client/public/index.html): its title and line, the card a pasted
// link shows (share.ts), and the app's icons and manifest, which the app
// serves on the same address.

/** The articles' RSS feed, which the articles' pages point feed readers to. */
const ARTICLES_FEED = "/articles/feed.xml";

/** A page's head from its card: title, description, canonical address, link card and icons; an articles page also names the feed. */
export function siteHead(preview: SharePreview, { feed = false }: { feed?: boolean } = {}): Metadata {
  return {
    title: preview.title,
    description: preview.description,
    applicationName: APP_NAME,
    alternates: { canonical: preview.url, ...(feed ? { types: { "application/rss+xml": ARTICLES_FEED } } : {}) },
    formatDetection: { telephone: false },
    openGraph: {
      siteName: APP_NAME,
      type: "website",
      url: preview.url,
      title: preview.title,
      description: preview.description,
      images: [{ url: preview.image, width: SHARE_IMAGE.width, height: SHARE_IMAGE.height, alt: preview.imageAlt, type: "image/png" }],
    },
    twitter: { card: "summary_large_image", title: preview.title, description: preview.description, images: [preview.image] },
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "48x48" },
        { url: "/favicon.svg", type: "image/svg+xml" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
    },
  };
}

/** The bar a phone's browser draws above the page: the canvas's ink, as the page's top is. */
export const SITE_VIEWPORT: Viewport = { themeColor: BIN_NIGHT.light.foreground, viewportFit: "cover" };
