import { SHARE_IMAGE, articlesSign, topicLabel, wordsFor } from "@app/core";
import { ImageResponse } from "next/og";

import { Card, cardFonts } from "@/lib/share/card";

const words = wordsFor("en", "housemates");

/**
 * The Articles page's picture: "Articles" and "Plain answers on sharing a
 * house." under it; with ?topic= and ?n=, the topic's own ("Chore charts",
 * "5 articles on Jonz."). The site names the count, so nothing is read here.
 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const topic = query.get("topic");
  const count = Number.parseInt(query.get("n") ?? "", 10);
  const sign = articlesSign(topic && Number.isFinite(count) && count >= 0 ? { label: topicLabel(topic.slice(0, 40), words), count } : null);
  return new ImageResponse(<Card sign={sign} />, {
    ...SHARE_IMAGE,
    fonts: await cardFonts(),
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
