import { describe, expect, it } from "vitest";

import { nextGuideLink, openGuidePage, openGuideSections, openGuideWords } from "@/lib/guide";

import { sampleGuide } from "./sample-guide";

const GUIDE = sampleGuide();

describe("the open guide", () => {
  it("lists a house of housemates' pages by section, each at its address with its line", () => {
    const sections = openGuideSections(GUIDE, "en");
    expect(sections.map((s) => s.label)).toEqual(["Getting started", "How it works", "Money"]);
    expect(sections.flatMap((s) => s.links)).toEqual([
      { href: "/guide/today", title: "The today page", meta: "What today covers" },
      { href: "/guide/fair-shares", title: "The fair-shares page", meta: "What fair-shares covers" },
      { href: "/guide/stake", title: "The stake page", meta: "What stake covers" },
    ]);
  });

  it("finds a page by its address, but not a family's, nor one that isn't there", () => {
    expect(openGuidePage(GUIDE, "fair-shares", "en")?.id).toBe("fair_shares");
    expect(openGuidePage(GUIDE, "family", "en")).toBeNull();
    expect(openGuidePage(GUIDE, "deal", "en")).toBeNull();
    expect(openGuidePage(GUIDE, "../help", "en")).toBeNull();
  });

  it("tells a page with a new house's numbers, in dollars", () => {
    expect(openGuideWords(openGuidePage(GUIDE, "stake", "en")!, "en")).toBe("Everyone stakes $20 a month.");
  });

  it("points each page on to the next, and the last to none", () => {
    expect(nextGuideLink(GUIDE, GUIDE[0]!, "en")?.href).toBe("/guide/fair-shares");
    expect(nextGuideLink(GUIDE, openGuidePage(GUIDE, "stake", "en")!, "en")).toBeNull();
  });
});
