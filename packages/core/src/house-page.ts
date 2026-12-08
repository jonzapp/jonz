import { shiftMonth } from "./away";
import type { Currency, HouseRules, SettleIn } from "./domain";
import { dateIn, firstName, STATUS_MARK, type StatusIcon } from "./format";
import { formatMoney, moneyInput } from "./money";
import type { LedgerRow, Transfer } from "./stake";
import { IMMUNITY_CAP, IMMUNITY_EVERY } from "./streak";
import type { Words } from "./words-for";
import { lateMissedLine, makeupKey } from "./word-keys";

// House's money half, shaped for its screens: the month card's lines,
// settling up from your side, the Table's rows with points and money
// together, a housemate's page, and Stake history by month. Pure: whatever
// depends on the day takes it (`today`, a `zone`).

/** A piece of a meta line. `hazard` is for late and missed, said in words, on the card colour only. */
export interface MetaPart {
  text: string;
  hazard?: boolean;
  /** The hazard mark drawn before these words, from the status map: late's clock, missed's X. */
  icon?: StatusIcon;
}

/** Someone who lives here, as the board's read has them. */
export interface PageMember {
  userId: string;
  name: string;
  role?: string;
  streak: number;
  immunityTokenCount: number;
  swapTokenCount: number;
}

export type Named = Pick<PageMember, "userId" | "name">;

export const COMMA = ", ";

/** The 15th of a `yyyy-MM` month at noon UTC: the same month in every time zone. */
function midMonth(month: string): Date {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15, 12));
}

/** "October" from "2026-10". */
export function monthWord(month: string, words: Words): string {
  return dateIn(midMonth(month), "month", "UTC", words);
}

/** "Oct" from "2026-10": the Table's switch, and "in Oct". */
export function monthAbbr(month: string, words: Words): string {
  return dateIn(midMonth(month), "monthShort", "UTC", words);
}

/** When a month's forfeits are shared out: the 1st of the next, "1 Nov". */
export function shareOutDay(month: string, words: Words): string {
  return `1 ${monthAbbr(shiftMonth(month, 1), words)}`;
}

/** A housemate's whole name, or "A former housemate" for someone who has left. */
function nameIn(members: readonly Named[], userId: string | null, words: Words): string {
  return (userId ? members.find((m) => m.userId === userId)?.name : undefined) ?? words('common.shell.formerHousemate');
}

/** A housemate's first name, or "A former housemate" for someone who has left. */
export function firstNameIn(members: readonly Named[], userId: string | null, words: Words): string {
  const member = userId ? members.find((m) => m.userId === userId) : undefined;
  return member ? firstName(member.name) : words('common.shell.formerHousemate');
}

/** As firstNameIn, mid-sentence: "a former housemate". */
export function firstNameMid(members: readonly Named[], userId: string | null, words: Words): string {
  return members.some((m) => m.userId === userId) ? firstNameIn(members, userId, words) : words('house.page.formerHousemate');
}

/** As firstNameIn, but "You" for you. */
export function called(members: readonly Named[], userId: string | null, me: string, words: Words): string {
  return userId === me ? words('house.page.you') : firstNameIn(members, userId, words);
}

/** Segments joined by commas, neighbours of the same tone merged into one part. */
export function joinParts(segments: readonly (readonly MetaPart[])[]): MetaPart[] {
  const out: MetaPart[] = [];
  const push = (part: MetaPart) => {
    if (!part.text) return;
    const last = out[out.length - 1];
    if (last && Boolean(last.hazard) === Boolean(part.hazard)) last.text += part.text;
    else out.push({ ...part });
  };
  segments
    .filter((segment) => segment.some((part) => part.text))
    .forEach((segment, i) => {
      if (i > 0) push({ text: COMMA });
      segment.forEach(push);
    });
  return out;
}

/** Late and missed in hazard words, "7 late, 1 missed", marked with missed's X if any were missed, else late's clock. */
export function lateMissedPart(late: number, missed: number, words: Words): MetaPart {
  const mark = missed > 0 ? STATUS_MARK.missed : STATUS_MARK.late;
  return { text: lateMissedLine(late, missed, words), hazard: true, icon: mark.icon ?? undefined };
}

/** Two or more months in words: "September", "August and September", "July, August and September". */
export function monthsInWords(months: readonly string[], words: Words): string {
  const names = months.map((month) => monthWord(month, words));
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${words('house.page.and')} ${names[names.length - 1]}`;
}

// Settling up -----------------------------------------------------------------

export type LedgerMoney = Pick<LedgerRow, "user_id" | "kind" | "amount_minor" | "month">;

/**
 * The closed months someone still owes for, oldest first. Each closed
 * month left them owing or owed; what they were owed and what they've paid
 * clears their oldest debts first, and the months not yet cleared are
 * what's left.
 */
export function owedMonths(ledger: readonly LedgerMoney[], closedMonths: readonly string[], userId: string): string[] {
  const closed = new Set(closedMonths);
  const byMonth = new Map<string, number>();
  let credit = 0;
  for (const row of ledger) {
    if (row.user_id !== userId) continue;
    if (row.kind === "payment") credit += row.amount_minor;
    else if (closed.has(row.month)) byMonth.set(row.month, (byMonth.get(row.month) ?? 0) + row.amount_minor);
  }
  const months = [...byMonth.keys()].sort();
  for (const month of months) credit += Math.max(0, byMonth.get(month)!);
  const owed: string[] = [];
  for (const month of months) {
    const debt = -Math.min(0, byMonth.get(month)!);
    if (debt === 0) continue;
    const cleared = Math.min(Math.max(credit, 0), debt);
    credit -= cleared;
    if (cleared < debt) owed.push(month);
  }
  return owed;
}

export interface SettleRow {
  key: string;
  /** The housemate on the other side. */
  userId: string;
  /** Their whole name, for the avatar's initials. */
  name: string;
  /** They owe you, and you mark it received; otherwise you owe them. */
  owedToYou: boolean;
  amount: number;
  /** "Tom owes you £1.34 for September", "You owe Priya £1.34 for September". */
  title: string;
  /** What happens next: "Waiting for Priya to confirm". */
  meta: string;
  /**
   * "Mark £1.34 received" on what anyone owes you; "Mark £1.34 paid" on what
   * you owe someone who moved out, who can't mark it here. Nothing otherwise.
   */
  action: string | null;
  /** The same, to a screen reader, naming who paid: "Mark Tom’s £1.34 received". */
  spoken: string | null;
  /** The first of those: the page's one amber button. Later ones are outlined. */
  primary: boolean;
  /**
   * In a house that settles up in Splitwise, what's owed to you as it goes
   * in there: its description, the bare amount to copy ("4.01") and the
   * amount as the box shows it ("£4.01").
   */
  splitwise: { description: string; amount: string; shown: string; spoken: string } | null;
}

/**
 * What's left to do about a debt from closed months, as its meta line says
 * it wherever it shows (House's settle-up, a housemate's page): owed to you,
 * it's paid however you like, whoever owes it; yours, it waits for them to
 * confirm, or, owed to someone who moved out, you mark it paid yourself, as
 * Splitwise lets either side.
 */
export function settleMeta(t: Transfer, me: string, members: readonly Named[], words: Words): string {
  if (t.to === me) return words('house.page.paidHowYouLike');
  if (!members.some((m) => m.userId === t.to)) return words('house.page.goneMarkPaid');
  return words('house.page.waitingFor', { name: firstNameMid(members, t.to, words) });
}

/** What the settle-up rows are built from. */
interface SettleInput {
  transfers: readonly Transfer[];
  me: string;
  members: readonly Named[];
  currency: Currency;
  ledger: readonly LedgerMoney[];
  closedMonths: readonly string[];
  /** Absent: settled here. */
  settleIn?: SettleIn;
}

/** The months someone's money is owed for, in words ("" when none). */
const owedFor = (input: SettleInput, userId: string, words: Words) => monthsInWords(owedMonths(input.ledger, input.closedMonths, userId), words);

/**
 * Money someone owes me: what to press once it's come, or how to add it to
 * Splitwise. Someone who moved out pays you directly, not in the house's
 * Splitwise.
 */
function owedRow(t: Transfer, input: SettleInput, words: Words): SettleRow {
  const { me, members } = input;
  const amount = formatMoney(t.amount, input.currency, words);
  const who = firstNameIn(members, t.from, words);
  const months = owedFor(input, t.from, words);
  const here = members.some((m) => m.userId === t.from);
  const inSplitwise = input.settleIn === "splitwise" && here;
  const plain = moneyInput(t.amount);
  const said = { name: who, amount };
  return {
    key: `${t.from}-${t.to}`,
    userId: t.from,
    name: nameIn(members, t.from, words),
    owedToYou: true,
    amount: t.amount,
    title: months ? words('house.page.owesYouFor', { ...said, months }) : words('house.page.owesYou', said),
    meta: inSplitwise ? words('house.page.splitwiseHow', { name: who }) : settleMeta(t, me, members, words),
    action: inSplitwise ? words('house.page.addedToSplitwise') : words('house.page.markReceived', { amount }),
    spoken: words(inSplitwise ? 'house.page.addedToSplitwiseFrom' : 'house.page.markReceivedFrom', said),
    primary: false,
    splitwise: inSplitwise
      ? {
          description: months ? words('house.page.splitwiseDescriptionFor', { months }) : words('house.page.splitwiseDescription'),
          amount: plain,
          shown: amount,
          spoken: words('house.page.copyAmountFrom', said),
        }
      : null,
  };
}

/**
 * Money I owe someone: nothing to press, they mark it once it's come; owed
 * to someone who moved out, who can't, I mark it paid myself.
 */
function owingRow(t: Transfer, input: SettleInput, words: Words): SettleRow {
  const { me, members } = input;
  const name = firstNameMid(members, t.to, words);
  const months = owedFor(input, me, words);
  const amount = formatMoney(t.amount, input.currency, words);
  const here = members.some((m) => m.userId === t.to);
  const inSplitwise = input.settleIn === "splitwise" && here;
  return {
    key: `${t.from}-${t.to}`,
    userId: t.to,
    name: nameIn(members, t.to, words),
    owedToYou: false,
    amount: t.amount,
    title: months ? words('house.page.youOweFor', { name, amount, months }) : words('house.page.youOwe', { name, amount }),
    meta: inSplitwise ? words('house.page.splitwiseWaiting', { name }) : settleMeta(t, me, members, words),
    action: here ? null : words('house.page.markPaid', { amount }),
    spoken: here ? null : words('house.page.markPaidTo', { name, amount }),
    primary: false,
    splitwise: null,
  };
}

/**
 * Each settle-up between you and a housemate, from your side: what's owed to
 * you first (each with its button, the first one amber), then what you owe
 * (with a button only when it's owed to someone who moved out). Nothing when
 * you're square.
 */
export function settleRows(input: SettleInput, words: Words): SettleRow[] {
  const { transfers, me } = input;
  const owed = transfers.filter((t) => t.to === me && t.from !== me).map((t) => owedRow(t, input, words));
  const owing = transfers.filter((t) => t.from === me && t.to !== me).map((t) => owingRow(t, input, words));
  const rows = [...owed, ...owing];
  const first = rows.find((row) => row.action);
  if (first) first.primary = true;
  return rows;
}

// The Table -------------------------------------------------------------------

/** How points and the stake work, in plain words, from the house's own rules. */
export function stakeRules(
  rules: Pick<HouseRules, "currency" | "stakeMinor" | "lateForfeitMinor" | "missedForfeitMinor">,
  awayMakeup: number, words: Words,
): { label: string; body: string }[] {
  const money = (minor: number) => formatMoney(minor, rules.currency, words);
  return [
    { label: words('house.page.rulesPoints'), body: words('house.page.rulesPointsBody') },
    {
      label: words('house.page.rulesStake'),
      body: words('house.page.rulesStakeBody', { stake: money(rules.stakeMinor), late: money(rules.lateForfeitMinor), missed: money(rules.missedForfeitMinor) }),
    },
    { label: words('house.page.rulesImmunity'), body: words('house.page.rulesImmunityBody', { every: IMMUNITY_EVERY, cap: IMMUNITY_CAP }) },
    { label: words('house.page.rulesSwap'), body: words('house.page.rulesSwapBody') },
    {
      label: words('house.page.rulesShares'),
      body: words('house.page.rulesSharesBody', { makeup: words(`house.page.makeup.${makeupKey(awayMakeup)}`) }),
    },
  ];
}
