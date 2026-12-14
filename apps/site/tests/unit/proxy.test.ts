import { SIGNED_IN_COOKIE } from "@app/core";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "../../proxy";

const visit = (headers: Record<string, string>) => proxy(new NextRequest("https://jonz.app/?ref=reddit", { headers }));

describe("the front door's proxy", () => {
  it("sends someone signed in on this browser on to /today", () => {
    const answer = visit({ cookie: `${SIGNED_IN_COOKIE}=1` });
    expect(answer.status).toBe(307);
    expect(answer.headers.get("location")).toBe("https://jonz.app/today");
  });

  it("serves the front door in the browser's first language, keeping the link's tags", () => {
    expect(visit({ "accept-language": "fr-CA,fr;q=0.9,en;q=0.8" }).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/fr?ref=reddit");
    expect(visit({ "accept-language": "en-GB,fr;q=0.5" }).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/en?ref=reddit");
    expect(visit({}).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/en?ref=reddit");
  });
});

describe("Report a problem's proxy", () => {
  const report = (headers: Record<string, string>) => proxy(new NextRequest("https://jonz.app/report", { headers }));

  it("serves it in the browser's language, to someone signed in too", () => {
    expect(report({ "accept-language": "fr-FR" }).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/fr/report");
    expect(report({}).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/en/report");
    const signedIn = report({ cookie: `${SIGNED_IN_COOKIE}=1` });
    expect(signedIn.status).toBe(200);
    expect(signedIn.headers.get("x-middleware-rewrite")).toBe("https://jonz.app/en/report");
  });
});

describe("Pricing's proxy", () => {
  const pricing = (path: string, headers: Record<string, string>) => proxy(new NextRequest(`https://jonz.app${path}`, { headers })).headers.get("x-middleware-rewrite");

  it("serves it in the browser's language and the money a house where the visit comes from would keep", () => {
    expect(pricing("/pricing", { "accept-language": "en-US", "x-vercel-ip-country": "US" })).toBe("https://jonz.app/en/pricing/usd");
    expect(pricing("/pricing", { "accept-language": "fr-CA", "x-vercel-ip-country": "CA" })).toBe("https://jonz.app/fr/pricing/cad");
    expect(pricing("/pricing", { "x-vercel-ip-country": "DE" })).toBe("https://jonz.app/en/pricing/eur");
  });

  it("starts in pounds from anywhere else, as a new house does", () => {
    expect(pricing("/pricing", { "x-vercel-ip-country": "JP" })).toBe("https://jonz.app/en/pricing/gbp");
    expect(pricing("/pricing", {})).toBe("https://jonz.app/en/pricing/gbp");
  });

  it("serves the currency picked on the page over the country, and ignores one it hasn't got", () => {
    expect(pricing("/pricing?in=eur", { "x-vercel-ip-country": "US" })).toBe("https://jonz.app/en/pricing/eur?in=eur");
    expect(pricing("/pricing?in=yen", { "x-vercel-ip-country": "US" })).toBe("https://jonz.app/en/pricing/usd?in=yen");
  });

  it("serves it to someone signed in too", () => {
    const signedIn = proxy(new NextRequest("https://jonz.app/pricing", { headers: { cookie: `${SIGNED_IN_COOKIE}=1`, "x-vercel-ip-country": "GB" } }));
    expect(signedIn.status).toBe(200);
    expect(signedIn.headers.get("x-middleware-rewrite")).toBe("https://jonz.app/en/pricing/gbp");
  });
});

describe("the open guide's proxy", () => {
  const guide = (path: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`https://jonz.app${path}`, { headers }));

  it("serves the guide and each page in the browser's language", () => {
    expect(guide("/guide", { "accept-language": "fr-FR" }).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/fr/guide");
    expect(guide("/guide/fair-shares").headers.get("x-middleware-rewrite")).toBe("https://jonz.app/en/guide/fair-shares");
  });

  it("sends someone signed in on this browser to their house's own guide, at the same page", () => {
    const signedIn = { cookie: `${SIGNED_IN_COOKIE}=1` };
    expect(guide("/guide", signedIn).headers.get("location")).toBe("https://jonz.app/house/guide");
    expect(guide("/guide/fair-shares", signedIn).headers.get("location")).toBe("https://jonz.app/house/guide/fair_shares");
    expect(guide("/guide/nothing", signedIn).headers.get("location")).toBe("https://jonz.app/house/guide");
  });

  it("moves a page's old address, as the app wrote it, to its new one for good", () => {
    const old = guide("/guide/late_and_missed");
    expect(old.status).toBe(308);
    expect(old.headers.get("location")).toBe("https://jonz.app/guide/late-and-missed");
  });
});
