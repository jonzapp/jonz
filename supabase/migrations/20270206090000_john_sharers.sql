-- One ledger for points and money, part 3a of 4 (docs/specs/one-ledger.md):
-- only facts are written, for points.
--
-- Until now a week's share was a sum kept by hand: the deal wrote each
-- person's share of the week (week_shares, and the part that was each
-- group's Johns, week_group_shares), and every flag, early turn, removal,
-- undo and admin change patched it. Now each John keeps who shares its
-- points and how much each (john_sharers), written once when it is dealt,
-- flagged or done early. A week's share is the sum of its Johns', so
-- taking a flag or an early turn back takes its share with it, and nothing
-- patches a share again.
--
-- A week dealt before this keeps the shares it was dealt (week_shares) for
-- its dealt Johns; its flags and early turns move to john_sharers below.
-- An engine from before this (while Vercel and Supabase catch up with each
-- other) sends the week's shares whole, and deal_week keeps them as it did.
-- Nobody's points change. week_shares and week_group_shares are dropped in
-- part 4, a month on.

-- --- Who shares each John's points -------------------------------------------------------

create table public.john_sharers (
  assignment_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  house_id uuid not null references public.houses (id) on delete cascade,
  share numeric not null check (share >= 0),
  group_id uuid,
  created_at timestamptz not null default now(),
  primary key (assignment_id, user_id),
  foreign key (assignment_id, house_id) references public.assignments (id, house_id) on delete cascade,
  foreign key (group_id, house_id) references public.groups (id, house_id) on delete set null (group_id)
);

create index john_sharers_assignment_id_house_id_idx on public.john_sharers (assignment_id, house_id);
create index john_sharers_user_id_idx on public.john_sharers (user_id);
create index john_sharers_house_id_idx on public.john_sharers (house_id);
create index john_sharers_group_id_house_id_idx on public.john_sharers (group_id, house_id);

comment on table public.john_sharers is 'Who shares each dealt, flagged or early John''s points and how much each (group_id: the group pool it counts in), written once; a week''s share is their sum. Server only.';

alter table public.john_sharers enable row level security;
revoke all on public.john_sharers from public, anon, authenticated;
grant select, insert, delete on public.john_sharers to service_role;

-- Flags and Johns done early added their part to their week's share when
-- raised (their points over the sharers, to the penny, each sharer as the
-- action kept them, or the John's sharers now). Each part moves out of the
-- week's share into the John's own rows; only what is there moves, so no
-- total changes. An early turn's group part moves with it when it's all there.
do $$
declare
  a record;
  sharers uuid[];
  part numeric;
  moved numeric;
  pool uuid;
  s uuid;
begin
  for a in
    select x.id, x.house_id, x.week_id, x.john_id, x.points, x.done_early, x.created_at,
      (select h.data from public.house_actions h
       where h.assignment_id = x.id and h.kind in ('flag', 'tick', 'cover') and h.data ? 'sharers'
       order by h.created_at desc limit 1) as kept
    from public.assignments x
    where x.flagged_at is not null or x.done_early
  loop
    sharers := coalesce(
      (select array_agg(distinct v::uuid) from jsonb_array_elements_text(a.kept -> 'sharers') v),
      public.flag_sharers(a.john_id));
    part := round(a.points::numeric / greatest(cardinality(sharers), 1), 2);
    foreach s in array sharers loop
      select least(ws.share, part) into moved from public.week_shares ws
      where ws.week_id = a.week_id and ws.user_id = s for update;
      continue when moved is null;
      update public.week_shares set share = share - moved where week_id = a.week_id and user_id = s;
      pool := null;
      if a.done_early and a.kept ->> 'group' is not null then
        update public.week_group_shares set share = share - moved
        where week_id = a.week_id and group_id = (a.kept ->> 'group')::uuid and user_id = s and share >= moved
        returning group_id into pool;
      end if;
      insert into public.john_sharers (assignment_id, user_id, house_id, share, group_id, created_at)
      values (a.id, s, a.house_id, moved, pool, a.created_at)
      on conflict do nothing;
    end loop;
  end loop;
end;
$$;

-- --- A week's shares, as the ledger sums them -------------------------------------------

-- Each person's share of each week: what a week dealt before part 3 kept
-- (week_shares), plus the sum of their share of each John since, to the
-- penny as the deal always kept a week's. One week with p_week.
create function public.house_week_shares(p_house uuid, p_week uuid default null)
returns table (week_id uuid, user_id uuid, share numeric)
language sql
stable
set search_path = ''
as $$
  select x.week_id, x.user_id, sum(x.share)
  from (
    select ws.week_id, ws.user_id, ws.share::numeric as share
    from public.week_shares ws
    where ws.house_id = p_house and (p_week is null or ws.week_id = p_week)
    union all
    select a.week_id, js.user_id, round(sum(js.share), 2)
    from public.assignments a
    join public.john_sharers js on js.assignment_id = a.id
    where a.house_id = p_house and (p_week is null or a.week_id = p_week)
    group by a.week_id, js.user_id
  ) x
  group by x.week_id, x.user_id;
$$;

comment on function public.house_week_shares(uuid, uuid) is
  'Each person''s share of each week (or one): week_shares kept before part 3 plus their share of each John since (john_sharers).';
revoke all on function public.house_week_shares(uuid, uuid) from public, anon, authenticated;
grant execute on function public.house_week_shares(uuid, uuid) to service_role;

-- The part of those shares that was each group's Johns, for the group's pool.
create function public.house_week_group_shares(p_house uuid)
returns table (week_id uuid, group_id uuid, user_id uuid, share numeric)
language sql
stable
set search_path = ''
as $$
  select x.week_id, x.group_id, x.user_id, sum(x.share)
  from (
    select g.week_id, g.group_id, g.user_id, g.share::numeric as share
    from public.week_group_shares g
    where g.house_id = p_house
    union all
    select a.week_id, js.group_id, js.user_id, round(sum(js.share), 2)
    from public.assignments a
    join public.john_sharers js on js.assignment_id = a.id
    where a.house_id = p_house and js.group_id is not null
    group by a.week_id, js.group_id, js.user_id
  ) x
  group by x.week_id, x.group_id, x.user_id;
$$;

comment on function public.house_week_group_shares(uuid) is
  'The part of each person''s share of each week that was one group''s Johns: week_group_shares kept before part 3 plus john_sharers since.';
revoke all on function public.house_week_group_shares(uuid) from public, anon, authenticated;
grant execute on function public.house_week_group_shares(uuid) to service_role;

-- --- Writers: each John's sharers, once --------------------------------------------------

-- The deal keeps each John with who shares its points (each item's
-- sharers, and group_id for a group's pool). An engine from before sends
-- the week's shares whole (p_shares), kept as they were.
CREATE OR REPLACE FUNCTION public.deal_week(p_house uuid, p_starts_on date, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_assignments jsonb, p_shares jsonb, p_replace boolean DEFAULT false, p_on_call jsonb DEFAULT '[]'::jsonb, p_state jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  week uuid;
  item jsonb;
  dealt uuid;
begin
  insert into public.weeks (house_id, starts_on, starts_at, ends_at)
  values (p_house, p_starts_on, p_starts_at, p_ends_at)
  on conflict (house_id, starts_on) do nothing
  returning id into week;

  if week is null then
    if not p_replace then
      return null;
    end if;
    select id into week from public.weeks where house_id = p_house and starts_on = p_starts_on for update;
    if exists (
      select 1 from public.assignments
      where week_id = week
        and (done_at is not null or absent_at is not null or outcome is not null or flagged_at is not null)
    ) then
      raise exception 'week_started';
    end if;
    -- Each John's sharers go with it.
    delete from public.assignments where week_id = week;
    delete from public.week_shares where week_id = week;
    delete from public.week_group_shares where week_id = week;
    delete from public.on_call_picks where week_id = week;
  end if;

  if exists (select 1 from jsonb_array_elements(p_assignments) i where i ? 'sharers') then
    for item in select i from jsonb_array_elements(p_assignments) i loop
      insert into public.assignments
        (week_id, house_id, john_id, user_id, name, points, needs_photo, due_at, group_name, dealt, job_id)
      values (week, p_house, (item ->> 'john_id')::uuid, (item ->> 'user_id')::uuid, item ->> 'name',
              (item ->> 'points')::smallint, coalesce((item ->> 'needs_photo')::boolean, false),
              (item ->> 'due_at')::timestamptz, item ->> 'group_name', item -> 'dealt', (item ->> 'job_id')::uuid)
      returning id into dealt;
      insert into public.john_sharers (assignment_id, user_id, house_id, share, group_id)
      select dealt, (s ->> 'user_id')::uuid, p_house, (s ->> 'share')::numeric, (item ->> 'group_id')::uuid
      from jsonb_array_elements(coalesce(item -> 'sharers', '[]'::jsonb)) s;
    end loop;
  else
    insert into public.assignments
      (week_id, house_id, john_id, user_id, name, points, needs_photo, due_at, group_name, dealt, job_id)
    select week, p_house, (x ->> 'john_id')::uuid, (x ->> 'user_id')::uuid, x ->> 'name',
           (x ->> 'points')::smallint, coalesce((x ->> 'needs_photo')::boolean, false),
           (x ->> 'due_at')::timestamptz, x ->> 'group_name', x -> 'dealt', (x ->> 'job_id')::uuid
    from jsonb_array_elements(p_assignments) x;

    insert into public.week_shares (week_id, house_id, user_id, share)
    select week, p_house, (x ->> 'user_id')::uuid, (x ->> 'share')::numeric
    from jsonb_array_elements(p_shares) x;
  end if;

  insert into public.on_call_picks (week_id, house_id, john_id, user_id)
  select week, p_house, (x ->> 'john_id')::uuid, (x ->> 'user_id')::uuid
  from jsonb_array_elements(p_on_call) x;

  update public.weeks
  set turns = case when jsonb_typeof(p_state -> 'turns') = 'object' then p_state -> 'turns' end,
      waiting = case when jsonb_typeof(p_state -> 'waiting') = 'object' then p_state -> 'waiting' else '{}'::jsonb end,
      ahead = case when jsonb_typeof(p_state -> 'ahead') = 'array' then p_state -> 'ahead' else '[]'::jsonb end
  where id = week;

  -- Johns done early that this deal counted as their turn, so didn't hand out (claims.md, part 4).
  -- Dealt again, a week takes back what it counted before.
  update public.assignments set spent_on = null where house_id = p_house and done_early and spent_on = p_starts_on;
  update public.assignments set spent_on = p_starts_on
  where house_id = p_house and done_early and spent_on is null
    and id in (select (jsonb_array_elements_text(coalesce(p_state -> 'spent', '[]'::jsonb)))::uuid);

  update public.houses set first_dealt_at = coalesce(first_dealt_at, now()) where id = p_house;
  insert into public.events (house_id, kind, data)
  values (p_house, 'week_dealt', jsonb_build_object(
    'starts_on', p_starts_on,
    'count', jsonb_array_length(p_assignments) + jsonb_array_length(p_on_call)
  ));
  return week;
end;
$function$;

-- A flag keeps who shares its points.
CREATE OR REPLACE FUNCTION public.open_flag(p_john uuid, p_at timestamp with time zone, p_by uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  j public.johns;
  h public.houses;
  w public.weeks;
  today date;
  holder uuid;
  sharers uuid[];
  existing uuid;
  flag uuid;
  group_label text;
begin
  select * into j from public.johns where id = p_john for update;
  if j.id is null or j.archived_at is not null or j.kind <> 'on_call' then
    raise exception 'not_on_call';
  end if;
  select * into h from public.houses where id = j.house_id;
  select * into w from public.weeks
  where house_id = j.house_id and starts_at <= p_at and ends_at > p_at;
  if w.id is null then
    raise exception 'not_dealt';
  end if;

  select id into existing from public.assignments
  where john_id = j.id and flagged_at is not null and done_at is null and outcome is null
  order by flagged_at desc limit 1;
  if existing is not null then
    return existing;
  end if;

  today := (p_at at time zone h.timezone)::date;
  select coalesce(array_agg(gm.user_id), '{}') into sharers
  from public.group_members gm
  where gm.group_id = j.group_id and gm.house_id = j.house_id;
  if j.group_id is null or cardinality(sharers) = 0 then
    select array_agg(m.user_id) into sharers from public.members m where m.house_id = j.house_id;
  else
    select g.name into group_label from public.groups g where g.id = j.group_id;
  end if;

  select oc.user_id into holder from public.on_call_picks oc
  where oc.week_id = w.id and oc.john_id = j.id
    and oc.user_id = any (sharers)
    and not exists (
      select 1 from public.away_periods a
      where a.house_id = j.house_id and a.user_id = oc.user_id and today between a.starts_on and a.ends_on
    );
  if holder is null then
    select s.id into holder
    from unnest(sharers) as s (id)
    where not exists (
      select 1 from public.away_periods a
      where a.house_id = j.house_id and a.user_id = s.id and today between a.starts_on and a.ends_on
    )
    order by (
      select coalesce(sum(x.points), 0) from public.assignments x where x.week_id = w.id and x.user_id = s.id
    ), s.id
    limit 1;
  end if;
  if holder is null then
    raise exception 'nobody_home';
  end if;

  -- reminder_count = 1: the flag's own push says it needs doing, so the clock only
  -- sends the "due soon" one.
  insert into public.assignments
    (week_id, house_id, john_id, user_id, name, points, needs_photo, due_at,
     group_name, flagged_by, flagged_at, reminder_count)
  values
    (w.id, j.house_id, j.id, holder, j.name, j.points, j.needs_photo,
     p_at + make_interval(hours => j.respond_hours), group_label, p_by, p_at, 1)
  returning id into flag;

  -- Its points, shared by everyone who shares the John, in the whole
  -- house's pool as a flag's always have been.
  insert into public.john_sharers (assignment_id, user_id, house_id, share)
  select flag, s.id, j.house_id, j.points::numeric / cardinality(sharers)
  from unnest(sharers) as s (id);

  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (j.house_id, 'flagged', holder, flag,
          jsonb_build_object('name', j.name, 'by', p_by, 'due_at', p_at + make_interval(hours => j.respond_hours)));
  return flag;
end;
$function$;

-- So does each time added afterwards.
CREATE OR REPLACE FUNCTION public.add_on_call_times(p_john uuid, p_week uuid, p_count integer)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  j public.johns;
  w public.weeks;
  holder uuid;
  stamp timestamptz;
  sharers uuid[];
  group_label text;
  flag uuid;
  made uuid[] := '{}';
begin
  select * into j from public.johns where id = p_john;
  if j.id is null or not public.can(j.house_id, 'flags:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  if j.kind <> 'on_call' then
    raise exception 'not_on_call';
  end if;
  select * into w from public.weeks where id = p_week and house_id = j.house_id;
  if w.id is null or w.starts_at > now() then
    raise exception 'not_dealt';
  end if;
  select oc.user_id into holder from public.on_call_picks oc
  where oc.week_id = w.id and oc.john_id = j.id
    and exists (select 1 from public.members m where m.house_id = j.house_id and m.user_id = oc.user_id);
  if holder is null then
    raise exception 'not_dealt';
  end if;
  if holder <> me and not public.can(j.house_id, 'history:write') then
    raise exception 'not_yours' using errcode = '42501';
  end if;
  if p_count is null or p_count < 1 or p_count > 14 then
    raise exception 'bad_count' using errcode = '22023';
  end if;

  stamp := least(now(), w.ends_at - interval '1 second');
  sharers := public.flag_sharers(j.id);
  if j.group_id is not null and exists (select 1 from public.group_members gm where gm.group_id = j.group_id) then
    select g.name into group_label from public.groups g where g.id = j.group_id;
  end if;

  for i in 1 .. p_count loop
    -- Raised and done by whoever was on call, due as any flag is, so their own Undo
    -- takes the flag with the tick while its window lasts.
    insert into public.assignments
      (week_id, house_id, john_id, user_id, name, points, needs_photo, due_at,
       group_name, flagged_by, flagged_at, done_at, reminder_count)
    values
      (w.id, j.house_id, j.id, holder, j.name, j.points, false, stamp + make_interval(hours => j.respond_hours),
       group_label, holder, stamp, stamp, 1)
    returning id into flag;

    insert into public.john_sharers (assignment_id, user_id, house_id, share)
    select flag, s.id, j.house_id, j.points::numeric / cardinality(sharers)
    from unnest(sharers) as s (id);

    insert into public.events (house_id, kind, user_id, assignment_id, data)
    values (j.house_id, 'flagged', holder, flag,
            jsonb_build_object('name', j.name, 'by', holder, 'due_at', stamp + make_interval(hours => j.respond_hours), 'added', true));
    insert into public.events (house_id, kind, user_id, assignment_id, data)
    values (j.house_id, 'done', holder, flag,
            jsonb_build_object('name', j.name, 'points', j.points, 'photo', false, 'added', true));
    made := made || flag;
  end loop;
  return made;
end;
$function$;

-- A John done early as its next turn keeps who shares its points (in its group's pool, if it has one).
CREATE OR REPLACE FUNCTION public.claim_next_turn(p_john uuid, p_week uuid, p_crew uuid[] DEFAULT NULL::uuid[], p_photo_path text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  j public.johns;
  w public.weeks;
  now_week public.weeks;
  a public.assignments;
  photo text := nullif(btrim(coalesce(p_photo_path, '')), '');
  people uuid[];
  sharers uuid[];
  group_label text;
  group_shared uuid;
  tick timestamptz := now();
  n integer;
begin
  select * into j from public.johns where id = p_john;
  if j.id is null or not public.can(j.house_id, 'ticks:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  select * into w from public.weeks where id = p_week and house_id = j.house_id;
  if w.id is null or j.archived_at is not null or j.created_at >= w.ends_at then
    raise exception 'not_found';
  end if;
  -- A skipped week counts for nothing, so nothing said about it can count.
  if w.skipped_at is not null then
    raise exception 'already_skipped';
  end if;
  if j.kind = 'on_call' or j.crew_count <> 1 then
    raise exception 'cannot_claim';
  end if;
  select coalesce(array_agg(distinct x), '{}') into people from unnest(coalesce(p_crew, array[me])) as x where x is not null;
  if not (me = any (people)) then
    raise exception 'not_in_crew';
  end if;
  -- Everyone on it lived here that week and shares the John: the house's,
  -- or its group's (a group nobody is in leaves it the house's).
  if exists (
    select 1 from unnest(people) as x
    where not exists (select 1 from public.members m where m.house_id = j.house_id and m.user_id = x and m.joined_at < w.ends_at)
       or (exists (select 1 from public.group_members g where g.group_id = j.group_id)
           and not exists (select 1 from public.group_members g where g.group_id = j.group_id and g.user_id = x))
  ) then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  -- Locked, so two people saying so at once can't both count.
  perform 1 from public.johns where id = j.id for update;
  if exists (
    select 1 from public.assignments x where x.week_id = w.id and x.john_id = j.id and x.flagged_at is null
  ) then
    raise exception 'already_dealt';
  end if;
  if photo is not null and photo not like j.house_id::text || '/' || j.id::text || '/%' then
    raise exception 'photo_path' using errcode = '22023';
  end if;
  if j.needs_photo and photo is null and public.house_has_pass(j.house_id) then
    raise exception 'photo_required';
  end if;
  select * into now_week from public.weeks x
  where x.house_id = j.house_id and x.starts_at <= tick and tick < x.ends_at and x.skipped_at is null
  order by x.starts_on desc limit 1;
  if now_week.id is null then
    raise exception 'no_week_on';
  end if;
  if public.claim_room_in(now_week.id, me) <= 0 then
    raise exception 'claim_cap';
  end if;

  -- Its next turn: the first dealt after that week.
  select x.* into a from public.assignments x join public.weeks xw on xw.id = x.week_id
  where x.john_id = j.id and x.flagged_at is null and xw.starts_on > w.starts_on
  order by xw.starts_on, x.due_at, x.id
  limit 1
  for update of x;

  if a.id is not null then
    if a.user_id = me then
      raise exception 'tick_it_yourself';
    end if;
    if a.done_at is not null or a.excused or a.covered_by is not null or a.absent_at is not null
       or coalesce(a.outcome, 'missed') <> 'missed' then
      raise exception 'not_needed';
    end if;
    -- A missed turn's forfeit, once its month's money is shared out, stays as it is.
    if exists (
      select 1 from public.ledger_entries l join public.month_closes c on c.house_id = l.house_id and c.month = l.month
      where l.assignment_id = a.id and l.kind = 'forfeit'
    ) then
      raise exception 'month_shared';
    end if;
    delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
    delete from public.events where assignment_id = a.id and kind = 'missed';
    update public.assignments
    set done_at = tick, photo_path = photo, covered_by = me, claimed = true, outcome = null, settled_at = null
    where id = a.id;
    if cardinality(people) > 1 then
      insert into public.crew_members (job_id, user_id, assignment_id, house_id, is_helper, points, created_at)
      select a.id, x, a.id, a.house_id, true, a.points::numeric / cardinality(people), tick
      from unnest(people) as x;
    end if;
    insert into public.events (house_id, kind, user_id, assignment_id, data)
    values (a.house_id, 'covered', me, a.id,
            jsonb_build_object('name', a.name, 'points', a.points, 'photo', photo is not null, 'for', a.user_id,
                               'claimed', true, 'early', true)
            || case when cardinality(people) > 1 then jsonb_build_object('with', to_jsonb(array_remove(people, me))) else '{}' end);
    return a.id;
  end if;

  -- None dealt since: this week's, done early, yours.
  sharers := public.flag_sharers(j.id);
  if j.group_id is not null and exists (select 1 from public.group_members g where g.group_id = j.group_id) then
    group_shared := j.group_id;
    select g.name into group_label from public.groups g where g.id = j.group_id;
  end if;
  insert into public.assignments
    (week_id, house_id, john_id, user_id, name, points, needs_photo, due_at, group_name, done_early)
  values
    (now_week.id, j.house_id, j.id, me, j.name, j.points, j.needs_photo, tick, group_label, true)
  returning * into a;
  -- Ticked as its own tick is, so a kid's waits for a parent's OK (tick_awaits_ok).
  update public.assignments set done_at = tick, photo_path = photo where id = a.id;
  if cardinality(people) > 1 then
    insert into public.crew_members (job_id, user_id, assignment_id, house_id, is_helper, points, created_at)
    select a.id, x, a.id, a.house_id, x <> me, a.points::numeric / cardinality(people), tick
    from unnest(people) as x;
  end if;
  -- Its share of the work, as a flag's: owed by everyone who shares it.
  n := greatest(cardinality(sharers), 1);
  insert into public.john_sharers (assignment_id, user_id, house_id, share, group_id)
  select a.id, s.id, j.house_id, j.points::numeric / n, group_shared
  from unnest(sharers) as s (id);
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (j.house_id, 'done', me, a.id,
          jsonb_build_object('name', j.name, 'points', j.points, 'photo', photo is not null, 'early', true,
                             'with', to_jsonb(array_remove(people, me)), 'absent', '[]'::jsonb, 'total', j.points));
  return a.id;
end;
$function$;

-- Taking a flag back takes its share with it: nothing to patch.
CREATE OR REPLACE FUNCTION public.remove_flag(p_assignment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  a public.assignments;
  x public.house_actions;
begin
  select * into a from public.assignments where id = p_assignment for update;
  if a.id is null or not public.can(a.house_id, 'flags:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  if a.flagged_at is null then
    raise exception 'not_a_flag';
  end if;
  if a.done_at is not null or a.outcome is not null then
    raise exception 'flag_settled';
  end if;
  select * into x from public.house_actions
  where assignment_id = a.id and kind = 'flag' and undone_at is null
  order by created_at desc limit 1;
  if x.id is not null and public.undo_reach(x) is not null then
    perform public.undo_action(x.id);
    return;
  end if;
  if x.id is null and a.flagged_by is null and public.can(a.house_id, 'flags:write') then
    -- Opened again by the clock: it goes, as the flag's undo does, and its share with it.
    delete from public.assignments where id = a.id;
    return;
  end if;
  raise exception 'not_your_flag' using errcode = '42501';
end;
$function$;

-- Undo likewise.
CREATE OR REPLACE FUNCTION public.undo_action(p_action uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  x public.house_actions;
  reach text;
  a public.assignments;
  b public.assignments;
  aw public.away_periods;
  tz text;
  today date;
begin
  select * into x from public.house_actions where id = p_action for update;
  if x.id is null or not public.can(x.house_id, 'history:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  -- Changes to the same people one at a time, as set_member_role does.
  perform pg_advisory_xact_lock(hashtextextended('johns.members:' || x.house_id::text, 0));
  if x.assignment_id is not null then
    select * into a from public.assignments where id = x.assignment_id for update;
  end if;
  reach := public.undo_reach(x);
  if x.undone_at is not null then
    raise exception 'already_undone';
  end if;
  if reach is null then
    raise exception 'cannot_undo';
  end if;
  perform set_config('johns.undoing', 'on', true);
  select timezone into tz from public.houses where id = x.house_id;

  case x.kind
  when 'reset' then
    perform public.undo_reset(x);
  when 'tick', 'cover' then
    if a.done_early then
      -- Done early, it was never dealt: it goes, with its share, as a flag does.
      delete from public.assignments where id = a.id;
    else
      -- Back to open. A forfeit it was settled with goes too; the engine
      -- settles it again from here (missed, if its John has closed).
      delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
      update public.assignments
      set done_at = null, photo_path = null, covered_by = null, outcome = null, settled_at = null
      where id = a.id;
      delete from public.events
      where assignment_id = a.id and kind in ('done', 'late', 'covered') and created_at >= a.done_at;
    end if;
  when 'crew' then
    -- Back to who did it before, and its post goes.
    delete from public.crew_members where job_id = coalesce(a.job_id, a.id);
    insert into public.crew_members
    select r.* from jsonb_populate_recordset(null::public.crew_members, x.data -> 'before') r;
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'flag' then
    -- Its share and its 'flagged' post go with it.
    delete from public.assignments where id = a.id;
  when 'swap' then
    select * into b from public.assignments where id = x.target_id for update;
    update public.assignments set user_id = x.done_by, reminder_count = 0 where id = b.id;
    update public.assignments set user_id = x.subject_user_id, reminder_count = 0 where id = a.id;
    update public.members set swap_token_count = swap_token_count + 1
    where house_id = x.house_id and user_id = x.done_by and swap_token_count < 1;
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'immunity' then
    update public.assignments set excused = false, outcome = null, settled_at = null where id = a.id;
    update public.members set immunity_token_count = immunity_token_count + 1
    where house_id = x.house_id and user_id = a.user_id and immunity_token_count < 2;
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'dispute' then
    delete from public.disputes where id = x.target_id;
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'vote' then
    delete from public.dispute_votes where dispute_id = x.target_id and user_id = x.done_by;
  when 'payment' then
    delete from public.ledger_entries
    where house_id = x.house_id and kind = 'payment'
      and id in (select (jsonb_array_elements_text(x.data -> 'ledger'))::bigint);
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'away' then
    -- As cancel_away, for whoever it was.
    perform public.end_away(x.target_id);
  when 'role' then
    if x.data ->> 'from' = 'member' and not exists (
      select 1 from public.members where house_id = x.house_id and role = 'admin' and user_id <> x.subject_user_id
    ) then
      raise exception 'last_admin';
    end if;
    update public.members set role = x.data ->> 'from' where house_id = x.house_id and user_id = x.subject_user_id;
  when 'remove' then
    -- Back where they stood. A removal from before start_balance was kept has none: they join level at the next deal.
    insert into public.members (house_id, user_id, role, joined_at, streak, immunity_token_count, swap_token_count, start_balance)
    values (x.house_id, x.subject_user_id, x.data ->> 'role', (x.data ->> 'joined_at')::timestamptz,
            (x.data ->> 'streak')::smallint, (x.data ->> 'immunity_token_count')::smallint,
            (x.data ->> 'swap_token_count')::smallint, (x.data ->> 'start_balance')::numeric);
  end case;

  update public.house_actions set undone_at = now(), undone_by = me where id = x.id;

  -- A Done it is a flag its holder raised and ticked at once. Taking the tick
  -- back takes the flag with it: nobody asked, so nothing is left to do.
  if x.kind = 'tick' then
    perform public.drop_own_flag(x.assignment_id);
  end if;

  -- An admin taking back someone else's move says so on the Wall, to them.
  if x.done_by is not null and x.done_by <> me then
    insert into public.events (house_id, kind, user_id, assignment_id, data)
    values (x.house_id, 'undone', x.done_by,
            case when x.kind = 'flag' or a.done_early then null else x.assignment_id end,
            jsonb_build_object('by', me, 'what', x.kind, 'name', x.data ->> 'name', 'action', x.id));
  end if;
end;
$function$;

-- An admin's change: a flag's share is its own rows, a skipped week's the sum,
-- and undoing needs the week's sharers as they were.
CREATE OR REPLACE FUNCTION public.admin_reset(p_actor uuid, p_house uuid, p_kind text, p_target jsonb, p_forfeits jsonb DEFAULT '{}'::jsonb, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  h public.houses;
  w public.weeks;
  a public.assignments;
  f public.ledger_entries;
  target public.assignments;
  v_outcome text;
  lid bigint;
  month_of text;
  closed boolean;
  people jsonb := '{}'::jsonb;
  told uuid[] := '{}';
  ids uuid[] := '{}';
  flag_ids uuid[] := '{}';
  added bigint[] := '{}';
  reopened integer := 0;
  past_due integer := 0;
  n_flags integer := 0;
  n_disputes integer := 0;
  correction boolean := false;
  nothing boolean;
  old_forfeit integer;
  new_forfeit integer;
  credit_before uuid;
  credit_after uuid;
  js record;
  snapshot jsonb;
  action uuid;
  event uuid;
  v_subject uuid;
  v_name text;
  v_month text;
  w_month text;
  let_off boolean;
begin
  select * into h from public.houses where id = p_house;
  if h.id is null or not public.user_can(p_house, p_actor, 'history:write') then
    raise exception 'admins_only' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('johns.members:' || p_house::text, 0));
  if p_kind = 'crew' then
    -- Who did one John: its own function (reset_crew), with the same preview and History.
    return public.reset_crew(p_actor, p_house, p_target, p_forfeits, p_apply);
  end if;

  -- --- What it touches.
  if p_kind = 'result' then
    select * into target from public.assignments
    where id = (p_target ->> 'assignment')::uuid and house_id = p_house for update;
    if target.id is null then
      raise exception 'not_found';
    end if;
    v_outcome := p_target ->> 'outcome';
    if v_outcome is null or v_outcome not in ('done', 'late', 'missed', 'excused') then
      raise exception 'unknown_outcome' using errcode = '22023';
    end if;
    if exists (select 1 from public.disputes where assignment_id = target.id and resolution is null) then
      raise exception 'disputed';
    end if;
    select * into w from public.weeks where id = target.week_id;
    ids := array[target.id];
    v_subject := target.user_id;
    v_name := target.name;
  elsif p_kind in ('person_week', 'week', 'redeal', 'skip') then
    select * into w from public.weeks where id = (p_target ->> 'week')::uuid and house_id = p_house for update;
    if w.id is null then
      raise exception 'not_found';
    end if;
    if p_kind = 'skip' and w.skipped_at is not null then
      raise exception 'already_skipped';
    end if;
    if p_kind <> 'skip' and w.closed_at is not null then
      raise exception 'week_closed';
    end if;
    if p_kind = 'person_week' then
      v_subject := (p_target ->> 'user')::uuid;
      select array_agg(id) into ids from public.assignments
      where week_id = w.id and user_id = v_subject
        and (done_at is not null or outcome is not null or covered_by is not null);
    elsif p_kind = 'skip' then
      select array_agg(id) into ids from public.assignments where week_id = w.id;
    else
      -- Flags go; everything else ticked or settled goes back to open.
      select array_agg(id) into flag_ids from public.assignments where week_id = w.id and flagged_at is not null;
      select array_agg(id) into ids from public.assignments
      where week_id = w.id and flagged_at is null
        and (done_at is not null or outcome is not null or covered_by is not null);
    end if;
    ids := coalesce(ids, '{}');
    flag_ids := coalesce(flag_ids, '{}');
  elsif p_kind = 'letoff' then
    v_month := p_target ->> 'month';
    if v_month is null or v_month !~ '^\d{4}-\d{2}$' then
      raise exception 'unknown_month' using errcode = '22023';
    end if;
    if exists (select 1 from public.month_let_offs where house_id = p_house and month_let_offs.month = v_month) then
      raise exception 'already_let_off';
    end if;
    select coalesce(array_agg(distinct l.assignment_id) filter (where l.assignment_id is not null), '{}') into ids
    from public.ledger_entries l where l.house_id = p_house and l.month = v_month and l.kind = 'forfeit';
  else
    raise exception 'unknown_reset' using errcode = '22023';
  end if;
  if w.id is not null then
    w_month := to_char(w.starts_at at time zone h.timezone, 'YYYY-MM');
  end if;

  -- --- The tally.
  for a in select * from public.assignments where id = any (ids) loop
    month_of := to_char(a.due_at at time zone h.timezone, 'YYYY-MM');
    closed := exists (select 1 from public.month_closes where house_id = p_house and month_closes.month = month_of);
    old_forfeit := public.forfeit_of(a);
    credit_before := public.credited_to(a);
    if p_kind = 'result' then
      new_forfeit := case v_outcome
        when 'late' then coalesce((p_forfeits ->> 'late')::integer, 0)
        when 'missed' then coalesce((p_forfeits ->> 'missed')::integer, 0)
        else 0 end;
      credit_after := case when v_outcome = 'missed' then null else a.user_id end;
    elsif p_kind = 'skip' then
      new_forfeit := 0;
      credit_after := null;
    elsif p_kind = 'letoff' then
      new_forfeit := 0;
      credit_after := credit_before;
    else
      new_forfeit := 0;
      credit_after := a.user_id;
      reopened := reopened + 1;
      if a.due_at < now() then
        past_due := past_due + 1;
      end if;
    end if;
    -- A month let off once its money was split keeps its money as the let-off left it.
    if p_kind <> 'letoff' and closed
       and exists (select 1 from public.month_let_offs l where l.house_id = p_house and l.month = month_of) then
      new_forfeit := old_forfeit;
    end if;
    if p_kind in ('person_week', 'week', 'redeal') and a.done_at is not null then
      people := public.reset_bump(people, coalesce(a.covered_by, a.user_id), 'ticks', 1);
    end if;
    -- Balances only move for weeks the deal has counted (any week before this one).
    if p_kind <> 'skip' and credit_before is distinct from credit_after then
      people := public.reset_bump(people, credit_before, 'points', -a.points);
      people := public.reset_bump(people, credit_after, 'points', a.points);
    elsif p_kind = 'skip' then
      people := public.reset_bump(people, credit_before, 'points', -a.points);
    end if;
    if old_forfeit <> new_forfeit then
      people := public.reset_bump(people, a.user_id, 'forfeit', old_forfeit - new_forfeit);
      correction := correction or closed;
    end if;
    told := told || a.user_id || a.covered_by;
  end loop;

  for a in select * from public.assignments where id = any (flag_ids) loop
    n_flags := n_flags + 1;
    if a.done_at is not null then
      people := public.reset_bump(people, coalesce(a.covered_by, a.user_id), 'ticks', 1);
    end if;
    people := public.reset_bump(people, public.credited_to(a), 'points', -a.points);
    -- Its share goes with it, back to whoever shared it.
    for js in select x.user_id, x.share from public.john_sharers x where x.assignment_id = a.id loop
      people := public.reset_bump(people, js.user_id, 'points', round(js.share, 2));
    end loop;
    old_forfeit := public.forfeit_of(a);
    if old_forfeit <> 0 then
      people := public.reset_bump(people, a.user_id, 'forfeit', old_forfeit);
    end if;
    told := told || a.user_id || a.covered_by;
  end loop;

  if p_kind = 'skip' then
    -- What everyone owed for the week comes off too.
    declare
      sh record;
    begin
      for sh in select x.user_id, x.share from public.house_week_shares(p_house, w.id) x loop
        people := public.reset_bump(people, sh.user_id, 'points', sh.share);
        told := told || sh.user_id;
      end loop;
    end;
  end if;

  if p_kind = 'letoff' then
    -- The tally is the month's forfeits, per person.
    people := '{}'::jsonb;
    declare
      r record;
    begin
      for r in
        select user_id, -sum(amount_minor)::integer as amount from public.ledger_entries
        where house_id = p_house and ledger_entries.month = v_month and kind = 'forfeit' group by user_id
      loop
        people := public.reset_bump(people, r.user_id, 'forfeit', r.amount);
        told := told || r.user_id;
      end loop;
    end;
    correction := exists (select 1 from public.month_closes where house_id = p_house and month_closes.month = v_month);
  end if;

  select count(*) into n_disputes from public.disputes
  where resolution is null and (assignment_id = any (ids) or assignment_id = any (flag_ids));

  select coalesce(array_agg(distinct t), '{}') into told from unnest(told) t where t is not null and t <> p_actor;
  nothing := case p_kind
    when 'skip' then false
    when 'redeal' then false
    when 'letoff' then people = '{}'::jsonb
    else cardinality(ids) + cardinality(flag_ids) = 0 end;

  if not p_apply then
    return jsonb_build_object(
      'kind', p_kind,
      'week', case when w.id is null then null else jsonb_build_object(
        'id', w.id, 'starts_on', w.starts_on, 'starts_at', w.starts_at, 'ends_at', w.ends_at) end,
      'month', coalesce(v_month, w_month, to_char(target.due_at at time zone h.timezone, 'YYYY-MM')),
      'people', people,
      'told', to_jsonb(told),
      'reopened', reopened,
      'past_due', past_due,
      'flags', n_flags,
      'disputes', n_disputes,
      'correction', correction,
      'nothing', nothing
    );
  end if;

  if nothing then
    raise exception 'nothing_to_reset';
  end if;

  -- --- What undoing it needs: every row it changes, as it was.
  snapshot := jsonb_build_object(
    'assignments', coalesce((select jsonb_agg(to_jsonb(x)) from public.assignments x
                             where x.id = any (ids) or x.id = any (flag_ids)
                                or (p_kind = 'redeal' and x.week_id = w.id)), '[]'::jsonb),
    'ledger', coalesce((select jsonb_agg(to_jsonb(l)) from public.ledger_entries l
                        where l.kind = 'forfeit' and (l.assignment_id = any (ids) or l.assignment_id = any (flag_ids)
                          or (p_kind = 'letoff' and l.house_id = p_house and l.month = v_month))), '[]'::jsonb),
    'disputes', coalesce((select jsonb_agg(to_jsonb(d)) from public.disputes d
                          where d.assignment_id = any (ids) or d.assignment_id = any (flag_ids)), '[]'::jsonb),
    'votes', coalesce((select jsonb_agg(to_jsonb(v)) from public.dispute_votes v join public.disputes d on d.id = v.dispute_id
                       where d.assignment_id = any (ids) or d.assignment_id = any (flag_ids)), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(e)) from public.events e
                        where (e.assignment_id = any (ids) or e.assignment_id = any (flag_ids))
                          and e.kind in ('done', 'late', 'covered', 'missed', 'flagged', 'disputed', 'immunity_used')), '[]'::jsonb),
    'shares', case when w.id is null then '[]'::jsonb else coalesce(
      (select jsonb_agg(to_jsonb(ws)) from public.week_shares ws where ws.week_id = w.id), '[]'::jsonb) end,
    'sharers', case when w.id is null then '[]'::jsonb else coalesce(
      (select jsonb_agg(to_jsonb(x)) from public.john_sharers x join public.assignments t on t.id = x.assignment_id
       where t.week_id = w.id), '[]'::jsonb) end,
    'on_call', case when p_kind = 'redeal' then coalesce(
      (select jsonb_agg(to_jsonb(oc)) from public.on_call_picks oc where oc.week_id = w.id), '[]'::jsonb) else '[]'::jsonb end,
    'skipped_at', w.skipped_at
  );

  -- --- The change.
  if p_kind = 'result' then
    a := target;
    month_of := to_char(a.due_at at time zone h.timezone, 'YYYY-MM');
    closed := exists (select 1 from public.month_closes where house_id = p_house and month_closes.month = month_of);
    let_off := closed and exists (select 1 from public.month_let_offs l where l.house_id = p_house and l.month = month_of);
    new_forfeit := case v_outcome
      when 'late' then coalesce((p_forfeits ->> 'late')::integer, 0)
      when 'missed' then coalesce((p_forfeits ->> 'missed')::integer, 0)
      else 0 end;
    update public.assignments
    set outcome = v_outcome,
        settled_at = coalesce(settled_at, now()),
        excused = v_outcome = 'excused',
        covered_by = null,
        done_at = case when v_outcome in ('done', 'late') then coalesce(done_at, least(now(), due_at)) end,
        changed_by = p_actor,
        changed_at = now()
    where id = a.id
    returning * into a;
    if let_off then
      null;
    elsif closed then
      -- Its month's money is split: the difference goes into that month, owed at once.
      added := added || public.correct_forfeit(p_house, target, a, new_forfeit, month_of);
    else
      delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
      if new_forfeit > 0 then
        insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month, assignment_id)
        values (p_house, a.user_id, 'forfeit', -new_forfeit, month_of, a.id)
        returning id into lid;
        added := added || lid;
      end if;
    end if;
    delete from public.events where assignment_id = a.id and kind in ('missed', 'covered')
      and v_outcome <> 'missed';
  elsif p_kind in ('person_week', 'week', 'redeal') then
    for a in select * from public.assignments where id = any (ids) or id = any (flag_ids) loop
      month_of := to_char(a.due_at at time zone h.timezone, 'YYYY-MM');
      closed := exists (select 1 from public.month_closes where house_id = p_house and month_closes.month = month_of);
      if not closed then
        delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
      elsif not exists (select 1 from public.month_let_offs l where l.house_id = p_house and l.month = month_of) then
        added := added || public.correct_forfeit(p_house, a, a, 0, month_of);
      end if;
    end loop;
    delete from public.disputes where assignment_id = any (ids) or assignment_id = any (flag_ids);
    delete from public.events
    where (assignment_id = any (ids)) and kind in ('done', 'late', 'covered', 'missed', 'immunity_used');
    -- A flag goes with its points and its share (and, with it, its Wall post).
    delete from public.assignments where id = any (flag_ids);
    update public.assignments
    set done_at = null, photo_path = null, covered_by = null, outcome = null, settled_at = null,
        excused = false, changed_by = p_actor, changed_at = now()
    where id = any (ids);
  elsif p_kind = 'skip' then
    for a in select * from public.assignments where id = any (ids) loop
      month_of := to_char(a.due_at at time zone h.timezone, 'YYYY-MM');
      closed := exists (select 1 from public.month_closes where house_id = p_house and month_closes.month = month_of);
      if not closed then
        delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
      elsif not exists (select 1 from public.month_let_offs l where l.house_id = p_house and l.month = month_of) then
        added := added || public.correct_forfeit(p_house, a, a, 0, month_of);
      end if;
    end loop;
    delete from public.disputes where assignment_id = any (ids) and resolution is null;
    -- Whatever wasn't done is let off; whatever was keeps its mark.
    update public.assignments
    set excused = true, outcome = 'excused', settled_at = now()
    where id = any (ids) and outcome is null and done_at is null;
    update public.assignments
    set outcome = case when done_at <= due_at then 'done' else 'late' end, settled_at = now()
    where id = any (ids) and outcome is null;
    update public.weeks set skipped_at = now(), skipped_by = p_actor where id = w.id;
  elsif p_kind = 'letoff' then
    if correction then
      declare
        r record;
      begin
        -- The month's forfeits, cap refunds, shares and changes since, each
        -- person's net, handed back in that month, so it's owed at once.
        for r in
          select l.user_id, sum(l.amount_minor)::integer as net from public.ledger_entries l
          where l.house_id = p_house and l.month = v_month
            and (l.kind in ('forfeit', 'cap_refund', 'share')
                 or (l.kind = 'correction' and exists (
                   select 1 from public.assignments x
                   where x.id = l.assignment_id and to_char(x.due_at at time zone h.timezone, 'YYYY-MM') = v_month)))
          group by l.user_id having sum(l.amount_minor) <> 0
        loop
          insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month)
          values (p_house, r.user_id, 'correction', -r.net, v_month)
          returning id into lid;
          added := added || lid;
        end loop;
      end;
    else
      delete from public.ledger_entries where house_id = p_house and ledger_entries.month = v_month and kind = 'forfeit';
    end if;
    insert into public.month_let_offs (house_id, month, let_off_by) values (p_house, v_month, p_actor);
  end if;

  perform public.recount_streaks(p_house);

  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (p_house, 'reset', p_actor, case when p_kind = 'result' then target.id end,
          jsonb_build_object('what', p_kind, 'name', v_name, 'subject', v_subject, 'outcome', v_outcome,
                             'starts_on', w.starts_on, 'month', v_month))
  returning id into event;

  insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, target_id, data)
  values (p_house, p_actor, v_subject, 'reset', case when p_kind = 'result' then target.id end, w.id,
          jsonb_build_object('what', p_kind, 'name', v_name, 'outcome', v_outcome, 'starts_on', w.starts_on,
                             'month', coalesce(v_month, w_month), 'week_month', w_month, 'event', event,
                             'added', to_jsonb(added), 'told', to_jsonb(told), 'snapshot', snapshot))
  returning id into action;

  return jsonb_build_object('action', action, 'told', to_jsonb(told));
end;
$function$;

-- Undoing it puts each John's sharers back.
CREATE OR REPLACE FUNCTION public.undo_reset(x house_actions)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  snap jsonb := x.data -> 'snapshot';
  ids uuid[];
begin
  select coalesce(array_agg((s ->> 'id')::uuid), '{}') into ids from jsonb_array_elements(snap -> 'assignments') s;

  if x.data ->> 'what' = 'redeal' then
    -- The new deal goes; the old one comes back below.
    delete from public.assignments where week_id = x.target_id and not (id = any (ids));
    delete from public.on_call_picks where week_id = x.target_id;
    insert into public.on_call_picks select * from jsonb_populate_recordset(null::public.on_call_picks, snap -> 'on_call');
  end if;

  -- Money: whatever the reset (or the clock, since) charged on these Johns,
  -- and its corrections, go; the forfeits it took away come back.
  delete from public.ledger_entries where kind = 'forfeit' and assignment_id = any (ids);
  delete from public.ledger_entries where id in (select (jsonb_array_elements_text(x.data -> 'added'))::bigint);
  if x.data ->> 'what' = 'letoff' then
    delete from public.ledger_entries where house_id = x.house_id and month = x.data ->> 'month' and kind = 'forfeit';
    delete from public.month_let_offs where house_id = x.house_id and month = x.data ->> 'month';
  end if;

  update public.assignments t
  set user_id = r.user_id, done_at = r.done_at, photo_path = r.photo_path, covered_by = r.covered_by, claimed = r.claimed,
      outcome = r.outcome, settled_at = r.settled_at, excused = r.excused, due_at = r.due_at,
      changed_by = r.changed_by, changed_at = r.changed_at
  from jsonb_populate_recordset(null::public.assignments, snap -> 'assignments') r
  where t.id = r.id;
  insert into public.assignments
  select r.* from jsonb_populate_recordset(null::public.assignments, snap -> 'assignments') r
  where not exists (select 1 from public.assignments t where t.id = r.id);

  -- Who did it, for a change to who did one John (reset_crew).
  if snap ? 'crew' then
    delete from public.crew_members c using public.assignments t
    where t.id = any (ids) and c.job_id = coalesce(t.job_id, t.id);
    insert into public.crew_members
    select r.* from jsonb_populate_recordset(null::public.crew_members, snap -> 'crew') r;
  end if;

  insert into public.ledger_entries overriding system value
  select r.* from jsonb_populate_recordset(null::public.ledger_entries, snap -> 'ledger') r
  where not exists (select 1 from public.ledger_entries l where l.id = r.id);

  insert into public.disputes
  select r.* from jsonb_populate_recordset(null::public.disputes, snap -> 'disputes') r
  where not exists (select 1 from public.disputes d where d.id = r.id);
  insert into public.dispute_votes
  select r.* from jsonb_populate_recordset(null::public.dispute_votes, snap -> 'votes') r
  on conflict do nothing;
  insert into public.events
  select r.* from jsonb_populate_recordset(null::public.events, snap -> 'events') r
  where not exists (select 1 from public.events e where e.id = r.id);

  if x.target_id is not null and x.data ->> 'what' <> 'result' then
    delete from public.week_shares where week_id = x.target_id;
    insert into public.week_shares select * from jsonb_populate_recordset(null::public.week_shares, snap -> 'shares');
    -- Each John it put back, with who shared it. A reset from before part 3
    -- kept none: its flags' parts are in the week's shares put back above.
    if snap ? 'sharers' then
      delete from public.john_sharers where assignment_id = any (ids);
      insert into public.john_sharers
      select r.* from jsonb_populate_recordset(null::public.john_sharers, snap -> 'sharers') r
      where r.assignment_id = any (ids)
      on conflict do nothing;
    end if;
    update public.weeks set skipped_at = (snap ->> 'skipped_at')::timestamptz,
      skipped_by = case when snap ->> 'skipped_at' is null then null else skipped_by end
    where id = x.target_id;
  end if;

  delete from public.events where id = (x.data ->> 'event')::uuid;
  perform public.recount_streaks(x.house_id);
end;
$function$;

-- --- Readers: a week's share is the sum -------------------------------------------------

-- The points lines read a week's share as the sum (house_week_shares):
--   dealt          a week's share of the Johns dealt, flagged or done early (minus)
--   share_let_off  the part of that share let off with Johns an admin let off or skipped
--   a John         its points to whoever did it, as before
CREATE OR REPLACE FUNCTION public.house_ledger_points(p_house uuid)
 RETURNS TABLE(line_id text, week_id uuid, week_on date, assignment_id uuid, user_id uuid, points numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with wk as (
    select w.id, w.starts_on from public.weeks w where w.house_id = p_house and w.skipped_at is null
  ),
  shares as (
    select s.week_id, s.user_id, s.share from public.house_week_shares(p_house) s join wk on wk.id = s.week_id
  ),
  totals as (
    select s.week_id, sum(s.share) as total from shares s group by s.week_id
  ),
  excused as (
    select a.week_id, sum(a.points)::numeric as points
    from public.assignments a join wk on wk.id = a.week_id
    where a.covered_by is null and (a.excused or a.outcome is not distinct from 'excused')
    group by a.week_id
  ),
  places as (
    select a.id, a.user_id, a.covered_by, a.outcome, a.excused, a.absent_at, a.job_id, a.points, a.week_id, wk.starts_on as week_on
    from public.assignments a join wk on wk.id = a.week_id
    where a.house_id = p_house
  ),
  moved as (
    -- The holder, at 0 unless the work below is theirs.
    select p.id, p.user_id, 0::numeric as points from places p
    union all
    -- The work, to whoever did it: not for a miss or a let-off, nor when they're on its crew.
    select p.id, coalesce(p.covered_by, p.user_id), p.points::numeric
    from places p
    where (p.covered_by is not null or p.outcome is distinct from 'missed')
      and (p.covered_by is not null or not (p.excused or p.outcome is not distinct from 'excused'))
      and p.absent_at is null
      and not exists (
        select 1 from public.crew_members c where c.job_id = coalesce(p.job_id, p.id) and c.user_id = coalesce(p.covered_by, p.user_id)
      )
    union all
    -- A John done together or with help: each of its crew their part.
    select c.assignment_id, c.user_id, c.points
    from public.crew_members c join places p on p.id = c.assignment_id
  )
  select 'dealt:' || s.week_id, s.week_id, wk.starts_on, null::uuid, s.user_id, -s.share
  from shares s join wk on wk.id = s.week_id
  union all
  select 'share_let_off:' || s.week_id, s.week_id, wk.starts_on, null, s.user_id, s.share * least(1, e.points / t.total)
  from shares s
  join wk on wk.id = s.week_id
  join totals t on t.week_id = s.week_id and t.total > 0
  join excused e on e.week_id = s.week_id and e.points > 0
  union all
  select 'john:' || m.id, p.week_id, p.week_on, m.id, m.user_id, sum(m.points)
  from moved m join places p on p.id = m.id
  group by m.id, m.user_id, p.week_id, p.week_on;
$function$;

-- Each group's pool reads the sums too. It now reads what only the server
-- may (john_sharers), so it checks, as house_balances does: the server, or
-- someone who may read the house's weeks.
CREATE OR REPLACE FUNCTION public.house_group_balances(p_house uuid, p_before date)
 RETURNS TABLE(user_id uuid, group_id uuid, owed numeric, credited numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if (select auth.uid()) is not null and (p_house is null or not public.can(p_house, 'weeks:read')) then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  return query
  with past as (
    select w.id from public.weeks w
    where w.house_id = p_house and w.starts_on < p_before and w.skipped_at is null
  ),
  totals as (
    select s.week_id, sum(s.share) as total
    from public.house_week_shares(p_house) s
    where s.week_id in (select id from past)
    group by s.week_id
  ),
  group_shares as (
    select g.week_id, g.group_id, g.user_id, g.share
    from public.house_week_group_shares(p_house) g
    where g.week_id in (select id from past)
  ),
  excused as (
    select a.week_id, sum(a.points)::numeric as points
    from public.assignments a
    where a.week_id in (select id from past)
      and a.covered_by is null
      and (a.excused or a.outcome is not distinct from 'excused')
    group by a.week_id
  ),
  owed as (
    select g.user_id, g.group_id,
           sum(g.share * case when t.total > 0 then greatest(0, 1 - coalesce(e.points, 0) / t.total) else 1 end) as owed
    from group_shares g
    join totals t on t.week_id = g.week_id
    left join excused e on e.week_id = g.week_id
    group by g.user_id, g.group_id
  ),
  kept as (
    select distinct g.week_id, g.group_id from group_shares g
  ),
  grouped as (
    select a.*, j.group_id
    from public.assignments a
    join public.johns j on j.id = a.john_id
    join kept k on k.week_id = a.week_id and k.group_id = j.group_id
    where a.flagged_at is null
  ),
  work as (
    select coalesce(a.covered_by, a.user_id) as user_id, a.group_id, a.points::numeric as points
    from grouped a
    where (a.covered_by is not null or a.outcome is distinct from 'missed')
      and (a.covered_by is not null or not (a.excused or a.outcome is not distinct from 'excused'))
      and a.absent_at is null
      and not exists (
        select 1 from public.crew_members c where c.job_id = coalesce(a.job_id, a.id) and c.user_id = coalesce(a.covered_by, a.user_id)
      )
    union all
    select c.user_id, a.group_id, c.points
    from public.crew_members c
    join grouped a on a.id = c.assignment_id
  ),
  credited as (
    select w.user_id, w.group_id, sum(w.points) as credited from work w group by w.user_id, w.group_id
  )
  select coalesce(o.user_id, c.user_id), coalesce(o.group_id, c.group_id), coalesce(o.owed, 0), coalesce(c.credited, 0)
  from owed o
  full join credited c on c.user_id = o.user_id and c.group_id = o.group_id;
end;
$function$;

-- The Table's recent shares are the sums; it checks who reads first (check_can), so it can read them.
CREATE OR REPLACE FUNCTION public.house_month(p_house uuid, p_month text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.check_can(p_house, 'weeks:read');
  with h as (
    select h.timezone, h.week_starts,
           (to_date(p_month, 'YYYY-MM')::timestamp at time zone h.timezone) as month_starts,
           ((to_date(p_month, 'YYYY-MM') + interval '1 month')::timestamp at time zone h.timezone) as month_ends,
           public.week_starts_on(now(), h.timezone, h.week_starts) as this_week
    from public.houses h where h.id = p_house
  ),
  recent as (
    select wk.id from public.weeks wk, h
    where wk.house_id = p_house and wk.starts_on < h.this_week
    order by wk.starts_on desc
    limit 12 -- core USUAL_WEEKS
  )
  select jsonb_build_object(
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'user_id', a.user_id, 'points', a.points, 'outcome', a.outcome, 'done_at', a.done_at,
        'due_at', a.due_at, 'excused', a.excused, 'covered_by', a.covered_by, 'flagged_at', a.flagged_at,
        'closes_at', a.closes_at, 'job_id', a.job_id, 'absent_at', a.absent_at, 'week_ends_at', wk.ends_at,
        'crew', coalesce((
          select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'is_helper', c.is_helper, 'points', c.points))
          from public.crew_members c where c.assignment_id = a.id
        ), '[]'::jsonb)
      ) order by a.due_at, a.id)
      from public.assignments a join public.weeks wk on wk.id = a.week_id
      where a.house_id = p_house and a.due_at >= h.month_starts and a.due_at < h.month_ends
    ), '[]'::jsonb),
    'recent_shares', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'share', s.share) order by s.week_id, s.user_id)
      from public.house_week_shares(p_house) s where s.week_id in (select id from recent)
    ), '[]'::jsonb),
    'totals', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'owed', b.owed, 'credited', b.credited,
                                          'start_balance', b.start_balance, 'standing', b.standing) order by b.user_id)
      from public.house_balances(p_house, h.this_week) b
    ), '[]'::jsonb)
  )
  from h;
$function$;

-- The Track record's shares are the sums.
CREATE OR REPLACE FUNCTION public.house_record(p_house uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.check_can(p_house, 'weeks:read');
  select jsonb_build_object(
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('id', wk.id, 'starts_on', wk.starts_on, 'starts_at', wk.starts_at, 'ends_at', wk.ends_at, 'skipped_at', wk.skipped_at)
                       order by wk.starts_on desc)
      from public.weeks wk where wk.house_id = p_house
    ), '[]'::jsonb),
    'away', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'starts_on', a.starts_on, 'ends_on', a.ends_on, 'note', a.note)
                       order by a.starts_on, a.id)
      from public.away_periods a where a.house_id = p_house
    ), '[]'::jsonb),
    'shares', coalesce((
      select jsonb_agg(jsonb_build_object('week_id', s.week_id, 'user_id', s.user_id, 'share', s.share) order by s.week_id, s.user_id)
      from public.house_week_shares(p_house) s
    ), '[]'::jsonb),
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'week_id', a.week_id, 'user_id', a.user_id, 'name', a.name, 'points', a.points, 'due_at', a.due_at,
        'done_at', a.done_at, 'outcome', a.outcome, 'excused', a.excused, 'covered_by', a.covered_by,
        'changed_by', a.changed_by, 'job_id', a.job_id, 'absent_at', a.absent_at,
        'claimed', a.claimed, 'done_early', a.done_early, 'photo_path', a.photo_path, 'john_id', a.john_id, 'group_name', a.group_name,
        'flagged_at', a.flagged_at
      ) order by a.id)
      from public.assignments a where a.house_id = p_house
    ), '[]'::jsonb),
    'crew', coalesce((
      select jsonb_agg(jsonb_build_object('job_id', c.job_id, 'assignment_id', c.assignment_id, 'user_id', c.user_id, 'is_helper', c.is_helper, 'points', c.points)
                       order by c.job_id, c.user_id)
      from public.crew_members c where c.house_id = p_house
    ), '[]'::jsonb),
    -- Who was on call for each on-call John each week.
    'on_call', coalesce((
      select jsonb_agg(jsonb_build_object('week_id', oc.week_id, 'john_id', oc.john_id, 'user_id', oc.user_id, 'name', j.name)
                       order by oc.week_id, j.name)
      from public.on_call_picks oc join public.johns j on j.id = oc.john_id
      where oc.house_id = p_house
    ), '[]'::jsonb),
    -- The ledger's points lines: a week's share (no John) or a John's work.
    'points', coalesce((
      select jsonb_agg(jsonb_build_object('week_id', x.week_id, 'assignment_id', x.assignment_id, 'user_id', x.user_id, 'points', round(x.points, 2))
                       order by x.week_id, x.assignment_id nulls first, x.user_id)
      from (
        select p.week_id, p.assignment_id, p.user_id, sum(p.points) as points
        from public.house_ledger_points(p_house) p
        group by p.week_id, p.assignment_id, p.user_id
        having sum(p.points) <> 0
      ) x
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$function$;

-- What you may still claim: the week's even share is the sums' average.
CREATE OR REPLACE FUNCTION public.claim_room_in(p_week uuid, p_user uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with wk as (
    select w.id, w.house_id, w.starts_on, w.starts_at, w.ends_at from public.weeks w where w.id = p_week
  ),
  even as (
    select sum(s.share) / nullif(count(*), 0) as share
    from wk, public.house_week_shares(wk.house_id, wk.id) s
    where s.share > 0
  ),
  standing as (
    select b.standing from wk, public.house_balances(wk.house_id, wk.starts_on) b where b.user_id = p_user
  ),
  claimed as (
    select coalesce(sum(coalesce(
      (select c.points from public.crew_members c where c.assignment_id = a.id and c.user_id = p_user),
      a.points::numeric
    )), 0) as points
    from public.assignments a join wk on wk.house_id = a.house_id
    where ((a.claimed and a.covered_by = p_user) or (a.done_early and a.user_id = p_user))
      and (a.week_id = wk.id or (a.done_at >= wk.starts_at and a.done_at < wk.ends_at))
  )
  select 2 * coalesce(e.share, 0) - coalesce((select st.standing from standing st), 0) - c.points
  from even e cross join claimed c;
$function$;
