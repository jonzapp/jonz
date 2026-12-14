/**
 * The blocks a page's words (MDX, in the pages table) can hold for a
 * house: its own numbers, the parts only some houses read, a tour's steps
 * and a line the app says on a screen. They're filled in here, as plain
 * Markdown, before anything draws the page, so the app, the site, Ask Jonz
 * and an app connected over MCP read the same words with the same numbers:
 *
 * - `<Fact name="stake" />`: one of the house's numbers (pageFacts), in the
 *   reader's language: a house's own in its guide, a new house's anywhere
 *   else (the site, the open guide).
 * - `<When house="staked">…</When>`: words only some houses read.
 *   `house` is staked, unstaked, family or housemates; `away` is full, half
 *   or none (how much time away is made up). On a line of its own (or
 *   lines, with the tags on their own lines) the whole line goes with it.
 * - `<Tour name="today" />`: a tour's steps, as the tour says them
 *   (tours.ts), so the guide and the tours never disagree.
 * - `<Words id="house.pass.lead" />`: a line from the app's words files,
 *   as its screen says it, so a page doesn't say it a second time.
 *
 * Nothing in the words runs: a block is found by its shape, and one this
 * doesn't know is left out (pageBlockProblems names it for the editor).
 */
import type { HowFacts } from "./how-it-works";
import { MESSAGES, type WordId } from "./locales";
import { passWords } from "./family";
import { formatMoney } from "./money";
import { PASS_PRICES, PASS_TRIAL_DAYS } from "./pass";
import { ON_CALL_WEEKS } from "./steady-deal";
import { isTourId, TOURS, tourStepWords } from "./tours";
import { makeupKey } from "./word-keys";
import type { Words } from "./words-for";

/** The numbers a page can say, each by its name in <Fact name="…" />. */
export const PAGE_FACTS = [
  "stake",
  "late",
  "missed",
  "exampleOwed",
  "exampleEach",
  "lateHours",
  "coverHours",
  "disputeHours",
  "dealMode",
  "makeup",
  "passYearly",
  "passPerMonth",
  "passMonthly",
  "passExtras",
  "trialDays",
  "onCallWeeks",
] as const;
export type PageFact = (typeof PAGE_FACTS)[number];

/** What <When> can ask of a house. */
const WHEN = {
  house: ["staked", "unstaked", "family", "housemates"],
  away: ["full", "half", "none"],
} as const;

/** Each of a house's numbers, as the reader's language writes it. */
export function pageFacts({ rules, family, awayMakeup }: HowFacts, words: Words): Record<PageFact, string> {
  const money = (minor: number) => formatMoney(minor, rules.currency, words);
  const count = (n: number) => words.intl.formatNumber(n);
  const hours = (n: number) => words("common.date.hoursCount", { n });
  const prices = PASS_PRICES[rules.currency];
  const owed = rules.lateForfeitMinor + rules.missedForfeitMinor;
  return {
    stake: money(rules.stakeMinor),
    late: money(rules.lateForfeitMinor),
    missed: money(rules.missedForfeitMinor),
    // The Stake's worked example: one late John and one missed, shared between the other three.
    exampleOwed: money(owed),
    exampleEach: money(Math.floor(owed / 3)),
    lateHours: hours(rules.lateHours),
    coverHours: hours(rules.coverGraceHours),
    disputeHours: hours(rules.disputeHours),
    dealMode: words(`week.steady.modeName.${rules.dealMode}`),
    makeup: words(`house.page.makeup.${makeupKey(awayMakeup)}`),
    passYearly: money(prices.yearly),
    passPerMonth: money(Math.round(prices.yearly / 12)),
    passMonthly: money(prices.monthly),
    passExtras: passWords(family ? "family" : "housemates", words)
      .extras.map((e) => words("door.guide.page.pass.extra", { title: e.title, meta: e.meta }))
      .join(" "),
    trialDays: count(PASS_TRIAL_DAYS),
    onCallWeeks: count(ON_CALL_WEEKS),
  };
}

const isFact = (name: string): name is PageFact => (PAGE_FACTS as readonly string[]).includes(name);
const isWordId = (id: string): id is WordId => id in (MESSAGES.en ?? {});

/** A line's own Markdown marks kept as words: a star isn't bold, a leading number isn't a list. */
export function plainWords(text: string): string {
  return text.replace(/([*_`[\]<>#])/g, "\\$1");
}

/** A line of plain words as Markdown: its marks kept as words, a leading "1." not a list. */
export function plainLine(line: string): string {
  return plainWords(line).replace(/^(\d+)\./, "$1\\.");
}

/** `name="stake"` → { name: "stake" }. */
function attrsOf(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of source.matchAll(/([a-zA-Z]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}

/** Whether a <When>'s house is the one reading. A condition it doesn't know is never met. */
function met(attrs: Record<string, string>, { rules, family, awayMakeup }: HowFacts): boolean {
  const names = Object.keys(attrs);
  if (names.length === 0) return false;
  return names.every((name) => {
    const is = attrs[name];
    if (name === "house") {
      if (is === "staked") return rules.stakeMinor > 0;
      if (is === "unstaked") return rules.stakeMinor <= 0;
      if (is === "family") return family;
      if (is === "housemates") return !family;
      return false;
    }
    if (name === "away") return is === (awayMakeup >= 100 ? "full" : awayMakeup > 0 ? "half" : "none");
    return false;
  });
}

/** What a page is told from: the house's facts, its numbers in words, and the reader's words. */
interface Telling {
  facts: HowFacts;
  said: Record<PageFact, string>;
  words: Words;
}

/** A <When> with no other <When> inside it. */
const INNERMOST_WHEN = /<When\b([^>]*)>((?:(?!<When\b)[\s\S])*?)<\/When>/;

/**
 * Keeps or leaves out each <When>, the innermost first, so one can sit
 * inside another. One that fills its line (or lines, its tags on their own
 * lines) takes the line with it when it's left out.
 */
function whens(body: string, facts: HowFacts): string {
  let out = body;
  for (let m = INNERMOST_WHEN.exec(out); m; m = INNERMOST_WHEN.exec(out)) {
    const start = m.index;
    const end = start + m[0].length;
    const after = /^[ \t]*(?:\n|$)/.exec(out.slice(end));
    const wholeLine = (start === 0 || out[start - 1] === "\n") && after !== null;
    const inner = wholeLine && m[2].startsWith("\n") && m[2].endsWith("\n") ? m[2].slice(1, -1) : m[2];
    const kept = met(attrsOf(m[1]), facts);
    const rest = !kept && wholeLine && after ? end + after[0].length : end;
    out = out.slice(0, start) + (kept ? inner : "") + out.slice(rest);
  }
  return out;
}

/** A tour's steps as the guide's lines: what each lit thing is, and what it's for. */
function tourLines(name: string, words: Words): string {
  if (!isTourId(name)) return "";
  return TOURS[name].steps.map((step) => plainLine(words("door.guide.page.tourStep", tourStepWords(name, step, words)))).join("\n");
}

/** Fills in the self-closing blocks: Fact, Tour, Words. */
function fills(body: string, { facts, said, words }: Telling): string {
  const values = { makeup: said.makeup, budget: facts.rules.dealBudget };
  return body.replace(/<(Fact|Tour|Words)\b([^>]*?)\/>/g, (_, block: string, attrs: string) => {
    const { name, id } = attrsOf(attrs);
    if (block === "Fact") return name && isFact(name) ? plainWords(said[name]) : "";
    if (block === "Tour") return name ? tourLines(name, words) : "";
    return id && isWordId(id) ? plainWords(words(id, values)) : "";
  });
}

/** Lines tidied once blocks have gone: no runs of blank lines, a list's items together. */
function tidy(markdown: string): string {
  return markdown
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^(- .*)\n\n(?=- )/gm, "$1\n")
    .trim();
}

/** A page's words for one house, its blocks filled in: plain Markdown, as the app and the site draw it. */
export function pageForHouse(body: string, facts: HowFacts, words: Words): string {
  const telling: Telling = { facts, said: pageFacts(facts, words), words };
  return tidy(fills(whens(body, facts), telling));
}

/** The blocks in a page's words that nothing will fill in: a name, a tour, a line or a condition that doesn't exist. */
export function pageBlockProblems(body: string): string[] {
  const problems: string[] = [];
  for (const m of body.matchAll(/<(Fact|Tour|Words)\b([^>]*?)\/>/g)) {
    const { name, id } = attrsOf(m[2]);
    if (m[1] === "Fact" && !(name && isFact(name))) problems.push(`<Fact name="${name ?? ""}" />`);
    if (m[1] === "Tour" && !(name && isTourId(name))) problems.push(`<Tour name="${name ?? ""}" />`);
    if (m[1] === "Words" && !(id && isWordId(id))) problems.push(`<Words id="${id ?? ""}" />`);
  }
  for (const m of body.matchAll(/<When\b([^>]*)>/g)) {
    const attrs = attrsOf(m[1]);
    const known = Object.entries(attrs).every(([name, is]) => name in WHEN && (WHEN[name as keyof typeof WHEN] as readonly string[]).includes(is));
    if (!known || Object.keys(attrs).length === 0) problems.push(`<When${m[1]}>`);
  }
  const opened = body.match(/<When\b/g)?.length ?? 0;
  const closed = body.match(/<\/When>/g)?.length ?? 0;
  if (opened !== closed) problems.push("<When> without </When>");
  return problems;
}
