import { type AwayPeriod } from "./away";
import type { Currency } from "./domain";
import { dateRange, dayLabel, monthLabel } from "./format";
import { formatMoney, formatSigned } from "./money";
import type { TableRow } from "./points";
import type { LedgerRow, StakeView, Transfer } from "./stake";
import { IMMUNITY_CAP, IMMUNITY_EVERY } from "./streak";
import { lateMissedLine } from "./word-keys";
import type { Words } from "./words-for";
import { called, COMMA, firstNameIn, firstNameMid, lateMissedPart, LedgerMoney, MetaPart, monthAbbr, monthsInWords, Named, owedMonths, PageMember, settleMeta, shareOutDay } from "./house-page";

// A person's page on House and the stake's history: their record, share,
// perks, money and time away as lines, and each month's stake as it was settled.

/** One row on a housemate's page: a title, one meta line, and maybe a value trailing. */
export interface PersonLine {
  key: string;
  title: string;
  meta: MetaPart[];
  value?: string;
  /** The value is money lost: it goes in hazard. */
  losing?: boolean;
}

/** Their streak (and how far to the next immunity token), then the tokens they hold. */
export function perkLines(member: Pick<PageMember, "streak" | "immunityTokenCount" | "swapTokenCount">, words: Words): PersonLine[] {
  const lines: PersonLine[] = [
    member.streak > 0
      ? {
          key: "streak",
          title: words('people.person.streak', { weeks: member.streak }),
          meta: [
            {
              text:
                member.immunityTokenCount >= IMMUNITY_CAP
                  ? words('people.person.fullImmunity', { n: IMMUNITY_CAP })
                  : words('people.person.nextImmunity', { weeks: IMMUNITY_EVERY - (member.streak % IMMUNITY_EVERY) }),
            },
          ],
        }
      : { key: "streak", title: words('people.person.noStreak'), meta: [{ text: words('people.person.startsStreak') }] },
  ];
  if (member.immunityTokenCount > 0) {
    lines.push({ key: "immunity", title: words('people.person.immunity', { n: member.immunityTokenCount }), meta: [{ text: words('people.person.immunityMeta') }] });
  }
  if (member.swapTokenCount > 0) lines.push({ key: "swap", title: words('people.person.swap'), meta: [{ text: words('people.person.swapMeta') }] });
  if (member.immunityTokenCount <= 0 && member.swapTokenCount <= 0) {
    lines.push({ key: "tokens", title: words('people.person.noTokens'), meta: [{ text: words('people.person.noTokensMeta') }] });
  }
  return lines;
}

/** The month's money so far for one housemate: forfeited (capped at the stake), their share, and the net. */
export function moneyLines(input: {
  projection: StakeView["projection"][number] | null | undefined;
  /** `yyyy-MM`, the month so far. */
  month: string;
  stakeMinor: number;
  /** Their month on the Table, for how many late and missed. */
  record?: TableRow | null;
  currency: Currency;
}, words: Words): PersonLine[] {
  const { month, currency, record } = input;
  const p = input.projection ?? { forfeited: 0, forfeitedRaw: 0, received: 0, net: 0 };
  const why: MetaPart[] =
    p.forfeitedRaw > p.forfeited
      ? [{ text: words('people.person.capped', { stake: formatMoney(input.stakeMinor, currency, words) }) }]
      : record && (record.late || record.missed)
        ? [lateMissedPart(record.late, record.missed, words), { text: words('house.page.inMonth', { month: monthAbbr(month, words) }) }]
        : [{ text: words('people.person.noneForfeited') }];
  return [
    {
      key: "forfeited",
      title: words('people.person.forfeited'),
      meta: why,
      value: formatSigned(-p.forfeited, currency, words),
      losing: p.forfeited > 0,
    },
    {
      key: "received",
      title: words('people.person.share'),
      meta: [{ text: words('people.person.sharedOut', { day: shareOutDay(month, words) }) }],
      value: formatSigned(p.received, currency, words),
    },
    { key: "net", title: words('people.person.net'), meta: [{ text: words('people.person.ifNow') }], value: formatSigned(p.net, currency, words), losing: p.net < 0 },
  ];
}

/**
 * What a housemate owes you or is owed by you from closed months, as House's
 * settle-up says it. What they owe others, or others owe them, stays
 * between the two of them, as a payment's amount does.
 */
export function owingLines(input: {
  transfers: readonly Transfer[];
  personId: string;
  me: string;
  members: readonly Named[];
  currency: Currency;
  ledger: readonly LedgerMoney[];
  closedMonths: readonly string[];
}, words: Words): PersonLine[] {
  const { me, members, currency } = input;
  return input.transfers
    .filter((t) => (t.from === input.personId || t.to === input.personId) && (t.from === me || t.to === me) && t.from !== t.to)
    .map((t) => {
      const amount = formatMoney(t.amount, currency, words);
      const months = monthsInWords(owedMonths(input.ledger, input.closedMonths, t.from), words);
      const title =
        t.from === me
          ? months
            ? words('house.page.youOweFor', { name: firstNameMid(members, t.to, words), amount, months })
            : words('house.page.youOwe', { name: firstNameMid(members, t.to, words), amount })
          : months
            ? words('house.page.owesYouFor', { name: firstNameIn(members, t.from, words), amount, months })
            : words('house.page.owesYou', { name: firstNameIn(members, t.from, words), amount });
      return { key: `${t.from}-${t.to}`, title, meta: [{ text: settleMeta(t, me, members, words) }] };
    });
}

/** Their time away from today on, soonest first; none at all when there is none (the page says so). */
export function awayLines(periods: readonly AwayPeriod[], personId: string, today: string, words: Words): PersonLine[] {
  const theirs = periods
    .filter((p) => p.userId === personId && p.endsOn >= today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return theirs.map((p) => ({
    key: p.id,
    title: dateRange(p.startsOn, p.endsOn, words),
    meta: [{ text: [p.startsOn <= today ? words('people.person.awayNow') : words('people.person.booked'), p.note ?? ""].filter(Boolean).join(COMMA) }],
  }));
}

// A closed month's money ------------------------------------------------------

/** A ledger row as a month's money reads it: with the John a forfeit was for, while it can be read. */
export interface HistoryRow extends LedgerRow {
  john: { name: string; outcome: string | null; due_at?: string | null } | null;
}

/** A line of a month's money besides what each person lost and got: a payment or a correction. */
export interface MoneyLine {
  id: number;
  /** A payment says who paid whom; a correction names its John. */
  title: string;
  meta: string;
  /**
   * Signed from the entry's side of the ledger, as the Stake sums it. A
   * payment you're in has no sign, "£1.34": the ledger books it the other
   * way round from the cash (the payer's row is "+", as it clears what they
   * owed), so a sign would read backwards. Null for a payment between two
   * others: its amount is only theirs to see, as on the Wall.
   */
  amount: string | null;
  /** Money lost, in hazard. */
  losing: boolean;
}

type MoneyInput = { ledger: readonly HistoryRow[]; me: string; members: readonly Named[]; currency: Currency; zone: string };

function moneyLine(row: HistoryRow, input: MoneyInput, words: Words): MoneyLine {
  const { me, members, currency } = input;
  const day = dayLabel(new Date(row.created_at), input.zone, words);
  const signed = formatSigned(row.amount_minor, currency, words);
  if (row.kind === "payment") {
    // Each payment is two rows: + on the payer's side, − on the payee's.
    const payer = row.amount_minor > 0 ? row.user_id : row.counterparty_user_id;
    const payee = row.amount_minor > 0 ? row.counterparty_user_id : row.user_id;
    const to = payee === me ? words('house.stake.yourself') : firstNameMid(members, payee, words);
    return {
      id: row.id,
      title: words('house.stake.paid', { from: called(members, payer, me, words), to }),
      meta: words('house.stake.received', { day }),
      // Your own row of a payment you're in. Unsigned: the ledger books it the other way round from the cash.
      amount: row.user_id === me ? formatMoney(Math.abs(row.amount_minor), currency, words) : null,
      losing: false,
    };
  }
  const whose = [called(members, row.user_id, me, words), day].join(COMMA);
  // An admin's change after a month was split: the difference, in that month (or, before 8 Dec 2026, the one then open).
  const title =
    row.kind === "correction" ? (row.john?.name ? words('house.stake.correctionOf', { john: row.john.name }) : words('house.stake.correction')) : row.kind;
  return { id: row.id, title, meta: whose, amount: signed, losing: row.amount_minor < 0 };
}

/** Someone in a month's money, once: what they lost and what they got, and where that leaves them. */
export interface MonthPerson {
  userId: string;
  /** "You", or their first name. */
  name: string;
  /** Their whole name, for their picture's initials. */
  fullName: string;
  /** "1 late, 3 missed, lost £10, got £7": both amounts only when they lost and got. */
  meta: string;
  /** What they came out with, signed: "+£3", "−£7", "£0". */
  net: string;
  /** Which way the month went for them. */
  trend: "up" | "down" | "level";
  /** What they lost, signed, for the month's line ("−£10"); null with nothing lost. */
  lost: string | null;
}

/** A closed month's money: everyone who lost or got something, most lost first, and its payments and corrections. */
export interface MonthMoney {
  month: string;
  /** "November 2026". */
  label: string;
  people: MonthPerson[];
  /** Payments and corrections, newest first: a payment once, from your side if you're in it, otherwise the payer's. */
  others: MoneyLine[];
}

/** What a month's rows come to for one person: forfeits (less any returned over the stake) and shares of the others'. */
interface Tally {
  late: number;
  missed: number;
  lost: number;
  got: number;
}

function tallies(rows: readonly HistoryRow[]): Map<string, Tally> {
  const out = new Map<string, Tally>();
  const of = (userId: string) => out.get(userId) ?? out.set(userId, { late: 0, missed: 0, lost: 0, got: 0 }).get(userId)!;
  for (const row of rows) {
    if (row.kind === "forfeit") {
      const t = of(row.user_id);
      t.lost += row.amount_minor;
      if (row.john?.outcome === "late") t.late += 1;
      else t.missed += 1;
    } else if (row.kind === "cap_refund") of(row.user_id).lost += row.amount_minor;
    else if (row.kind === "share") of(row.user_id).got += row.amount_minor;
  }
  return out;
}

function monthPerson([userId, t]: [string, Tally], input: MoneyInput, words: Words): MonthPerson {
  const money = (minor: number) => formatMoney(Math.abs(minor), input.currency, words);
  const net = t.lost + t.got;
  const amounts = t.lost < 0 && t.got > 0 ? words('house.stake.lostGot', { lost: money(t.lost), got: money(t.got) }) : "";
  const meta = [lateMissedLine(t.late, t.missed, words), amounts].filter(Boolean).join(COMMA) || words('house.stake.gotShare');
  return {
    userId,
    name: called(input.members, userId, input.me, words),
    fullName: input.members.find((m) => m.userId === userId)?.name ?? called(input.members, userId, input.me, words),
    meta,
    net: formatSigned(net, input.currency, words),
    trend: net > 0 ? "up" : net < 0 ? "down" : "level",
    lost: t.lost < 0 ? formatSigned(t.lost, input.currency, words) : null,
  };
}

/**
 * One month of the whole house's ledger, as Track record's month sheet
 * shows it once the month has closed (Glyn, 7 Dec 2026): each person once,
 * with what they lost to late and missed Johns and what they got of the
 * others', the most lost first; then the month's payments and corrections.
 */
export function monthMoney(input: MoneyInput, month: string, words: Words): MonthMoney {
  const { me } = input;
  const rows = input.ledger.filter((r) => r.month === month);
  const people = [...tallies(rows).entries()]
    .sort(([, a], [, b]) => a.lost + a.got - (b.lost + b.got))
    .map((entry) => monthPerson(entry, input, words));
  const yours = (r: HistoryRow) => r.user_id === me || r.counterparty_user_id === me;
  const others = [...rows.filter((r) => r.kind === "payment"), ...correctionsEach(rows)]
    .filter((r) => r.kind !== "payment" || (yours(r) ? r.user_id === me : r.amount_minor > 0))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)
    .map((r) => moneyLine(r, input, words));
  return { month, label: monthLabel(month, words), people, others };
}

/**
 * A month's corrections, one a person for each John (Glyn, 8 Dec 2026:
 * changing a John after its month is split goes into that month): what
 * every change to it came to for them, as of the latest, and none where
 * it came to nothing. A let-off's hand-back, which names no John, is one
 * a person too.
 */
function correctionsEach(rows: readonly HistoryRow[]): HistoryRow[] {
  const each = new Map<string, HistoryRow>();
  for (const r of rows) {
    if (r.kind !== "correction") continue;
    const key = [r.john?.name ?? "", r.john?.due_at ?? "", r.user_id].join("|");
    const seen = each.get(key);
    const later = !seen || Date.parse(r.created_at) > Date.parse(seen.created_at) || (r.created_at === seen.created_at && r.id > seen.id);
    each.set(key, { ...(later ? r : seen), amount_minor: (seen?.amount_minor ?? 0) + r.amount_minor });
  }
  return [...each.values()].filter((r) => r.amount_minor !== 0);
}

/** Who lost what in a month, in a line: "Lost: Sam −£11, You −£5", or that nothing was late or missed. */
export function monthLostLine(money: MonthMoney, words: Words): string {
  const lost = money.people.filter((p) => p.lost).map((p) => `${p.name} ${p.lost}`);
  return lost.length > 0 ? words('house.stake.lostLine', { people: lost.join(COMMA) }) : words('house.stake.cleanMonth');
}
