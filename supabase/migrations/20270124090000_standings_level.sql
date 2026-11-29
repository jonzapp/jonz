-- Standings people can read (the game logic review of 29 November 2026,
-- finding 8).
--
-- A missed John is in everyone's share and nobody's work done, so over a
-- year a house where everyone does nearly everything all showed far behind
-- their share. Someone who then moved in started at 0, looked far ahead of
-- them, and was dealt little for weeks.
--
-- Now a standing is set against the house average, which is what the deal
-- goes by already, and someone new starts at that average: level.
--
-- members.start_balance is where someone started. Empty until their first
-- deal after joining, when the clock sets it (level_newcomers) so that they
-- stand level with the people at home. Everyone here already started at 0,
-- as they did.

-- --- Where someone started -----------------------------------------------------------------

-- 0 for everyone already here (no row is rewritten), nothing for whoever joins from now on.
alter table public.members add column start_balance numeric default 0;
alter table public.members alter column start_balance drop default;

comment on column public.members.start_balance is
  'Points their balance started from: the house average at their first deal after joining, so they joined level. Null until that deal.';

-- --- The balance, and the standing against the house ---------------------------------------

-- Two more columns, so it is made again rather than replaced.
drop function public.house_balances(uuid, date);

create function public.house_balances(p_house uuid, p_before date)
returns table (user_id uuid, owed numeric, credited numeric, start_balance numeric, standing numeric)
language sql stable
set search_path = ''
as $$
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
        select 1 from public.crew_members c where c.job_id = coalesce(a.job_id, a.id) and c.user_id = a.user_id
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
$$;

comment on function public.house_balances(uuid, date) is
  'Each person''s share of, and work in, every week before one, where they started, and their standing: start plus work less share, against the average of the people home that week. Standing is 0 for someone new until their first deal, and null for someone who has left. Reads through RLS.';

revoke all on function public.house_balances(uuid, date) from public, anon;
grant all on function public.house_balances(uuid, date) to authenticated;
grant all on function public.house_balances(uuid, date) to service_role;

-- The Table's read carries both.
create or replace function public.house_month(p_house uuid, p_month text)
returns jsonb
language sql stable
set search_path = ''
as $$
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
          select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'helper', c.helper, 'points', c.points))
          from public.crew_members c where c.assignment_id = a.id
        ), '[]'::jsonb)
      ) order by a.due_at, a.id)
      from public.assignments a join public.weeks wk on wk.id = a.week_id
      where a.house_id = p_house and a.due_at >= h.month_starts and a.due_at < h.month_ends
    ), '[]'::jsonb),
    'recent_shares', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'share', s.share) order by s.week_id, s.user_id)
      from public.week_shares s where s.week_id in (select id from recent)
    ), '[]'::jsonb),
    'totals', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'owed', b.owed, 'credited', b.credited,
                                          'start_balance', b.start_balance, 'standing', b.standing) order by b.user_id)
      from public.house_balances(p_house, h.this_week) b
    ), '[]'::jsonb)
  )
  from h;
$$;

-- --- Someone new joins level ---------------------------------------------------------------

-- The clock's, before a week is dealt: each of the people it is about to
-- deal to who joined since the last deal starts where the people at home
-- stand on average, less anything they did or owed here before (someone who
-- left and came back), so they are level. With nobody settled yet (a
-- house's first deal) they start at 0.
create function public.level_newcomers(p_house uuid, p_before date, p_users uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  average numeric;
  n integer;
begin
  if not exists (
    select 1 from public.members where house_id = p_house and user_id = any (p_users) and start_balance is null
  ) then
    return 0;
  end if;
  -- Anyone settled gives the average back: what they come to, less their standing against it.
  select b.start_balance + b.credited - b.owed - b.standing into average
  from public.house_balances(p_house, p_before) b
  where b.start_balance is not null and b.standing is not null
  limit 1;
  update public.members m
  set start_balance = round(coalesce(average, 0) - coalesce((
    select b.credited - b.owed from public.house_balances(p_house, p_before) b where b.user_id = m.user_id
  ), 0), 2)
  where m.house_id = p_house and m.user_id = any (p_users) and m.start_balance is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

comment on function public.level_newcomers(uuid, date, uuid[]) is
  'The clock''s, before a deal: gives each of these people who joined since the last deal the balance that puts them level with the people at home. Says how many.';

revoke all on function public.level_newcomers(uuid, date, uuid[]) from public, anon, authenticated;
grant all on function public.level_newcomers(uuid, date, uuid[]) to service_role;

-- --- Starting over, and putting someone back -----------------------------------------------

-- Resetting a house's history leaves everyone level.
create or replace function public.wipe_house_data(p_house uuid, p_by uuid, p_everything boolean)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  h public.houses;
  family boolean;
  weeks integer;
  people integer;
begin
  select * into h from public.houses where id = p_house for update;
  if h.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  family := h.kind = 'family';

  select count(*) into weeks from public.weeks where house_id = p_house;

  -- A week takes its Johns with it, and they take their checks, votes,
  -- crews, swap asks, pocket money earned and the Wall's posts about them.
  delete from public.weeks where house_id = p_house;
  delete from public.ledger_entries where house_id = p_house;
  delete from public.month_closes where house_id = p_house;
  delete from public.month_let_offs where house_id = p_house;
  delete from public.pocket_pays where house_id = p_house;

  if p_everything then
    delete from public.johns where house_id = p_house;
    delete from public.john_kinds where house_id = p_house;
    delete from public.groups where house_id = p_house;
    delete from public.away_periods where house_id = p_house;
    -- What create_house gives a new house of this kind.
    update public.houses set
      stake_minor = case when family then 0 else 2000 end,
      late_forfeit_minor = case when family then 0 else 100 end,
      missed_forfeit_minor = case when family then 0 else 300 end,
      dispute_hours = case when family then 0 else 24 end,
      pocket_cap_minor = case when family then 1000 else 0 end,
      away_makeup = default,
      cover_grace_hours = default,
      late_hours = default,
      deal_mode = default,
      deal_budget = default,
      settle_in = default
    where id = p_house;
  end if;

  -- After the rules, so the post a change of rules leaves goes too.
  delete from public.events
  where house_id = p_house
    and kind not in ('joined', 'moving_out', 'moved_out', 'kind_changed', 'jonz_message', 'started_over')
    and (kind not in ('away', 'rules') or p_everything);
  delete from public.house_actions where house_id = p_house;

  -- Nothing dealt, so nothing to stand against: everyone is level again.
  update public.members
  set streak = 0, immunity_tokens = 0, swap_tokens = 0, start_balance = 0
  where house_id = p_house;
  select count(*) into people from public.members where house_id = p_house;

  update public.houses set first_dealt_at = null where id = p_house;

  insert into public.events (house_id, kind, user_id, data)
  values (p_house, 'started_over', p_by, jsonb_build_object('everything', p_everything));

  return jsonb_build_object('weeks', weeks, 'people', people);
end;
$$;

-- A removal keeps where they started, so undoing it puts them back where they stood.
create or replace function public.record_member_action()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not public.recording() then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      insert into public.house_actions (house_id, done_by, subject_user_id, kind, data)
      values (new.house_id, me, new.user_id, 'role', jsonb_build_object('from', old.role, 'to', new.role));
    end if;
  elsif old.user_id <> me and exists (select 1 from public.houses where id = old.house_id) then
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, data)
    values (old.house_id, me, old.user_id, 'remove', jsonb_build_object(
      'role', old.role, 'joined_at', old.joined_at, 'streak', old.streak,
      'immunity_tokens', old.immunity_tokens, 'swap_tokens', old.swap_tokens, 'start_balance', old.start_balance));
  end if;
  return null;
end;
$$;

create or replace function public.undo_action(p_action uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
  x public.house_actions;
  reach text;
  a public.assignments;
  b public.assignments;
  aw public.away_periods;
  tz text;
  today date;
  s jsonb;
  n integer;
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
    -- Back to open. A forfeit it was settled with goes too; the engine
    -- settles it again from here (missed, if its John has closed).
    delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
    update public.assignments
    set done_at = null, photo_path = null, covered_by = null, outcome = null, settled_at = null
    where id = a.id;
    delete from public.events
    where assignment_id = a.id and kind in ('done', 'late', 'covered') and created_at >= a.done_at;
  when 'flag' then
    n := greatest(jsonb_array_length(x.data -> 'sharers'), 1);
    for s in select * from jsonb_array_elements(x.data -> 'sharers') loop
      update public.week_shares
      set share = greatest(share - round((x.data ->> 'points')::numeric / n, 2), 0)
      where week_id = a.week_id and user_id = (s #>> '{}')::uuid;
    end loop;
    -- Its 'flagged' post goes with it.
    delete from public.assignments where id = a.id;
  when 'swap' then
    select * into b from public.assignments where id = x.ref for update;
    update public.assignments set user_id = x.done_by, reminded = 0 where id = b.id;
    update public.assignments set user_id = x.subject_user_id, reminded = 0 where id = a.id;
    update public.members set swap_tokens = swap_tokens + 1
    where house_id = x.house_id and user_id = x.done_by and swap_tokens < 1;
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'immunity' then
    update public.assignments set excused = false, outcome = null, settled_at = null where id = a.id;
    update public.members set immunity_tokens = immunity_tokens + 1
    where house_id = x.house_id and user_id = a.user_id and immunity_tokens < 2;
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'dispute' then
    delete from public.disputes where id = x.ref;
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'vote' then
    delete from public.dispute_votes where dispute_id = x.ref and user_id = x.done_by;
  when 'payment' then
    delete from public.ledger_entries
    where house_id = x.house_id and kind = 'payment'
      and id in (select (jsonb_array_elements_text(x.data -> 'ledger'))::bigint);
    delete from public.events where id = (x.data ->> 'event')::uuid;
  when 'away' then
    -- As cancel_away, for whoever it was.
    perform public.end_away(x.ref);
  when 'role' then
    if x.data ->> 'from' = 'member' and not exists (
      select 1 from public.members where house_id = x.house_id and role = 'admin' and user_id <> x.subject_user_id
    ) then
      raise exception 'last_admin';
    end if;
    update public.members set role = x.data ->> 'from' where house_id = x.house_id and user_id = x.subject_user_id;
  when 'remove' then
    -- Back where they stood. A removal from before start_balance was kept has none: they join level at the next deal.
    insert into public.members (house_id, user_id, role, joined_at, streak, immunity_tokens, swap_tokens, start_balance)
    values (x.house_id, x.subject_user_id, x.data ->> 'role', (x.data ->> 'joined_at')::timestamptz,
            (x.data ->> 'streak')::smallint, (x.data ->> 'immunity_tokens')::smallint,
            (x.data ->> 'swap_tokens')::smallint, (x.data ->> 'start_balance')::numeric);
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
            case when x.kind = 'flag' then null else x.assignment_id end,
            jsonb_build_object('by', me, 'what', x.kind, 'name', x.data ->> 'name', 'action', x.id));
  end if;
end;
$$;
