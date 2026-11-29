-- Four small rules put right (the game logic review of 29 November 2026,
-- findings 10, 13 and 14; findings 9 and 12 are the engine's alone).
--
-- 13. A flag raised late in the week got less time: it turned missed when
--     its week ended, however little of its time had gone. Now a flag always
--     gets its full time, twice its window from when it was raised.
-- 10. A swap token could put a John on someone away the day it is due, who
--     then missed it and paid, or move a group's John to someone outside the
--     group. Both are refused now.
-- 14. Immunity spent on a flag skipped it, and the bin stayed full with
--     nobody else asked. Now the flag passes to someone else who shares it
--     and is home, with the John's full time from then. With nobody to take
--     it, it is skipped as before.

-- --- 13: a flag's full time ----------------------------------------------------------------

create or replace function public.closes_at(a public.assignments, week_ends timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case
    when a.flagged_at is null then coalesce(a.closes_at, week_ends)
    -- Twice its window from the flag, or a struck tick's time to do it again if that is later.
    else greatest(a.due_at + (a.due_at - a.flagged_at), a.closes_at)
  end
$$;

-- --- 10: a swap only onto someone who can take it ------------------------------------------

-- Why this John can't go to this person, or null when it can: they are away
-- the day it is due (swap_away), or it is a group's and they aren't in the
-- group (swap_group).
create function public.swap_refused(a public.assignments, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.away_periods w join public.houses h on h.id = a.house_id
      where w.house_id = a.house_id and w.user_id = p_user
        and (a.due_at at time zone h.timezone)::date between w.starts_on and w.ends_on
    ) then 'swap_away'
    when exists (
      select 1 from public.johns j join public.group_members gm on gm.group_id = j.group_id and gm.house_id = j.house_id
      where j.id = a.john_id
    ) and not exists (
      select 1 from public.johns j join public.group_members gm on gm.group_id = j.group_id and gm.house_id = j.house_id
      where j.id = a.john_id and gm.user_id = p_user
    ) then 'swap_group'
  end
$$;

comment on function public.swap_refused(public.assignments, uuid) is
  'Why a swap can''t put this John on this person: swap_away (away the day it is due), swap_group (a group''s John, and they aren''t in the group), or null when it can.';

revoke all on function public.swap_refused(public.assignments, uuid) from public, anon, authenticated;
grant all on function public.swap_refused(public.assignments, uuid) to service_role;

create or replace function public.use_swap(p_mine uuid, p_theirs uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  mine public.assignments := public.my_open_assignment(p_mine, 'perks:write_own');
  theirs public.assignments;
  refused text;
begin
  select * into theirs from public.assignments where id = p_theirs for update;
  if theirs.id is null or theirs.house_id <> mine.house_id or theirs.week_id <> mine.week_id
     or theirs.user_id = mine.user_id then
    raise exception 'not_swappable';
  end if;
  if mine.done_at is not null or theirs.done_at is not null or theirs.outcome is not null
     or theirs.absent_at is not null or mine.flagged_at is not null or theirs.flagged_at is not null then
    raise exception 'not_swappable';
  end if;
  if mine.due_at <= now() or theirs.due_at <= now() then
    raise exception 'swap_due';
  end if;
  if (mine.job_id is not null and exists (
        select 1 from public.assignments where job_id = mine.job_id and user_id = theirs.user_id))
     or (theirs.job_id is not null and exists (
        select 1 from public.assignments where job_id = theirs.job_id and user_id = mine.user_id)) then
    raise exception 'same_job';
  end if;
  -- Each John has to be one its new holder can take: home that day, and in its group.
  refused := coalesce(public.swap_refused(mine, theirs.user_id), public.swap_refused(theirs, mine.user_id));
  if refused is not null then
    raise exception '%', refused;
  end if;
  update public.members set swap_tokens = swap_tokens - 1
  where house_id = mine.house_id and user_id = mine.user_id and swap_tokens > 0;
  if not found then
    raise exception 'no_swap';
  end if;
  update public.assignments set user_id = theirs.user_id, reminded = 0 where id = mine.id;
  update public.assignments set user_id = mine.user_id, reminded = 0 where id = theirs.id;
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (mine.house_id, 'swap_used', mine.user_id, theirs.id,
          jsonb_build_object('gave', mine.name, 'took', theirs.name, 'with', theirs.user_id));
end;
$$;

-- --- 14: immunity on a flag passes it on ---------------------------------------------------

create or replace function public.use_immunity(p_assignment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments := public.my_open_assignment(p_assignment, 'perks:write_own');
  j public.johns;
  h public.houses;
  today date;
  sharers uuid[];
  holder uuid;
begin
  if a.done_at is not null then
    raise exception 'already_done';
  end if;
  update public.members set immunity_tokens = immunity_tokens - 1
  where house_id = a.house_id and user_id = a.user_id and immunity_tokens > 0;
  if not found then
    raise exception 'no_immunity';
  end if;

  -- A flag still needs doing: it goes to whoever else shares it, is home
  -- today and has least this week, as a flag finds its holder (open_flag).
  if a.flagged_at is not null then
    select * into j from public.johns where id = a.john_id;
    select * into h from public.houses where id = a.house_id;
    today := (now() at time zone h.timezone)::date;
    select coalesce(array_agg(gm.user_id), '{}') into sharers
    from public.group_members gm
    where gm.group_id = j.group_id and gm.house_id = j.house_id;
    if cardinality(sharers) = 0 then
      select coalesce(array_agg(m.user_id), '{}') into sharers from public.members m where m.house_id = a.house_id;
    end if;
    select m.user_id into holder
    from public.members m
    where m.house_id = a.house_id and m.user_id = any (sharers) and m.user_id <> a.user_id
      and (m.moving_out_on is null or m.moving_out_on > today)
      and not exists (
        select 1 from public.away_periods w
        where w.house_id = a.house_id and w.user_id = m.user_id and today between w.starts_on and w.ends_on
      )
    order by (
      select coalesce(sum(x.points), 0) from public.assignments x where x.week_id = a.week_id and x.user_id = m.user_id
    ), m.user_id
    limit 1;
  end if;

  if holder is not null then
    -- Theirs from now, with the John's full time: the clock reminds them as it does anyone.
    update public.assignments
    set user_id = holder, handed_from_user_id = a.user_id, reminded = 0,
        flagged_at = now(), due_at = now() + make_interval(hours => coalesce(j.respond_hours, 12))
    where id = a.id;
  else
    update public.assignments
    set excused = true, outcome = 'excused', settled_at = now()
    where id = a.id;
  end if;
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (a.house_id, 'immunity_used', a.user_id, a.id,
          jsonb_build_object('name', a.name) || case when holder is null then '{}'::jsonb else jsonb_build_object('to', holder) end);
end;
$$;
