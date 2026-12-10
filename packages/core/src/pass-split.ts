import type { Currency, HouseKind } from "./domain";
import { firstName } from "./format";
import { formatMoney } from "./money";
import { PASS_PRICES, type HousePass, type PassOnSale } from "./pass";
import type { Words } from "./words-for";

/**
 * Split the Pass (docs/specs/house-pass.md, Glyn's pick, 10 Dec 2026): in a
 * house of housemates, the House Pass's buyer can put its cost into the
 * month's money (off until they turn it on), so everyone here owes them an
 * equal part. The ledger works
 * it out from what the buyer paid (house_ledger_pass); these are the words
 * that say it before and after buying, at the list price, so "about".
 */

/** Whether a house can split the Pass at all: housemates (in a family the parents pay), two or more of them. */
export function passSplits(kind: HouseKind, people: number): boolean {
  return kind !== "family" && people >= 2;
}

/** About what each person's part of the Pass comes to a month at the list price: a year's spread over twelve. */
export function passEach(currency: Currency, plan: PassOnSale, people: number): number {
  const p = PASS_PRICES[currency];
  const month = plan === "yearly" ? Math.round(p.yearly / 12) : p.monthly;
  return Math.floor(month / Math.max(1, people));
}

/** The house as splitting the Pass reads it: its currency, its kind and how many live here. */
export interface SplitHouse {
  currency: Currency;
  kind: HouseKind;
  people: number;
}

/**
 * Before buying, on the Pass page and where an extra is locked: what the
 * Pass comes to each, split, at the yearly price. Null where it isn't split.
 */
export function passSplitOffer({ currency, kind, people }: SplitHouse, words: Words): string | null {
  if (!passSplits(kind, people)) return null;
  return words('house.pass.split.offer', { each: formatMoney(passEach(currency, "yearly", people), currency, words), n: people });
}

/** Where an extra is locked, the way to the Pass page: with what it comes to each, where it's split. */
export function passUnlockLine({ currency, kind, people }: SplitHouse, words: Words): string {
  if (!passSplits(kind, people)) return words('house.pass.unlock');
  return words('house.pass.split.unlock', { each: formatMoney(passEach(currency, "yearly", people), currency, words), n: people });
}

/** A paid plan, the one way a house pays for the Pass. */
function paidPlan(pass: HousePass): PassOnSale | null {
  return pass.plan === "yearly" || pass.plan === "monthly" ? pass.plan : null;
}

/**
 * Once bought, for whoever is reading the Pass page: the buyer's switch
 * (`buyer`, with its line for on and off), or the line telling everyone
 * else what they owe the buyer. Null on the free month, a free Pass, in a
 * family or a house of one, and for everyone else when the buyer has
 * turned it off or has moved out.
 */
export function passSplitView(
  input: { pass: HousePass; splitsPass: boolean; kind: HouseKind; currency: Currency; members: readonly { userId: string; name: string }[]; me: string },
  words: Words,
): { buyer: boolean; line: string } | null {
  const { pass, members, currency } = input;
  const plan = paidPlan(pass);
  const buyer = members.find((m) => m.userId === pass.buyerId);
  if (!plan || !buyer || !passSplits(input.kind, members.length)) return null;
  const each = formatMoney(passEach(currency, plan, members.length), currency, words);
  if (buyer.userId === input.me) {
    return { buyer: true, line: words(input.splitsPass ? 'house.pass.split.on' : 'house.pass.split.off', { each }) };
  }
  if (!input.splitsPass) return null;
  return { buyer: false, line: words('house.pass.split.yours', { each, name: firstName(buyer.name) }) };
}
