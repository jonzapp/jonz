import { guideFromRows, type GuidePage, type GuideRow } from "@app/core";

/** A few of the guide's pages as GET /api/guide gives them; the real words are the database's (apps/api/tests/db/guide.test.ts). */
export function sampleGuide(): GuidePage[] {
  const row = (slug: string, topic: string, position: number, more: Partial<GuideRow> = {}): GuideRow => ({
    slug,
    language: "en",
    title: `The ${slug} page`,
    meta: `What ${slug} covers`,
    topic,
    position,
    shows_for: "everyone",
    body: `About ${slug}.`,
    ...more,
  });
  return guideFromRows(
    [
      row("today", "start", 1),
      row("fair-shares", "how", 2),
      row("stake", "money", 3, { shows_for: "housemates", body: 'Everyone stakes <Fact name="stake" /> a month.<When house="unstaked"> Not here.</When>' }),
      row("family", "family", 4, { shows_for: "family" }),
    ],
    "en",
  );
}
