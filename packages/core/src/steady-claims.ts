/**
 * How a week of the run (steady-run.ts) ends, once it's dealt: Johns done for someone else before they're due
 * (claims), done with help, missed, covered or let off, and Johns done that the deal didn't hand out (extras). Then
 * who each John's points count for. Pure, like the run.
 */
import { stableHash } from "./deal";
import { turnAfterMiss } from "./repeat";
import type { ClaimRule, RunExtra, RunHouse, RunItem, RunPreparedJohn, RunWeek } from "./steady-run-types";
import type { SteadyResult } from "./steady-types";

/** A John someone missed, and where it goes in the next deal: back to them, or on to someone else. */
export type Owed = { pid: string; next: "back" | "on" };

const owedAfter = (it: RunItem, pid: string): Owed | undefined => {
  const next = turnAfterMiss(it.passed ? "passed" : it.back ? "back" : undefined);
  return next ? { pid, next } : undefined;
};

type ListOf<K extends keyof RunHouse> = Exclude<NonNullable<RunHouse[K]>, (weeks: number) => unknown>;

/** What happens in one week, from the house's lists. */
export interface WeekEvents {
  misses?: ListOf<"miss">;
  covers?: ListOf<"cover">;
  excuses?: ListOf<"excuse">;
  claims?: ListOf<"claims">;
  helps?: ListOf<"helps">;
}

/** A week once dealt: who holds what, who is home, and what people may claim. */
export interface DealtWeek {
  got: Record<string, RunItem[]>;
  homeSet: ReadonlySet<string>;
  rule: ClaimRule;
  /** Points someone may still earn by claiming this week, when there's a cap (claimRoom). */
  room?: (by: string) => number;
}

/**
 * With a cap of `weeks` even shares, how many points each person may still earn this week by claiming: the cap less
 * how far ahead of the people at home they started the week. Undefined without a cap.
 */
export function claimRoom(result: SteadyResult, homeCount: number, weeks: number | undefined): DealtWeek["room"] {
  if (weeks === undefined) return undefined;
  const even = result.places.reduce((s, p) => s + p.points, 0) / Math.max(1, homeCount);
  const rel = new Map(result.people.map((p) => [p.userId, p.rel]));
  return (by) => weeks * even - (rel.get(by) ?? 0);
}

export type Settled = Pick<RunWeek, "misses" | "covers" | "excused" | "claims" | "helps"> & {
  /** Johns missed this week, and where each goes next. */
  owed: Record<string, Owed | undefined>;
  missedPts: number;
};

/** Nothing has happened to it yet: not missed, covered, let off, claimed or helped with. */
const untouched = (i: RunItem) => !i.missed && !i.coveredBy && !i.excused && !i.claimedBy && !i.helper;

/** Someone's John: the one named, or their first of their own (not done together, not on call). */
function itemOf(got: DealtWeek["got"], pid: string, name?: string): RunItem | undefined {
  return (got[pid] ?? []).find((i) => (name ? i.name === name : !i.together && !i.onCall) && untouched(i));
}

/** The smallest John someone else holds that `by` shares and could do for them; the first by name on a tie. */
function smallestFor(week: DealtWeek, by: string): RunItem | undefined {
  const open = Object.entries(week.got)
    .filter(([pid]) => pid !== by)
    .flatMap(([, g]) => g.filter((i) => untouched(i) && !i.together && !i.onCall && i.sharers.includes(by)));
  return open.sort((a, b) => a.pts - b.pts || a.name.localeCompare(b.name))[0];
}

const doable = (it: RunItem | undefined, by: string, week: DealtWeek): it is RunItem =>
  !!it && it.place.userId !== by && !it.together && !it.onCall && it.sharers.includes(by) && week.homeSet.has(by);

function settleClaims(week: DealtWeek, events: WeekEvents, out: Settled) {
  const earned: Record<string, number> = {};
  for (const [, by, whose, name] of week.rule === "own" ? [] : (events.claims ?? [])) {
    const it = whose ? itemOf(week.got, whose, name) : smallestFor(week, by);
    if (!doable(it, by, week) || (week.room && week.room(by) - (earned[by] ?? 0) <= 0)) continue;
    earned[by] = (earned[by] ?? 0) + it.pts;
    it.claimedBy = by;
    out.claims.push({ pid: it.place.userId, by, name: it.name });
  }
  for (const [, by, whose, name] of events.helps ?? []) {
    const it = itemOf(week.got, whose, name);
    if (!doable(it, by, week)) continue;
    it.helper = by;
    out.helps.push({ pid: whose, by, name: it.name });
  }
}

/**
 * The week's outcomes, in order: claims (only where the rule lets people claim beyond their own), help (as the
 * holder's roll call allows today), then misses, covers and Johns let off, each on a John nothing has happened to
 * yet. A miss counts for nobody and comes back once, then goes on to someone else.
 */
export function settleWeek(week: DealtWeek, events: WeekEvents): Settled {
  const out: Settled = { misses: [], covers: [], excused: [], claims: [], helps: [], owed: {}, missedPts: 0 };
  settleClaims(week, events, out);
  for (const [, pid, name] of events.misses ?? []) {
    const it = itemOf(week.got, pid, name);
    if (!it || it.together) continue;
    it.missed = true;
    out.missedPts += it.pts;
    out.owed[it.name] = owedAfter(it, pid);
    out.misses.push({ pid, name: it.name, pts: it.pts });
  }
  for (const [, pid, by, name] of events.covers ?? []) {
    const it = itemOf(week.got, pid, name);
    if (!it || !week.homeSet.has(by) || by === pid) continue;
    it.coveredBy = by;
    out.covers.push({ pid, by, name: it.name });
  }
  for (const [, pid, name] of events.excuses ?? []) {
    const it = itemOf(week.got, pid, name);
    if (it) {
      it.excused = true;
      out.excused.push({ pid, name: it.name });
    }
  }
  return out;
}

/** Who a dealt John's points count for, and how many each: nobody if missed; whoever did it, halved with a helper. */
function creditOf(it: RunItem): [string, number][] {
  if (it.missed) return [];
  const doer = it.coveredBy ?? it.claimedBy ?? it.place.userId;
  return it.helper ? [[doer, it.pts / 2], [it.helper, it.pts / 2]] : [[doer, it.pts]];
}

/** The week's work done by each person: their credit for every dealt John, and every extra they did. */
export function workDone(items: readonly RunItem[], extras: readonly RunExtra[], ids: readonly string[]): Record<string, number> {
  const done: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const it of items) for (const [who, pts] of creditOf(it)) if (who in done) done[who] += pts;
  for (const x of extras) if (x.by in done) done[x.by] += x.pts;
  return done;
}

/** The week, for Johns done outside the deal: what's on the list, who shares each, and what's waiting. */
export interface ExtrasAt {
  w: number;
  rule: ClaimRule;
  active: readonly RunPreparedJohn[];
  dealt: ReadonlySet<string>;
  homeSet: ReadonlySet<string>;
  sharersOf: (j: RunPreparedJohn) => string[];
  /** Johns left waiting by the deal; one done now is taken off. */
  waited: Record<string, number>;
  room?: DealtWeek["room"];
}

/** How an extra counts under the rule, or null when the rule doesn't allow it. */
function extraKind(j: RunPreparedJohn, at: ExtrasAt): RunExtra["kind"] | null {
  if (at.waited[j.name]) return at.rule === "own" ? null : "waiting";
  if (at.rule === "next turn") return "next turn";
  return at.rule === "on top" ? "on top" : null;
}

/** The John an extra names, or a seeded pick of those `by` shares that nobody holds this week. */
function extraJohn(at: ExtrasAt, ask: { by: string; name: string | null }, taken: ReadonlySet<string>): RunPreparedJohn | undefined {
  const { by, name } = ask;
  const can = at.active.filter((j) => !j.onCall && !j.together && !at.dealt.has(j.name) && !taken.has(j.name) && at.sharersOf(j).includes(by));
  if (name) return can.find((j) => j.name === name);
  const waiting = can.filter((j) => at.waited[j.name]);
  const from = waiting.length ? waiting : can;
  return from.length ? from[stableHash(`${at.w}:${by}`) % from.length] : undefined;
}

/**
 * Johns done that the deal didn't hand out, as the rule counts them: one left waiting is this week's turn (it waits
 * no longer); one not due is its next turn done early (that turn is dealt no more) or work on top of the list.
 */
export function settleExtras(at: ExtrasAt, list: ListOf<"extras">): RunExtra[] {
  const out: RunExtra[] = [];
  const taken = new Set<string>();
  for (const [, by, name] of list) {
    const j = at.homeSet.has(by) && !(at.room && at.room(by) <= 0) ? extraJohn(at, { by, name }, taken) : undefined;
    const kind = j ? extraKind(j, at) : null;
    if (!j || !kind) continue;
    if (kind === "waiting") delete at.waited[j.name];
    if (kind === "next turn") {
      const next = [...j.due].filter((x) => x > at.w).sort((a, b) => a - b)[0];
      if (next !== undefined) j.due.delete(next);
    }
    taken.add(j.name);
    out.push({ by, name: j.name, pts: j.ptsAt[at.w], sharers: at.sharersOf(j), kind });
  }
  return out;
}
