import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { SECURITY_HEADERS } from "@/lib/headers";

// The site and the app answer on the same address, so a page carries the
// same security headers whichever of them served it.
describe("the site's headers", () => {
  it("are the app's own", () => {
    const app = JSON.parse(readFileSync(new URL("../../../client/vercel.json", import.meta.url), "utf8"));
    const every = app.headers.find((rule: { source: string; has?: unknown }) => rule.source === "/(.*)" && !rule.has);
    expect(SECURITY_HEADERS).toEqual(every.headers);
  });
});
