-- One ledger for points and money, part 1 of 4 (docs/specs/one-ledger.md).
--
-- Glyn, 8 Dec 2026: "there should be a master ledger and we should compute
-- it every time when it comes to points accumulated or lost and money paid
-- out". This adds the ledger beside today's sums; nothing reads it yet
-- except the new read (house_ledger) and the side-by-side check
-- (ledger_check). Nobody's points or money change.
--
-- Two tables of facts the ledger needs and nothing kept until now:
--   house_rule_changes  the money rules (fees, cap, time zone, Pass) as they
--                       stood over time, so a past month is worked out with
--                       its own fee and cap, never today's
--   past_members        who lived here and left, from when to when, since
--                       leaving deletes the member
-- Who shares each John's points (john_sharers in the plan) comes with part
-- 3, when the deal writes it: a week dealt before then keeps its stored
-- shares (week_shares) as its dealt line, so part 1 reads those.

-- --- The money rules over time ---------------------------------------------------------

create table public.house_rule_changes (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses (id) on delete cascade,
  starts_at timestamptz not null,
  timezone text not null,
  stake_minor integer not null check (stake_minor >= 0),
  late_forfeit_minor integer not null check (late_forfeit_minor >= 0),
  missed_forfeit_minor integer not null check (missed_forfeit_minor >= 0),
  pass_plan text not null,
  pass_ends_at timestamptz,
  created_at timestamptz not null default now(),
  constraint house_rule_changes_pass_plan_check check (pass_plan in ('trial', 'monthly', 'yearly', 'founding'))
);

create index house_rule_changes_house_id_starts_at_idx on public.house_rule_changes (house_id, starts_at);

comment on table public.house_rule_changes is 'The house''s money rules from each moment they changed: fees, cap, time zone and House Pass, for the ledger. Server only.';

alter table public.house_rule_changes enable row level security;
revoke all on public.house_rule_changes from public, anon, authenticated;
grant select, insert on public.house_rule_changes to service_role;

-- Each house's rules from when it started, then after each change the
-- Rules page posted (events kind 'rules', with each value's before and
-- after). The Pass's past isn't kept anywhere, so every row starts with
-- the Pass as it is now: right for a house whose Pass never lapsed and
-- came back, which is every house so far.
with changes as (
  select e.house_id, e.created_at, e.data -> 'changes' as c
  from public.events e
  where e.kind = 'rules'
    and e.data -> 'changes' ?| array['stake_minor', 'late_forfeit_minor', 'missed_forfeit_minor']
),
moments as (
  select h.id as house_id, h.created_at as starts_at from public.houses h
  union
  select c.house_id, c.created_at from changes c
),
as_of as (
  select m.house_id, m.starts_at,
    coalesce(
      (select (c.c -> 'stake_minor' ->> 1)::integer from changes c
       where c.house_id = m.house_id and c.c ? 'stake_minor' and c.created_at <= m.starts_at order by c.created_at desc limit 1),
      (select (c.c -> 'stake_minor' ->> 0)::integer from changes c
       where c.house_id = m.house_id and c.c ? 'stake_minor' order by c.created_at limit 1),
      h.stake_minor) as stake_minor,
    coalesce(
      (select (c.c -> 'late_forfeit_minor' ->> 1)::integer from changes c
       where c.house_id = m.house_id and c.c ? 'late_forfeit_minor' and c.created_at <= m.starts_at order by c.created_at desc limit 1),
      (select (c.c -> 'late_forfeit_minor' ->> 0)::integer from changes c
       where c.house_id = m.house_id and c.c ? 'late_forfeit_minor' order by c.created_at limit 1),
      h.late_forfeit_minor) as late_forfeit_minor,
    coalesce(
      (select (c.c -> 'missed_forfeit_minor' ->> 1)::integer from changes c
       where c.house_id = m.house_id and c.c ? 'missed_forfeit_minor' and c.created_at <= m.starts_at order by c.created_at desc limit 1),
      (select (c.c -> 'missed_forfeit_minor' ->> 0)::integer from changes c
       where c.house_id = m.house_id and c.c ? 'missed_forfeit_minor' order by c.created_at limit 1),
      h.missed_forfeit_minor) as missed_forfeit_minor
  from moments m
  join public.houses h on h.id = m.house_id
)
insert into public.house_rule_changes (house_id, starts_at, timezone, stake_minor, late_forfeit_minor, missed_forfeit_minor, pass_plan, pass_ends_at)
select a.house_id, a.starts_at, h.timezone, a.stake_minor, a.late_forfeit_minor, a.missed_forfeit_minor, h.pass_plan, h.pass_ends_at
from as_of a
join public.houses h on h.id = a.house_id;

-- A change the Rules page didn't post (made by the server): the rules as they are now, from now.
insert into public.house_rule_changes (house_id, starts_at, timezone, stake_minor, late_forfeit_minor, missed_forfeit_minor, pass_plan, pass_ends_at)
select h.id, now(), h.timezone, h.stake_minor, h.late_forfeit_minor, h.missed_forfeit_minor, h.pass_plan, h.pass_ends_at
from public.houses h
join lateral (
  select r.* from public.house_rule_changes r where r.house_id = h.id order by r.starts_at desc limit 1
) r on true
where (r.stake_minor, r.late_forfeit_minor, r.missed_forfeit_minor) is distinct from (h.stake_minor, h.late_forfeit_minor, h.missed_forfeit_minor);

-- From now on, every change is kept as it happens.
create function public.keep_house_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.timezone, new.stake_minor, new.late_forfeit_minor, new.missed_forfeit_minor, new.pass_plan, new.pass_ends_at)
     is not distinct from (old.timezone, old.stake_minor, old.late_forfeit_minor, old.missed_forfeit_minor, old.pass_plan, old.pass_ends_at) then
    return null;
  end if;
  insert into public.house_rule_changes (house_id, starts_at, timezone, stake_minor, late_forfeit_minor, missed_forfeit_minor, pass_plan, pass_ends_at)
  values (new.id, case when tg_op = 'INSERT' then new.created_at else now() end, new.timezone, new.stake_minor,
          new.late_forfeit_minor, new.missed_forfeit_minor, new.pass_plan, new.pass_ends_at);
  return null;
end;
$$;

comment on function public.keep_house_rules() is 'Keeps the house''s money rules each time they change (house_rule_changes).';
revoke all on function public.keep_house_rules() from public, anon, authenticated;

create trigger keep_house_rules
after insert or update of timezone, stake_minor, late_forfeit_minor, missed_forfeit_minor, pass_plan, pass_ends_at on public.houses
for each row execute function public.keep_house_rules();

-- The rules in force at a moment: the newest change at or before it, or
-- the first the house has when the moment is before them all.
create function public.house_rule_at(p_house uuid, p_at timestamptz)
returns public.house_rule_changes
language sql
stable
set search_path = ''
as $$
  select r.* from public.house_rule_changes r
  where r.house_id = p_house
  order by (r.starts_at <= p_at) desc,
           case when r.starts_at <= p_at then r.starts_at end desc nulls last,
           r.starts_at, r.created_at desc
  limit 1;
$$;

comment on function public.house_rule_at(uuid, timestamptz) is 'The house''s money rules in force at a moment.';
revoke all on function public.house_rule_at(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.house_rule_at(uuid, timestamptz) to service_role;

-- --- Who lived here ---------------------------------------------------------------------

create table public.past_members (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null,
  left_at timestamptz not null,
  start_balance numeric,
  created_at timestamptz not null default now(),
  constraint past_members_house_id_user_id_left_at_key unique (house_id, user_id, left_at)
);

create index past_members_user_id_idx on public.past_members (user_id);

comment on table public.past_members is 'Everyone who lived in a house and left, from when to when, for the ledger: leaving deletes the member. Server only.';

alter table public.past_members enable row level security;
revoke all on public.past_members from public, anon, authenticated;
grant select, insert on public.past_members to service_role;

-- Everyone who has left so far: from moves (leaving or moving out) and an
-- admin's removals (house_actions 'remove', which kept when they joined
-- and where they started). Someone whose joining wasn't kept is taken to
-- have joined with their first John here, or when the house started.
with leavings as (
  select m.from_house_id as house_id, m.user_id, m.left_at, null::timestamptz as joined_at, null::numeric as start_balance
  from public.moves m
  union all
  select x.house_id, x.subject_user_id, x.created_at, (x.data ->> 'joined_at')::timestamptz, (x.data ->> 'start_balance')::numeric
  from public.house_actions x
  where x.kind = 'remove' and x.subject_user_id is not null
),
kept as (
  -- One row for each leaving: a removal and its move are the same leaving when a minute apart.
  select l.* from leavings l
  where not exists (
    select 1 from leavings o
    where o.house_id = l.house_id and o.user_id = l.user_id
      and abs(extract(epoch from o.left_at - l.left_at)) < 60
      and (o.joined_at is not null and l.joined_at is null
           or (o.joined_at is null) = (l.joined_at is null) and o.left_at < l.left_at)
  )
)
insert into public.past_members (house_id, user_id, joined_at, left_at, start_balance)
select k.house_id, k.user_id,
  least(k.left_at, coalesce(
    k.joined_at,
    (select max(e.created_at) from public.events e
     where e.house_id = k.house_id and e.user_id = k.user_id and e.kind = 'joined' and e.created_at <= k.left_at),
    (select min(w.starts_at) from public.assignments a join public.weeks w on w.id = a.week_id
     where a.house_id = k.house_id and a.user_id = k.user_id),
    h.created_at)),
  k.left_at, k.start_balance
from kept k
join public.houses h on h.id = k.house_id
join public.profiles p on p.id = k.user_id
on conflict do nothing;

-- From now on, whoever leaves is kept as they go (not when the house or
-- their account is deleted: then everything of theirs goes with it).
create function public.keep_past_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.houses where id = old.house_id)
     and exists (select 1 from public.profiles where id = old.user_id) then
    insert into public.past_members (house_id, user_id, joined_at, left_at, start_balance)
    values (old.house_id, old.user_id, old.joined_at, greatest(now(), old.joined_at), old.start_balance)
    on conflict do nothing;
  end if;
  return null;
end;
$$;

comment on function public.keep_past_member() is 'Keeps who lived in the house, from when to when, as they leave (past_members).';
revoke all on function public.keep_past_member() from public, anon, authenticated;

create trigger keep_past_member
after delete on public.members
for each row execute function public.keep_past_member();

-- --- The ledger ---------------------------------------------------------------------------

-- One month's split, as core's settleMonth (packages/core/src/stake.ts)
-- works it out, penny for penny: each person's forfeits up to the cap (the
-- rest back), each forfeit that names who it goes to (a coverer, or those
-- who did a John its holder didn't turn up for) paid to them in proportion
-- to what's kept, and the rest shared between everyone else in the order
-- given, the odd pennies starting a place further on each month. A house
-- of one keeps nothing. p_forfeits: [{user_id, amount, to: [user ids]}].
create function public.ledger_month(p_members uuid[], p_stake integer, p_forfeits jsonb, p_month text)
returns table (user_id uuid, charged bigint, cap_back bigint, share bigint)
language plpgsql
immutable
set search_path = ''
as $$
declare
  turn integer := split_part(p_month, '-', 1)::integer * 12 + split_part(p_month, '-', 2)::integer - 1;
  members uuid[] := coalesce(p_members, '{}');
  ids uuid[] := coalesce(p_members, '{}');
  n integer;
  raw bigint[];
  kept bigint[];
  back bigint[];
  got bigint[];
  cap bigint;
  f jsonb;
  payer uuid;
  i integer;
  j integer;
  k integer;
  amount bigint;
  cut bigint;
  base bigint;
  rest bigint;
  tos uuid[];
  others uuid[];
  start integer;
begin
  for f in select * from jsonb_array_elements(coalesce(p_forfeits, '[]'::jsonb)) loop
    payer := (f ->> 'user_id')::uuid;
    if not payer = any (ids) then
      ids := ids || payer;
    end if;
  end loop;
  n := coalesce(cardinality(ids), 0);
  raw := array_fill(0::bigint, array[greatest(n, 1)]);
  got := raw;
  back := raw;
  kept := raw;
  for f in select * from jsonb_array_elements(coalesce(p_forfeits, '[]'::jsonb)) loop
    i := array_position(ids, (f ->> 'user_id')::uuid);
    raw[i] := raw[i] + (f ->> 'amount')::bigint;
  end loop;

  cap := case when n < 2 then 0 else greatest(0, p_stake) end;
  for i in 1 .. n loop
    kept[i] := least(raw[i], cap);
    back[i] := raw[i] - kept[i];
  end loop;

  for i in 1 .. n loop
    if kept[i] = 0 then
      continue;
    end if;
    payer := ids[i];
    amount := kept[i];
    -- Forfeits that name who they go to, scaled to what the payer keeps.
    for f in select * from jsonb_array_elements(coalesce(p_forfeits, '[]'::jsonb)) loop
      if (f ->> 'user_id')::uuid <> payer or jsonb_typeof(f -> 'to') is distinct from 'array' then
        continue;
      end if;
      tos := array(
        select t.id::uuid from jsonb_array_elements_text(f -> 'to') with ordinality as t(id, o)
        where t.id::uuid <> payer and t.id::uuid = any (members)
        order by t.o
      );
      if cardinality(tos) = 0 then
        continue;
      end if;
      cut := ((f ->> 'amount')::bigint * kept[i]) / raw[i];
      base := cut / cardinality(tos);
      for j in 1 .. cardinality(tos) loop
        k := array_position(ids, tos[j]);
        got[k] := got[k] + base + case when j - 1 < cut - base * cardinality(tos) then 1 else 0 end;
      end loop;
      amount := amount - cut;
    end loop;
    if amount = 0 then
      continue;
    end if;
    -- The rest between everyone else who lives here; with nobody else, it comes back.
    others := array(select m from unnest(members) with ordinality as t(m, o) where m <> payer order by o);
    if cardinality(others) = 0 then
      kept[i] := kept[i] - amount;
      back[i] := back[i] + amount;
      continue;
    end if;
    start := turn % cardinality(others);
    base := amount / cardinality(others);
    rest := amount - base * cardinality(others);
    for j in 0 .. cardinality(others) - 1 loop
      k := array_position(ids, others[(start + j) % cardinality(others) + 1]);
      got[k] := got[k] + base + case when rest > 0 then 1 else 0 end;
      if rest > 0 then
        rest := rest - 1;
      end if;
    end loop;
  end loop;

  return query
  select ids[x], raw[x], back[x], got[x] from generate_series(1, n) x;
end;
$$;

comment on function public.ledger_month(uuid[], integer, jsonb, text) is 'One month''s split of forfeits, as core''s settleMonth works it out: what each person was charged, got back over the cap, and got as their share.';
revoke all on function public.ledger_month(uuid[], integer, jsonb, text) from public, anon, authenticated;
grant execute on function public.ledger_month(uuid[], integer, jsonb, text) to service_role;

-- What each settled John costs, by the rules in force when it was due:
-- the late fee for a late John, the missed fee for a missed or covered
-- one, nothing without the House Pass. A month an admin let off before it
-- was split is let off (let_off); one let off after keeps its money.
create function public.house_ledger_fees(p_house uuid)
returns table (assignment_id uuid, user_id uuid, due_at timestamptz, month text, fee integer, to_user_ids uuid[], let_off boolean)
language sql
stable
set search_path = ''
as $$
  with charged as (
    select a.id, a.user_id, a.due_at, a.outcome, a.covered_by, a.absent_at, a.job_id,
           r.timezone, r.pass_plan, r.pass_ends_at, r.late_forfeit_minor, r.missed_forfeit_minor
    from public.assignments a
    cross join lateral public.house_rule_at(a.house_id, a.due_at) r
    where a.house_id = p_house and a.outcome in ('late', 'missed', 'covered')
  ),
  fees as (
    select c.id, c.user_id, c.due_at,
      to_char(c.due_at at time zone c.timezone, 'YYYY-MM') as month,
      case
        when not (c.pass_plan = 'founding' or c.pass_ends_at > c.due_at) then 0
        when c.outcome = 'late' then c.late_forfeit_minor
        else c.missed_forfeit_minor
      end as fee,
      case
        when c.outcome = 'covered' then array[c.covered_by]
        when c.absent_at is not null then (
          select array_agg(m.user_id order by m.user_id) from public.crew_members m where m.job_id = c.job_id
        )
      end as to_user_ids
    from charged c
  )
  select f.id, f.user_id, f.due_at, f.month, f.fee, f.to_user_ids,
    exists (
      select 1 from public.month_let_offs l
      left join public.month_closes c on c.house_id = l.house_id and c.month = l.month
      where l.house_id = p_house and l.month = f.month and (c.closed_at is null or l.created_at <= c.closed_at)
    )
  from fees f
  where f.fee > 0;
$$;

comment on function public.house_ledger_fees(uuid) is 'What each settled John of the house costs, by the rules in force when it was due.';
revoke all on function public.house_ledger_fees(uuid) from public, anon, authenticated;
grant execute on function public.house_ledger_fees(uuid) to service_role;

-- Each month's split, worked out from the fees: by who lived here when it
-- was split (or, for a month not yet split, who lives here now), joined
-- before it ended, in the order they joined, with the cap in force at the
-- month's end.
create function public.house_ledger_months(p_house uuid)
returns table (month text, closed_at timestamptz, user_id uuid, charged bigint, cap_back bigint, share bigint)
language plpgsql
stable
set search_path = ''
as $$
declare
  fees jsonb;
  m record;
  ends timestamptz;
  rules public.house_rule_changes;
  sharers uuid[];
begin
  select coalesce(jsonb_agg(jsonb_build_object('user_id', f.user_id, 'amount', f.fee, 'to', to_jsonb(f.to_user_ids), 'month', f.month)
                            order by f.due_at, f.assignment_id), '[]'::jsonb)
  into fees
  from public.house_ledger_fees(p_house) f
  where not f.let_off;

  for m in
    select distinct x ->> 'month' as month, c.closed_at
    from jsonb_array_elements(fees) x
    left join public.month_closes c on c.house_id = p_house and c.month = x ->> 'month'
    order by 1
  loop
    rules := public.house_rule_at(p_house, (m.month || '-01')::timestamp at time zone 'UTC');
    ends := ((m.month || '-01')::date + interval '1 month')::timestamp at time zone rules.timezone;
    rules := public.house_rule_at(p_house, ends - interval '1 microsecond');
    sharers := array(
      select x.user_id from (
        select mb.user_id, mb.joined_at from public.members mb
        where mb.house_id = p_house and (m.closed_at is null or mb.joined_at <= m.closed_at)
        union all
        select pm.user_id, pm.joined_at from public.past_members pm
        where pm.house_id = p_house and m.closed_at is not null and pm.joined_at <= m.closed_at and pm.left_at > m.closed_at
      ) x
      where x.joined_at < ends
      order by x.joined_at, x.user_id
    );
    return query
    select m.month, m.closed_at, s.user_id, s.charged, s.cap_back, s.share
    from public.ledger_month(
      sharers, rules.stake_minor,
      (select jsonb_agg(x order by o) from jsonb_array_elements(fees) with ordinality as t(x, o) where x ->> 'month' = m.month),
      m.month) s;
  end loop;
end;
$$;

comment on function public.house_ledger_months(uuid) is 'Each month''s split of the house''s forfeits, worked out from the fees and who lived here.';
revoke all on function public.house_ledger_months(uuid) from public, anon, authenticated;
grant execute on function public.house_ledger_months(uuid) to service_role;

-- Every line of the house's ledger, one row for each person a line moves:
--   dealt          a week's share of the Johns dealt (points, minus), as the deal wrote it (week_shares)
--   share_let_off  the part of a week's share let off with its Johns an admin let off
--   open, done, late, missed, covered, claimed, let_off
--                  a John: the work to whoever did it (and its crew), and its fee to its holder
--   month_let_off  a month an admin let off before its split: its fees back
--   cap_back       over the cap, back at the split
--   split          your share of everyone else's forfeits, at the split
--   payment        money paid, from the payer's side (+) and the payee's (-)
-- Points count only in weeks that weren't skipped, as house_balances counts
-- them. week_on is the week a points row counts in.
create function public.house_ledger_rows(p_house uuid)
returns table (line_id text, kind text, at timestamptz, week_on date, month text, assignment_id uuid, john_id uuid, john_name text, user_id uuid, points numeric, money_minor bigint)
language sql
stable
set search_path = ''
as $$
  with wk as (
    select w.id, w.starts_on, w.starts_at from public.weeks w where w.house_id = p_house and w.skipped_at is null
  ),
  totals as (
    select s.week_id, sum(s.share) as total from public.week_shares s join wk on wk.id = s.week_id group by s.week_id
  ),
  excused as (
    select a.week_id, sum(a.points)::numeric as points
    from public.assignments a join wk on wk.id = a.week_id
    where a.covered_by is null and (a.excused or a.outcome is not distinct from 'excused')
    group by a.week_id
  ),
  fees as (select * from public.house_ledger_fees(p_house)),
  months as (select * from public.house_ledger_months(p_house)),
  places as (
    select a.*, wk.starts_on as week_on, wk.id is not null as counts
    from public.assignments a left join wk on wk.id = a.week_id
    where a.house_id = p_house
  ),
  credit as (
    select p.id, coalesce(p.covered_by, p.user_id) as user_id, p.points::numeric as points
    from places p
    where p.counts
      and (p.covered_by is not null or p.outcome is distinct from 'missed')
      and (p.covered_by is not null or not (p.excused or p.outcome is not distinct from 'excused'))
      and p.absent_at is null
      and not exists (
        select 1 from public.crew_members c where c.job_id = coalesce(p.job_id, p.id) and c.user_id = coalesce(p.covered_by, p.user_id)
      )
  ),
  moved as (
    select p.id, p.user_id, 0::numeric as points, -coalesce(f.fee, 0)::bigint as money from places p left join fees f on f.assignment_id = p.id
    where p.counts or f.fee is not null
    union all
    select c.id, c.user_id, c.points, 0 from credit c
    union all
    select c.assignment_id, c.user_id, c.points, 0
    from public.crew_members c join places p on p.id = c.assignment_id
    where p.counts
  ),
  johns as (
    select m.id, m.user_id, sum(m.points) as points, sum(m.money) as money from moved m group by m.id, m.user_id
  )
  -- A week's shares.
  select 'dealt:' || s.week_id, 'dealt', wk.starts_at, wk.starts_on, null::text, null::uuid, null::uuid, null::text,
         s.user_id, -s.share::numeric, 0::bigint
  from public.week_shares s join wk on wk.id = s.week_id
  union all
  select 'share_let_off:' || s.week_id, 'share_let_off', wk.starts_at, wk.starts_on, null, null, null, null,
         s.user_id, s.share * least(1, e.points / t.total), 0
  from public.week_shares s
  join wk on wk.id = s.week_id
  join totals t on t.week_id = s.week_id and t.total > 0
  join excused e on e.week_id = s.week_id and e.points > 0
  -- Each John.
  union all
  select 'john:' || p.id,
    case
      when p.covered_by is not null then case when p.claimed then 'claimed' else 'covered' end
      when p.outcome = 'missed' then 'missed'
      when p.excused or p.outcome = 'excused' then 'let_off'
      when p.outcome is null then 'open'
      when p.outcome = 'late' then 'late'
      else 'done'
    end,
    coalesce(p.done_at, p.absent_at, p.settled_at, p.due_at),
    case when p.counts then p.week_on end,
    f.month, p.id, p.john_id, p.name, j.user_id, case when p.counts then j.points else 0 end, j.money
  from johns j
  join places p on p.id = j.id
  left join fees f on f.assignment_id = p.id
  -- Months.
  union all
  select 'month_let_off:' || f.month, 'month_let_off', l.created_at, null, f.month, null, null, null,
         f.user_id, 0, sum(f.fee)::bigint
  from fees f
  join public.month_let_offs l on l.house_id = p_house and l.month = f.month
  where f.let_off
  group by f.month, l.created_at, f.user_id
  union all
  select 'cap_back:' || m.month, 'cap_back', m.closed_at, null, m.month, null, null, null, m.user_id, 0, m.cap_back
  from months m where m.closed_at is not null and m.cap_back > 0
  union all
  select 'split:' || m.month, 'split', m.closed_at, null, m.month, null, null, null, m.user_id, 0, m.share
  from months m where m.closed_at is not null and m.share > 0
  -- Payments: the payer's row (+) names the payee; both rows are one line.
  union all
  select 'payment:' || coalesce(
           case when l.amount_minor > 0 then l.id end,
           (select min(o.id) from public.ledger_entries o
            where o.house_id = l.house_id and o.kind = 'payment' and o.created_at = l.created_at
              and o.user_id = l.counterparty_user_id and o.amount_minor = -l.amount_minor),
           l.id)::text,
         'payment', l.created_at, null, l.month, null, null, null, l.user_id, 0, l.amount_minor
  from public.ledger_entries l
  where l.house_id = p_house and l.kind = 'payment';
$$;

comment on function public.house_ledger_rows(uuid) is 'Every line of the house''s ledger, one row for each person a line moves.';
revoke all on function public.house_ledger_rows(uuid) from public, anon, authenticated;
grant execute on function public.house_ledger_rows(uuid) to service_role;

-- Each person's totals as at p_before, worked out from the lines alone:
-- points (where they started, their share, the work they did, and their
-- standing against the people at home in the week that starts on
-- p_before, as the deal reads it), and money (each month's, and what's
-- still owed: every split month plus payments).
create function public.house_ledger_people(p_house uuid, p_before date)
returns table (user_id uuid, lives_here boolean, start_balance numeric, share numeric, done numeric, standing numeric, months jsonb, still_owed bigint)
language sql
stable
set search_path = ''
as $$
  with lines as (select * from public.house_ledger_rows(p_house)),
  pts as (
    select l.user_id,
      -sum(l.points) filter (where l.kind in ('dealt', 'share_let_off')) as share,
      sum(l.points) filter (where l.kind not in ('dealt', 'share_let_off')) as done
    from lines l
    where l.week_on < p_before
    group by l.user_id
  ),
  month_net as (
    select m.user_id, m.month, m.closed_at is not null as closed, sum(m.cap_back + m.share - m.charged) as net
    from public.house_ledger_months(p_house) m
    group by m.user_id, m.month, m.closed_at
  ),
  paid as (
    select l.user_id, sum(l.money_minor) as money from lines l where l.kind = 'payment' group by l.user_id
  ),
  money as (
    select coalesce(n.user_id, p.user_id) as user_id,
      coalesce(n.months, '{}'::jsonb) as months,
      coalesce(n.owed, 0) + coalesce(p.money, 0) as still_owed
    from (
      select n.user_id, jsonb_object_agg(n.month, n.net order by n.month) filter (where n.net <> 0) as months,
             sum(n.net) filter (where n.closed) as owed
      from month_net n group by n.user_id
    ) n
    full join paid p on p.user_id = n.user_id
  ),
  everyone as (
    select x.user_id from pts x
    union select x.user_id from money x
    union select m.user_id from public.members m where m.house_id = p_house
  ),
  people as (
    select e.user_id, coalesce(x.share, 0) as share, coalesce(x.done, 0) as done,
      coalesce(m.start_balance, (select pm.start_balance from public.past_members pm
                                 where pm.house_id = p_house and pm.user_id = e.user_id order by pm.left_at desc limit 1)) as start_balance,
      m.user_id is not null as lives_here,
      m.start_balance is not null as started,
      m.user_id is not null and exists (
        select 1 from generate_series(0, 6) n
        where (m.moving_out_on is null or p_before + n < m.moving_out_on)
          and not exists (
            select 1 from public.away_periods w
            where w.house_id = p_house and w.user_id = m.user_id and p_before + n between w.starts_on and w.ends_on
          )
      ) as home
    from everyone e
    left join pts x on x.user_id = e.user_id
    left join public.members m on m.house_id = p_house and m.user_id = e.user_id
  ),
  level as (
    select coalesce(
      (select avg(p.start_balance + p.done - p.share) from people p where p.home and p.started),
      (select avg(p.start_balance + p.done - p.share) from people p where p.lives_here and p.started),
      0) as average
  )
  select p.user_id, p.lives_here, p.start_balance, p.share, p.done,
    case
      when not p.lives_here then null
      when not p.started then 0
      else p.start_balance + p.done - p.share - l.average
    end,
    coalesce(mo.months, '{}'::jsonb), coalesce(mo.still_owed, 0)::bigint
  from people p
  cross join level l
  left join money mo on mo.user_id = p.user_id;
$$;

comment on function public.house_ledger_people(uuid, date) is 'Each person''s points and money as at a day, worked out from the ledger''s lines.';
revoke all on function public.house_ledger_people(uuid, date) from public, anon, authenticated;
grant execute on function public.house_ledger_people(uuid, date) to service_role;

-- The read: the ledger's lines from p_from up to p_to (days in the house's
-- time zone; either may be left out), only those that move p_user when
-- given, and each person's totals as at p_to (tomorrow when left out, so
-- this week counts as it stands). Anyone who may see the house's weeks
-- and its money may read it.
create function public.house_ledger(p_house uuid, p_from date default null, p_to date default null, p_user uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  zone text;
  before date;
begin
  if p_house is null or not public.can(p_house, 'weeks:read') or not public.can(p_house, 'payments:read') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  select h.timezone into zone from public.houses h where h.id = p_house;
  before := coalesce(p_to, (now() at time zone zone)::date + 1);
  return jsonb_build_object(
    'from', p_from,
    'to', before,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.line_id, 'kind', l.kind, 'at', l.at, 'weekOn', l.week_on, 'month', l.month,
          'john', case when l.assignment_id is not null then jsonb_build_object('assignmentId', l.assignment_id, 'johnId', l.john_id, 'name', l.john_name) end,
          'people', l.people)
        order by l.at, l.line_id)
      from (
        select r.line_id, min(r.kind) as kind, min(r.at) as at, min(r.week_on) as week_on, min(r.month) as month,
          (array_agg(r.assignment_id))[1] as assignment_id, (array_agg(r.john_id))[1] as john_id, min(r.john_name) as john_name,
          jsonb_agg(jsonb_build_object('userId', r.user_id, 'points', round(r.points, 2), 'money', r.money_minor) order by r.user_id) as people
        from public.house_ledger_rows(p_house) r
        group by r.line_id
        having (p_from is null or (min(r.at) at time zone zone)::date >= p_from)
           and ((min(r.at) at time zone zone)::date < before)
           and (p_user is null or bool_or(r.user_id = p_user))
      ) l
    ), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
          'userId', p.user_id, 'livesHere', p.lives_here,
          'points', jsonb_build_object('start', round(p.start_balance, 2), 'share', round(p.share, 2), 'done', round(p.done, 2), 'standing', round(p.standing, 2)),
          'money', jsonb_build_object('months', p.months, 'stillOwed', p.still_owed))
        order by p.lives_here desc, p.user_id)
      from public.house_ledger_people(p_house, before) p
      where p_user is null or p.user_id = p_user
    ), '[]'::jsonb),
    'closedMonths', coalesce((
      select jsonb_agg(c.month order by c.month) from public.month_closes c where c.house_id = p_house
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.house_ledger(uuid, date, date, uuid) is 'The house''s ledger of points and money, worked out from what happened every time it is read: its lines and each person''s totals.';
revoke all on function public.house_ledger(uuid, date, date, uuid) from public, anon, authenticated;
grant execute on function public.house_ledger(uuid, date, date, uuid) to authenticated, service_role;

-- --- The side-by-side check --------------------------------------------------------------

-- Where the ledger and today's sums disagree for one house, as at p_before:
--   points    each person's share, done and standing against house_balances
--   money     each split month against its stored rows (forfeits, cap
--             refunds, shares, corrections), and each month not yet split
--             against its stored forfeits and corrections
-- Only differences are listed, so an empty answer means they agree. Server
-- only: run by hand (supabase/checks/ledger.sql) and by the db tests.
create function public.ledger_check(p_house uuid, p_before date)
returns table (user_id uuid, what text, month text, ledger numeric, today numeric)
language sql
stable
set search_path = ''
as $$
  with mine as (select * from public.house_ledger_people(p_house, p_before)),
  theirs as (select * from public.house_balances(p_house, p_before)),
  points as (
    select coalesce(m.user_id, t.user_id) as user_id, v.what, v.ledger, v.today
    from mine m
    full join theirs t on t.user_id = m.user_id
    cross join lateral (values
      ('share', coalesce(m.share, 0), coalesce(t.owed, 0)),
      ('done', coalesce(m.done, 0), coalesce(t.credited, 0)),
      ('standing', m.standing, t.standing)
    ) v(what, ledger, today)
  ),
  ledger_months as (
    select m.user_id, m.month, sum(m.cap_back + m.share - m.charged) filter (where m.closed_at is not null) as closed,
           -sum(m.charged) filter (where m.closed_at is null) as open
    from public.house_ledger_months(p_house) m
    group by m.user_id, m.month
  ),
  ledger_money as (
    select l.user_id, l.month, coalesce(l.closed, l.open) as money from ledger_months l
  ),
  stored as (
    select e.user_id, e.month,
      sum(e.amount_minor) filter (where c.month is not null or e.kind in ('forfeit', 'correction')) as money
    from public.ledger_entries e
    left join public.month_closes c on c.house_id = e.house_id and c.month = e.month
    where e.house_id = p_house and e.kind <> 'payment'
    group by e.user_id, e.month
  ),
  money as (
    select coalesce(l.user_id, s.user_id) as user_id, coalesce(l.month, s.month) as month,
           coalesce(l.money, 0)::numeric as ledger, coalesce(s.money, 0)::numeric as today
    from ledger_money l
    full join stored s on s.user_id = l.user_id and s.month = l.month
  )
  select p.user_id, p.what, null::text, round(p.ledger, 2), round(p.today, 2)
  from points p
  -- A house with no weeks yet: house_balances lists nobody, as there's nothing to sum.
  where exists (select 1 from public.weeks w where w.house_id = p_house)
    and p.ledger is distinct from p.today and (p.ledger is null or p.today is null or abs(p.ledger - p.today) >= 0.005)
  union all
  select m.user_id, 'money', m.month, m.ledger, m.today
  from money m
  where m.ledger <> m.today
  order by 2, 3, 1;
$$;

comment on function public.ledger_check(uuid, date) is 'Where the ledger and today''s sums disagree for one house; empty when they agree.';
revoke all on function public.ledger_check(uuid, date) from public, anon, authenticated;
grant execute on function public.ledger_check(uuid, date) to service_role;
