import { describe, expect, it } from "vitest";

import { accountId, graph, InstagramError, publishCarousel, renewToken } from "@/lib/instagram/graph";
import { pretendInstagram } from "@/tests/support/instagram";

// Posting on Jonz's Instagram (lib/instagram/graph.ts), against a pretend
// Instagram: the calls a carousel takes, waiting for the pictures, and
// Instagram's refusals as errors. Which token is used is
// tests/db/instagram.test.ts.

const PICTURES = ["https://jonz.app/api/instagram/p/1?v=1", "https://jonz.app/api/instagram/p/2?v=1", "https://jonz.app/api/instagram/p/3?v=1"];

describe("posting a carousel", () => {
  it("makes a container per picture, then the carousel with the caption, then publishes it and reads its link", async () => {
    const pretend = pretendInstagram();
    const call = graph("token-1", pretend.io);
    const user = await accountId(call);
    const out = await publishCarousel({ call, user }, { pictures: PICTURES, caption: "Share by points." }, pretend.io);

    expect(out).toEqual({ mediaId: "media-1", permalink: "https://www.instagram.com/p/Jonz123/" });
    const posts = pretend.calls.filter((c) => c.method === "POST");
    expect(posts.slice(0, 3).map((c) => [c.path, c.fields.image_url, c.fields.is_carousel_item])).toEqual(PICTURES.map((url) => [`${user}/media`, url, "true"]));
    expect(posts[3]).toMatchObject({ path: `${user}/media`, fields: { media_type: "CAROUSEL", children: "container-1,container-2,container-3", caption: "Share by points." } });
    expect(posts[4]).toMatchObject({ path: `${user}/media_publish`, fields: { creation_id: "container-4" } });
    expect(pretend.calls.every((c) => c.fields.access_token === "token-1")).toBe(true);
  });

  it("waits while Instagram is still getting a picture ready", async () => {
    const pretend = pretendInstagram({ statuses: ["IN_PROGRESS", "IN_PROGRESS", "FINISHED"] });
    const call = graph("token-1", pretend.io);
    await publishCarousel({ call, user: "1" }, { pictures: PICTURES.slice(0, 2), caption: "x" }, pretend.io);
    // Two waits for each of the two pictures and the carousel.
    expect(pretend.waits()).toBe(6);
  });

  it("gives up on a picture Instagram couldn't use, before publishing anything", async () => {
    const pretend = pretendInstagram({ statuses: ["ERROR"] });
    const call = graph("token-1", pretend.io);
    await expect(publishCarousel({ call, user: "1" }, { pictures: PICTURES, caption: "x" }, pretend.io)).rejects.toThrow("Instagram couldn't use a picture (error)");
    expect(pretend.calls.some((c) => c.path.endsWith("media_publish"))).toBe(false);
  });

  it("gives up when Instagram takes too long, so it stays inside the request's minute", async () => {
    const pretend = pretendInstagram({ statuses: ["IN_PROGRESS"] });
    const call = graph("token-1", pretend.io);
    await expect(publishCarousel({ call, user: "1" }, { pictures: PICTURES.slice(0, 2), caption: "x" }, pretend.io)).rejects.toThrow("took too long");
    expect(pretend.waits()).toBe(30);
  });

  it("says Instagram's own refusal, with its code", async () => {
    const pretend = pretendInstagram({ refusePublish: "The caption is too long" });
    const call = graph("token-1", pretend.io);
    const refused = await publishCarousel({ call, user: "1" }, { pictures: PICTURES, caption: "x" }, pretend.io).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(InstagramError);
    expect(refused).toMatchObject({ message: "The caption is too long", code: 9 });
  });
});

describe("the account's token", () => {
  it("names the account it works for", async () => {
    expect(await accountId(graph("token-1", pretendInstagram().io))).toBe("17841400000000000");
  });

  it("is refused with code 190 when it no longer works", async () => {
    const pretend = pretendInstagram({ refuseToken: "old" });
    await expect(accountId(graph("old", pretend.io))).rejects.toMatchObject({ code: 190 });
  });

  it("is renewed for another 60 days with ig_refresh_token", async () => {
    const pretend = pretendInstagram();
    expect(await renewToken(graph("token-1", pretend.io))).toBe("renewed-token-1");
    expect(pretend.calls[0]).toEqual({ method: "GET", path: "refresh_access_token", fields: { grant_type: "ig_refresh_token", access_token: "token-1" } });
  });
});
