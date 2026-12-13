import { describe, expect, it } from "vitest";

import { articlePicture, SIGN_PICTURES } from "./article-signs";
import { ARTICLE_SLUGS } from "./articles";

describe("an article's road sign", () => {
  it("carries a chore chart's housemates, one figure each", () => {
    expect(articlePicture("chore-chart-for-2-housemates")).toEqual({ picture: "people", count: 2 });
    expect(articlePicture("chore-chart-for-6-housemates")).toEqual({ picture: "people", count: 6 });
    expect(articlePicture("chore-chart-for-9-housemates")).toBeNull();
  });

  it("has a picture for each article the code names", () => {
    for (const slug of Object.values(ARTICLE_SLUGS)) expect(SIGN_PICTURES).toContain(articlePicture(slug)?.picture);
    expect(articlePicture("who-takes-the-bins-out")).toEqual({ picture: "bins-out", count: 1 });
  });

  it("has none yet for a new article, whose sign carries the J", () => {
    expect(articlePicture("a-new-article")).toBeNull();
  });
});
