import { afterEach, describe, expect, it, vi } from "vitest";

import { passesBotCheck, shotsOf, siteReportOf, visitorIp } from "@/lib/site-report";

// The site's /report form as the API reads it (lib/site-report.ts): which
// field is wrong, which screenshots it takes, and the bot check with and
// without the secret. Taking the report is tests/db/site-reports.test.ts.

function form(fields: Record<string, string>, files: File[] = []) {
  const f = new FormData();
  for (const [name, value] of Object.entries(fields)) f.set(name, value);
  for (const file of files) f.append("shots", file);
  return f;
}

const REPORT = { kind: "problem", words: "The chore split page won't load.", email: "sam@example.com", token: "t", page: "/articles" };
const jpeg = (size = 10) => new File([new Uint8Array([0xff, 0xd8, 0xff, ...new Array(size).fill(0)])], "a.jpg", { type: "image/jpeg" });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a report from the site's form", () => {
  it("reads its fields, the address trimmed", () => {
    expect(siteReportOf(form({ ...REPORT, email: " sam@example.com " }))).toEqual(REPORT);
    expect(siteReportOf(form({ ...REPORT, page: "" }))).toEqual({ ...REPORT, page: undefined });
  });

  it("says which field is wrong", () => {
    expect(siteReportOf(form({ ...REPORT, kind: "rant" }))).toEqual({ wrong: "report_kind" });
    expect(siteReportOf(form({ ...REPORT, words: "   " }))).toEqual({ wrong: "report_words" });
    expect(siteReportOf(form({ ...REPORT, words: "x".repeat(2001) }))).toEqual({ wrong: "report_words" });
    expect(siteReportOf(form({ ...REPORT, email: "sam" }))).toEqual({ wrong: "report_email" });
    const { email: _none, ...noEmail } = REPORT;
    expect(siteReportOf(form(noEmail))).toEqual({ wrong: "report_email" });
  });

  it("takes up to three JPEG screenshots, and nothing else", async () => {
    expect(await shotsOf(form(REPORT))).toEqual([]);
    expect(await shotsOf(form(REPORT, [jpeg(), jpeg()]))).toHaveLength(2);
    expect(await shotsOf(form(REPORT, [jpeg(), jpeg(), jpeg(), jpeg()]))).toBeNull();
    expect(await shotsOf(form(REPORT, [new File(["<svg/>"], "a.svg", { type: "image/svg+xml" })]))).toBeNull();
    expect(await shotsOf(form(REPORT, [jpeg(4 * 1024 * 1024)]))).toBeNull();
  });

  it("reads the visitor's address from the first forwarded one", () => {
    expect(visitorIp(new Request("http://x", { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" } }))).toBe("203.0.113.9");
    expect(visitorIp(new Request("http://x"))).toBeNull();
  });
});

describe("the bot check", () => {
  it("lets a report in unchecked only off production, when there's no secret", async () => {
    vi.stubEnv("TURNSTILE_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await passesBotCheck("t", null)).toBe(true);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await passesBotCheck("t", null)).toBe(false);
  });

  it("asks Cloudflare with the secret, the token and the visitor's address", async () => {
    vi.stubEnv("TURNSTILE_SECRET", "secret");
    const asked = vi.fn(async (_url: string, init: RequestInit) => {
      const body = init.body as URLSearchParams;
      return Response.json({ success: body.get("response") === "good" && body.get("remoteip") === "203.0.113.9" });
    });
    vi.stubGlobal("fetch", asked);
    expect(await passesBotCheck("good", "203.0.113.9")).toBe(true);
    expect(await passesBotCheck("bad", "203.0.113.9")).toBe(false);
    expect(asked.mock.calls[0][0]).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect(await passesBotCheck("good", null)).toBe(false);
  });
});
