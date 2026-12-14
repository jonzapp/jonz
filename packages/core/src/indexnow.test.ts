import { describe, expect, it } from "vitest";

import { changedPages, INDEXNOW_KEY, indexNowRequest } from "./indexnow";

const page = (slug: string) => `https://jonz.app/articles/${slug}`;
const LIST = "https://jonz.app/articles";

describe("the pages a save changed", () => {
  it("names a newly published article and the list it's on", () => {
    expect(changedPages(null, { slug: "bins", state: "published" })).toEqual([page("bins"), LIST]);
    expect(changedPages({ slug: "bins", state: "draft" }, { slug: "bins", state: "published" })).toEqual([page("bins"), LIST]);
  });

  it("names a published article that changed, once, and its old address when it moved", () => {
    expect(changedPages({ slug: "bins", state: "published" }, { slug: "bins", state: "published" })).toEqual([page("bins"), LIST]);
    expect(changedPages({ slug: "bins", state: "published" }, { slug: "the-bins", state: "published" })).toEqual([page("the-bins"), page("bins"), LIST]);
  });

  it("names an article taken off, archived or back to a draft, at the address it had", () => {
    expect(changedPages({ slug: "bins", state: "published" }, { slug: "bins", state: "archived" })).toEqual([page("bins"), LIST]);
    expect(changedPages({ slug: "bins", state: "published" }, { slug: "the-bins", state: "draft" })).toEqual([page("the-bins"), page("bins"), LIST]);
  });

  it("names nothing for a draft or an archived article that didn't show before either", () => {
    expect(changedPages(null, { slug: "bins", state: "draft" })).toEqual([]);
    expect(changedPages({ slug: "bins", state: "archived" }, { slug: "bins", state: "draft" })).toEqual([]);
    expect(changedPages({ slug: "bins", state: "draft" }, { slug: "bins", state: "archived" })).toEqual([]);
  });
});

describe("what IndexNow is sent", () => {
  it("names the site by its host, with the key and every page", () => {
    expect(indexNowRequest([page("bins"), LIST])).toEqual({ host: "jonz.app", key: INDEXNOW_KEY, urlList: [page("bins"), LIST] });
    expect(indexNowRequest([])).toMatchObject({ urlList: [] });
  });

  it("keeps a key IndexNow takes: 8 to 128 letters, digits and dashes", () => {
    expect(INDEXNOW_KEY).toMatch(/^[A-Za-z0-9-]{8,128}$/);
  });
});
