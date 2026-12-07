import type { Currency } from "./domain";
import type { PageMember } from "./house-page";
import { formatSigned } from "./money";
import { pocketMoney } from "./pocket";
import type { StakeView } from "./stake";
import type { Words } from "./words-for";

/** What House's Standings add to a person's record row: their perks after the counts, and the month's money at the end. */
export interface StandingExtra {
  /** Streak, skips held, swap ready: what they've earned, in that order. */
  perks: string[];
  /** The month's money so far: the Stake's with its sign ("+£4.01"), or a kid's pocket money; null when there's none to show. */
  money: string | null;
  /** Losing money this month: the figure goes in hazard. */
  losing: boolean;
}

/**
 * House's Standings are one list (5 Dec): each person's record over the last
 * weeks, best on time first. This is what each row adds after its counts:
 * their streak, skips and swap ready, then the month's money, from the
 * Stake's projection or, in a family, what each kid has earned.
 */
export function standingExtras(input: {
  members: readonly PageMember[];
  projection?: StakeView["projection"] | null;
  /** In a family, each kid's pocket money earned this month (minor units); null until read. */
  earned?: Readonly<Record<string, number>> | null;
  family?: boolean;
  currency: Currency;
}, words: Words): Map<string, StandingExtra> {
  const { projection, earned, currency } = input;
  return new Map<string, StandingExtra>(input.members.map((member) => {
    const perks = [
      member.streak > 0 ? words('house.page.streak', { weeks: member.streak }) : null,
      member.immunityTokenCount > 0 ? words('house.page.immunity', { skips: member.immunityTokenCount }) : null,
      member.swapTokenCount > 0 ? words('house.page.swap') : null,
    ].filter((perk): perk is string => perk !== null);
    if (input.family) return [member.userId, { perks, money: earned ? pocketMoney(earned[member.userId] ?? 0, currency, words) : null, losing: false }];
    const net = projection ? (projection.find((p) => p.userId === member.userId)?.net ?? 0) : null;
    return [member.userId, { perks, money: net === null ? null : formatSigned(net, currency, words), losing: net !== null && net < 0 }];
  }));
}
