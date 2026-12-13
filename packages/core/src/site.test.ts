import { describe, expect, it } from "vitest";

import { everydayLanguage, siteLanguage } from "./site";

describe("the site's language", () => {
  it("is the browser's first language, when Jonz has it", () => {
    expect(siteLanguage("fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(siteLanguage("en-GB,fr;q=0.5")).toBe("en");
    expect(siteLanguage("de-DE,fr;q=0.8")).toBe("en");
  });

  it("is English with no header, or one Jonz can't read", () => {
    expect(siteLanguage(null)).toBe("en");
    expect(siteLanguage("")).toBe("en");
    expect(siteLanguage("*")).toBe("en");
  });

  it("is never the test language, which is only picked in Settings", () => {
    expect(everydayLanguage("en-XA")).toBe("en");
    expect(siteLanguage("en-XA,fr")).toBe("en");
  });
});
