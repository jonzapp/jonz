import { readFileSync } from "node:fs";

import { INDEXNOW_ENDPOINT, INDEXNOW_KEY } from "@app/core";
import { after } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { announce, sendToIndexNow } from "@/lib/indexnow";

// Telling search engines what changed (lib/indexnow.ts), against a pretend
// IndexNow: what's sent, what counts as taken, and that only production
// tells. Which pages a save changed is tests/db/article-admin.test.ts.

vi.mock("next/server", () => ({ after: vi.fn() }));

const PAGES = ["https://jonz.app/articles/bins", "https://jonz.app/articles"];

/** A pretend IndexNow that answers with this status, keeping what it was sent. */
function indexNow(status: number) {
  return vi.fn<typeof fetch>(async () => new Response(null, { status }));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(after).mockReset();
  vi.restoreAllMocks();
});

describe("sending IndexNow the pages", () => {
  it("posts the site, its key and the pages as JSON to IndexNow", async () => {
    const send = indexNow(200);
    expect(await sendToIndexNow(PAGES, send)).toBe(true);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe(INDEXNOW_ENDPOINT);
    expect(init).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" } });
    expect(JSON.parse(init!.body as string)).toEqual({ host: "jonz.app", key: INDEXNOW_KEY, urlList: PAGES });
  });

  it("counts 202 as taken (the key is still being checked), and a refusal or no answer as not, without throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendToIndexNow(PAGES, indexNow(202))).toBe(true);
    expect(await sendToIndexNow(PAGES, indexNow(403))).toBe(false);
    const down = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await sendToIndexNow(PAGES, down)).toBe(false);
  });
});

describe("announcing what a save changed", () => {
  it("tells IndexNow after the answer has gone, from production only", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    announce(PAGES);
    expect(after).toHaveBeenCalledTimes(1);
    announce([]);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("tells nobody from staging or a laptop", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    announce(PAGES);
    vi.stubEnv("VERCEL_ENV", "");
    announce(PAGES);
    expect(after).not.toHaveBeenCalled();
  });

  it("keeps the key where IndexNow looks for it: jonz.app/<key>.txt, in the web build's public files", () => {
    const file = new URL(`../../../client/public/${INDEXNOW_KEY}.txt`, import.meta.url);
    expect(readFileSync(file, "utf8")).toBe(INDEXNOW_KEY);
  });
});
