-- On call Johns on the Track record, with times added afterwards (Glyn, 8 Dec
-- 2026: "In call johns don't show up here", "We should be able to add those
-- as a quantity or something", "Because multiple can happen in a week").
--
-- 1. add_on_call_times: whoever was on call for an on-call John in a week
--    (or an admin, for them) says it was done n more times than anyone
--    marked. Each time is a flag done at once, as Mark done on Today makes
--    one: raised and ticked by whoever was on call, on time, in that week,
--    its points added to everyone's share as a flag's are, on the Wall, and
--    undone from there as Mark done is (the flag goes with its tick).
--    A time in this week is now; in an earlier week, the week's last second.
-- 2. house_record says who was on call for each John each week, and which
--    of the week's Johns were flags, so the record can show an on-call John
--    as one row a week with how many times it was done.

create or replace function public.add_on_call_times(p_john uuid, p_week uuid, p_count integer)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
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

    insert into public.week_shares (week_id, house_id, user_id, share)
    select w.id, j.house_id, s.id, round(j.points::numeric / cardinality(sharers), 2)
    from unnest(sharers) as s (id)
    on conflict (week_id, user_id) do update set share = public.week_shares.share + excluded.share;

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
$$;

comment on function public.add_on_call_times(uuid, uuid, integer) is
  'Times an on-call John was done in a week and nobody marked: each a flag done at once for whoever was on call, on time.';
revoke all on function public.add_on_call_times(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.add_on_call_times(uuid, uuid, integer) to authenticated;

create or replace function public.house_record(p_house uuid)
 returns jsonb
 language sql
 stable
 set search_path to ''
as $function$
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
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$function$;
