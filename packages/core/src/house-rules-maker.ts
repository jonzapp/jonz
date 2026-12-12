/**
 * The free house rules maker at jonz.app/tools/house-rules: anyone, signed
 * in or not, picks how the people they're about to live with will share the
 * chores, guests, bills and quiet hours, and gets them written out as the
 * house's rules to copy into the group chat. "Start this house" carries the
 * chores into a new house as its John list, as the chore split's does. Pure:
 * the page only shows what this writes.
 */
import { sampleSplit, splitName, type SplitChore, type SplitList, type SplitPerson } from "./chore-split";
import type { Words } from "./words-for";

/** Where the free house rules maker lives (app/tools/house-rules.tsx). */
export const HOUSE_RULES_PATH = "/tools/house-rules";

/** How many nights a week a guest can stay: 0 is ask everyone first, 7 any night. */
export const GUEST_NIGHTS = [0, 1, 2, 3, 7] as const;
export type GuestNights = (typeof GUEST_NIGHTS)[number];

/** When a guest is said, once they don't need asking about. */
export const GUEST_TELL = ["none", "sameDay", "dayBefore"] as const;
export type GuestTell = (typeof GUEST_TELL)[number];

/** How rent and bills are split. */
export const BILL_SPLIT = ["equal", "room"] as const;
export type BillSplit = (typeof BILL_SPLIT)[number];

/** Who pays the bills. */
export const BILL_PAYER = ["one", "each", "account"] as const;
export type BillPayer = (typeof BILL_PAYER)[number];

/** How soon everyone pays their part. */
export const BILL_WITHIN = ["three", "week", "month"] as const;
export type BillWithin = (typeof BILL_WITHIN)[number];

/** Who buys what the house shares: cleaning things, toilet roll. */
export const SUPPLIES = ["kitty", "turns", "own"] as const;
export type Supplies = (typeof SUPPLIES)[number];

/** Quiet hours as from and until, on the 24-hour clock every time in Jonz is said in, or none. */
export const QUIET_TIMES = ["off", "22:00-07:00", "23:00-07:00", "23:00-08:00", "00:00-08:00", "00:00-09:00", "01:00-09:00"] as const;
export type QuietTime = (typeof QUIET_TIMES)[number];

/** The longest "anything else" the rules take: a few lines, not an essay. */
export const RULES_EXTRA_MAX = 600;

/** Everything the maker asks, as the page holds it. */
export interface HouseAgreement {
  people: SplitPerson[];
  chores: SplitChore[];
  guests: { nights: GuestNights; tell: GuestTell };
  bills: { split: BillSplit; payer: BillPayer; within: BillWithin; supplies: Supplies };
  /** Sunday to Thursday nights, then Friday and Saturday nights. */
  quiet: { week: QuietTime; weekend: QuietTime };
  /** The house's own rules, one a line. */
  extra: string;
}

/**
 * The example house the page opens with: the chore split's three people and
 * their Johns, and the choices most houses make, so the rules are already
 * written before anything is picked.
 */
export function sampleAgreement(): HouseAgreement {
  const { people, chores } = sampleSplit();
  return {
    people,
    chores,
    guests: { nights: 2, tell: "sameDay" },
    bills: { split: "equal", payer: "one", within: "week", supplies: "kitty" },
    quiet: { week: "23:00-07:00", weekend: "00:00-09:00" },
    extra: "",
  };
}

/** How many nights a guest can stay, as the maker's list says it: "2 nights a week". */
export function guestNightsLabel(nights: GuestNights, words: Words): string {
  if (nights === 0) return words("door.rules.guestNight.ask");
  return nights === 7 ? words("door.rules.guestNight.any") : words("door.rules.guestNight.perWeek", { n: nights });
}

/** Quiet hours as the list and the rules say them: "23:00–07:00", or none. */
export function quietLabel(quiet: QuietTime, words: Words): string {
  return quiet === "off" ? words("door.rules.quietOff") : quiet.replace("-", "–");
}

/** One part of the written rules: its heading, and a line each. */
export interface RulesPart {
  heading: string;
  lines: string[];
}

/** Everyone's names, all of them: "Alex, Sam and Jo". */
function everyone(list: SplitList, words: Words): string {
  const names = list.people.map((p) => splitName(p, list, words));
  return names.length < 2 ? names.join("") : words("wall.feed.namesAnd", { first: names.slice(0, -1).join(", "), last: names[names.length - 1] });
}

function guestLines({ nights, tell }: HouseAgreement["guests"], words: Words): string[] {
  if (nights === 0) return [words("door.rules.doc.guestAsk")];
  const stay = nights === 7 ? words("door.rules.doc.guestAny") : words("door.rules.doc.guestUpTo", { n: nights });
  return [stay, words(`door.rules.doc.guestTell.${tell}`)];
}

function quietLine(nights: string, quiet: QuietTime, words: Words): string {
  if (quiet === "off") return words("door.rules.doc.quietOff", { nights });
  const [from, until] = quiet.split("-");
  return words("door.rules.doc.quiet", { nights, from, until });
}

/**
 * The house's rules as the maker writes them, a part each: the chores (when
 * there are any) and how they go round, guests, bills, quiet hours, and the
 * house's own lines last (when there are any).
 */
export function rulesParts(agreement: HouseAgreement, words: Words): RulesPart[] {
  const { chores, guests, bills, quiet } = agreement;
  const extra = agreement.extra
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const parts: (RulesPart | null)[] = [
    chores.length
      ? {
          heading: words("door.split.chores"),
          lines: [
            words("door.rules.doc.choresHow"),
            ...chores.map((c) => words("door.rules.doc.chore", { name: c.name.trim(), weeks: c.everyWeeks })),
          ],
        }
      : null,
    { heading: words("door.rules.guests"), lines: guestLines(guests, words) },
    {
      heading: words("door.rules.bills"),
      lines: [
        words(`door.rules.doc.billSplit.${bills.split}`),
        words(`door.rules.doc.billPayer.${bills.payer}`),
        words(`door.rules.doc.billWithin.${bills.within}`),
        words(`door.rules.doc.supplies.${bills.supplies}`),
      ],
    },
    {
      heading: words("door.rules.quiet"),
      lines: [quietLine(words("door.rules.quietWeek"), quiet.week, words), quietLine(words("door.rules.quietWeekend"), quiet.weekend, words)],
    },
    extra.length ? { heading: words("door.rules.extra"), lines: extra } : null,
  ];
  return parts.filter((p): p is RulesPart => p !== null);
}

/** Who agreed: "Agreed by Alex, Sam and Jo." Nothing while nobody is listed. */
export function agreedBy(agreement: HouseAgreement, words: Words): string | null {
  return agreement.people.length ? words("door.rules.doc.agreedBy", { names: everyone(agreement, words) }) : null;
}

/**
 * Words someone typed, said as typed in Markdown: each mark Markdown reads
 * (a star, a bracket, a hash, and the colon and at sign a web or email
 * address is found by) escaped, so a name like "Jo_Smith" or a rule like
 * "*no* parties" shows as it was typed, and nothing typed becomes a link.
 */
export function plainMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~:@]/g, "\\$&");
}

/**
 * The rules as Markdown, for the page and for the copy search engines read:
 * who agreed, then a heading and a list for each part. Everything typed is
 * escaped (plainMarkdown); the words files' own lines are the app's.
 */
export function rulesMarkdown(agreement: HouseAgreement, words: Words): string {
  const by = agreedBy(agreement, words);
  const parts = rulesParts(agreement, words).map(({ heading, lines }) => `### ${heading}\n\n${lines.map((l) => `- ${plainMarkdown(l)}`).join("\n")}`);
  return [...(by ? [plainMarkdown(by)] : []), ...parts].join("\n\n");
}

/**
 * The rules as plain words, to paste into a group chat: a title, who
 * agreed, then each part's heading with its lines under it, a blank line
 * between parts.
 */
export function rulesText(agreement: HouseAgreement, words: Words): string {
  const by = agreedBy(agreement, words);
  const head = [words("door.rules.doc.title"), ...(by ? [by] : [])].join("\n");
  const parts = rulesParts(agreement, words).map(({ heading, lines }) => [heading, ...lines.map((l) => `- ${l}`)].join("\n"));
  return [head, ...parts].join("\n\n");
}

/**
 * The page's words as Markdown, for the copy of the page that search engines
 * and AI assistants read without running the app: its heading and intro,
 * what it asks, the example house's rules as the page opens with them, and
 * what a house adds.
 */
export function houseRulesMarkdown(words: Words): string {
  const asks = [words("door.split.people"), words("door.split.chores"), words("door.rules.guests"), words("door.rules.bills"), words("door.rules.quiet"), words("door.rules.extra")];
  return [
    `# ${words("door.rules.heading")}`,
    words("door.rules.intro"),
    `## ${words("door.rules.asks")}`,
    asks.map((a) => `- ${a}`).join("\n"),
    `## ${words("door.rules.yours")}`,
    rulesMarkdown(sampleAgreement(), words),
    words("door.rules.startBody"),
  ].join("\n\n");
}
