import { describe, expect, it } from "vitest";

import { INSTAGRAM, InstagramDraft, InstagramSlide, instagramPictureUrl, instagramProblems, type InstagramSlide as Slide } from "./instagram";

const cover: Slide = { kind: "cover", line: "Share by points, not by job." };
const steps: Slide = { kind: "steps", kicker: "How to split chores fairly", heading: "The short answer", steps: ["List every job.", "Give each one points."] };
const diagram: Slide = { kind: "diagram", kicker: "Weigh each job by effort", heading: "How much is a point", diagram: "effort-scale" };
const jonz: Slide = { kind: "jonz", kicker: "Doing it in Jonz", heading: "Let Jonz do the dealing", lead: "Jonz deals out the Johns each week by points.", phone: "today" };
const post = (slides: Slide[], caption = "How to split the jobs fairly. Link in bio.") => ({ slides, caption });

describe("InstagramSlide", () => {
  it("takes each kind of picture", () => {
    for (const slide of [cover, steps, diagram, jonz]) expect(InstagramSlide.safeParse(slide).success).toBe(true);
    expect(InstagramSlide.safeParse({ kind: "cover" }).success).toBe(true);
  });

  it("refuses lines too long for the picture, too many steps, and a house size the diagrams don't draw", () => {
    expect(InstagramSlide.safeParse({ ...steps, heading: "x".repeat(49) }).success).toBe(false);
    expect(InstagramSlide.safeParse({ ...steps, steps: ["a", "b", "c", "d", "e"] }).success).toBe(false);
    expect(InstagramSlide.safeParse({ ...steps, steps: [] }).success).toBe(false);
    expect(InstagramSlide.safeParse({ ...diagram, size: 7 }).success).toBe(false);
    expect(InstagramSlide.safeParse({ ...diagram, size: 1 }).success).toBe(false);
    expect(InstagramSlide.safeParse({ ...diagram, diagram: "sample-agreement" }).success).toBe(false);
  });

  it("refuses a blank line, once trimmed", () => {
    expect(InstagramSlide.safeParse({ ...steps, kicker: "   " }).success).toBe(false);
  });
});

describe("InstagramDraft", () => {
  const draft = { postId: null, pageId: "7d1f9c1e-1111-4b6a-9a51-2f7c3b8b0a01", ...post([cover, jonz]) };

  it("takes 2 to 10 pictures", () => {
    expect(InstagramDraft.safeParse(draft).success).toBe(true);
    expect(InstagramDraft.safeParse({ ...draft, slides: [cover] }).success).toBe(false);
    expect(InstagramDraft.safeParse({ ...draft, slides: [cover, ...Array(9).fill(steps), jonz] }).success).toBe(false);
  });

  it("keeps the caption within Instagram's 2,200 characters", () => {
    expect(InstagramDraft.safeParse({ ...draft, caption: "x".repeat(INSTAGRAM.caption) }).success).toBe(true);
    expect(InstagramDraft.safeParse({ ...draft, caption: "x".repeat(INSTAGRAM.caption + 1) }).success).toBe(false);
  });
});

describe("instagramProblems", () => {
  it("finds nothing wrong with a post that starts with the cover and ends with Jonz", () => {
    expect(instagramProblems(post([cover, steps, diagram, jonz]))).toEqual([]);
  });

  it("wants the cover first, Jonz last, and one cover", () => {
    expect(instagramProblems(post([steps, jonz]))).toEqual(["The first picture must be the cover."]);
    expect(instagramProblems(post([cover, steps]))).toEqual(["The last picture must be the one about Jonz."]);
    expect(instagramProblems(post([cover, cover, jonz]))).toEqual(["A post has one cover."]);
  });

  it("counts the caption's hashtags against Instagram's 30", () => {
    const tags = (n: number) => Array.from({ length: n }, (_, i) => `#tag${i}`).join(" ");
    expect(instagramProblems(post([cover, jonz], tags(30)))).toEqual([]);
    expect(instagramProblems(post([cover, jonz], tags(31)))).toEqual(["The caption has more than 30 hashtags."]);
  });

  it("holds every line to the words rules: no chore app, no rota, no exclamation mark, no emoji", () => {
    expect(instagramProblems(post([cover, jonz], "The best chore app."))).toEqual(['Says "chore app".']);
    expect(instagramProblems(post([{ ...cover, line: "A cleaning rota" }, jonz]))).toEqual(['Says "rota".']);
    expect(instagramProblems(post([cover, { ...steps, foot: "Try it!" }, jonz]))).toEqual(["Has an exclamation mark."]);
    expect(instagramProblems(post([cover, jonz], "Fair \u{1F9F9}"))).toEqual(["Has an emoji."]);
  });

  it("doesn't take rotate or rotation for rota", () => {
    expect(instagramProblems(post([cover, jonz], "Rotate the jobs, or the rotation evens out."))).toEqual([]);
  });
});

describe("instagramPictureUrl", () => {
  it("is the post's picture on jonz.app, with its last change so a changed post gets new addresses", () => {
    expect(instagramPictureUrl("abc", 2, "2026-12-14T10:00:00+00:00")).toBe("https://jonz.app/api/instagram/abc/2?v=2026-12-14T10%3A00%3A00%2B00%3A00");
  });
});
