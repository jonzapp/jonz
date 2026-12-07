-- Claims (docs/specs/claims.md): anyone who shares a John can say they did
-- it, alone or with help, until its cover opens. Glyn picked the package on
-- 7 December 2026.
--
-- A claim is done in its holder's place, as a cover is, so it reuses
-- covered_by for whoever did it, and every function that credits, checks or
-- undoes a cover treats it the same way. What differs is blame: `claimed`
-- says it came before the cover opened, so it settles as `claimed`, with no
-- forfeit and the holder's streak kept. Helpers on a claim are its crew,
-- split evenly, as a roll call splits them.

alter table public.assignments add column claimed boolean not null default false;
alter table public.assignments add constraint assignments_claimed_check check (not claimed or covered_by is not null);
comment on column public.assignments.covered_by is
  'Who did it in its holder''s place: a cover, or a claim (claimed) made before its cover opened.';
comment on column public.assignments.claimed is
  'Done by covered_by before its cover opened (docs/specs/claims.md): its holder isn''t blamed.';

alter table public.assignments drop constraint assignments_outcome_check;
alter table public.assignments add constraint assignments_outcome_check
  check (outcome in ('done', 'late', 'missed', 'excused', 'covered', 'claimed'));

-- A claim taken back, struck or reset is no longer a claim.
create function public.claim_follows_cover()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.claimed := false;
  return new;
end;
$$;

comment on function public.claim_follows_cover() is 'Clears claimed when whoever did a John in its holder''s place is cleared.';
revoke all on function public.claim_follows_cover() from public, anon, authenticated;

create trigger assignments_claim_follows_cover
before update of covered_by on public.assignments
for each row when (new.covered_by is null and new.claimed)
execute function public.claim_follows_cover();

-- What someone may still claim in a week: twice an even share of it, less
-- how far ahead of the people at home they started it, less what they've
-- claimed in it (claimRoom in packages/core/src/steady-claims.ts).
create function public.claim_room_in(p_week uuid, p_user uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  with wk as (
    select w.id, w.house_id, w.starts_on from public.weeks w where w.id = p_week
  ),
  even as (
    select sum(s.share) / nullif(count(*), 0) as share
    from public.week_shares s join wk on wk.id = s.week_id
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
    from public.assignments a join wk on wk.id = a.week_id
    where a.claimed and a.covered_by = p_user
  )
  select 2 * coalesce(e.share, 0) - coalesce((select st.standing from standing st), 0) - c.points
  from even e cross join claimed c;
$$;

comment on function public.claim_room_in(uuid, uuid) is 'Points someone may still claim in a week (the cap of two even shares ahead).';
revoke all on function public.claim_room_in(uuid, uuid) from public, anon, authenticated;

create function public.claim_room(p_house uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  wk uuid;
begin
  perform public.check_can(p_house, 'weeks:read');
  select w.id into wk from public.weeks w
  where w.house_id = p_house and w.starts_at <= now() and now() < w.ends_at and w.skipped_at is null
  order by w.starts_on desc limit 1;
  if wk is null then
    return null;
  end if;
  return public.claim_room_in(wk, (select auth.uid()));
end;
$$;

comment on function public.claim_room(uuid) is 'Points you may still claim this week, before you''re two even shares ahead.';
revoke all on function public.claim_room(uuid) from public, anon, authenticated;
grant execute on function public.claim_room(uuid) to authenticated;

create function public.claim_john(p_assignment uuid, p_crew uuid[] default null, p_photo_path text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
  a public.assignments;
  j public.johns;
  ends timestamptz;
  grace smallint;
  photo text := nullif(btrim(coalesce(p_photo_path, '')), '');
  people uuid[];
  helped boolean;
  tick timestamptz := now();
begin
  select * into a from public.assignments where id = p_assignment for update;
  if a.id is null or not public.can(a.house_id, 'ticks:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  if a.user_id = me then
    raise exception 'tick_it_yourself';
  end if;
  select * into j from public.johns where id = a.john_id;
  select coalesce(array_agg(distinct x), '{}') into people from unnest(coalesce(p_crew, array[me])) as x where x is not null;
  -- Everyone on it shares the John: the house's, or its group's.
  if exists (
    select 1 from unnest(people || me) as x
    where not exists (select 1 from public.members m where m.house_id = a.house_id and m.user_id = x)
       or (j.group_id is not null
           and not exists (select 1 from public.group_members g where g.group_id = j.group_id and g.user_id = x))
  ) then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  if a.job_id is not null or a.flagged_by is not null or j.kind = 'on_call' then
    raise exception 'cannot_claim';
  end if;
  -- Its holder among who did it: their own John, done with help, as if
  -- they'd ticked it with Done with help. Not a claim, so no window or cap.
  helped := a.user_id = any (people);
  if not (me = any (people)) then
    raise exception 'not_in_crew';
  end if;
  if a.outcome is not null then
    raise exception 'already_settled';
  end if;
  if a.done_at is not null or a.excused or a.absent_at is not null then
    raise exception 'already_done';
  end if;
  select w.ends_at into ends from public.weeks w where w.id = a.week_id;
  select cover_grace_hours into grace from public.houses where id = a.house_id;
  if not helped and tick >= public.cover_opens_at(a, ends, grace) then
    raise exception 'cover_open';
  end if;
  if tick >= public.closes_at(a, ends) then
    raise exception 'week_closed';
  end if;
  if a.needs_photo and photo is null and public.house_has_pass(a.house_id) then
    raise exception 'photo_required';
  end if;
  if photo is not null and photo not like a.house_id::text || '/' || a.id::text || '/%' then
    raise exception 'photo_path' using errcode = '22023';
  end if;
  if not helped and public.claim_room_in(a.week_id, me) <= 0 then
    raise exception 'claim_cap';
  end if;

  if helped then
    update public.assignments set done_at = tick, photo_path = photo where id = a.id;
    insert into public.crew_members (job_id, user_id, assignment_id, house_id, helper, points, created_at)
    select a.id, x, a.id, a.house_id, x <> a.user_id, a.points::numeric / cardinality(people), tick
    from unnest(people) as x;
    insert into public.events (house_id, kind, user_id, assignment_id, data)
    values (a.house_id, case when tick > a.due_at then 'late' else 'done' end, a.user_id, a.id,
            jsonb_build_object('name', a.name, 'points', a.points, 'photo', photo is not null,
                               'with', to_jsonb(array_remove(people, a.user_id)), 'absent', '[]'::jsonb, 'total', a.points));
    return cardinality(people);
  end if;

  update public.assignments
  set done_at = tick, photo_path = photo, covered_by = me, claimed = true
  where id = a.id;
  if cardinality(people) > 1 then
    insert into public.crew_members (job_id, user_id, assignment_id, house_id, helper, points, created_at)
    select a.id, x, a.id, a.house_id, true, a.points::numeric / cardinality(people), tick
    from unnest(people) as x;
  end if;
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (a.house_id, 'covered', me, a.id,
          jsonb_build_object('name', a.name, 'points', a.points, 'photo', photo is not null, 'for', a.user_id, 'claimed', true)
          || case when cardinality(people) > 1 then jsonb_build_object('with', to_jsonb(array_remove(people, me))) else '{}' end);
  return cardinality(people);
end;
$$;

comment on function public.claim_john(uuid, uuid[], text) is
  'Say you did a housemate''s John, alone or with help, before its cover opens, or helped them do it (docs/specs/claims.md).';
revoke all on function public.claim_john(uuid, uuid[], text) from public, anon, authenticated;
grant execute on function public.claim_john(uuid, uuid[], text) to authenticated;

-- A claim with help counts through its crew, as a roll call does: the
-- claimer is on it, so the John's own points aren't counted a second time.
create or replace function public.house_balances(p_house uuid, p_before date)
 RETURNS TABLE(user_id uuid, owed numeric, credited numeric, start_balance numeric, standing numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with past as (
    select w.id from public.weeks w
    where w.house_id = p_house and w.starts_on < p_before and w.skipped_at is null
  ),
  totals as (
    select s.week_id, sum(s.share) as total
    from public.week_shares s
    where s.week_id in (select id from past)
    group by s.week_id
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
    select s.user_id,
           sum(s.share * case when t.total > 0 then greatest(0, 1 - coalesce(e.points, 0) / t.total) else 1 end) as owed
    from public.week_shares s
    join totals t on t.week_id = s.week_id
    left join excused e on e.week_id = s.week_id
    where s.week_id in (select id from past)
    group by s.user_id
  ),
  work as (
    select coalesce(a.covered_by, a.user_id) as user_id, a.points::numeric as points
    from public.assignments a
    where a.week_id in (select id from past)
      and (a.covered_by is not null or a.outcome is distinct from 'missed')
      and (a.covered_by is not null or not (a.excused or a.outcome is not distinct from 'excused'))
      and a.absent_at is null
      and not exists (
        select 1 from public.crew_members c where c.job_id = coalesce(a.job_id, a.id) and c.user_id = coalesce(a.covered_by, a.user_id)
      )
    union all
    select c.user_id, c.points
    from public.crew_members c
    join public.assignments a on a.id = c.assignment_id
    where a.week_id in (select id from past)
  ),
  credited as (
    select w.user_id, sum(w.points) as credited from work w group by w.user_id
  ),
  sums as (
    select coalesce(o.user_id, c.user_id) as user_id, coalesce(o.owed, 0) as owed, coalesce(c.credited, 0) as credited
    from owed o
    full join credited c on c.user_id = o.user_id
  ),
  people as (
    -- Everyone who lives here, and anyone who has left with a share or work behind them.
    select coalesce(s.user_id, m.user_id) as user_id, coalesce(s.owed, 0) as owed, coalesce(s.credited, 0) as credited,
           m.start_balance, m.user_id is not null as lives_here,
           -- Home at least a day of the week that starts on p_before, as the deal reads it.
           m.user_id is not null and exists (
             select 1 from generate_series(0, 6) n
             where (m.moving_out_on is null or p_before + n < m.moving_out_on)
               and not exists (
                 select 1 from public.away_periods w
                 where w.house_id = p_house and w.user_id = m.user_id and p_before + n between w.starts_on and w.ends_on
               )
           ) as home
    from sums s
    -- Only for someone who can read the house's weeks (RLS), as the sums are.
    full join (
      select * from public.members
      where house_id = p_house and exists (select 1 from public.weeks w where w.house_id = p_house)
    ) m on m.user_id = s.user_id
  ),
  level as (
    -- The average the deal goes by: the people home that week, or everyone when nobody is.
    select coalesce(
      (select avg(p.start_balance + p.credited - p.owed) from people p where p.home and p.start_balance is not null),
      (select avg(p.start_balance + p.credited - p.owed) from people p where p.lives_here and p.start_balance is not null),
      0) as average
  )
  select p.user_id, p.owed, p.credited, p.start_balance,
         case
           when not p.lives_here then null
           when p.start_balance is null then 0
           else p.start_balance + p.credited - p.owed - l.average
         end
  from people p
  cross join level l;
$function$;

create or replace function public.house_group_balances(p_house uuid, p_before date)
 RETURNS TABLE(user_id uuid, group_id uuid, owed numeric, credited numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with past as (
    select w.id from public.weeks w
    where w.house_id = p_house and w.starts_on < p_before and w.skipped_at is null
  ),
  totals as (
    select s.week_id, sum(s.share) as total
    from public.week_shares s
    where s.week_id in (select id from past)
    group by s.week_id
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
    from public.week_group_shares g
    join totals t on t.week_id = g.week_id
    left join excused e on e.week_id = g.week_id
    where g.week_id in (select id from past)
    group by g.user_id, g.group_id
  ),
  kept as (
    select distinct g.week_id, g.group_id from public.week_group_shares g where g.week_id in (select id from past)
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
$function$;

-- A claim taken back or struck: its helpers come off with it.
create or replace function public.job_follows()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tick timestamptz := old.done_at;
  n integer;
begin
  if old.covered_by is not null then
    -- A claim with help taken back: its crew goes.
    delete from public.crew_members where assignment_id = old.id and created_at = tick;
    -- A cover of a job taken back: the rest of what it covered opens again.
    if old.job_id is null then
      return null;
    end if;
    delete from public.ledger_entries l
    using public.assignments p
    where l.assignment_id = p.id and l.kind = 'forfeit'
      and p.job_id = old.job_id and p.id <> old.id
      and p.covered_by = old.covered_by and p.done_at = tick
      and public.month_open(p.house_id, p.due_at);
    update public.assignments p
    set done_at = null, photo_path = null, covered_by = null, outcome = null, settled_at = null
    where p.job_id = old.job_id and p.id <> old.id
      and p.covered_by = old.covered_by and p.done_at = tick;
    return null;
  end if;

  if exists (select 1 from public.crew_members where assignment_id = old.id and created_at = tick) then
    -- The place it was ticked from: the whole roll call goes.
    delete from public.crew_members where assignment_id = old.id and created_at = tick;
    if old.job_id is not null then
      delete from public.ledger_entries l
      using public.assignments p
      where l.assignment_id = p.id and l.kind = 'forfeit'
        and p.job_id = old.job_id and p.id <> old.id and p.covered_by is null
        and (p.done_at = tick or p.absent_at = tick)
        and public.month_open(p.house_id, p.due_at);
      update public.assignments p
      set done_at = null, photo_path = null, absent_at = null, outcome = null, settled_at = null
      where p.job_id = old.job_id and p.id <> old.id and p.covered_by is null
        and (p.done_at = tick or p.absent_at = tick);
    end if;
    return null;
  end if;

  -- Someone on a roll call whose own place opened again: off the crew, and
  -- their place's points out of the share.
  select count(*) into n from public.crew_members where job_id = coalesce(old.job_id, old.id) and created_at = tick;
  if n > 0 and exists (
    select 1 from public.crew_members where job_id = coalesce(old.job_id, old.id) and created_at = tick and user_id = old.user_id
  ) then
    delete from public.crew_members where job_id = coalesce(old.job_id, old.id) and created_at = tick and user_id = old.user_id;
    if n > 1 then
      update public.crew_members
      set points = greatest(points * n - old.points, 0) / (n - 1)
      where job_id = coalesce(old.job_id, old.id) and created_at = tick;
    end if;
  end if;
  return null;
end;
$function$;

-- Its holder isn't blamed for a claimed John: it keeps a clean week, as excused does.
create or replace function public.recount_streaks(p_house uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with weeks as (
    select w.starts_on, a.user_id, coalesce(bool_and(a.outcome in ('done', 'excused', 'claimed')), false) as clean
    from public.weeks w
    join public.assignments a on a.week_id = w.id
    where w.house_id = p_house and w.closed_at is not null and w.skipped_at is null
    group by w.starts_on, a.user_id
  ),
  last_broken as (
    select user_id, max(starts_on) filter (where not clean) as broke from weeks group by user_id
  ),
  counted as (
    select w.user_id, count(*) filter (where b.broke is null or w.starts_on > b.broke) as streak
    from weeks w join last_broken b on b.user_id = w.user_id
    group by w.user_id
  )
  update public.members m
  set streak = least(coalesce(c.streak, 0), 32767)
  from public.members m2
  left join counted c on c.user_id = m2.user_id
  where m.house_id = p_house and m2.house_id = p_house and m2.user_id = m.user_id
    and m.streak is distinct from least(coalesce(c.streak, 0), 32767);
$function$;

-- A reset taken back brings a claim back as a claim.
create or replace function public.undo_reset(x house_actions)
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
    delete from public.assignments where week_id = x.ref and not (id = any (ids));
    delete from public.on_call_picks where week_id = x.ref;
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

  if x.ref is not null and x.data ->> 'what' <> 'result' then
    delete from public.week_shares where week_id = x.ref;
    insert into public.week_shares select * from jsonb_populate_recordset(null::public.week_shares, snap -> 'shares');
    update public.weeks set skipped_at = (snap ->> 'skipped_at')::timestamptz,
      skipped_by = case when snap ->> 'skipped_at' is null then null else skipped_by end
    where id = x.ref;
  end if;

  delete from public.events where id = (x.data ->> 'event')::uuid;
  perform public.recount_streaks(x.house_id);
end;
$function$;

-- The Track record opens each John's sheet: what it needs, and whether it was claimed.
create or replace function public.house_record(p_house uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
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
      from public.week_shares s where s.house_id = p_house
    ), '[]'::jsonb),
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'week_id', a.week_id, 'user_id', a.user_id, 'name', a.name, 'points', a.points, 'due_at', a.due_at,
        'done_at', a.done_at, 'outcome', a.outcome, 'excused', a.excused, 'covered_by', a.covered_by,
        'changed_by', a.changed_by, 'job_id', a.job_id, 'absent_at', a.absent_at,
        'claimed', a.claimed, 'photo_path', a.photo_path, 'john_id', a.john_id, 'group_name', a.group_name
      ) order by a.id)
      from public.assignments a where a.house_id = p_house
    ), '[]'::jsonb),
    'crew', coalesce((
      select jsonb_agg(jsonb_build_object('job_id', c.job_id, 'assignment_id', c.assignment_id, 'user_id', c.user_id, 'helper', c.helper, 'points', c.points)
                       order by c.job_id, c.user_id)
      from public.crew_members c where c.house_id = p_house
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$function$;
