import type { BoardItem } from "./board";
import type { Currency } from "./domain";
import { monthWord, monthsInWords, shareOutDay } from "./house-page";
import { firstName, monthLabel, dateIn } from "./format";
import { formatMoney } from "./money";
import type { Words } from "./words-for";

/**
 * Pocket money, family step 3 (docs/specs/family-houses.md): each John a
 * parent OKs earns a kid what it says, up to the family's cap a month (the
 * database works out each earning, house_pocket_earnings). After the month, a parent
 * pays each kid outside Jonz and taps Paid (pay_pocket_money).
 */

/** A kid's earning, as house_pocket gives it (worked out by house_pocket_earnings). */
export interface PocketEarningRow {
  user_id: string;
  month: string;
  amount_minor: number;
}

/** A payment a parent marked, as read from pocket_pays. */
export interface PocketPayRow {
  user_id: string;
  month: string;
  amount_minor: number;
  paid_by: string | null;
  created_at: string;
}

/** A kid's month that's over and not all paid yet. */
export interface PocketOwed {
  userId: string;
  month: string;
  amount: number;
}

/** One kid's month in the history. */
export interface PocketMonthKid {
  userId: string;
  earned: number;
  paid: number;
  pays: { amount: number; paidBy: string | null; at: string }[];
}

export interface PocketView {
  /** `yyyy-MM`, the house's month now. */
  month: string;
  /** What every kid has earned so far this month. */
  soFar: number;
  /** Each kid's earnings so far this month (kids with none are 0). */
  earned: Record<string, number>;
  /** Months that are over with something still to pay, oldest first. */
  owed: PocketOwed[];
  /** Every month with an earning, newest first, each kid's earned and paid. */
  history: { month: string; kids: PocketMonthKid[] }[];
}

/** Money as a kid says it: "50p" or "50¢" under a pound or a dollar, otherwise as usual. */
export function pocketMoney(minor: number, currency: Currency, words: Words): string {
  if (minor > 0 && minor < 100) {
    if (currency === "GBP") return `${minor}p`;
    if (currency === "USD" || currency === "CAD") return `${minor}¢`;
  }
  return formatMoney(minor, currency, words);
}

/** The month card, the Table and the history from what was earned and paid. */
export function pocketView(input: {
  earnings: readonly PocketEarningRow[];
  pays: readonly PocketPayRow[];
  /** The kids, in the house's order. */
  kids: readonly string[];
  month: string;
}): PocketView {
  const { earnings, pays, kids, month } = input;
  const key = (userId: string, m: string) => `${m} ${userId}`;
  const earnedBy = new Map<string, number>();
  const paidBy = new Map<string, number>();
  for (const e of earnings) earnedBy.set(key(e.user_id, e.month), (earnedBy.get(key(e.user_id, e.month)) ?? 0) + e.amount_minor);
  for (const p of pays) paidBy.set(key(p.user_id, p.month), (paidBy.get(key(p.user_id, p.month)) ?? 0) + p.amount_minor);

  const earned: Record<string, number> = {};
  for (const kid of kids) earned[kid] = earnedBy.get(key(kid, month)) ?? 0;
  const soFar = earnings.filter((e) => e.month === month).reduce((sum, e) => sum + e.amount_minor, 0);

  const months = [...new Set([...earnings.map((e) => e.month), ...pays.map((p) => p.month)])].sort();
  // Anyone who earned, kids first in the house's order, then anyone who has since left.
  const people = [...kids, ...new Set(earnings.map((e) => e.user_id).filter((u) => !kids.includes(u)))];
  const owed: PocketOwed[] = [];
  for (const m of months.filter((m) => m < month)) {
    for (const userId of people) {
      const amount = (earnedBy.get(key(userId, m)) ?? 0) - (paidBy.get(key(userId, m)) ?? 0);
      if (amount > 0 && kids.includes(userId)) owed.push({ userId, month: m, amount });
    }
  }
  const history = [...months].reverse().map((m) => ({
    month: m,
    kids: people
      .map((userId) => ({
        userId,
        earned: earnedBy.get(key(userId, m)) ?? 0,
        paid: paidBy.get(key(userId, m)) ?? 0,
        pays: pays
          .filter((p) => p.user_id === userId && p.month === m)
          .map((p) => ({ amount: p.amount_minor, paidBy: p.paid_by, at: p.created_at }))
          .sort((a, b) => a.at.localeCompare(b.at)),
      }))
      .filter((k) => k.earned > 0 || k.paid > 0),
  }));
  return { month, soFar, earned, owed, history };
}

/**
 * The month card's top: "November so far", "£7.20 earned so far", "Pay day is 1 Dec".
 * A parent's card leads with the family's money; a kid's (`kid`, their id) with their own, as their Today does.
 */
export function pocketCard(input: { view: Pick<PocketView, "month" | "soFar" | "earned">; currency: Currency; kid?: string }, words: Words) {
  const { view, currency, kid } = input;
  const soFar = kid ? (view.earned[kid] ?? 0) : view.soFar;
  return {
    label: words('house.pocket.monthSoFar', { month: monthWord(view.month, words) }),
    title: words('house.pocket.earnedSoFar', { money: pocketMoney(soFar, currency, words) }),
    payDay: words('house.pocket.payDay', { day: shareOutDay(view.month, words) }),
  };
}

/** What a kid's ticks still waiting for a parent's OK will earn them, so a waiting tick doesn't read as nothing. */
export function waitingPay(items: readonly Pick<BoardItem, "userId" | "coveredBy" | "awaitsOk" | "payMinor">[], userId: string): number {
  return items.filter((i) => i.awaitsOk && (i.coveredBy ?? i.userId) === userId).reduce((sum, i) => sum + (i.payMinor ?? 0), 0);
}

/** A kid's own month on Today: what they've earned, and what's waiting for a parent's OK ("30p earned so far in December, 50p waiting for a parent's OK"). */
export function kidMonthLine(input: { view: Pick<PocketView, "month" | "earned">; userId: string; waiting: number; currency: Currency }, words: Words): string {
  const { view, userId, waiting, currency } = input;
  const earned = words('house.pocket.kidMonth', { money: pocketMoney(view.earned[userId] ?? 0, currency, words), month: monthWord(view.month, words) });
  return waiting > 0 ? `${earned}, ${words('house.pocket.kidWaiting', { money: pocketMoney(waiting, currency, words) })}` : earned;
}

/** What one kid is still to be paid, every month of it in one row, as House shows it. */
export interface PayRow {
  key: string;
  userId: string;
  /** Every month owed, oldest first: Paid settles them all. */
  months: string[];
  name: string;
  title: string;
  meta: string;
  /** "Paid Maya £6.50", for a parent; null for a kid, who just sees it's on its way. */
  action: string | null;
  /** The page's first Paid is its amber button. */
  primary: boolean;
}

/**
 * What's still to pay, one row per kid however many months have piled up,
 * whoever has waited longest first: for a parent, "Pay Maya £11 for
 * September and October" with one Paid under it; for a kid, only their own,
 * on its way.
 */
export function payRows(input: {
  owed: readonly PocketOwed[];
  members: readonly { userId: string; name: string }[];
  me: string;
  parent: boolean;
  currency: Currency;
}, words: Words): PayRow[] {
  const { members, me, parent, currency } = input;
  const owed = parent ? input.owed : input.owed.filter((o) => o.userId === me);
  const kids = [...new Set([...owed].sort((a, b) => a.month.localeCompare(b.month)).map((o) => o.userId))];
  return kids.map((userId, i) => {
    const theirs = owed.filter((o) => o.userId === userId).sort((a, b) => a.month.localeCompare(b.month));
    const name = firstName(members.find((m) => m.userId === userId)?.name ?? "");
    const money = pocketMoney(theirs.reduce((sum, o) => sum + o.amount, 0), currency, words);
    const months = theirs.map((o) => o.month);
    const month = monthsInWords(months, words);
    return {
      key: `${months.join(" ")} ${userId}`,
      userId,
      months,
      name,
      title: parent ? words('house.pocket.pay', { kid: name, money, month }) : words('house.pocket.owedYou', { money, month }),
      meta: parent ? words('house.pocket.payHow') : words('house.pocket.payDayKid'),
      action: parent ? words('house.pocket.paid', { kid: name, money }) : null,
      primary: parent && i === 0,
    };
  });
}

/** How pocket money works, in plain words with the family's own cap: the Table's sheet in a family. */
export function pocketRules(capMinor: number, currency: Currency, words: Words): { label: string; body: string }[] {
  return [
    { label: words('house.pocket.earningLabel'), body: words('house.pocket.earningBody', { cap: formatMoney(capMinor, currency, words) }) },
    { label: words('house.pocket.payDayLabel'), body: words('house.pocket.payDayBody') },
    { label: words('house.pocket.pointsLabel'), body: words('house.pocket.pointsBody') },
  ];
}

/** One kid's month on Pocket money history. */
export interface PocketHistoryLine {
  key: string;
  userId: string;
  name: string;
  /** Their whole name, for the avatar's initials (KP, as on every other page). */
  whole: string;
  /** What they earned that month. */
  value: string;
  /** So far, paid by whom and when, or what's still to pay. */
  meta: string;
}

/** Pocket money history: each month, newest first, each kid's earnings and whether they're paid. */
export function pocketHistory(input: {
  view: Pick<PocketView, "history" | "month">;
  members: readonly { userId: string; name: string }[];
  currency: Currency;
  zone: string;
}, words: Words): { month: string; label: string; lines: PocketHistoryLine[] }[] {
  const { view, members, currency, zone } = input;
  const nameOf = (userId: string | null) => firstName(members.find((m) => m.userId === userId)?.name ?? words('house.pocket.someone'));
  return view.history.map((m) => ({
    month: m.month,
    label: monthLabel(m.month, words),
    lines: m.kids.map((k) => {
      const owed = k.earned - k.paid;
      const last = k.pays.at(-1);
      const meta =
        m.month >= view.month
          ? words('house.pocket.historySoFar')
          : owed > 0
            ? words('house.pocket.historyOwed', { money: pocketMoney(owed, currency, words) })
            : last
              ? words('house.pocket.historyPaid', { parent: nameOf(last.paidBy), day: dateIn(new Date(last.at), "dayMonth", zone, words) })
              : words('house.pocket.historySoFar');
      const whole = members.find((p) => p.userId === k.userId)?.name ?? words('house.pocket.someone');
      return { key: `${m.month} ${k.userId}`, userId: k.userId, name: nameOf(k.userId), whole, value: pocketMoney(k.earned, currency, words), meta };
    }),
  }));
}
