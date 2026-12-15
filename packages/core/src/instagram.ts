/**
 * Jonz's weekly Instagram post (docs/specs/instagram.md; Glyn's ask, 14 Dec
 * 2026): pictures drawn from one of the site's articles, to swipe through,
 * and a caption. Claude drafts one each week, Glyn looks at it in the
 * project thread, and it goes out only once he has approved it with his
 * code (post_to_instagram waits for the owner's OK, like going live on the
 * site). The API draws every picture (apps/api/lib/instagram/draw.tsx) and
 * serves it at a public address, which is where Instagram fetches it from.
 */
import { z } from "zod";

import { ARTICLE_DIAGRAMS } from "./article-diagrams";
import { publicUrl } from "./public-pages";

/** A post's pictures: 4:5, the tallest a feed shows whole, as JPEGs (all Instagram takes). */
export const INSTAGRAM = {
  width: 1080,
  height: 1350,
  /** Instagram's own limits: a carousel is 2 to 10 pictures, a caption up to 2,200 characters and 30 hashtags. */
  pictures: { least: 2, most: 10 },
  caption: 2200,
  hashtags: 30,
} as const;

/** The longest each line on a picture may be, so it fits the picture at its size. */
export const INSTAGRAM_MOST = { line: 60, kicker: 40, heading: 48, lead: 140, step: 110, foot: 140, steps: 4 } as const;

/** Where a post is: a draft Glyn hasn't approved, out, or refused by Instagram (it can be tried again). */
export const INSTAGRAM_POST_STATES = ["draft", "posted", "failed"] as const;
export type InstagramPostState = (typeof INSTAGRAM_POST_STATES)[number];

/** The phone pictures the site has (/site-assets/phones), one of which ends every post. */
export const INSTAGRAM_PHONES = ["today", "ask", "family"] as const;
export type InstagramPhone = (typeof INSTAGRAM_PHONES)[number];

/** The articles' diagrams the API can draw into a picture; the rest come as their pictures are drawn. */
export const INSTAGRAM_DIAGRAMS = ["effort-scale", "turns-vs-points", "month-evens-out"] as const satisfies readonly (typeof ARTICLE_DIAGRAMS)[number][];
export type InstagramDiagram = (typeof INSTAGRAM_DIAGRAMS)[number];

const line = (most: number) => z.string().trim().min(1).max(most);
const optionalLine = (most: number) => line(most).nullable().optional();

/**
 * One picture of a post. The cover is the article's own road sign and
 * title, with a short line under it; steps is a short numbered answer; a diagram is one of the
 * article's, with its numbers worked out by core as the site's are; the
 * last picture says what Jonz does, over a phone.
 */
export const InstagramSlide = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cover"), line: optionalLine(INSTAGRAM_MOST.line) }),
  z.object({
    kind: z.literal("steps"),
    kicker: line(INSTAGRAM_MOST.kicker),
    heading: line(INSTAGRAM_MOST.heading),
    steps: z.array(line(INSTAGRAM_MOST.step)).min(1).max(INSTAGRAM_MOST.steps),
    foot: optionalLine(INSTAGRAM_MOST.foot),
  }),
  z.object({
    kind: z.literal("diagram"),
    kicker: line(INSTAGRAM_MOST.kicker),
    heading: line(INSTAGRAM_MOST.heading),
    lead: optionalLine(INSTAGRAM_MOST.lead),
    diagram: z.enum(INSTAGRAM_DIAGRAMS),
    /** How many housemates a diagram that has a size is drawn for, 2 to 6 (4 when left out). */
    size: z.int().min(2).max(6).nullable().optional(),
  }),
  z.object({
    kind: z.literal("jonz"),
    kicker: line(INSTAGRAM_MOST.kicker),
    heading: line(INSTAGRAM_MOST.heading),
    lead: line(INSTAGRAM_MOST.lead),
    phone: z.enum(INSTAGRAM_PHONES),
  }),
]);
export type InstagramSlide = z.infer<typeof InstagramSlide>;

/** A post as save_instagram_post takes it: a new one without an id, made from one of the site's articles. */
export const InstagramDraft = z.object({
  postId: z.uuid().nullable(),
  pageId: z.uuid(),
  slides: z.array(InstagramSlide).min(INSTAGRAM.pictures.least).max(INSTAGRAM.pictures.most),
  caption: z.string().trim().min(1).max(INSTAGRAM.caption),
});
export type InstagramDraft = z.infer<typeof InstagramDraft>;

/** Every line of a post's words, the caption first. */
function wordsOf(draft: Pick<InstagramDraft, "slides" | "caption">): string[] {
  return [
    draft.caption,
    ...draft.slides.flatMap((s) => {
      if (s.kind === "cover") return [s.line ?? ""];
      if (s.kind === "steps") return [s.kicker, s.heading, ...s.steps, s.foot ?? ""];
      if (s.kind === "diagram") return [s.kicker, s.heading, s.lead ?? ""];
      return [s.kicker, s.heading, s.lead];
    }),
  ];
}

/**
 * What's wrong with a post before it's saved, in plain words: it starts
 * with the cover and ends with Jonz, has one cover, keeps to Instagram's
 * hashtag limit, and follows the words rules the articles do (no "chore
 * app", no "rota", no exclamation mark, no emoji).
 */
export function instagramProblems(draft: Pick<InstagramDraft, "slides" | "caption">): string[] {
  const problems: string[] = [];
  const kinds = draft.slides.map((s) => s.kind);
  if (kinds[0] !== "cover") problems.push("The first picture must be the cover.");
  if (kinds.at(-1) !== "jonz") problems.push("The last picture must be the one about Jonz.");
  if (kinds.filter((k) => k === "cover").length > 1) problems.push("A post has one cover.");
  if ((draft.caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > INSTAGRAM.hashtags) problems.push(`The caption has more than ${INSTAGRAM.hashtags} hashtags.`);
  const words = wordsOf(draft).join("\n");
  if (/chore app/i.test(words)) problems.push('Says "chore app".');
  if (/\brotas?\b/i.test(words)) problems.push('Says "rota".');
  if (words.includes("!")) problems.push("Has an exclamation mark.");
  if (/\p{Extended_Pictographic}/u.test(words)) problems.push("Has an emoji.");
  return problems;
}

/**
 * A post's picture, numbered from 1, at the address Instagram fetches it
 * from (jonz.app passes /api on to the API). `version` is the post's last
 * change, so a changed post's pictures get new addresses.
 */
export function instagramPictureUrl(postId: string, picture: number, version: string): string {
  return publicUrl(`/api/instagram/${postId}/${picture}?v=${encodeURIComponent(version)}`);
}
