import { describe, expect, it } from "vitest";

import { analyticsEnv } from "../../apps/client/scripts/build-web.mjs";

// The web build passes Vercel's visit-counter addresses on to Expo, which
// builds in only EXPO_PUBLIC_ variables (docs/specs/house-sources.md).

const CONFIG = '{"analytics":{"scriptSrc":"/a1b2/script.js"}}';

describe("the web build's visit counter", () => {
  it("passes on whatever prefix Vercel gave, as the app's own names", () => {
    const { passed, from } = analyticsEnv({
      VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG: CONFIG,
      VITE_VERCEL_OBSERVABILITY_BASEPATH: "/a1b2",
      VERCEL_ENV: "production",
    });
    expect(passed).toEqual({
      EXPO_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG: CONFIG,
      EXPO_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH: "/a1b2",
    });
    expect(from).toEqual(["VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG", "VITE_VERCEL_OBSERVABILITY_BASEPATH"]);
  });

  it("takes the unprefixed name too, and keeps one set by hand", () => {
    expect(analyticsEnv({ VERCEL_OBSERVABILITY_CLIENT_CONFIG: CONFIG }).passed).toEqual({
      EXPO_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG: CONFIG,
    });
    expect(
      analyticsEnv({ NEXT_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH: "/x", EXPO_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH: "/mine" }).passed,
    ).toEqual({ EXPO_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH: "/mine" });
  });

  it("passes nothing when Vercel gave nothing, or only empty values", () => {
    expect(analyticsEnv({ VERCEL_ENV: "production", VITE_VERCEL_OBSERVABILITY_BASEPATH: "" })).toEqual({ passed: {}, from: [] });
  });
});
