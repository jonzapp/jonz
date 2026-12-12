/**
 * Articles at jonz.app/articles: plain answers to what people who share a
 * house ask search engines and AI assistants ("how do we split chores
 * fairly?", "a chore chart for four"), so Jonz is the page that answers them
 * (marketing plan B's guides and comparisons; the search and AI answers
 * strategy). Each is a page to read, written as Help and the policies are
 * (a LegalPage: its date, a lead that answers the question, then sections),
 * and each says when it was written. English only, as the policies are.
 *
 * This file holds what every article shares: its shape, its address and the
 * house numbers they quote. The articles themselves are in article-*.ts, and
 * the list of them in article-list.ts.
 */
import { DEFAULT_RULES } from "./domain";
import type { LegalPage } from "./legal";
import { formatMoney } from "./money";
import { PASS_PRICES } from "./pass";
import type { Words } from "./words-for";

/** How the list groups them: how-tos, chore charts, and comparisons with other apps. */
export const ARTICLE_GROUPS = ["sharing", "charts", "compare"] as const;
export type ArticleGroup = (typeof ARTICLE_GROUPS)[number];

/** One article: a page to read with its own address, its one line, and its group in the list. */
export interface Article extends LegalPage {
  /** Its address under /articles, in the words people search: "split-chores-fairly-with-housemates". */
  slug: string;
  /** One line on what it answers, for search results, a pasted link's card and the list search engines read. */
  about: string;
  /** Its row in the list on jonz.app/articles: a short name and line, one line each (lists.md, "One list, one height"). */
  name: string;
  meta: string;
  group: ArticleGroup;
  /** The day it was written, or its facts last checked, as 2026-12-12: the sitemap's lastmod. Its `updated` line says the same in words. */
  on: string;
}

/** The list of articles, at jonz.app/articles. */
export const ARTICLES_PATH = "/articles";

/** One article's address: jonz.app/articles/split-chores-fairly-with-housemates. */
export function articlePath(slug: string): string {
  return `${ARTICLES_PATH}/${slug}`;
}

/** The articles' addresses, so one article links to another by name and a renamed one can't leave a link behind. */
export const ARTICLE_SLUGS = {
  splitFairly: "split-chores-fairly-with-housemates",
  checklist: "shared-house-cleaning-checklist",
  bins: "who-takes-the-bins-out",
  away: "chores-when-a-housemate-is-away",
  notDoing: "housemate-not-doing-chores",
  money: "putting-money-on-chores",
  agreement: "housemate-agreement",
  compare: "jonz-vs-flatastic-sweepy-tody",
} as const;

/** A chore chart's address: chore-chart-for-4-housemates. */
export function chartSlug(people: number): string {
  return `chore-chart-for-${people}-housemates`;
}

/**
 * The words on an article's sign, its picture in a list: its short name, or
 * for a chore chart all of what it is ("Chore chart for 4 housemates"), as
 * "For 4 housemates" alone says nothing on a sign. English, as the articles are.
 */
export function articleSign(article: Pick<Article, "group" | "slug" | "name">): string {
  const people = article.group === "charts" ? /^chore-chart-for-(\d+)-housemates$/.exec(article.slug)?.[1] : undefined;
  return people ? `Chore chart for ${people} housemates` : article.name;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A day (2026-12-12) as the articles write it: 12 December 2026. */
export function longDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

/** The line under an article's title: when it was written (2026-12-12). */
export function writtenOn(day: string): string {
  return `Written ${longDay(day)}`;
}

/**
 * The numbers the articles quote, as a new house starts (core's
 * DEFAULT_RULES) and in dollars, as the open guide gives them, so an article
 * and the guide never disagree.
 */
export interface ArticleFacts {
  stake: string;
  late: string;
  missed: string;
  passYearly: string;
  /** The Stake's worked example, as the guide's: one late John and one missed, shared between three. */
  exampleOwed: string;
  exampleEach: string;
}

export function articleFacts(words: Words): ArticleFacts {
  const usd = (minor: number) => formatMoney(minor, "USD", words);
  const owed = DEFAULT_RULES.lateForfeitMinor + DEFAULT_RULES.missedForfeitMinor;
  return {
    stake: usd(DEFAULT_RULES.stakeMinor),
    late: usd(DEFAULT_RULES.lateForfeitMinor),
    missed: usd(DEFAULT_RULES.missedForfeitMinor),
    passYearly: usd(PASS_PRICES.USD.yearly),
    exampleOwed: usd(owed),
    exampleEach: usd(Math.round(owed / 3)),
  };
}
