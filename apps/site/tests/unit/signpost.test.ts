import { describe, expect, it } from "vitest";

import { signpostWays } from "@/lib/signpost";

describe("a signpost's ways", () => {
  it("reads each way as who it suits and where it goes, in order", () => {
    expect(signpostWays("Chores, shopping and bills: Flatastic | A cleaning schedule room by room: Sweepy or Tody")).toEqual([
      { why: "Chores, shopping and bills", to: "Flatastic" },
      { why: "A cleaning schedule room by room", to: "Sweepy or Tody" },
    ]);
  });

  it("goes by the last colon, so the words can have one of their own", () => {
    expect(signpostWays("Time: and money: Jonz")).toEqual([{ why: "Time: and money", to: "Jonz" }]);
  });

  it("leaves out a way with no colon or nothing either side of it", () => {
    expect(signpostWays("Just words | : Jonz | Chores: | Fair chores: Jonz")).toEqual([{ why: "Fair chores", to: "Jonz" }]);
    expect(signpostWays(undefined)).toEqual([]);
  });
});
