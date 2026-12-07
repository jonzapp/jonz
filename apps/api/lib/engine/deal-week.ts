import { addDaysTo, AHEAD_WEEKS, dealtMembers, lastTurns, localDate, movingOutAway, ON_CALL_WEEKS, onCallUsual, recentBalances, rulesOf, houseKind, steadyAhead, steadyDeal, stillHere, USUAL_WEEKS, weekStateOf, weekTurn, weekWindow, oldEnough, type AwayPeriod, type IsoDow, type Json, type SteadyDealArgs, type SteadyLastTurn, type WeekWindow, type Words } from "@app/core";

import { readEarly } from "./early";
import { must, type Db, type HouseRow, type MemberRow, type Notify, type PushLine } from "./shared";

// Dealing: the balances a week starts from, the deal itself, and making sure this week exists.

// --- Dealing ---------------------------------------------------------------

/**
 * Each housemate's balance going into a week: where they started plus
 * everything they did minus everything they owed, over every week before
 * it, set against the people at home (@app/core deal.ts), as the database
 * gives it (house_balances), and their usual share from the
 * last few weeks. Reads through whatever client it is given, so a screen can
 * show the same number the deal used.
 */
export async function loadBalances(
  db: Db,
  houseId: string,
  beforeStartsOn: string,
  memberIds: readonly string[],
): Promise<{ balances: Map<string, number>; usualShare: Map<string, number> }> {
  const [totals, pastWeeks] = await Promise.all([
    db.rpc("house_balances", { p_house: houseId, p_before: beforeStartsOn }),
    db
      .from("weeks")
      .select("id")
      .eq("house_id", houseId)
      .lt("starts_on", beforeStartsOn)
      // A skipped week counts for nothing, as house_balances counts it.
      .is("skipped_at", null)
      .order("starts_on", { ascending: false })
      .limit(USUAL_WEEKS),
  ]).then(([a, b]) => [must(a, "balances"), must(b, "past weeks")] as const);
  const ids = pastWeeks.map((w) => w.id);
  const recentShares = ids.length
    ? must(await db.from("week_shares").select("user_id, share").in("week_id", ids), "shares")
    : [];
  return recentBalances({ totals, recentShares }, memberIds);
}

/**
 * Anyone about to be dealt their first week starts level with the people at
 * home (level_newcomers, as core's levelStart): where they start is kept
 * with them, so the balances read next already have it. A database from
 * before the function has nobody to level.
 */
async function levelNewcomers(db: Db, houseId: string, week: { startsOn: string; memberIds: readonly string[] }): Promise<void> {
  const levelled = await db.rpc("level_newcomers", { p_house: houseId, p_before: week.startsOn, p_users: [...week.memberIds] });
  if (levelled.error && ["PGRST202", "42883"].includes(levelled.error.code)) return;
  must(levelled, "levelling newcomers");
}

/**
 * Each housemate's balance in each group's pool going into a week (the
 * group's Johns only: work done minus share), summed by the database
 * (house_group_balances). Server only: the deal splits balances by pool
 * with it (steady.ts), so a group's Johns never move anyone's share of the
 * whole house's. User id → group id → balance.
 */
async function loadGroupBalances(db: Db, houseId: string, beforeStartsOn: string): Promise<Map<string, Map<string, number>>> {
  const rows = must(await db.rpc("house_group_balances", { p_house: houseId, p_before: beforeStartsOn }), "group balances");
  const out = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const mine = out.get(r.user_id) ?? new Map<string, number>();
    mine.set(r.group_id, Number(r.credited) - Number(r.owed));
    out.set(r.user_id, mine);
  }
  return out;
}

/** The John list, whether this week exists yet, and what the week before left (turns and waiting). */
async function readList(db: Db, house: HouseRow, week: WeekWindow) {
  return Promise.all([
    db.from("johns").select("*").eq("house_id", house.id).is("archived_at", null).order("created_at"),
    db.from("weeks").select("created_at").eq("house_id", house.id).eq("starts_on", week.startsOn).maybeSingle(),
    db
      .from("weeks")
      .select("turns, waiting")
      .eq("house_id", house.id)
      .lt("starts_on", week.startsOn)
      .order("starts_on", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]).then(([l, e, p]) => ({ list: must(l, "johns"), existing: must(e, "this week"), previous: must(p, "last week") }));
}

/** What the deal reads about those Johns: groups, time away from `from` to `to`, and their turns before `from`. */
async function readAround(db: Db, house: HouseRow, span: { johnIds: string[]; from: string; to: string }) {
  return Promise.all([
    db.from("groups").select("id, name, group_members(user_id)").eq("house_id", house.id),
    db
      .from("away_periods")
      .select("id, user_id, starts_on, ends_on, note")
      .eq("house_id", house.id)
      .lte("starts_on", span.to)
      .gte("ends_on", span.from),
    db
      .from("assignments")
      .select("john_id, user_id, due_at, outcome, settled_at, created_at, dealt, job_id, flagged_at, weeks!inner(starts_on)")
      .in("john_id", span.johnIds)
      .is("flagged_at", null)
      .lt("weeks.starts_on", span.from)
      .order("due_at", { ascending: false })
      .limit(1000),
    db
      .from("on_call_picks")
      .select("john_id, user_id, week_id, weeks!inner(starts_on)")
      .in("john_id", span.johnIds)
      .lt("weeks.starts_on", span.from)
      // Newest first: ordered by the week itself (PostgREST orders by a many-to-one embed's column this way).
      .order("weeks(starts_on)", { ascending: false })
      .limit(200),
  ]).then(([g, a, r, o]) => ({
    groups: must(g, "groups"),
    awayRows: must(a, "away"),
    recent: must(r, "recent assignments"),
    onCallRows: must(o, "last on call"),
  }));
}

type JohnRow = Awaited<ReturnType<typeof readList>>["list"][number];

type Around = Awaited<ReturnType<typeof readAround>>;

/** Each John's last turn before this week (steady-deal.ts lastTurns); on call, whoever held it last. */
function lastTurnsOf({ recent, onCallRows }: Pick<Around, "recent" | "onCallRows">): Map<string, SteadyLastTurn> {
  const last = lastTurns(
    recent.flatMap((r) =>
      r.john_id
        ? [
            {
              johnId: r.john_id,
              userId: r.user_id,
              startsOn: r.weeks!.starts_on,
              dueAt: new Date(r.due_at),
              dealtAt: new Date(r.created_at),
              outcome: r.outcome,
              settledAt: r.settled_at ? new Date(r.settled_at) : null,
              together: !!r.job_id,
              dealt: r.dealt,
            },
          ]
        : [],
    ),
  );
  for (const r of onCallRows) if (!last.has(r.john_id)) last.set(r.john_id, { startsOn: r.weeks!.starts_on, userIds: [r.user_id] });
  return last;
}

/** On call counts toward the budget at what it usually takes: its flags a week over its last 4 weeks on call, leaving out any that were let off. */
export async function onCallUsualPoints(db: Db, list: readonly JohnRow[], onCallRows: Around["onCallRows"]): Promise<Map<string, number>> {
  const onCall = list.filter((j) => j.kind === "on_call");
  const points = new Map<string, number>();
  if (onCall.length === 0) return points;
  const weeksOf = new Map<string, string[]>();
  for (const r of onCallRows) {
    const ws = weeksOf.get(r.john_id) ?? [];
    if (ws.length < ON_CALL_WEEKS && !ws.includes(r.week_id)) weeksOf.set(r.john_id, [...ws, r.week_id]);
  }
  const flagWeeks = [...new Set([...weeksOf.values()].flat())];
  const flags = flagWeeks.length
    ? must(
        await db.from("assignments").select("john_id, week_id").in("week_id", flagWeeks).not("flagged_at", "is", null).eq("excused", false),
        "recent flags",
      )
    : [];
  for (const j of onCall) {
    const usual = onCallUsual(
      j.points,
      weeksOf.get(j.id) ?? [],
      flags.filter((f) => f.john_id === j.id && f.week_id).map((f) => f.week_id!),
    );
    if (usual !== null) points.set(j.id, usual);
  }
  return points;
}

/** Who shares a John this week, and the group it is in when anyone from it lives here. */
interface Sharing {
  sharers: string[];
  groupName: string | null;
  groupId: string | null;
}

/** Who is dealt this week: their ids, each one's year of birth, and the week's first day. */
interface Dealt {
  memberIds: readonly string[];
  bornYear: ReadonlyMap<string, MemberRow["born_year"]>;
  startsOn: string;
}

/**
 * Who shares each John: its group's members who live here (everyone, if none
 * of them do). In a family, a kid younger than the John's youngest age isn't
 * dealt it (kids.ts).
 */
function sharersBy(groups: Around["groups"], { memberIds, bornYear, startsOn }: Dealt): (j: JohnRow) => Sharing {
  return (j) => {
    const group = j.group_id ? groups.find((g) => g.id === j.group_id) : undefined;
    const inGroup = (group?.group_members ?? []).map((m) => m.user_id).filter((id) => memberIds.includes(id));
    const all = inGroup.length > 0 ? inGroup : memberIds;
    const sharers = all.filter((id) => oldEnough(bornYear.get(id), j.min_age, startsOn));
    return { sharers, groupName: inGroup.length > 0 ? group!.name : null, groupId: inGroup.length > 0 ? group!.id : null };
  };
}

type Pools = (userId: string, balance: number) => Record<string, number>;

/**
 * Each balance split by pool: each group they're in now with a John on the
 * list, and the whole house's (the rest, which takes in a group they've left
 * or a group's John they covered from outside it).
 */
function poolSplit(groups: Around["groups"], poolGroups: readonly string[], groupBalances: Map<string, Map<string, number>>): Pools {
  return (userId, balance) => {
    const mine = poolGroups.filter((g) => groups.find((x) => x.id === g)?.group_members.some((m) => m.user_id === userId));
    const pools: Record<string, number> = Object.fromEntries(mine.map((g) => [g, groupBalances.get(userId)?.get(g) ?? 0]));
    pools[""] = balance - mine.reduce((s, g) => s + pools[g], 0);
    return pools;
  };
}

/** A John on the list as the deal reads it. */
function steadyJohn(j: JohnRow, sharing: Sharing): SteadyDealArgs["johns"][number] {
  return {
    id: j.id,
    points: j.points,
    kind: j.kind === "on_call" ? "on_call" : "day",
    perWeek: j.per_week,
    crew: j.crew_count,
    keepsDay: j.keeps_day,
    repeat: {
      everyWeeks: j.every_weeks,
      everyMonths: j.every_months,
      weekOfMonth: j.week_of_month,
      anchorMonth: j.anchor_month,
      anchorWeek: j.anchor_week,
      dueWeekday: j.due_weekday as IsoDow,
    },
    dueTime: j.due_time,
    sharers: sharing.sharers,
    groupId: sharing.groupId,
  };
}

/** Everything the deal is handed, as read. */
interface DealFacts extends Pick<SteadyDealArgs, "week" | "now" | "away" | "last" | "previous" | "onCallPoints" | "early"> {
  house: HouseRow;
  dealt: readonly MemberRow[];
  list: readonly JohnRow[];
  sharersOf: (j: JohnRow) => Sharing;
  balances: ReadonlyMap<string, number>;
  /** Each balance by pool; null when no John on the list is a group's. */
  pools: Pools | null;
}

function dealArgs({ house, dealt, list, sharersOf, balances, pools, ...rest }: DealFacts): SteadyDealArgs {
  const rules = rulesOf(house);
  return {
    mode: house.deal_mode === "classic" ? "classic" : "smart",
    budget: house.deal_budget,
    zone: rules.timezone,
    weekStarts: rules.weekStarts,
    members: dealt.map((m) => ({
      userId: m.user_id,
      balance: balances.get(m.user_id) ?? 0,
      ...(pools ? { pools: pools(m.user_id, balances.get(m.user_id) ?? 0) } : {}),
      suits: m.suits_days,
      rather: ratherOf(m.rather),
    })),
    johns: list.map((j) => steadyJohn(j, sharersOf(j))),
    makeup: house.away_makeup / 100,
    seed: `${house.id}:${rest.week.startsOn}`,
    ...rest,
  };
}

type Plan = ReturnType<typeof steadyDeal>;

/**
 * The plan as rows to save, and each person's Johns for their push. Done
 * together: one job per John, so its places stay together (crew.ts).
 */
function dealtRows(plan: Plan, johns: Pick<DealFacts, "list" | "sharersOf">, byUser: Map<string, PushLine[]>) {
  const jobs = new Map<string, string>();
  const johnOf = new Map(johns.list.map((j) => [j.id, j]));
  const assignments = plan.places.flatMap((p) => {
    const j = johnOf.get(p.johnId)!;
    if (!p.dueAt) return [];
    if (p.together && !jobs.has(j.id)) jobs.set(j.id, crypto.randomUUID());
    byUser.set(p.userId, [...(byUser.get(p.userId) ?? []), j.name]);
    return [
      {
        john_id: j.id,
        user_id: p.userId,
        name: j.name,
        points: j.points,
        needs_photo: j.needs_photo,
        due_at: p.dueAt.toISOString(),
        group_name: johns.sharersOf(j).groupName,
        dealt: p.why as unknown as Json,
        job_id: p.together ? jobs.get(j.id)! : null,
      },
    ];
  });
  const onCallDealt = plan.places.flatMap((p) => {
    if (p.dueAt) return [];
    const j = johnOf.get(p.johnId)!;
    byUser.set(p.userId, [...(byUser.get(p.userId) ?? []), (w: Words) => w('today.onCall.dealtAs', { john: j.name })]);
    return [{ john_id: j.id, user_id: p.userId }];
  });
  return { assignments, onCallDealt };
}

/** A deal ready to save. */
interface DealToSave extends ReturnType<typeof dealtRows> {
  week: WeekWindow;
  replace: boolean;
  memberIds: readonly string[];
  plan: Plan;
  ahead: ReturnType<typeof steadyAhead>;
  /** The early turns this deal counted, by id (deal_week marks them spent). */
  spent: string[];
}

/** Saves the deal (deal_week), then the part of the shares that was each group's Johns, for the next deal's pools (house_group_balances). */
async function saveDeal(db: Db, house: HouseRow, { week, replace, memberIds, plan, ahead, spent, assignments, onCallDealt }: DealToSave) {
  const weekId = must(
    await db.rpc("deal_week", {
      p_house: house.id,
      p_starts_on: week.startsOn,
      p_starts_at: week.startsAt.toISOString(),
      p_ends_at: week.endsAt.toISOString(),
      p_assignments: assignments,
      p_shares: memberIds.map((id) => ({ user_id: id, share: Math.round((plan.shares.get(id) ?? 0) * 100) / 100 })),
      p_replace: replace,
      p_on_call: onCallDealt,
      p_state: { ...plan.state, ahead, spent } as unknown as Json,
    }),
    "deal_week",
  );
  if (!weekId) return null;
  must(await db.from("week_group_shares").delete().eq("week_id", weekId), "clear group shares");
  const rows = [...plan.groupShares].flatMap(([groupId, shares]) =>
    [...shares]
      .filter(([, share]) => share > 0)
      .map(([userId, share]) => ({ week_id: weekId, house_id: house.id, group_id: groupId, user_id: userId, share: Math.round(share * 100) / 100 })),
  );
  if (rows.length) must(await db.from("week_group_shares").insert(rows), "group shares");
  return weekId;
}

/**
 * Deal a week's Johns with Steady weeks (@app/core steady-deal.ts): the
 * house's mode and points budget, everyone's preferences, Classic's orders of
 * turns and the Johns waiting from the week before. With `replace`, re-deal a
 * week nobody has ticked anything in yet (deal_week refuses otherwise).
 *
 * A John with a group goes only to that group's members (or to everyone, if
 * nobody in the group lives here any more); nobody is handed a John on a day
 * they are away; a John nobody who shares it is home for waits. Someone who
 * moved in after the week was first dealt starts the next Monday, and
 * someone moving out is dealt nothing from their moving-out day (moving.ts).
 */
export async function dealWeek(
  db: Db,
  house: HouseRow,
  members: readonly MemberRow[],
  week: WeekWindow,
  now: Date,
  replace: boolean,
): Promise<{ weekId: string | null; byUser: Map<string, PushLine[]> }> {
  const byUser = new Map<string, PushLine[]>();
  const { list, existing, previous } = await readList(db, house, week);
  const dealt = dealtMembers(
    stillHere(
      members.map((m) => ({ ...m, userId: m.user_id, joinedAt: new Date(m.joined_at), movingOutOn: m.moving_out_on })),
      week.startsOn,
    ),
    existing ? new Date(existing.created_at) : null,
    now,
  );
  const memberIds = dealt.map((m) => m.user_id);
  if (list.length === 0 || memberIds.length === 0) return { weekId: null, byUser };

  const lastDay = localDate(new Date(week.endsAt.getTime() - 1), rulesOf(house).timezone);
  // Time away read to the end of the weeks the deal looks ahead to, for Week's whose turn next.
  const lastAhead = addDaysTo(lastDay, 7 * AHEAD_WEEKS);
  const around = await readAround(db, house, { johnIds: list.map((j) => j.id), from: week.startsOn, to: lastAhead });
  const onCallPoints = await onCallUsualPoints(db, list, around.onCallRows);
  const away: AwayPeriod[] = [
    ...around.awayRows.map((a) => ({ id: a.id, userId: a.user_id, startsOn: a.starts_on, endsOn: a.ends_on, note: a.note })),
    // From the day someone moves out, as if away for good.
    ...movingOutAway(dealt, week.startsOn, lastAhead),
  ];
  const bornYear = new Map(members.map((m) => [m.user_id, m.born_year]));
  const sharersOf = sharersBy(around.groups, { memberIds, bornYear, startsOn: week.startsOn });
  await levelNewcomers(db, house.id, { startsOn: week.startsOn, memberIds });
  const [{ balances }, groupBalances] = await Promise.all([loadBalances(db, house.id, week.startsOn, memberIds), loadGroupBalances(db, house.id, week.startsOn)]);
  const poolGroups = [...new Set(list.map((j) => sharersOf(j).groupId).filter((g): g is string => !!g))];
  const pools = poolGroups.length ? poolSplit(around.groups, poolGroups, groupBalances) : null;
  const early = await readEarly(db, house.id, week.startsOn);
  const read = { away, last: lastTurnsOf(around), previous: previous ? weekStateOf(previous) : null, onCallPoints, early: early.counts };
  const args = dealArgs({ house, week, now, dealt, list, sharersOf, balances, pools, ...read });
  const plan = steadyDeal(args);

  const rows = dealtRows(plan, { list, sharersOf }, byUser);
  // Each John not handed out for an early turn spends its oldest.
  const spent = plan.spent.flatMap((johnId) => early.ids.get(johnId)?.slice(0, 1) ?? []);
  if (rows.assignments.length === 0 && rows.onCallDealt.length === 0 && Object.keys(plan.state.waiting).length === 0 && spent.length === 0) {
    return { weekId: null, byUser };
  }
  const weekId = await saveDeal(db, house, { week, replace, memberIds, plan, ahead: steadyAhead(args, plan), spent, ...rows });
  return { weekId: weekId ?? null, byUser };
}

/** A member's "rather do" and "rather not", as stored: John id → 1 or −1. */
function ratherOf(json: Json): Record<string, number> {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  return Object.fromEntries(Object.entries(json).filter((e): e is [string, number] => e[1] === 1 || e[1] === -1));
}

/** When the house's last week ends or ended; null before its first. */
async function lastWeek(db: Db, houseId: string): Promise<{ endsAt: Date } | null> {
  const last = must(
    await db.from("weeks").select("ends_at").eq("house_id", houseId).order("ends_at", { ascending: false }).limit(1).maybeSingle(),
    "last week",
  );
  return last && { endsAt: new Date(last.ends_at) };
}

/** The house's week start as core's weekTurn reads it. */
const weekStartOf = (house: HouseRow) => ({ zone: house.timezone, weekStarts: house.week_starts as IsoDow, next: (house.next_week_starts ?? null) as IsoDow | null });

/**
 * The house with a new week start taken up, if one is waiting and its time
 * has come (migration 20270120090000, core weekTurn): the week in hand has
 * ended and the week the new day makes can be dealt. Until then the house
 * keeps the day its last week began on, and nothing new is dealt. An admin
 * dealing `byHand` in those quiet days takes it up there and then: the new
 * day's week, on the days still to come.
 */
export async function takeUpWeekStart(db: Db, house: HouseRow, { now, byHand = false }: { now: Date; byHand?: boolean }): Promise<HouseRow> {
  const next = house.next_week_starts;
  if (!next) return house;
  const last = await lastWeek(db, house.id);
  const ended = !last || last.endsAt.getTime() <= now.getTime();
  if (!(byHand ? ended : weekTurn(now, weekStartOf(house), last).weekStarts === next)) return house;
  must(await db.from("houses").update({ week_starts: next, next_week_starts: null }).eq("id", house.id), "week start");
  return { ...house, week_starts: next, next_week_starts: null };
}

export async function ensureCurrentWeek(
  db: Db,
  house: HouseRow,
  members: readonly MemberRow[],
  now: Date, notify?: Notify,
): Promise<string | null> {
  const rules = rulesOf(house);
  const week = weekWindow(now, rules.timezone, rules.weekStarts);
  const existing = must(
    await db.from("weeks").select("id").eq("house_id", house.id).eq("starts_on", week.startsOn).maybeSingle(),
    "current week",
  );
  if (existing) return null;
  // A new week start is waiting, or this week began too long before the last one ended: nothing is dealt over a week.
  if (!weekTurn(now, weekStartOf(house), await lastWeek(db, house.id)).deals) return null;
  const { weekId, byUser } = await dealWeek(db, house, members, week, now, false);
  if (weekId && notify) {
    for (const [userId, names] of byUser) {
      await notify([userId], {
        title: (w) => w('house.notify.dealTitle'),
        body: (w, clock) => names.map((n) => (typeof n === "string" ? n : n(w, clock))).reduce((first, second) => w('common.join.comma', { first, second })),
        houseKind: houseKind(house.kind),
        url: "/today",
        kind: "deal",
        zone: rules.timezone,
        tag: `deal:${weekId}`,
      });
    }
  }
  return weekId;
}
