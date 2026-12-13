import { describe, expect, it } from "vitest";

import { articlePicture, SIGN_PICTURES } from "./article-signs";
import { ARTICLE_SLUGS } from "./articles";

describe("an article's road sign", () => {
  it("carries a few housemates on the chore chart, which is for 2 to 6", () => {
    expect(articlePicture(ARTICLE_SLUGS.chart)).toEqual({ picture: "people", count: 3 });
    expect(articlePicture("chore-chart-for-4-housemates")).toBeNull();
  });

  it("has a picture for each article the code names", () => {
    for (const slug of Object.values(ARTICLE_SLUGS)) expect(SIGN_PICTURES).toContain(articlePicture(slug)?.picture);
    expect(articlePicture("who-takes-the-bins-out")).toEqual({ picture: "bins-out", count: 1 });
  });

  it("has none yet for a new article, whose sign carries the J", () => {
    expect(articlePicture("a-new-article")).toBeNull();
  });
});
