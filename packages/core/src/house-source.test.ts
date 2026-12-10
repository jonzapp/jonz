import { describe, expect, it } from "vitest";

import { analyticsUrl, firstTouch, HouseSource, PATH_MAX, publicPath, TAG_MAX } from "./house-source";

const OWN = ["jonz.app", "staging.jonz.app", "localhost"];
const touch = (href: string, referrer = "") => firstTouch({ href, referrer, ownHosts: OWN });

describe("publicPath", () => {
  it("swaps join, offer and approval codes, and ids, for what they are", () => {
    expect(publicPath("/join/TRC4QX7M")).toBe("/join/[joinCode]");
    expect(publicPath("/offer/SPRING26")).toBe("/offer/[offerCode]");
    expect(publicPath("/approve/7d6f0e4a-1b2c-4d5e-8f90-123456789abc")).toBe("/approve/[approvalId]");
    expect(publicPath("/house/people/7d6f0e4a-1b2c-4d5e-8f90-123456789abc")).toBe("/house/people/[id]");
    expect(publicPath("/admin/audit/12345")).toBe("/admin/audit/[id]");
  });

  it("keeps words, and leaves the query and fragment out", () => {
    expect(publicPath("/house/guide/standings?x=1#top")).toBe("/house/guide/standings");
    expect(publicPath("/")).toBe("/");
    expect(publicPath("")).toBe("/");
  });
});

describe("firstTouch", () => {
  it("reads the link's ref and campaign tags, in lower case", () => {
    expect(touch("https://jonz.app/?ref=Reddit&utm_source=Reddit&utm_medium=social&utm_campaign=Launch")).toEqual({
      ref: "reddit",
      utmSource: "reddit",
      utmMedium: "social",
      utmCampaign: "launch",
      landing: "/",
    });
  });

  it("names the site that sent them by its host, without www", () => {
    expect(touch("https://jonz.app/", "https://www.google.com/")).toEqual({ referrer: "google.com", landing: "/" });
    expect(touch("https://jonz.app/tools", "https://old.reddit.com/r/roommates/comments/abc")).toEqual({ referrer: "old.reddit.com", landing: "/tools" });
  });

  it("doesn't count a page here as where they came from", () => {
    expect(touch("https://jonz.app/house/new", "https://jonz.app/")).toEqual({ landing: "/house/new" });
    expect(touch("https://staging.jonz.app/", "https://www.jonz.app/")).toEqual({ landing: "/" });
  });

  it("is only the landing page when nothing sent them, or the referrer isn't an address", () => {
    expect(touch("https://jonz.app/")).toEqual({ landing: "/" });
    expect(touch("https://jonz.app/", "not a url")).toEqual({ landing: "/" });
    expect(touch("https://jonz.app/?ref=%20%20")).toEqual({ landing: "/" });
  });

  it("keeps a join code out of the landing page", () => {
    expect(touch("https://jonz.app/join/TRC4QX7M?ref=poster")).toEqual({ ref: "poster", landing: "/join/[joinCode]" });
  });

  it("cuts a long tag or path to size, so the house still starts", () => {
    const long = "x".repeat(500);
    const source = touch(`https://jonz.app/${long}?utm_campaign=${long}`);
    expect(source.utmCampaign).toHaveLength(TAG_MAX);
    expect(source.landing).toHaveLength(PATH_MAX);
    expect(HouseSource.safeParse(source).success).toBe(true);
  });
});

describe("analyticsUrl", () => {
  it("keeps the page and the link's tags, and nothing else from the query", () => {
    expect(analyticsUrl("https://jonz.app/signin?next=%2Fhouse&code=abc&ref=hn&utm_source=hn")).toBe("https://jonz.app/signin?ref=hn&utm_source=hn");
    expect(analyticsUrl("https://jonz.app/week")).toBe("https://jonz.app/week");
  });

  it("takes codes and ids out of the path", () => {
    expect(analyticsUrl("https://jonz.app/join/TRC4QX7M")).toBe("https://jonz.app/join/[joinCode]");
    expect(analyticsUrl("https://jonz.app/house/people/7d6f0e4a-1b2c-4d5e-8f90-123456789abc")).toBe("https://jonz.app/house/people/[id]");
  });

  it("doesn't count the owner's admin pages", () => {
    expect(analyticsUrl("https://jonz.app/admin")).toBeNull();
    expect(analyticsUrl("https://jonz.app/admin/houses/7d6f0e4a-1b2c-4d5e-8f90-123456789abc")).toBeNull();
    expect(analyticsUrl("https://jonz.app/administrator")).toBe("https://jonz.app/administrator");
  });
});
