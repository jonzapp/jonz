-- Claims, part 4: say you did a John nobody was dealt in a week, and it
-- counts as its next turn (docs/specs/claims.md). Glyn's rule, 7 Dec 2026:
-- its next turn missed or still open, the points are yours and its holder
-- isn't blamed; already done, it can't count (the house only needed it
-- once); not dealt yet, it's done early and the next deal won't hand it out.

-- --- Done early ------------------------------------------------------------

alter table public.assignments
  add column done_early boolean not null default false,
  add column spent_on date,
  add constraint assignments_spent_on_check check (spent_on is null or done_early);

-- The deal reads a house's early turns.
create index assignments_house_id_done_early_idx on public.assignments (house_id) where done_early;

comment on column public.assignments.done_early is
  'Done before any deal handed it out, as its John''s next turn: the next deal that would hand the John out doesn''t (claims.md, part 4).';
comment on column public.assignments.spent_on is
  'The first day of the week whose deal counted this early turn as its John''s turn, and so didn''t hand it out; null until then.';

-- Points someone may still claim this week: claims said this week (on any
-- week's John) and early turns count against the cap.
create or replace function public.claim_room_in(p_week uuid, p_user uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  with wk as (
    select w.id, w.house_id, w.starts_on, w.starts_at, w.ends_at from public.weeks w where w.id = p_week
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
    from public.assignments a join wk on wk.house_id = a.house_id
    where ((a.claimed and a.covered_by = p_user) or (a.done_early and a.user_id = p_user))
      and (a.week_id = wk.id or (a.done_at >= wk.starts_at and a.done_at < wk.ends_at))
  )
  select 2 * coalesce(e.share, 0) - coalesce((select st.standing from standing st), 0) - c.points
  from even e cross join claimed c;
$$;

-- A photo for a John: anyone in the house may put one with an open John
-- (whoever says they did it, before its cover opens too), or with a John
-- on the list itself, for one done early (house/john/...).
create or replace function public.can_upload_proof(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  parts text[] := storage.foldername(object_name);
  house uuid;
  folder uuid;
begin
  if coalesce(array_length(parts, 1), 0) < 2 then
    return false;
  end if;
  begin
    house := parts[1]::uuid;
    folder := parts[2]::uuid;
  exception
    when others then
      return false;
  end;
  return exists (
    select 1 from public.assignments a
    where a.id = folder and a.house_id = house and a.outcome is null
      and (
        a.user_id = (select auth.uid())
        or public.runs_for(house, a.user_id)
        or (public.is_member(house) and a.done_at is null and not a.excused)
        or (
          a.covered_by = (select auth.uid())
          and exists (select 1 from public.disputes d where d.assignment_id = a.id and d.resolution is null)
        )
      )
  ) or exists (
    select 1 from public.johns j
    where j.id = folder and j.house_id = house and j.archived_at is null and j.kind <> 'on_call'
      and public.is_member(house)
  );
end;
$$;

-- Say you did a John nobody was dealt in p_week, alone or with the helpers
-- in p_crew (you among them). It counts as the John's next turn after that
-- week: a housemate's turn still open or missed becomes a claim (you get
-- the points, they aren't blamed); with no turn dealt since, it's this
-- week's, done early, and the next deal that would hand it out doesn't.
-- Returns the John done (the claimed turn, or the early one).
create function public.claim_next_turn(p_john uuid, p_week uuid, p_crew uuid[] default null, p_photo_path text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
  insert into public.week_shares (week_id, house_id, user_id, share)
  select now_week.id, j.house_id, s.id, round(j.points::numeric / n, 2)
  from unnest(sharers) as s (id)
  on conflict (week_id, user_id) do update set share = public.week_shares.share + excluded.share;
  if group_shared is not null then
    insert into public.week_group_shares (week_id, house_id, group_id, user_id, share)
    select now_week.id, j.house_id, group_shared, s.id, round(j.points::numeric / n, 2)
    from unnest(sharers) as s (id)
    on conflict (week_id, group_id, user_id) do update set share = public.week_group_shares.share + excluded.share;
  end if;
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (j.house_id, 'done', me, a.id,
          jsonb_build_object('name', j.name, 'points', j.points, 'photo', photo is not null, 'early', true,
                             'with', to_jsonb(array_remove(people, me)), 'absent', '[]'::jsonb, 'total', j.points));
  return a.id;
end;
$$;

comment on function public.claim_next_turn(uuid, uuid, uuid[], text) is
  'Say you did a John nobody was dealt in a week: it counts as its next turn (a housemate''s open or missed turn becomes your claim; with none dealt since, it''s this week''s, done early).';
revoke all on function public.claim_next_turn(uuid, uuid, uuid[], text) from public, anon, authenticated;
grant execute on function public.claim_next_turn(uuid, uuid, uuid[], text) to authenticated;

-- --- Everything else that follows an early turn ------------------------------

-- The deal counts the early turns it didn't hand out (p_state.spent: their ids).
CREATE OR REPLACE FUNCTION public.deal_week(p_house uuid, p_starts_on date, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_assignments jsonb, p_shares jsonb, p_replace boolean DEFAULT false, p_on_call jsonb DEFAULT '[]'::jsonb, p_state jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  week uuid;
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
    delete from public.assignments where week_id = week;
    delete from public.week_shares where week_id = week;
    delete from public.on_call_picks where week_id = week;
  end if;

  insert into public.assignments
    (week_id, house_id, john_id, user_id, name, points, needs_photo, due_at, group_name, dealt, job_id)
  select week, p_house, (x ->> 'john_id')::uuid, (x ->> 'user_id')::uuid, x ->> 'name',
         (x ->> 'points')::smallint, coalesce((x ->> 'needs_photo')::boolean, false),
         (x ->> 'due_at')::timestamptz, x ->> 'group_name', x -> 'dealt', (x ->> 'job_id')::uuid
  from jsonb_array_elements(p_assignments) x;

  insert into public.week_shares (week_id, house_id, user_id, share)
  select week, p_house, (x ->> 'user_id')::uuid, (x ->> 'share')::numeric
  from jsonb_array_elements(p_shares) x;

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

-- An early turn can't be taken back once a deal has counted it.
CREATE OR REPLACE FUNCTION public.undo_reach(x house_actions)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := (select auth.uid());
  mine boolean;
  admin boolean;
  a public.assignments;
  b public.assignments;
  w public.weeks;
  d public.disputes;
  aw public.away_periods;
  tz text;
  open_dispute boolean;
  month_ok boolean;
begin
  if me is null or x.undone_at is not null or not public.is_member(x.house_id) then
    return null;
  end if;
  if x.kind = 'reset' then
    return public.reset_reach(x);
  end if;
  mine := x.done_by = me;
  admin := public.can(x.house_id, 'history:write');
  select timezone into tz from public.houses where id = x.house_id;

  if x.kind in ('tick', 'cover', 'flag', 'swap', 'immunity') then
    select * into a from public.assignments where id = x.assignment_id;
    if a.id is null then
      return null;
    end if;
    select * into w from public.weeks where id = a.week_id;
    open_dispute := exists (select 1 from public.disputes where assignment_id = a.id and resolution is null);
    month_ok := public.month_open(x.house_id, a.due_at)
      and not exists (
        select 1 from public.ledger_entries l join public.month_closes c on c.house_id = l.house_id and c.month = l.month
        where l.assignment_id = a.id and l.kind = 'forfeit'
      );
  end if;

  case x.kind
  when 'tick' then
    -- Still this tick (not struck and ticked again), not under dispute, not covered,
    -- and, done early, not yet counted by a deal as its John's turn.
    if a.done_at is distinct from (x.data ->> 'done_at')::timestamptz or a.covered_by is not null or open_dispute
       or a.spent_on is not null then
      return null;
    end if;
    if mine and a.user_id = me and a.outcome is null and now() < public.closes_at(a, w.ends_at) then
      return 'own';
    end if;
    return case when admin and month_ok then 'admin' end;
  when 'cover' then
    if a.done_at is distinct from (x.data ->> 'done_at')::timestamptz or a.covered_by is distinct from x.done_by
       or open_dispute then
      return null;
    end if;
    if mine and a.outcome is null then
      return 'own';
    end if;
    return case when admin and month_ok then 'admin' end;
  when 'flag' then
    if a.done_at is not null or a.outcome is not null then
      return null;
    end if;
    return case when mine then 'own' when admin then 'admin' end;
  when 'swap' then
    select * into b from public.assignments where id = x.target_id;
    if b.id is null or a.user_id is distinct from x.done_by or b.user_id is distinct from x.subject_user_id
       or a.done_at is not null or b.done_at is not null or a.outcome is not null or b.outcome is not null
       or now() >= w.ends_at then
      return null;
    end if;
    return case when mine then 'own' when admin then 'admin' end;
  when 'immunity' then
    if a.outcome is distinct from 'excused' then
      return null;
    end if;
    if mine and w.closed_at is null then
      return 'own';
    end if;
    return case when admin and month_ok then 'admin' end;
  when 'dispute' then
    select * into d from public.disputes where id = x.target_id;
    if d.id is null or d.resolution is not null then
      return null;
    end if;
    if mine and not exists (select 1 from public.dispute_votes v where v.dispute_id = d.id and v.user_id <> me) then
      return 'own';
    end if;
    return case when admin then 'admin' end;
  when 'vote' then
    select * into d from public.disputes where id = x.target_id;
    if d.id is null or d.resolution is not null or now() >= d.closes_at
       or not exists (select 1 from public.dispute_votes v where v.dispute_id = d.id and v.user_id = x.done_by) then
      return null;
    end if;
    return case when mine then 'own' end;
  when 'payment' then
    if not exists (
      select 1 from public.ledger_entries l where l.id in (select (jsonb_array_elements_text(x.data -> 'ledger'))::bigint)
    ) then
      return null;
    end if;
    if mine and now() < x.created_at + interval '7 days' then
      return 'own';
    end if;
    return case when admin and public.month_open(x.house_id, x.created_at) then 'admin' end;
  when 'away' then
    select * into aw from public.away_periods where id = x.target_id;
    if aw.id is null or aw.ends_on < (now() at time zone tz)::date then
      return null;
    end if;
    return case when mine then 'own' when admin then 'admin' end;
  when 'role' then
    if not exists (
      select 1 from public.members where house_id = x.house_id and user_id = x.subject_user_id and role = x.data ->> 'to'
    ) then
      return null;
    end if;
    return case when admin and public.month_open(x.house_id, x.created_at) then 'admin' end;
  when 'remove' then
    if now() >= x.created_at + interval '7 days'
       or exists (select 1 from public.members where user_id = x.subject_user_id) then
      return null;
    end if;
    return case when admin then 'admin' end;
  else
    return null;
  end case;
end;
$function$;

-- Taking back an early turn takes the John off the week, with the shares it added.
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
    if a.done_early then
      -- Done early, it was never dealt: it goes, with the shares it added, as a flag does.
      n := greatest(jsonb_array_length(coalesce(x.data -> 'sharers', '[]'::jsonb)), 1);
      for s in select * from jsonb_array_elements(coalesce(x.data -> 'sharers', '[]'::jsonb)) loop
        update public.week_shares
        set share = greatest(share - round((x.data ->> 'points')::numeric / n, 2), 0)
        where week_id = a.week_id and user_id = (s #>> '{}')::uuid;
        update public.week_group_shares
        set share = greatest(share - round((x.data ->> 'points')::numeric / n, 2), 0)
        where week_id = a.week_id and group_id = (x.data ->> 'group')::uuid and user_id = (s #>> '{}')::uuid;
      end loop;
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

-- The sheet's Undo on an early turn takes it back as its move does.
CREATE OR REPLACE FUNCTION public.undo_done(p_assignment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.assignments := public.my_open_assignment(p_assignment);
  ticked_from uuid;
  x public.house_actions;
begin
  if a.done_at is null then
    return;
  end if;
  if a.done_early then
    select * into x from public.house_actions
    where assignment_id = a.id and kind = 'tick' and undone_at is null
    order by created_at desc limit 1;
    if x.id is null or public.undo_reach(x) is null then
      raise exception 'cannot_undo';
    end if;
    perform public.undo_action(x.id);
    return;
  end if;
  if a.covered_by is not null then
    raise exception 'john_covered';
  end if;
  select c.assignment_id into ticked_from from public.crew_members c where c.job_id = coalesce(a.job_id, a.id) limit 1;
  if ticked_from is not null and ticked_from <> a.id then
    raise exception 'not_your_tick';
  end if;
  if exists (select 1 from public.disputes where assignment_id = a.id and resolution is null) then
    raise exception 'under_dispute';
  end if;
  update public.assignments p set done_at = null, photo_path = null, absent_at = null
  where (p.id = a.id or (a.job_id is not null and p.job_id = a.job_id))
    and p.outcome is null and p.covered_by is null and (p.done_at = a.done_at or p.absent_at = a.done_at);
  delete from public.crew_members where assignment_id = a.id;
  delete from public.events
  where assignment_id = a.id and kind in ('done', 'late') and created_at >= a.done_at;
  perform public.drop_own_flag(a.id);
end;
$function$;

-- An early tick keeps who it added a share for, so taking it back takes them off.
CREATE OR REPLACE FUNCTION public.record_event_action()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := (select auth.uid());
  a public.assignments;
  j public.johns;
  sharers uuid[];
  other uuid;
begin
  if not public.recording() then
    return null;
  end if;
  if new.kind in ('done', 'late') then
    select * into a from public.assignments where id = new.assignment_id;
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
    values (new.house_id, me, new.user_id, 'tick', new.assignment_id,
            jsonb_build_object('name', a.name, 'done_at', a.done_at, 'late', new.kind = 'late', 'event', new.id)
            -- Done early: who it added a share for, as a flag keeps them, so taking it back takes them off.
            || case when a.done_early then jsonb_build_object(
                 'points', a.points, 'sharers', to_jsonb(public.flag_sharers(a.john_id)),
                 'group', (select jj.group_id from public.johns jj where jj.id = a.john_id
                           and exists (select 1 from public.group_members g where g.group_id = jj.group_id)))
               else '{}'::jsonb end);
  elsif new.kind = 'covered' then
    select * into a from public.assignments where id = new.assignment_id;
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
    values (new.house_id, me, a.user_id, 'cover', new.assignment_id,
            jsonb_build_object('name', a.name, 'done_at', a.done_at, 'event', new.id));
  elsif new.kind = 'flagged' then
    -- Who shared the flag's points when it was raised, as open_flag counted
    -- them, so undoing it can take them back off.
    select * into a from public.assignments where id = new.assignment_id;
    select * into j from public.johns where id = a.john_id;
    select coalesce(array_agg(gm.user_id), '{}') into sharers
    from public.group_members gm where gm.group_id = j.group_id and gm.house_id = j.house_id;
    if j.group_id is null or cardinality(sharers) = 0 then
      select array_agg(m.user_id) into sharers from public.members m where m.house_id = new.house_id;
    end if;
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
    values (new.house_id, me, new.user_id, 'flag', new.assignment_id,
            jsonb_build_object('name', a.name, 'points', a.points, 'sharers', to_jsonb(sharers)));
  elsif new.kind = 'swap_used' then
    -- new.assignment_id is the John taken; the one given away now belongs
    -- to whoever it was taken from.
    select x.id into other from public.assignments x
    join public.assignments t on t.id = new.assignment_id
    where x.week_id = t.week_id and x.user_id = (new.data ->> 'with')::uuid
      and x.name = new.data ->> 'gave' and x.done_at is null and x.outcome is null
    order by x.due_at limit 1;
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, target_id, data)
    values (new.house_id, me, (new.data ->> 'with')::uuid, 'swap', new.assignment_id, other,
            jsonb_build_object('name', new.data ->> 'took', 'gave', new.data ->> 'gave', 'event', new.id));
  elsif new.kind = 'immunity_used' then
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
    values (new.house_id, me, new.user_id, 'immunity', new.assignment_id,
            jsonb_build_object('name', new.data ->> 'name', 'event', new.id));
  elsif new.kind = 'disputed' then
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, target_id, data)
    select new.house_id, me, (new.data ->> 'against')::uuid, 'dispute', new.assignment_id, d.id,
           jsonb_build_object('name', new.data ->> 'name', 'event', new.id)
    from public.disputes d
    where d.assignment_id = new.assignment_id and d.resolution is null;
  elsif new.kind = 'paid' then
    -- Both halves of the payment were written in this same call.
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, data)
    select new.house_id, me, new.user_id, 'payment',
           jsonb_build_object('amount', (new.data ->> 'amount')::integer, 'event', new.id,
                              'ledger', coalesce(jsonb_agg(l.id), '[]'::jsonb))
    from public.ledger_entries l
    where l.house_id = new.house_id and l.kind = 'payment' and l.created_at = new.created_at
      and ((l.user_id = new.user_id and l.counterparty_user_id = me) or (l.user_id = me and l.counterparty_user_id = new.user_id));
  elsif new.kind = 'away' then
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, target_id, data)
    values (new.house_id, me, new.user_id, 'away', (new.data ->> 'away')::uuid,
            jsonb_build_object('starts_on', new.data ->> 'starts_on', 'ends_on', new.data ->> 'ends_on'));
  end if;
  return null;
end;
$function$;

-- The Track record knows a John done early.
CREATE OR REPLACE FUNCTION public.house_record(p_house uuid)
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
        'claimed', a.claimed, 'done_early', a.done_early, 'photo_path', a.photo_path, 'john_id', a.john_id, 'group_name', a.group_name
      ) order by a.id)
      from public.assignments a where a.house_id = p_house
    ), '[]'::jsonb),
    'crew', coalesce((
      select jsonb_agg(jsonb_build_object('job_id', c.job_id, 'assignment_id', c.assignment_id, 'user_id', c.user_id, 'is_helper', c.is_helper, 'points', c.points)
                       order by c.job_id, c.user_id)
      from public.crew_members c where c.house_id = p_house
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$function$;

-- A claim on a turn missed in a closed week counts for its holder's streak once it stands.
CREATE OR REPLACE FUNCTION public.settle_assignments(p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  x jsonb;
  a public.assignments;
  n integer := 0;
  recount uuid[] := '{}';
begin
  for x in select * from jsonb_array_elements(p_items) loop
    update public.assignments
    set outcome = x ->> 'outcome', settled_at = now()
    where id = (x ->> 'id')::uuid and outcome is null
    returning * into a;
    if a.id is null then
      continue;
    end if;
    n := n + 1;
    -- Settled after its week closed (a claim on a missed turn): its week's streaks count again.
    if exists (select 1 from public.weeks w where w.id = a.week_id and w.closed_at is not null) then
      recount := recount || a.house_id;
    end if;
    if coalesce((x ->> 'forfeit')::integer, 0) > 0 then
      insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month, assignment_id, counterparty_user_id, doers)
      values (a.house_id, a.user_id, 'forfeit', -(x ->> 'forfeit')::integer, x ->> 'month', a.id,
              case when a.outcome = 'covered' then a.covered_by end,
              case when a.absent_at is not null then (
                select array_agg(c.user_id order by c.user_id) from public.crew_members c where c.job_id = a.job_id
              ) end)
      on conflict do nothing;
    end if;
    if a.outcome = 'missed' then
      insert into public.events (house_id, kind, user_id, assignment_id, data)
      values (a.house_id, 'missed', a.user_id, a.id, jsonb_build_object('name', a.name));
    end if;
    a := null;
  end loop;
  for x in select distinct to_jsonb(h) from unnest(recount) as h loop
    perform public.recount_streaks((x #>> '{}')::uuid);
  end loop;
  return n;
end;
$function$;

-- The John list says when each John went on it: the Track record lists a
-- week's undealt Johns only from the ones on the list by then.
CREATE OR REPLACE FUNCTION public.john_list(p_house uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select public.check_can(p_house, 'johns:read');
  select jsonb_build_object(
    'johns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', j.id, 'name', j.name, 'john_kind_id', j.john_kind_id, 'points', j.points,
        'every_weeks', j.every_weeks, 'every_months', j.every_months, 'week_of_month', j.week_of_month,
        'anchor_month', j.anchor_month, 'anchor_week', j.anchor_week, 'due_weekday', j.due_weekday, 'due_time', j.due_time,
        'needs_photo', j.needs_photo, 'group_id', j.group_id, 'kind', j.kind, 'respond_hours', j.respond_hours,
        'per_week', j.per_week, 'crew_count', j.crew_count, 'keeps_day', j.keeps_day, 'pay_minor', j.pay_minor, 'min_age', j.min_age,
        'created_at', j.created_at
      ) order by j.created_at, j.name, j.id)
      from public.johns j
      where j.house_id = p_house and j.archived_at is null
    ), '[]'::jsonb),
    'kinds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.id, 'name', k.name, 'colour', k.colour, 'position', k.position, 'preset', k.preset
      ) order by k.position, k.created_at, k.id)
      from public.john_kinds k
      where k.house_id = p_house
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name,
        'members', coalesce((select jsonb_agg(gm.user_id order by gm.user_id) from public.group_members gm where gm.group_id = g.id), '[]'::jsonb)
      ) order by g.name, g.id)
      from public.groups g
      where g.house_id = p_house
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$function$;
