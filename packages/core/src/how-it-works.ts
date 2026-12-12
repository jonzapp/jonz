/**
 * How Jonz works, for Ask Jonz to explain: one short piece per topic, with
 * this house's own numbers in it (its Stake, its forfeits, its hours, its
 * prices). The words come from the app's own copy and the rules in code
 * (stake.ts, pass.ts, the deal), so Jonz explains what the app does, not
 * what a model guesses it does. Claude reads a topic with the how_it_works
 * tool, then walks the person through it with their numbers from the other
 * reads (balances, stake, why_john).
 */
import { APP_NAME } from "./app";
import type { HouseRules } from "./domain";
import { passWords } from "./family";
import { formatMoney } from "./money";
import { PASS_PRICES, PASS_TRIAL_DAYS } from "./pass";
import { ON_CALL_WEEKS } from "./steady-deal";
import { TOURS, tourStepWords, type TourId } from "./tours";
import { makeupKey } from "./word-keys";
import type { Words } from "./words-for";

export const HOW_TOPICS = [
  "today",
  "week",
  "house",
  "settings",
  "fair_shares",
  "deal",
  "points",
  "late_and_missed",
  "covering",
  "stake",
  "settle_up",
  "house_pass",
  "time_away",
  "on_call",
  "swaps",
  "ticks_and_questions",
  "history_and_resets",
  "family",
] as const;
export type HowTopic = (typeof HOW_TOPICS)[number];

/**
 * How Jonz works, in brief, for any assistant that helps someone with it:
 * Ask Jonz's own prompt, and the instructions an app connected over MCP
 * (Claude, ChatGPT) reads before its first tool. The detail, with a house's
 * own numbers, is howItWorks.
 */
export const HOW_JONZ_WORKS = `- A chore is called a John. The house's John list says what needs doing, how often, on which day, and how much effort it is in points.
- Each week the app deals the Johns out fairly between the people at home, weighted by points and by who has done more or less so far (fair shares). A group's Johns (a John only that group shares) are evened out within the group, apart from the rest of the house's, so a group John never changes anyone's turn at the rest. Time away is left out of the deal. Smart deal balances points; Classic takes turns, and whoever's turn it is may go up to half the weekly budget over.
- People tick a John when it's done; housemates can question a tick. A John not done by its due time is late, and later still missed; in a house with a Stake, late and missed Johns cost money at the end of the month. Someone else can cover an overdue John.
- On-call Johns (the bin when it's full) are done when someone flags them, by whoever is on call that week.
- Swaps: you can ask someone to swap one of your Johns for one of theirs.
- Most moves can be undone for a while (house_history says which; in the app, from the move's post on the Wall or its John). Admins can put mistakes right (resets).
- In a family, admins are called parents and members kids; a kid's tick waits for a parent's OK (with no answer in 3 days it counts as OK), and Johns can earn pocket money.
- The app already handles time away, fairness, swaps and reminders, so never add Johns for those.`;

/**
 * How to change or draft a house's John list, for Ask Jonz and for an app
 * connected over MCP alike: who moving in or out touches, and what a new
 * house's first list looks like.
 */
export const JOHN_LIST_ADVICE = `- If someone is moving out or in, the deal already deals between whoever lives there, so only change Johns that name them or a group they're in, and say so.
- Kinds (Kitchen, Garden…) sort the John list and give each John its lid colour; they change nothing in the deal, and they aren't groups. A John in none of the house's kinds sits in No kind, the list's last section; No kind isn't a kind, so it can't be renamed or deleted and no kind can take its name. Deleting a kind moves its Johns to another kind, or else to No kind.
- Setting up a new house (the list is empty): draft the Johns this house needs, usually 6 to 15, covering the usual (kitchen, bathroom, bins, floors) and anything they mention. Sort each John into a kind as you add it. A new house has no kinds yet, so name a few short ones that fit it (usually 3 to 6, such as Kitchen, Bathroom, Bins, Floors), in the person's language, using the same names across the Johns: each is made with its first John. Leave a John in No kind only when no kind fits. If the first message says enough, draft straight away; otherwise ask one short question at a time, at most two before the first draft, then draft anyway and say what you assumed. Spread Johns across the week; bins go out the night before collection; bigger jobs suit the weekend. Similar jobs get similar points. Use exactly the period they ask for (quarterly is everyMonths 3, not every 4 weeks). Groups only when some people share something the others don't (two bathrooms, one per floor); “me” in a group is the person writing.`;

/** What the pieces need to know about the house to use its own numbers. */
export interface HowFacts {
  rules: HouseRules;
  family: boolean;
  /** houses.away_makeup: 100 in full, 50 by half, 0 not at all. */
  awayMakeup: number;
}

/** A page's tour as the guide's lines: what each lit thing is, and what it's for. */
const tourLines = (id: TourId, words: Words) =>
  TOURS[id].steps.map((step) => words("door.guide.page.tourStep", tourStepWords(id, step, words)));

/** What a topic's words are written from: the house's facts, and a few things said more than once. */
interface Telling extends HowFacts {
  words: Words;
  money: (minor: number) => string;
  /** How much of time away is made up, in words. */
  makeup: string;
  prices: (typeof PASS_PRICES)[keyof typeof PASS_PRICES];
  /** The house plays for a Stake. */
  staked: boolean;
}

const lines = (...said: string[]) => said.filter(Boolean).join("\n");

/** Each topic, told with the house's own numbers. */
const TOPICS: Record<HowTopic, (at: Telling) => string> = {
  today: ({ words }) => lines(words("door.guide.page.today.lead"), ...tourLines("today", words)),
  week: ({ words }) => lines(words("door.guide.page.week.lead"), ...tourLines("week", words)),
  house: ({ words }) =>
    lines(
      words("door.guide.page.house.lead"),
      ...tourLines("house", words),
      words("door.guide.page.house.record"),
      ...tourLines("record", words),
      words("door.guide.page.house.setUp"),
      ...tourLines("setUp", words),
    ),
  settings: ({ words }) =>
    lines(
      words("door.guide.page.settings.lead"),
      words("door.guide.page.settings.you"),
      words("door.guide.page.settings.apps"),
      words("door.guide.page.settings.help"),
      words("door.guide.page.settings.leave"),
    ),
  fair_shares: ({ awayMakeup, words, makeup }) =>
    lines(
      words("house.page.rulesSharesBody", { makeup }),
      words("door.guide.page.fair.maths"),
      words("door.guide.page.fair.share"),
      words("door.guide.page.fair.done"),
      words("door.guide.page.fair.missed"),
      words("door.guide.page.fair.standing"),
      words("door.guide.page.fair.newcomer"),
      words("door.guide.page.fair.deal"),
      words("door.guide.page.fair.groups"),
      words(`door.guide.page.fair.away.${awayMakeup >= 100 ? "full" : awayMakeup > 0 ? "half" : "none"}`, { makeup }),
    ),
  deal: ({ rules, words }) =>
    lines(
      words("door.guide.page.deal.lead", { app: APP_NAME, mode: words(`week.steady.modeName.${rules.dealMode}`) }),
      words("door.guide.page.deal.smart", { meta: words("week.steady.modeMeta.smart") }),
      words("door.guide.page.deal.classic", { meta: words("week.steady.modeMeta.classic") }),
      words("door.guide.page.deal.line", { line: words("week.steady.modeFoot") }),
      words("door.guide.page.deal.effort", { budget: words("week.steady.budgetEach", { budget: rules.dealBudget }), foot: words("week.steady.budgetFoot") }),
      words("door.guide.page.deal.who"),
      words("door.guide.page.deal.groups"),
      words("door.guide.page.deal.classicOver"),
      words("door.guide.page.deal.away"),
      words("door.guide.page.deal.why"),
    ),
  points: ({ words }) => lines(words("door.guide.page.points.scale"), words("door.guide.page.points.count")),
  late_and_missed: ({ rules, words, money, staked }) =>
    lines(
      words("door.guide.page.late.late", { hours: rules.lateHours }),
      staked
        ? words("door.guide.page.late.countsStake", { late: money(rules.lateForfeitMinor), missed: money(rules.missedForfeitMinor) })
        : words("door.guide.page.late.counts"),
      words("door.guide.page.late.cover", { hours: rules.coverGraceHours }),
      words("door.guide.page.late.back"),
    ),
  covering: ({ rules, words, staked }) =>
    lines(
      words("door.guide.page.covering.lead", { hours: rules.coverGraceHours }),
      words("door.guide.page.covering.cover"),
      words("door.guide.page.covering.counts"),
      staked ? words("door.guide.page.covering.forfeit") : "",
      words("door.guide.page.covering.helped"),
    ),
  stake: ({ rules, words, money, staked }) => {
    if (!staked) return words("door.guide.page.stake.none");
    const stake = money(rules.stakeMinor);
    const late = money(rules.lateForfeitMinor);
    const missed = money(rules.missedForfeitMinor);
    const both = rules.lateForfeitMinor + rules.missedForfeitMinor;
    return lines(
      words("door.guide.page.stake.lead", { stake }),
      words("door.guide.page.stake.keep", { late, missed }),
      words("door.guide.page.stake.cap", { stake }),
      words("door.guide.page.stake.shared"),
      words("door.guide.page.stake.differences"),
      words("door.guide.page.stake.example", { stake, late, missed, both: money(both), third: money(Math.floor(both / 3)) }),
      words("door.guide.page.stake.real"),
    );
  },
  settle_up: ({ words }) =>
    lines(words("door.guide.page.settle.balances"), words("door.guide.page.settle.payments"), words("door.guide.page.settle.splitwise")),
  house_pass: ({ family, words, money, prices }) =>
    lines(
      words("house.pass.lead"),
      words("house.pass.promise"),
      words("door.guide.page.pass.adds", {
        extras: passWords(family ? "family" : "housemates", words)
          .extras.map((e) => words("door.guide.page.pass.extra", { title: e.title, meta: e.meta }))
          .join(" "),
      }),
      words("house.pass.free"),
      words("door.guide.page.pass.prices", {
        yearly: money(prices.yearly),
        perMonth: money(Math.round(prices.yearly / 12)),
        monthly: money(prices.monthly),
        days: PASS_TRIAL_DAYS,
      }),
      // Split the Pass: in a family the parents pay.
      family ? "" : words("door.guide.page.pass.split"),
      words("house.pass.money"),
      words("house.pass.hardship"),
    ),
  time_away: ({ words, makeup }) => lines(words("door.guide.page.away.book"), words("door.guide.page.away.makeup", { makeup })),
  on_call: ({ words }) =>
    lines(
      words("door.guide.page.onCall.what"),
      words("door.guide.page.onCall.flag"),
      words("door.guide.page.onCall.more"),
      words("door.guide.page.onCall.deal", { weeks: ON_CALL_WEEKS }),
    ),
  swaps: ({ words }) => lines(words("door.guide.page.swaps.ask"), words("house.page.rulesSwapBody")),
  ticks_and_questions: ({ rules, words }) =>
    lines(words("door.guide.page.ticks.question", { hours: rules.disputeHours }), words("door.guide.page.ticks.photo")),
  history_and_resets: ({ words }) => lines(words("door.guide.page.history.list"), words("door.guide.page.history.resets")),
  family: ({ family, words }) =>
    family
      ? lines(words("door.guide.page.family.parents"), words("door.guide.page.family.ok"), words("door.guide.page.family.money"))
      : words("door.guide.page.family.not"),
};

/** One topic, in plain lines, with the house's numbers. */
export function howItWorks(topic: HowTopic, facts: HowFacts, words: Words): string {
  const { rules } = facts;
  return TOPICS[topic]({
    ...facts,
    words,
    money: (minor) => formatMoney(minor, rules.currency, words),
    makeup: words(`house.page.makeup.${makeupKey(facts.awayMakeup)}`),
    prices: PASS_PRICES[rules.currency],
    staked: rules.stakeMinor > 0,
  });
}

/** The guide anyone can read, at jonz.app/guide. In a house, the guide is the house's own (/house/guide). */
export const OPEN_GUIDE_PATH = "/guide";

/** A topic of the open guide, or its list: jonz.app/guide/deal. */
export function openGuidePath(topic?: HowTopic): string {
  return topic ? `${OPEN_GUIDE_PATH}/${topic}` : OPEN_GUIDE_PATH;
}

/**
 * The guide: the same pieces as Ask Jonz reads, for people to read, with
 * the house's own numbers. Each topic's title and a line on what it covers;
 * Help's Read the guide opens the list, grouped as here.
 */
export function guideTopic(topic: HowTopic, words: Words): { title: string; meta: string } {
  return { title: words(`door.guide.topic.${topic}.title`), meta: words(`door.guide.topic.${topic}.meta`) };
}

/** The guide's sections, each labelled door.guide.section.<key>. */
const GUIDE_SECTIONS: readonly { key: "start" | "how" | "money" | "family"; topics: readonly HowTopic[] }[] = [
  { key: "start", topics: ["today", "week", "house", "settings"] },
  {
    key: "how",
    topics: ["deal", "points", "fair_shares", "ticks_and_questions", "late_and_missed", "covering", "swaps", "on_call", "time_away", "history_and_resets"],
  },
  { key: "money", topics: ["stake", "settle_up", "house_pass"] },
  { key: "family", topics: ["family"] },
];

/** The guide's sections for this kind of house: a family has no Stake to settle, and only a family reads about families. */
export function guideSections(family: boolean, words: Words): { label: string; topics: HowTopic[] }[] {
  const leftOut: readonly HowTopic[] = family ? ["stake", "settle_up"] : ["family"];
  return GUIDE_SECTIONS.map((s) => ({ label: words(`door.guide.section.${s.key}`), topics: s.topics.filter((t) => !leftOut.includes(t)) })).filter((s) => s.topics.length > 0);
}

/** Whether a guide address names a topic. */
export function isHowTopic(topic: string): topic is HowTopic {
  return (HOW_TOPICS as readonly string[]).includes(topic);
}

/**
 * A piece as Markdown for the guide's page (drawn as Jonz's replies are):
 * its "- " lines a list, its other lines paragraphs.
 */
export function guideMarkdown(text: string): string {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines
    .map((line, i) => {
      const item = line.startsWith("- ");
      const after = i === 0 ? "" : item && lines[i - 1].startsWith("- ") ? "\n" : "\n\n";
      // A paragraph's own Markdown marks stay words: a leading number isn't a list, a star isn't bold.
      const said = line.replace(/([*_`[\]<>#])/g, "\\$1").replace(/^(\d+)\./, "$1\\.");
      return after + (item ? `- ${said.slice(2)}` : said);
    })
    .join("");
}
