import { SIGNED_IN_COOKIE } from "@app/core";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "../../proxy";

const visit = (headers: Record<string, string>) => proxy(new NextRequest("https://jonz.app/?ref=reddit", { headers }));

describe("the front door's proxy", () => {
  it("sends someone signed in on this browser on to /today", () => {
    const answer = visit({ cookie: `${SIGNED_IN_COOKIE}=1` });
    expect(answer.status).toBe(307);
    expect(answer.headers.get("location")).toBe("https://jonz.app/today");
  });

  it("serves the front door in the browser's first language, keeping the link's tags", () => {
    expect(visit({ "accept-language": "fr-CA,fr;q=0.9,en;q=0.8" }).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/fr?ref=reddit");
    expect(visit({ "accept-language": "en-GB,fr;q=0.5" }).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/en?ref=reddit");
    expect(visit({}).headers.get("x-middleware-rewrite")).toBe("https://jonz.app/en?ref=reddit");
  });
});
