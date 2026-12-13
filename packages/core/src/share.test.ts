import { describe, expect, it } from "vitest";

import { SIGN, SIGN_SMALL, signLegendSize, signLines, signParts, signSvg, signWidth } from "./mark";
import { offerCodeIn } from "./promotions";
import { articlePreview, articleSign, articlesPreview, articlesSign, escapeHtml, joinCodeIn, joinPreview, joinSign, offerPreview, offerSign, pagePreview, shareHtml } from "./share";

describe("a pasted link's card", () => {
  it("names the page, and the front door and anything unknown just Jonz", () => {
    expect(pagePreview("/today").title).toBe("Today · Jonz");
    expect(pagePreview("/house/wall/").title).toBe("The Wall · Jonz");
    expect(pagePreview("/week/record/abc?userId=1").title).toBe("Track record · Jonz");
    expect(pagePreview("/").title).toBe("Jonz");
    expect(pagePreview("/somewhere/else").title).toBe("Jonz");
  });

  it("opens the page it was pasted from, with the brand card", () => {
    expect(pagePreview("/house/pass")).toMatchObject({
      url: "https://jonz.app/house/pass",
      image: "https://jonz.app/og.png",
    });
    expect(pagePreview("/").url).toBe("https://jonz.app");
  });

  it("says what the free chore split does, as it's open to anyone", () => {
    expect(pagePreview("/tools/chore-split")).toMatchObject({
      title: "Fair chore split · Jonz",
      description: expect.stringContaining("free chore split"),
      url: "https://jonz.app/tools/chore-split",
    });
    expect(pagePreview("/today").description).toBe(pagePreview("/").description);
  });

  it("says what the free house rules maker does, as it's open to anyone", () => {
    expect(pagePreview("/tools/house-rules")).toMatchObject({
      title: "House rules maker · Jonz",
      description: expect.stringContaining("housemate or roommate agreement"),
      url: "https://jonz.app/tools/house-rules",
    });
  });

  it("gives the articles and each article their own sign, title and line, now the site serves them", () => {
    const article = {
      slug: "split-chores-fairly-with-housemates",
      title: "How to split chores fairly with housemates",
      name: "Split chores fairly",
      meta: "Points, turns and a weekly deal",
      about: "Weigh each chore in points, then deal them out each week.",
      topic: "sharing",
      writtenOn: "2026-12-12",
      updatedOn: null,
    };
    expect(articleSign(article)).toEqual({ legend: "Split chores fairly", plate: "Points, turns and a weekly deal." });
    expect(articleSign(null)).toEqual(articlesSign(null));
    expect(articlesSign({ label: "Chore charts", count: 1 }).plate).toBe("1 article on Jonz.");
    expect(articlesSign({ label: "Chore charts", count: 5 }).plate).toBe("5 articles on Jonz.");
    expect(articlePreview(article, "2026-12-12")).toEqual({
      title: "How to split chores fairly with housemates · Jonz",
      description: "Weigh each chore in points, then deal them out each week.",
      url: "https://jonz.app/articles/split-chores-fairly-with-housemates",
      image: "https://jonz.app/api/og/article/split-chores-fairly-with-housemates?v=2026-12-12",
      imageAlt: "Split chores fairly: Points, turns and a weekly deal",
    });
    expect(articlesPreview(null)).toMatchObject({ title: "Articles · Jonz", url: "https://jonz.app/articles", image: "https://jonz.app/api/og/articles" });
    expect(articlesPreview({ id: "charts", label: "Chore charts", count: 5 })).toMatchObject({
      title: "Chore charts, Articles · Jonz",
      url: "https://jonz.app/articles?topic=charts",
      image: "https://jonz.app/api/og/articles?topic=charts&n=5",
    });
  });

  it("takes the Articles page's title and lines from the site's settings, keeping the code's for what they leave out", () => {
    const own = { title: "House articles · Jonz", about: "Answers for a shared house.", lead: "Plain answers." };
    expect(articlesPreview(null, own)).toMatchObject({ title: "House articles · Jonz", description: "Answers for a shared house." });
    expect(articlesPreview(null, { lead: "Plain answers." })).toMatchObject({ title: "Articles · Jonz", description: "Plain answers." });
    expect(articlesPreview({ id: "charts", label: "Chore charts", count: 5 }, own)).toMatchObject({
      title: "Chore charts, Articles · Jonz",
      description: "5 articles on Jonz. Plain answers.",
    });
  });

  it("finds a join link's code, and nothing in any other path", () => {
    expect(joinCodeIn("/join/TRC4QX7M")).toBe("TRC4QX7M");
    expect(joinCodeIn("/join/trc4qx7m/")).toBe("trc4qx7m");
    expect(joinCodeIn("/join")).toBeNull();
    expect(joinCodeIn("/join/A/B")).toBeNull();
    expect(joinCodeIn("/today")).toBeNull();
  });

  it("names a join link's house and how many live there, with a card drawn for it", () => {
    expect(joinPreview("TRC4QX7M", { name: "The Terrace", members: 4, kind: "housemates" })).toEqual({
      title: "Join The Terrace on Jonz",
      description: "4 housemates. Sign in to join and get your Johns.",
      url: "https://jonz.app/join/TRC4QX7M",
      image: "https://jonz.app/api/og/join/TRC4QX7M",
      imageAlt: "Join The Terrace on Jonz",
    });
    expect(joinPreview("TRC4QX7M", { name: "Flat 3", members: 1, kind: "housemates" }).description).toMatch(/^1 housemate\./);
  });

  it("can keep the house out of it, and says so when a code opens nothing", () => {
    expect(joinPreview("TRC4QX7M", { name: "The Terrace", members: 4, kind: "housemates" }, false).title).toBe("You’re invited to a house on Jonz");
    expect(joinPreview("TRC4QX7M", null).title).toBe("This invite has expired");
  });

  it("posts the house's own name on its sign, and the brand's when it's kept out or gone", () => {
    expect(joinSign({ name: "The Terrace", members: 4, kind: "housemates" })).toEqual({ legend: "The Terrace", plate: "Join 4 housemates on Jonz." });
    expect(joinSign({ name: "Flat 3", members: 1, kind: "housemates" }).plate).toBe("Join 1 housemate on Jonz.");
    expect(joinSign({ name: "The Terrace", members: 4, kind: "housemates" }, false)).toEqual({ legend: "Jonz", plate: "You're invited to a house." });
    expect(joinSign(null).legend).toBe("Invite expired");
  });

  it("escapes what a house's admin typed", () => {
    expect(escapeHtml(`"><script>alert('x')</script>&`)).toBe("&quot;&gt;&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;&amp;");
    const html = shareHtml(joinPreview("TRC4QX7M", { name: `<b>"Flat"</b>`, members: 2, kind: "housemates" }));
    expect(html).not.toContain("<b>");
    expect(html).toContain('<meta property="og:title" content="Join &lt;b&gt;&quot;Flat&quot;&lt;/b&gt; on Jonz" />');
    expect(html).toContain('<meta property="og:image" content="https://jonz.app/api/og/join/TRC4QX7M" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });
});

describe("the sign", () => {
  it("centres the J in the frame, at both masters", () => {
    for (const master of [SIGN, SIGN_SMALL]) {
      const { j } = signParts(master);
      const [, dx, dy] = /translate\(([\d.-]+) ([\d.-]+)\)/.exec(j.transform)!.map(Number);
      // The J's ink spans x 168–323 and y 162–385: its middle lands on 256.
      expect(dx + 245.5 * master.j.scale).toBeCloseTo(256, 2);
      expect(dy + 273.5 * master.j.scale).toBeCloseTo(256, 2);
    }
  });

  it("draws the J at its stroke whatever the scale", () => {
    expect(signParts(SIGN).j.stroke * SIGN.j.scale).toBeCloseTo(46, 2);
  });

  it("draws a tile only when asked, and shrinks into the safe zone", () => {
    expect(signSvg({ ink: "#000" })).not.toContain('width="512" height="512"');
    expect(signSvg({ ink: "#000", ground: "#f3aa00", radius: 112 })).toContain('rx="112" fill="#f3aa00"');
    expect(signSvg({ ink: "#000", safe: 0.78 })).toContain("scale(0.78)");
  });

  it("sizes a card's sign to its words: short names sit on a shorter sign, long ones wrap on the widest", () => {
    expect(signWidth("Flat 3", "Join 4 housemates on Jonz.")).toBeLessThan(1056);
    expect(signWidth("The Terrace", "Join 4 housemates on Jonz.")).toBeGreaterThan(signWidth("Flat 3", "Join 4 housemates on Jonz."));
    expect(signWidth("The Big Shared House on Wellington Road", "x")).toBeLessThanOrEqual(1056);
    expect(signWidth("The Big Shared House on Wellington Road", "x")).toBeGreaterThan(signWidth("Flat 3", "x"));
    expect(signWidth("x", "A plate line so long that it needs the widest sign there is to hold it.")).toBe(1056);
    expect(signWidth("J", "x")).toBe(640);
    expect(signLegendSize("Jonz")).toBeGreaterThan(signLegendSize("The Big Shared House on Wellington Road"));
  });

  it("shares a long legend's words evenly between its lines, and keeps a short one on one", () => {
    expect(signLines("Jonz")).toEqual(["Jonz"]);
    expect(signLines("Chore chart for 4 housemates")).toEqual(["Chore chart for", "4 housemates"]);
    expect(signLines("The Big Shared House on Wellington Road")).toEqual(["The Big", "Shared House on", "Wellington Road"]);
  });
});

describe("an offer link's card", () => {
  const half = { live: true, legend: "Half off", plate: "Your House Pass, a gift from Jonz.", title: "Half off your House Pass", sentence: "Half off your first payment." };

  it("finds the code in the link, upper-cased, and nothing that can't be one", () => {
    expect(offerCodeIn("/offer/friends2026")).toBe("FRIENDS2026");
    expect(offerCodeIn("/offer/HALF/")).toBe("HALF");
    expect(offerCodeIn("/offer/no")).toBeNull();
    expect(offerCodeIn("/offer/<script>")).toBeNull();
    expect(offerCodeIn("/offer/HALF/more")).toBeNull();
    expect(offerCodeIn("/join/HALF")).toBeNull();
  });

  it("shows the offer on the sign, and Offer ended once it isn't live", () => {
    expect(offerSign(half)).toEqual({ legend: "Half off", plate: "Your House Pass, a gift from Jonz." });
    expect(offerSign({ ...half, live: false }).legend).toBe("Offer ended");
    expect(offerSign(null)).toEqual({ legend: "Offer ended", plate: "Ask for a new link." });
  });

  it("titles the card with what it gives and points at its own picture", () => {
    const card = offerPreview("HALF", half);
    expect(card.title).toBe("Half off your House Pass");
    expect(card.description).toBe("Half off your first payment.");
    expect(card.url).toBe("https://jonz.app/offer/HALF");
    expect(card.image).toBe("https://jonz.app/api/og/offer/HALF");
    expect(offerPreview("GONE", null).title).toBe("This offer has ended");
    expect(offerPreview("HALF", { ...half, live: false }).description).toBe("Ask for a new link.");
  });
});
