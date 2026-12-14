import { describe, expect, it } from "vitest";

import { apiUrl } from "@/lib/api";
import { articlesFeed, sitemapEntries } from "@/lib/feed";

import { sampleArticles } from "./sample-articles";
import { sampleGuide } from "./sample-guide";

const ALL = sampleArticles();

describe("the site's own files", () => {
  it("lists the app's public pages, the open guide and its pages, the articles and each article with the day it changed", () => {
    const entries = sitemapEntries([{ ...ALL[0]!, updatedOn: "2026-12-20" }, ALL[1]!], sampleGuide());
    expect(entries).toContainEqual({ path: "/guide" });
    expect(entries).toContainEqual({ path: "/guide/fair-shares" });
    expect(entries).not.toContainEqual({ path: "/guide/family" });
    expect(entries[0]).toEqual({ path: "/" });
    expect(entries).toContainEqual({ path: "/articles" });
    expect(entries).toContainEqual({ path: "/help" });
    expect(entries).toContainEqual({ path: `/articles/${ALL[0]!.slug}`, lastmod: "2026-12-20" });
    expect(entries).toContainEqual({ path: `/articles/${ALL[1]!.slug}`, lastmod: ALL[1]!.writtenOn });
  });

  it("gives feed readers every article, its day and line, with what XML can't hold escaped", () => {
    const feed = articlesFeed([{ ...ALL[0]!, title: "Bins & <bags>" }]);
    expect(feed).toContain("<title>Bins &amp; &lt;bags&gt;</title>");
    expect(feed).toContain(`<link>https://jonz.app/articles/${ALL[0]!.slug}</link>`);
    expect(feed).toContain("<pubDate>Sat, 12 Dec 2026 00:00:00 GMT</pubDate>");
  });
});

describe("where the site reads the articles", () => {
  it("asks this laptop's API, production's, or staging's, as the build is", () => {
    expect(apiUrl({ JONZ_API_URL: "http://127.0.0.1:3205/" })).toBe("http://127.0.0.1:3205");
    expect(apiUrl({ VERCEL_ENV: "production" })).toBe("https://api.jonz.app");
    expect(apiUrl({ VERCEL_ENV: "preview" })).toBe("https://api.staging.jonz.app");
    expect(apiUrl({})).toBe("http://localhost:3205");
  });
});
