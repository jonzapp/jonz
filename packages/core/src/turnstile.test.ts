import { describe, expect, it } from "vitest";

import { TURNSTILE_SITE_KEY, TURNSTILE_TEST_KEY, turnstileKey } from "./turnstile";

describe("the bot check's key", () => {
  it("is the real one on jonz.app and on a phone, and the always-pass one anywhere else", () => {
    expect(turnstileKey("jonz.app")).toBe(TURNSTILE_SITE_KEY);
    expect(turnstileKey(null)).toBe(TURNSTILE_SITE_KEY);
    expect(turnstileKey("staging.jonz.app")).toBe(TURNSTILE_TEST_KEY);
    expect(turnstileKey("localhost")).toBe(TURNSTILE_TEST_KEY);
    expect(turnstileKey("")).toBe(TURNSTILE_TEST_KEY);
  });
});
