/**
 * The worked examples the articles' rule diagrams draw (article-diagrams.ts
 * names every diagram): the kitchen bin on call, catching up after time
 * away, a month's Stake shared out, a John from due to missed, a month of
 * the starter list by kind, and the house rules maker's sample. Each reads
 * the rule it shows from the code that runs it, so a diagram never shows an
 * old number. English and dollars, as the articles are. apps/site draws them.
 */
import { chartHouse } from "./chore-charts";
import { SPLIT_WEEKS } from "./chore-split";
import { CATCH_UP_PACE, catchUpWeeks } from "./deal";
import { CATEGORIES, CATEGORY_LABEL, DEFAULT_RULES, type Category } from "./domain";
import { agreedBy, rulesParts, sampleAgreement, type RulesPart } from "./house-rules-maker";
import { formatMoney } from "./money";
import { coverOpensAt } from "./outcome";
import { pointsEarned } from "./points";
import { settleMonth } from "./stake";
import { STARTER_LISTS } from "./starter-lists";
import { wordsFor } from "./words-for";

const WORDS = wordsFor("en", "housemates");
const HOUR = 3_600_000;
const usd = (minor: number) => formatMoney(minor, "USD", WORDS);

/** The house of four the examples are about, as the chore charts name it: Alex, Sam, Jo and Priya. */
function names(): string[] {
  return chartHouse(4).people.map((p) => p.name);
}

/** The starter list's kitchen bin, the on-call John a new house begins with. */
function kitchenBin() {
  const bin = STARTER_LISTS.flat_share.find((j) => j.when === "on_call");
  if (!bin) throw new Error("The flat share's starter list has no on-call John.");
  return bin;
}

/** Being on call for the kitchen bin: how many hours there are to do it, what a week of it weighs, and who has it each week. */
export interface OnCallExample {
  john: string;
  respondHours: number;
  /** How often it fills in a week, as the starter list guesses. */
  perWeek: number;
  /** Points × times a week: what being on call counts as. */
  weekPoints: number;
  /** Who is on call in weeks 1 to 4. */
  weeks: string[];
}

export function onCallExample(): OnCallExample {
  const bin = kitchenBin();
  return { john: bin.name, respondHours: bin.respondHours, perWeek: bin.perWeek, weekPoints: bin.points * bin.perWeek, weeks: names() };
}

/** One week of someone's time away and catching up. */
export interface CatchUpWeek {
  week: number;
  away: boolean;
  /** Points of work done that week. */
  did: number;
  /** How far behind their share they are at its end. */
  behind: number;
}

export interface CatchUpExample {
  /** A usual week's share, in points. */
  usual: number;
  /** The most the deal hands anyone in a week while catching up: half as much again. */
  most: number;
  awayWeeks: number;
  weeks: CatchUpWeek[];
  weeksToLevel: number;
}

const USUAL_WEEK = 10;
const AWAY_WEEKS = [2, 3];
const CATCH_UP_SHOWN = 8;

/**
 * Two weeks away in a house that makes up time away in full (a new house's
 * rule), then catching up at the deal's pace: never more than half as much
 * again as a usual week (CATCH_UP_PACE) until level.
 */
export function catchUpExample(): CatchUpExample {
  const most = USUAL_WEEK * (1 + CATCH_UP_PACE);
  let behind = 0;
  const weeks = Array.from({ length: CATCH_UP_SHOWN }, (_, i): CatchUpWeek => {
    const week = i + 1;
    const away = AWAY_WEEKS.includes(week);
    const did = away ? 0 : Math.min(most, USUAL_WEEK + behind);
    behind += USUAL_WEEK - did;
    return { week, away, did, behind };
  });
  return { usual: USUAL_WEEK, most, awayWeeks: AWAY_WEEKS.length, weeks, weeksToLevel: catchUpWeeks(-USUAL_WEEK * AWAY_WEEKS.length, USUAL_WEEK) };
}

/** A month's Stake shared out: one late John and one missed, as the guide's example. */
export interface StakeExample {
  stake: string;
  payer: string;
  forfeits: { outcome: "late" | "missed"; john: string; amount: string }[];
  owes: string;
  /** What Sam owes as a part of the stake, 0 to 1: the most anyone can lose is the stake. */
  ofStake: number;
  shares: { name: string; amount: string }[];
}

const STAKE_MONTH = "2026-11";

export function stakeExample(): StakeExample {
  const house = names();
  const payer = house[1]!;
  const forfeits = [
    { outcome: "late" as const, john: "Bathroom clean", minor: DEFAULT_RULES.lateForfeitMinor },
    { outcome: "missed" as const, john: "Kitchen deep clean", minor: DEFAULT_RULES.missedForfeitMinor },
  ];
  const owed = forfeits.reduce((sum, f) => sum + f.minor, 0);
  const month = settleMonth(house, DEFAULT_RULES.stakeMinor, forfeits.map((f) => ({ userId: payer, amount: f.minor })), STAKE_MONTH);
  return {
    stake: usd(DEFAULT_RULES.stakeMinor),
    payer,
    forfeits: forfeits.map((f) => ({ outcome: f.outcome, john: f.john, amount: usd(f.minor) })),
    owes: usd(owed),
    ofStake: owed / DEFAULT_RULES.stakeMinor,
    shares: house.filter((n) => n !== payer).map((name) => ({ name, amount: usd(month.received[name] ?? 0) })),
  };
}

/** A John left undone, from its due time to missed, as a new house's rules have it. */
export interface JohnDay {
  /** Hours after it was due that anyone else can cover it. */
  coverAfter: number;
  /** Hours after it was due that it's missed. */
  missedAfter: number;
  /** A late John's points out of a 4-point John's. */
  latePoints: number;
  points: number;
  lateFee: string;
  missedFee: string;
}

const DAY_JOHN_POINTS = 4;

export function johnDay(): JohnDay {
  const { coverGraceHours, lateHours } = DEFAULT_RULES;
  const opens = coverOpensAt(new Date(0), coverGraceHours, new Date(lateHours * HOUR));
  return {
    coverAfter: opens.getTime() / HOUR,
    missedAfter: lateHours,
    latePoints: pointsEarned("late", DAY_JOHN_POINTS),
    points: DAY_JOHN_POINTS,
    lateFee: usd(DEFAULT_RULES.lateForfeitMinor),
    missedFee: usd(DEFAULT_RULES.missedForfeitMinor),
  };
}

/** One kind of John in a month of the starter list: each John's points over the month, and their sum. */
export interface KindMonth {
  kind: Category;
  label: string;
  johns: { name: string; points: number }[];
  points: number;
}

export interface StarterMonth {
  kinds: KindMonth[];
  total: number;
  people: number;
  each: number;
}

const STARTER_PEOPLE = 4;

/**
 * Four weeks of the flat share's starter list, kind by kind: a John every N
 * weeks counts its points 4 ÷ N times, and the on-call bin its points each
 * time it fills; then shared by a house of four.
 */
export function starterMonth(): StarterMonth {
  const johns = STARTER_LISTS.flat_share.map((j) => ({
    name: j.name,
    kind: j.preset ?? "other",
    points: j.when === "on_call" ? j.points * j.perWeek * SPLIT_WEEKS : (j.points * SPLIT_WEEKS) / j.everyWeeks,
  }));
  const kinds = CATEGORIES.filter((kind) => johns.some((j) => j.kind === kind)).map((kind): KindMonth => {
    const own = johns.filter((j) => j.kind === kind).map(({ name, points }) => ({ name, points }));
    return { kind, label: CATEGORY_LABEL[kind], johns: own, points: own.reduce((sum, j) => sum + j.points, 0) };
  });
  const total = kinds.reduce((sum, k) => sum + k.points, 0);
  return { kinds, total, people: STARTER_PEOPLE, each: total / STARTER_PEOPLE };
}

/** What the free house rules maker writes before anything is changed: its title, its parts, and who agreed. */
export interface SampleRules {
  title: string;
  parts: RulesPart[];
  agreed: string;
  people: string[];
}

export function sampleRules(): SampleRules {
  const agreement = sampleAgreement();
  return {
    title: WORDS("door.rules.doc.title"),
    parts: rulesParts(agreement, WORDS),
    agreed: agreedBy(agreement, WORDS) ?? "",
    people: agreement.people.map((p) => p.name),
  };
}
