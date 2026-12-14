import { beforeEach, describe, expect, it, vi } from "vitest";

import * as sitemap from "@/app/sitemap.xml/route";
import { readArticles } from "@/lib/api";

import { sampleArticles } from "./sample-articles";

vi.mock("@/lib/api", () => ({ readArticles: vi.fn() }));

const read = vi.mocked(readArticles);

// In braces: a function handed back from beforeEach is run after each test.
beforeEach(() => {
  read.mockReset();
});

describe("jonz.app/sitemap.xml", () => {
  it("is drawn when it's asked for, never written out at the build, so a newly published article is in it", () => {
    expect(sitemap.dynamic).toBe("force-dynamic");
    expect("revalidate" in sitemap).toBe(false);
  });

  it("lists every article the API gives, kept a minute at the edge", async () => {
    const [article] = sampleArticles();
    read.mockResolvedValue([{ ...article!, snippet: null }]);
    const response = await sitemap.GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=600");
    expect(await response.text()).toContain(`<loc>https://jonz.app/articles/${article!.slug}</loc>`);
  });

  it("answers 503, kept nowhere, when the API can't answer, so a search engine keeps the last one", async () => {
    read.mockImplementation(async () => {
      throw new Error("/api/articles answered 500");
    });
    const response = await sitemap.GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
