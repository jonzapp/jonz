import { describe, expect, it } from "vitest";

import {
  closeNotice,
  isLive,
  noticeFromRow,
  noticesFor,
  noticesInTurn,
  noticeState,
  Notice as NoticeSchema,
  noticeToShow,
  pruneClosed,
  safeNoticeLink,
  STATUS_RETURNS_AFTER_MS,
  type Notice,
} from "./notices";

const NOW = new Date("2026-11-02T12:00:00Z");

function notice(over: Partial<Notice>): Notice {
  return {
    id: "n1",
    kind: "news",
    title: "Hello",
    body: "",
    linkLabel: null,
    linkUrl: null,
    startsAt: "2026-11-01T00:00:00Z",
    endsAt: null,
    showsOn: "app",
    ...over,
  };
}

describe("when a notice is on", () => {
  it("is on from its start until its end, and open-ended without one", () => {
    expect(isLive(notice({}), NOW)).toBe(true);
    expect(isLive(notice({ startsAt: "2026-11-03T00:00:00Z" }), NOW)).toBe(false);
    expect(isLive(notice({ endsAt: "2026-11-02T12:00:00Z" }), NOW)).toBe(false);
    expect(isLive(notice({ endsAt: "2026-11-02T12:00:01Z" }), NOW)).toBe(true);
  });

  it("says whether it is showing, starts later or has ended", () => {
    expect(noticeState(notice({}), NOW)).toBe("live");
    expect(noticeState(notice({ startsAt: "2026-12-01T00:00:00Z" }), NOW)).toBe("scheduled");
    expect(noticeState(notice({ endsAt: "2026-11-01T06:00:00Z" }), NOW)).toBe("ended");
  });
});

describe("which notice shows", () => {
  const status = notice({ id: "s", kind: "status", startsAt: "2026-11-01T00:00:00Z" });
  const offer = notice({ id: "o", kind: "offer", startsAt: "2026-11-02T00:00:00Z" });
  const news = notice({ id: "n", kind: "news", startsAt: "2026-11-02T06:00:00Z" });

  it("shows one at a time: status before offers before news, whatever is newer", () => {
    expect(noticeToShow([news, offer, status], {}, NOW)?.id).toBe("s");
    expect(noticeToShow([news, offer], {}, NOW)?.id).toBe("o");
  });

  it("shows the newest of the same kind", () => {
    const older = notice({ id: "a", startsAt: "2026-10-30T00:00:00Z" });
    expect(noticeToShow([older, news], {}, NOW)?.id).toBe("n");
  });

  it("shows nothing when nothing is on", () => {
    expect(noticeToShow([notice({ endsAt: "2026-11-01T01:00:00Z" })], {}, NOW)).toBeNull();
    expect(noticeToShow([], {}, NOW)).toBeNull();
  });

  it("keeps an offer or news closed for good once closed, and shows the next one", () => {
    expect(noticeToShow([offer, news], { o: "2026-10-01T00:00:00Z" }, NOW)?.id).toBe("n");
    expect(noticeToShow([news], { n: "2026-11-02T07:00:00Z" }, NOW)).toBeNull();
  });

  it("brings a closed status back a day later while it is still on", () => {
    const justBefore = new Date(NOW.getTime() - STATUS_RETURNS_AFTER_MS + 1).toISOString();
    const aDayAgo = new Date(NOW.getTime() - STATUS_RETURNS_AFTER_MS).toISOString();
    expect(noticeToShow([status], { s: justBefore }, NOW)).toBeNull();
    expect(noticeToShow([status], { s: aDayAgo }, NOW)?.id).toBe("s");
  });
});

describe("the record of closed notices", () => {
  it("forgets notices that are no longer sent", () => {
    expect(pruneClosed({ a: "x", b: "y" }, [notice({ id: "b" })])).toEqual({ b: "y" });
  });

  it("notes when one is closed, forgetting any no longer sent", () => {
    const sent = [notice({ id: "b" }), notice({ id: "c" })];
    expect(closeNotice({ closed: { a: "x", b: "y" }, id: "c", notices: sent, now: NOW })).toEqual({ b: "y", c: NOW.toISOString() });
  });
});

describe("a notice from the database", () => {
  it("turns a row into a notice, and skips a kind this build doesn't know", () => {
    const row = {
      id: "r",
      kind: "offer",
      title: "Founding pass ends 30 Nov",
      body: "Lock in $49 for life.",
      link_label: "See the Pass",
      link_url: "/house/pass",
      starts_at: "2026-11-01T00:00:00Z",
      ends_at: "2026-11-30T23:59:00Z",
    };
    expect(noticeFromRow(row)).toEqual({
      id: "r",
      kind: "offer",
      title: "Founding pass ends 30 Nov",
      body: "Lock in $49 for life.",
      linkLabel: "See the Pass",
      linkUrl: "/house/pass",
      startsAt: "2026-11-01T00:00:00Z",
      endsAt: "2026-11-30T23:59:00Z",
      showsOn: "app",
    });
    expect(noticeFromRow({ ...row, kind: "party" })).toBeNull();
  });

  it("says where it shows, and takes one with no place, or one it doesn't know, as the app's", () => {
    const row = { id: "r", kind: "news", title: "New", body: "", link_label: null, link_url: null, starts_at: "2026-11-01T00:00:00Z", ends_at: null };
    expect(noticeFromRow({ ...row, shows_on: "site" })?.showsOn).toBe("site");
    expect(noticeFromRow({ ...row, shows_on: "both" })?.showsOn).toBe("both");
    expect(noticeFromRow(row)?.showsOn).toBe("app");
    expect(noticeFromRow({ ...row, shows_on: "moon" })?.showsOn).toBe("app");
  });

  it("reads a copy kept before notices had a place as the app's", () => {
    const old: Record<string, unknown> = { ...notice({}) };
    delete old.showsOn;
    expect(NoticeSchema.parse(old).showsOn).toBe("app");
  });
});

describe("where a notice shows", () => {
  it("gives the app its own and both, and the site its own and both", () => {
    const all = [notice({ id: "a", showsOn: "app" }), notice({ id: "s", showsOn: "site" }), notice({ id: "b", showsOn: "both" })];
    expect(noticesFor(all, "app").map((n) => n.id)).toEqual(["a", "b"]);
    expect(noticesFor(all, "site").map((n) => n.id)).toEqual(["s", "b"]);
    expect(noticesFor([], "site")).toEqual([]);
  });
});

describe("a notice's link", () => {
  it("allows a path in the app or https, and nothing else", () => {
    expect(safeNoticeLink("/house/pass")).toBe("/house/pass");
    expect(safeNoticeLink("/")).toBe("/");
    expect(safeNoticeLink("https://status.supabase.com")).toBe("https://status.supabase.com");
    expect(safeNoticeLink("//evil.example")).toBeNull();
    expect(safeNoticeLink("/\\evil.example")).toBeNull();
    expect(safeNoticeLink("http://example.com")).toBeNull();
    expect(safeNoticeLink("javascript:alert(1)")).toBeNull();
    expect(safeNoticeLink(null)).toBeNull();
  });
});

describe("notices in turn", () => {
  it("lists every notice that could show, the one to show first, leaving out closed and ended ones", () => {
    const news = notice({ id: "news", kind: "news" });
    const offer = notice({ id: "offer", kind: "offer" });
    const status = notice({ id: "status", kind: "status" });
    const ended = notice({ id: "ended", kind: "status", endsAt: "2026-11-02T00:00:00Z" });
    expect(noticesInTurn([news, offer, status, ended], {}, NOW).map((n) => n.id)).toEqual(["status", "offer", "news"]);
    expect(noticesInTurn([news, offer], { offer: NOW.toISOString() }, NOW).map((n) => n.id)).toEqual(["news"]);
    expect(noticesInTurn([], {}, NOW)).toEqual([]);
  });
});
