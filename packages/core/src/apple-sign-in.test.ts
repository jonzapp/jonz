import { describe, expect, it } from "vitest";

import { APPLE_CLIENT_KINDS, APPLE_CLIENTS, APPLE_SIGN_IN_SCRIPT, appleClientIds, appleReturnUrl } from "./apple-sign-in";

describe("Apple's client ids", () => {
  it("are the iPhone app's bundle ID and the website's Services ID", () => {
    expect(APPLE_CLIENTS).toEqual({ app: "app.jonz", web: "app.jonz.web" });
    expect(APPLE_CLIENT_KINDS).toEqual(["app", "web"]);
  });

  it("list the website's first, as Supabase's Apple provider takes them", () => {
    expect(appleClientIds()).toBe("app.jonz.web,app.jonz");
  });
});

describe("appleReturnUrl", () => {
  it("is the site's sign-in page", () => {
    expect(appleReturnUrl("https://jonz.app")).toBe("https://jonz.app/signin");
    expect(appleReturnUrl("https://staging.jonz.app")).toBe("https://staging.jonz.app/signin");
  });

  it("never doubles the slash", () => {
    expect(appleReturnUrl("https://jonz.app/")).toBe("https://jonz.app/signin");
    expect(appleReturnUrl("https://jonz.app//")).toBe("https://jonz.app/signin");
  });
});

describe("Apple's script", () => {
  it("comes from Apple's own address, over https", () => {
    expect(new URL(APPLE_SIGN_IN_SCRIPT).origin).toBe("https://appleid.cdn-apple.com");
  });
});
