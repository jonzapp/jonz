import { SHARE_IMAGE, articleSign } from "@app/core";
import { ImageResponse } from "next/og";

import { publishedArticle } from "@/lib/articles";
import { Card, cardFonts } from "@/lib/share/card";

/**
 * An article's picture in a chat or a search result: its own sign, its short
 * name beside the J and its one line under it. An article that isn't there
 * (or can't be read) still gets a picture, the Articles page's sign, so the
 * chat never shows a broken one. The site names it with ?v= (its last
 * change), so a changed article gets a new picture.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [found, fonts] = await Promise.all([publishedArticle(slug).catch(() => null), cardFonts()]);
  return new ImageResponse(<Card sign={articleSign(found?.article ?? null)} />, {
    ...SHARE_IMAGE,
    fonts,
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
