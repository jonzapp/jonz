import { describe, expect, it } from "vitest";

import { passEach, passSplitOffer, passSplits, passSplitView, passUnlockLine } from "./pass-split";
import { wordsFor } from "./words-for";

const words = wordsFor("en", "housemates");
const until = new Date("2099-01-01T00:00:00Z");
const members = [
  { userId: "ava", name: "Ava Jones" },
  { userId: "ben", name: "Ben Ito" },
  { userId: "cal", name: "Cal Price" },
  { userId: "dee", name: "Dee Ray" },
];
const yearly = { plan: "yearly" as const, until, buyerId: "ava" };

describe("passSplits", () => {
  it("splits between two or more housemates, never in a family or a house of one", () => {
    expect(passSplits("housemates", 2)).toBe(true);
    expect(passSplits("housemates", 1)).toBe(false);
    expect(passSplits("housemates", 0)).toBe(false);
    expect(passSplits("family", 4)).toBe(false);
  });
});

describe("passEach", () => {
  it("spreads a year over twelve months and rounds each part down", () => {
    expect(passEach("USD", "yearly", 4)).toBe(83); // $39.99 / 12 = 333¢, / 4
    expect(passEach("GBP", "yearly", 4)).toBe(62); // £29.99 / 12 = 250p, / 4
    expect(passEach("GBP", "monthly", 3)).toBe(133);
    expect(passEach("GBP", "monthly", 1)).toBe(399);
    expect(passEach("GBP", "monthly", 0)).toBe(399);
  });
});

describe("passSplitOffer and passUnlockLine", () => {
  it("say what the Pass comes to each in a house that would split it", () => {
    expect(passSplitOffer({ currency: "USD", kind: "housemates", people: 4 }, words)).toBe("Whoever buys it can split it with the house: about $0.83 each a month for the 4 of you.");
    expect(passUnlockLine({ currency: "USD", kind: "housemates", people: 4 }, words)).toBe("See the House Pass: about $0.83 each a month if split 4 ways");
  });

  it("say nothing of splitting in a family or a house of one", () => {
    expect(passSplitOffer({ currency: "GBP", kind: "family", people: 4 }, words)).toBeNull();
    expect(passSplitOffer({ currency: "GBP", kind: "housemates", people: 1 }, words)).toBeNull();
    expect(passUnlockLine({ currency: "GBP", kind: "housemates", people: 1 }, words)).toBe(words("house.pass.unlock"));
  });
});

describe("passSplitView", () => {
  const view = (over: Partial<Parameters<typeof passSplitView>[0]> = {}) =>
    passSplitView({ pass: yearly, splitsPass: true, kind: "housemates", currency: "GBP", members, me: "ava", ...over }, words);

  it("gives the buyer their switch's line, on or off", () => {
    expect(view()).toEqual({ buyer: true, line: "Everyone here owes you about £0.62 a month, in Settle up" });
    expect(view({ splitsPass: false })).toEqual({ buyer: true, line: "Everyone here would owe you about £0.62 a month" });
  });

  it("tells everyone else what they owe the buyer, at the plan they're on, only while it's split", () => {
    expect(view({ me: "ben", pass: { ...yearly, plan: "monthly" } })).toEqual({
      buyer: false,
      line: "Split with the house: you owe Ava about £0.99 a month, in Settle up.",
    });
    expect(view({ me: "ben", splitsPass: false })).toBeNull();
  });

  it("is nothing without a paid plan, without the buyer here, in a family or a house of one", () => {
    expect(view({ pass: { plan: "trial", until, buyerId: null } })).toBeNull();
    expect(view({ pass: { plan: "founding", until: null, buyerId: "ava" } })).toBeNull();
    expect(view({ pass: { ...yearly, buyerId: "gone" }, me: "ben" })).toBeNull();
    expect(view({ kind: "family" })).toBeNull();
    expect(view({ members: members.slice(0, 1) })).toBeNull();
  });
});
