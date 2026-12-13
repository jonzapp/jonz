import { describe, expect, it } from "vitest";

import { cameFrom, reportWords, shotSize } from "@/lib/report";

describe("the report form's words", () => {
  it("uses the app's own kinds and buttons, in the page's language", () => {
    const en = reportWords("en");
    expect(en.kinds.problem).toMatchObject({ label: "Problem", send: "Send report", ask: "What happened?" });
    expect(en.kinds.idea.send).toBe("Send idea");
    expect(en.removeShot[2]).toBe("Take out screenshot 3");
    expect(en.sentBody).toEqual(["We read every one, and reply to ", "."]);
    expect(reportWords("fr").email).toBe("Ton e-mail");
  });
});

describe("a screenshot's size", () => {
  it("shrinks the longest side to the edge, keeping its shape, and never grows a small one", () => {
    expect(shotSize(3200, 1600)).toEqual({ width: 1600, height: 800 });
    expect(shotSize(1179, 2556)).toEqual({ width: 738, height: 1600 });
    expect(shotSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(shotSize(0, 0)).toEqual({ width: 1, height: 1 });
  });
});

describe("where a report came from", () => {
  it("is the page's path on this site, and nothing from elsewhere", () => {
    expect(cameFrom("https://jonz.app/articles/who-takes-the-bins-out?x=1", "https://jonz.app/report")).toBe("/articles/who-takes-the-bins-out?x=1");
    expect(cameFrom("https://example.com/", "https://jonz.app/report")).toBeUndefined();
    expect(cameFrom("", "https://jonz.app/report")).toBeUndefined();
  });
});
