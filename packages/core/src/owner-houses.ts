import type { Words } from "./words-for";
import type { ListFacet, ListWhen } from "./admin-list";
import { monthLabel, weekRange } from "./format";
import type { FoundBy, HouseKind } from "./domain";
import type { PassPlan } from "./pass";
import { monthOf } from "./week";
import { zonePlace } from "./zones";

// The owner's Overview and Houses (docs/specs/owner-admin.md, "Overview" and
// "Houses"). The database counts and finds (supabase/migrations/
// 20270112090000_baseline.sql); these are the words, and the figures in
// sentences.

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const n = (count: number) => count.toLocaleString("en-GB");
const day = (iso: string) => {
  const at = new Date(iso);
  return `${at.getUTCDate()} ${MONTH[at.getUTCMonth()]}`;
};
const dayYear = (iso: string) => `${day(iso)} ${new Date(iso).getUTCFullYear()}`;
/** A date with no time ("2026-11-02"), read as that day wherever you are. */
const plainDay = (date: string) => day(`${date}T12:00:00Z`);

/** "2 min ago", "3 h ago", "4 days ago", "12 Oct". */
export function houseAgo(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return days === 1 ? "yesterday" : `${days} days ago`;
  return day(iso);
}

/** "74%", or null when nothing came due. */
export function percentOf(part: number, whole: number): string | null {
  if (whole <= 0) return null;
  return `${Math.round((part / whole) * 100)}%`;
}

// --- Houses ------------------------------------------------------------------------------

/** A house as the list shows it. */
export interface HouseRow {
  id: string;
  name: string;
  joinCode: string;
  people: number;
  passPlan: PassPlan;
  passUntil: string | null;
  lastActive: string | null;
  onTime: number;
  settled: number;
  createdAt: string;
  /** The list's own order: lastActive, or never for a house never used. */
  sortAt: string;
}

/** What a house's Pass is now: a paid Pass, free for good ("founding"), the free month, or none. */
export type PassNow = "pass" | "founding" | "trial" | "none";

export function passNow(plan: PassPlan, until: string | null, now: Date): PassNow {
  if (plan === "founding") return "founding";
  if (!until || new Date(until) <= now) return "none";
  return plan === "trial" ? "trial" : "pass";
}

/** The Pass column: "Pass", "Free for good", "Trial", "None". */
export function passLabel(plan: PassPlan, until: string | null, now: Date, words: Words): string {
  return words(`admin.houses.passNow.${passNow(plan, until, now)}` as const);
}

/** A house's line under its name on a phone: "5 people, Pass, active 2 min ago, 74% on time". */
export function houseMeta(row: HouseRow, now: Date, words: Words): string {
  const parts = [row.people === 1 ? "1 person" : `${n(row.people)} people`, passLabel(row.passPlan, row.passUntil, now, words)];
  parts.push(row.lastActive ? `active ${houseAgo(row.lastActive, now)}` : words('admin.houses.neverActive').toLowerCase());
  const onTime = percentOf(row.onTime, row.settled);
  if (onTime) parts.push(`${onTime} on time`);
  return parts.join(", ");
}

/** One house, read only. */
export interface HouseDetail {
  id: string;
  name: string;
  /** Housemates or a family: a family's admins are its parents, everyone else a kid. */
  kind: HouseKind;
  joinCode: string;
  createdAt: string;
  firstDealtAt: string | null;
  timezone: string;
  currency: string;
  dealMode: string;
  passPlan: PassPlan;
  passUntil: string | null;
  passBuyer: string | null;
  billed: boolean;
  lastActive: string | null;
  johns: number;
  people: HousePerson[];
}

export interface HousePerson {
  id: string;
  name: string;
  role: "admin" | "member";
  joinedAt: string;
  movingOutOn: string | null;
  onTime: number;
  settled: number;
  awayUntil: string | null;
}

/**
 * Under the house's name: "Started 3 Sep, Priya and Ade are admins", or for
 * a family "Started 3 Sep, Priya and Ade are the parents".
 */
export function houseLead(house: HouseDetail): string {
  const admins = house.people.filter((p) => p.role === "admin").map((p) => p.name);
  const family = house.kind === "family";
  const parts = [`Started ${day(house.createdAt)}`];
  if (admins.length === 1) parts.push(`${admins[0]} is the ${family ? "parent" : "admin"}`);
  else if (admins.length > 1) parts.push(`${admins.slice(0, -1).join(", ")} and ${admins[admins.length - 1]} are ${family ? "the parents" : "admins"}`);
  return parts.join(", ");
}

/**
 * A person's line: "admin, 6 of 7 on time", "away until 2 Nov", "moving out
 * 3 Dec". In a family everyone has a role: "parent, …" or "kid, …". With
 * nothing settled lately it says the last four weeks, so it never reads as
 * having no Johns to come.
 */
export function personMeta(person: HousePerson, kind: HouseKind = "housemates"): string {
  const parts: string[] = [];
  if (kind === "family") parts.push(person.role === "admin" ? "parent" : "kid");
  else if (person.role === "admin") parts.push("admin");
  if (person.awayUntil) parts.push(`away until ${plainDay(person.awayUntil)}`);
  else if (person.settled > 0) parts.push(`${person.onTime} of ${person.settled} on time`);
  else parts.push("nothing came due in the last four weeks");
  if (person.movingOutOn) parts.push(`moving out ${plainDay(person.movingOutOn)}`);
  return parts.join(", ");
}

/** The Pass, as a title and a line: "House Pass, yearly" / "Priya pays, renews 3 Sep 2027". */
export function passDetail(house: HouseDetail, now: Date): { title: string; meta: string } {
  const state = passNow(house.passPlan, house.passUntil, now);
  if (state === "founding") return { title: "Free Pass", meta: house.passBuyer ? `For good, bought by ${house.passBuyer}` : "For good, a gift" };
  if (state === "trial") return { title: "The free month", meta: `Ends ${dayYear(house.passUntil!)}` };
  if (state === "none") return { title: "No House Pass", meta: house.passUntil ? `Ended ${dayYear(house.passUntil)}` : "Never had one" };
  const payer = house.passBuyer ? `${house.passBuyer} pays` : "Paid";
  return {
    title: `House Pass, ${house.passPlan}`,
    meta: `${payer}, ${house.billed ? "renews" : "ends"} ${dayYear(house.passUntil!)}`,
  };
}

/**
 * The settings that help on a support email, a row each: who lives there
 * (housemates or a family), its time zone as a place ("London, United
 * Kingdom"), its currency, its join code and how many Johns it has.
 */
export function houseFacts(house: HouseDetail, words: Words): { key: "kind" | "zone" | "currency" | "code" | "johns"; label: string; value: string }[] {
  return [
    { key: "kind", label: words('admin.houses.facts.kind'), value: words(`admin.houses.kinds.${house.kind}` as const) },
    { key: "zone", label: words('admin.houses.facts.zone'), value: zonePlace(house.timezone, words) },
    { key: "currency", label: words('admin.houses.facts.currency'), value: house.currency },
    { key: "code", label: words('admin.houses.facts.code'), value: house.joinCode },
    { key: "johns", label: words('admin.houses.facts.johns'), value: n(house.johns) },
  ];
}

/** The Houses list's filters: its Pass and how lately it was used. When is when it started. */
export const HOUSE_FACETS: readonly ListFacet[] = [
  {
    key: "pass",
    label: "Pass",
    options: [
      { value: "any", label: "Any" },
      { value: "paid", label: "Paid", words: ["paid", "pass", "yearly", "monthly", "founding"] },
      { value: "trial", label: "Free month", words: ["trial", "free"] },
      { value: "none", label: "None", words: ["none", "lapsed", "ended", "expired"] },
    ],
  },
  {
    key: "active",
    label: "Active",
    options: [
      { value: "any", label: "Any" },
      { value: "week", label: "This week", words: ["active", "week", "used"] },
      { value: "month", label: "This month", words: ["month"] },
      { value: "quiet", label: "Quiet a month", words: ["quiet", "inactive", "dead", "idle"] },
    ],
  },
];

export const HOUSE_WHEN: ListWhen = { label: "Started", moments: false };

// --- Overview ----------------------------------------------------------------------------

export interface OverviewNeed {
  kind: "report" | "deletion";
  id: string;
  name: string | null;
  words: string | null;
  house: string | null;
  at: string;
}

/** What the Overview's figures count: this week (from Monday) or this month, as the house's Track record does. */
export type OverviewSpan = "week" | "month";

export interface Overview {
  span: OverviewSpan;
  /** When the week or month began. */
  from: string;
  houses: number;
  housesNew: number;
  housesNewBefore: number;
  people: number;
  inHouses: number;
  active: number;
  passes: { monthly: number; yearly: number; founding: number; trial: number };
  onTime: { onTime: number; late: number; missed: number };
  ask: { turns: number; failed: number };
  weeks: { ends: string; active: number }[];
  clock: string | null;
  reports: number;
  needs: OverviewNeed[];
  /** The span's new houses by where their starter came from, most first; past the sixth, the rest together as `others`. */
  sources: OverviewSource[];
  /** The span's new houses by how their starter said they found Jonz, most first (null: they didn't say). Moves aren't asked. */
  said: { answer: FoundBy | null; houses: number }[];
}

/**
 * Where a new house's starter came from (house_sources): moving on from a
 * house on Jonz; a tagged link (`name` its ref or utm_source); a site that
 * sent them (`name` its host); straight to jonz.app; not known (no record:
 * started before this was counted, or not on the web); or the smaller
 * sources together.
 */
export interface OverviewSource {
  kind: "moving" | "link" | "site" | "direct" | "unknown" | "others";
  name: string | null;
  houses: number;
}

/** One figure on the Overview: what it counts, the number, and what it means. */
export interface Figure {
  key: string;
  label: string;
  value: string;
  meta: string;
}

const change = (now: number, before: number, which: OverviewSpan) => {
  const span = which === "week" ? "last week" : "last month";
  if (now === before) return `the same as ${span}`;
  return now > before ? `up ${n(now - before)} on ${span}` : `down ${n(before - now)} on ${span}`;
};

/** The figures' heading, as the Track record names its span: "2–8 Nov", or "November 2026". */
export function overviewRange(o: Pick<Overview, "span" | "from">, zone: string, words: Words): string {
  const from = new Date(o.from);
  if (o.span === "month") return monthLabel(monthOf(from, zone), words);
  return weekRange(from, new Date(from.getTime() + 7 * 86_400_000), zone, words);
}

/** The six figures, in reading order. */
export function ownerFigures(o: Overview, words: Words): Figure[] {
  const paid = o.passes.monthly + o.passes.yearly + o.passes.founding;
  const settled = o.onTime.onTime + o.onTime.late + o.onTime.missed;
  const perHouse = o.houses > 0 ? (o.inHouses / o.houses).toFixed(1) : "0";
  return [
    { key: "houses", label: "Houses", value: n(o.houses), meta: `${n(o.housesNew)} new, ${change(o.housesNew, o.housesNewBefore, o.span)}` },
    { key: "people", label: "People", value: n(o.people), meta: `${perHouse} to a house` },
    { key: "active", label: "Active houses", value: percentOf(o.active, o.houses) ?? "0%", meta: `${n(o.active)} of ${n(o.houses)}` },
    {
      key: "passes",
      label: "House Passes",
      value: n(paid),
      meta: `${n(o.passes.yearly)} yearly, ${n(o.passes.monthly)} monthly, ${n(o.passes.founding)} free for good`,
    },
    {
      key: "onTime",
      label: "Johns on time",
      value: percentOf(o.onTime.onTime, settled) ?? words('admin.houses.noneDue'),
      meta: `${n(o.onTime.late + o.onTime.missed)} late or missed`,
    },
    {
      key: "ask",
      label: "Ask Jonz",
      value: n(o.ask.turns),
      meta: o.ask.failed === 0 ? "every one answered" : `${n(o.ask.failed)} didn’t answer`,
    },
  ];
}

/** A source's row on the Overview: what it was, in words, and what that means. */
export function sourceRow(source: OverviewSource, words: Words): { title: string; meta: string } {
  switch (source.kind) {
    case "link":
      return { title: source.name ?? "", meta: words("admin.overview.source.link") };
    case "site":
      return { title: source.name ?? "", meta: words("admin.overview.source.site") };
    default:
      return { title: words(`admin.overview.source.${source.kind}`), meta: words(`admin.overview.source.${source.kind}Body`) };
  }
}

/** What a starter said on Start your house, as the Overview lists it. */
export function saidLabel(answer: FoundBy | null, words: Words): string {
  return answer ? words(`door.newHouse.found.${answer}`) : words("admin.overview.didntSay");
}

/** How the clock is: it ticks every ten minutes, so more than half an hour quiet is late. */
export function clockState(clock: string | null, now: Date): { up: boolean; meta: string } {
  if (!clock) return { up: false, meta: "hasn’t ticked yet" };
  const quiet = now.getTime() - new Date(clock).getTime();
  return { up: quiet <= 30 * 60_000, meta: `ticked ${houseAgo(clock, now)}` };
}

/** How long a read of the database took: under a second is fine. */
export function databaseState(ms: number): { up: boolean; meta: string } {
  const took = ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
  return { up: ms < 1000, meta: `this page read in ${took}` };
}

/** A need's row: "Ava: The bins page is stuck" / "Ben goes in 3 h". */
export function needRow(need: OverviewNeed, now: Date): { title: string; meta: string; href: string } {
  const who = need.name ?? "Someone who left";
  if (need.kind === "report") {
    return {
      title: `${who} wrote in`,
      // The report's own words lose a closing full stop, so the line reads "…done it, 13 min ago".
      meta: [need.words?.replace(/[\s.!?]+$/, ""), need.house, houseAgo(need.at, now)].filter(Boolean).join(", "),
      href: `/admin/inbox/${need.id}`,
    };
  }
  const left = Math.max(0, Math.round((new Date(need.at).getTime() - now.getTime()) / 3_600_000));
  return {
    title: `${who}’s account is deleted ${left < 1 ? "within the hour" : `in ${left} h`}`,
    meta: [need.house ?? "No house", "unless they change their mind"].join(", "),
    href: "/admin/deletions",
  };
}
