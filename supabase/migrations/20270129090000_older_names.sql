-- Older names to our naming rules (docs/standards/database.md): no short
-- forms, a number ends in _count, a yes/no column reads as a fact. Glyn
-- asked for every older name that breaks them to be renamed, 7 Dec 2026.
--
-- In one step, as rule 24 allows while only Glyn's house is on the app:
-- the columns, their checks, the functions' arguments and the keys they
-- answer with all change here, and the API and app in the same PR.
-- Undo data saved before this holds the old keys; it is rewritten below so
-- an older move or reset can still be undone. Postgres doesn't rewrite
-- function bodies, so every function that names a renamed column is made
-- again with the new name.

-- 1. Columns.
alter table public.johns rename column due_dow to due_weekday;
alter table public.johns rename column crew to crew_count;
alter table public.johns rename column keep_day to keeps_day;
alter table public.assignments rename column reminded to reminder_count;
alter table public.crew_members rename column helper to is_helper;
alter table public.dispute_votes rename column uphold to upholds;
alter table public.house_actions rename column ref to target_id;
alter table public.members rename column swap_tokens to swap_token_count;
alter table public.members rename column immunity_tokens to immunity_token_count;
alter table public.notification_prefs rename column reminders to wants_reminders;
alter table public.notification_prefs rename column checks to wants_checks;
alter table public.notification_prefs rename column flags to wants_flags;
alter table public.notification_prefs rename column deal to wants_deal;
alter table public.owner_messages rename column people to people_count;
alter table public.owner_messages rename column walls to wall_count;
alter table public.house_drafts rename column johns to john_count;
alter table public.api_rate_limits rename column hits to request_count;

-- 2. Checks named after their column (rule 15).
alter table public.johns rename constraint johns_due_dow_check to johns_due_weekday_check;
alter table public.johns rename constraint johns_crew_check to johns_crew_count_check;
alter table public.johns rename constraint johns_crew_on_call to johns_crew_count_on_call;
alter table public.johns rename constraint johns_keep_day_on_call to johns_keeps_day_on_call;
alter table public.members rename constraint members_swap_tokens_check to members_swap_token_count_check;
alter table public.members rename constraint members_immunity_tokens_check to members_immunity_token_count_check;
alter table public.owner_messages rename constraint owner_messages_people_check to owner_messages_people_count_check;
alter table public.owner_messages rename constraint owner_messages_walls_check to owner_messages_wall_count_check;
alter table public.house_drafts rename constraint house_drafts_johns_check to house_drafts_john_count_check;
alter table public.api_rate_limits rename constraint api_rate_limits_hits_check to api_rate_limits_request_count_check;

-- 3. Undo data saved under the old names. A removed member's saved tokens
-- (put back by undo), a vote's record, and a reset's snapshot of the week's
-- assignments and votes (put back row by row, so a missing key would put
-- back a null and fail the not-null column).
create function pg_temp.renamed(o jsonb, old text, new text) returns jsonb
language sql immutable as $$
  select case when o ? old then (o - old) || jsonb_build_object(new, o -> old) else o end
$$;

create function pg_temp.each_renamed(a jsonb, old text, new text) returns jsonb
language sql immutable as $$
  select coalesce((select jsonb_agg(pg_temp.renamed(e, old, new) order by i)
                   from jsonb_array_elements(a) with ordinality as t(e, i)), a)
$$;

update public.house_actions
set data = pg_temp.renamed(pg_temp.renamed(data, 'immunity_tokens', 'immunity_token_count'), 'swap_tokens', 'swap_token_count')
where kind = 'remove' and (data ? 'immunity_tokens' or data ? 'swap_tokens');

update public.house_actions
set data = pg_temp.renamed(data, 'uphold', 'upholds')
where kind = 'vote' and data ? 'uphold';

update public.house_actions
set data = jsonb_set(
  jsonb_set(data, '{snapshot,assignments}',
            pg_temp.each_renamed(coalesce(data #> '{snapshot,assignments}', '[]'), 'reminded', 'reminder_count'), false),
  '{snapshot,votes}',
  pg_temp.each_renamed(coalesce(data #> '{snapshot,votes}', '[]'), 'uphold', 'upholds'), false)
where kind = 'reset' and jsonb_typeof(data -> 'snapshot') = 'object';

-- 4. Functions whose arguments or answer columns are renamed: dropped and
-- made again, with the same rights and comment.
drop function public.add_john(uuid, text, smallint, smallint, smallint, text, boolean, uuid, uuid, text, smallint, smallint, integer, integer, text, smallint, smallint, smallint, boolean, integer, smallint);
drop function public.cast_vote(uuid, boolean);
drop function public.change_john(uuid, text, smallint, smallint, smallint, text, boolean, uuid, uuid, text, smallint, smallint, integer, integer, text, smallint, smallint, smallint, boolean, integer, smallint, boolean);
drop function public.first_john_month(timestamp with time zone, text, smallint, smallint, smallint);
drop function public.house_history(uuid, timestamp with time zone, integer);
drop function public.owner_messages_find(text, text, text, timestamp with time zone, timestamp with time zone);
drop function public.owner_messages_page(text, text, text, timestamp with time zone, timestamp with time zone, timestamp with time zone, uuid, integer);
drop function public.push_action(uuid, uuid, uuid, boolean);
drop function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text);

CREATE OR REPLACE FUNCTION public.add_john(p_house uuid, p_name text, p_points smallint, p_every_weeks smallint, p_due_weekday smallint, p_due_time text, p_needs_photo boolean, p_group uuid, p_kind uuid DEFAULT NULL::uuid, p_kind_name text DEFAULT NULL::text, p_every_months smallint DEFAULT NULL::smallint, p_week_of_month smallint DEFAULT NULL::smallint, p_anchor_month integer DEFAULT NULL::integer, p_anchor_week integer DEFAULT NULL::integer, p_when text DEFAULT 'day'::text, p_respond_hours smallint DEFAULT 12, p_per_week smallint DEFAULT 2, p_crew_count smallint DEFAULT 1, p_keeps_day boolean DEFAULT false, p_pay_minor integer DEFAULT NULL::integer, p_min_age smallint DEFAULT NULL::smallint)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select public.add_johns(p_house, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'name', p_name, 'kindId', p_kind, 'kindName', p_kind_name, 'points', p_points,
    'everyWeeks', p_every_weeks, 'everyMonths', p_every_months, 'weekOfMonth', p_week_of_month,
    'anchorMonth', p_anchor_month, 'dueWeekday', p_due_weekday, 'dueTime', p_due_time, 'needsPhoto', p_needs_photo,
    'groupId', p_group, 'when', p_when, 'respondHours', p_respond_hours, 'perWeek', p_per_week, 'crewCount', p_crew_count,
    'keepsDay', p_keeps_day, 'payMinor', p_pay_minor, 'minAge', p_min_age
  ))));
$function$;

CREATE OR REPLACE FUNCTION public.cast_vote(p_dispute uuid, p_upholds boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  d public.disputes;
  a public.assignments;
begin
  select * into d from public.disputes where id = p_dispute;
  if d.id is null or not public.can(d.house_id, 'disputes:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  select * into a from public.assignments where id = d.assignment_id;
  if coalesce(a.covered_by, a.user_id) = me or public.owns_covered(a, me) then
    raise exception 'own_john' using errcode = '42501';
  end if;
  if d.resolution is not null or now() >= d.closes_at then
    raise exception 'vote_closed';
  end if;
  insert into public.dispute_votes (dispute_id, user_id, upholds)
  values (d.id, me, p_upholds)
  on conflict (dispute_id, user_id) do update set upholds = excluded.upholds, created_at = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.change_john(p_john uuid, p_name text, p_points smallint, p_every_weeks smallint, p_due_weekday smallint, p_due_time text, p_needs_photo boolean, p_group uuid, p_kind uuid DEFAULT NULL::uuid, p_kind_name text DEFAULT NULL::text, p_every_months smallint DEFAULT NULL::smallint, p_week_of_month smallint DEFAULT NULL::smallint, p_anchor_month integer DEFAULT NULL::integer, p_anchor_week integer DEFAULT NULL::integer, p_when text DEFAULT 'day'::text, p_respond_hours smallint DEFAULT 12, p_per_week smallint DEFAULT 2, p_crew_count smallint DEFAULT 1, p_keeps_day boolean DEFAULT false, p_pay_minor integer DEFAULT NULL::integer, p_min_age smallint DEFAULT NULL::smallint, p_no_kind boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  h uuid := (select j.house_id from public.johns j where j.id = p_john);
  c jsonb;
  k uuid;
begin
  perform public.check_can(h, 'johns:write');
  c := public.john_columns(h, jsonb_build_object(
    'name', p_name, 'points', p_points, 'everyWeeks', p_every_weeks,
    'everyMonths', p_every_months, 'weekOfMonth', p_week_of_month, 'anchorMonth', p_anchor_month,
    'dueWeekday', p_due_weekday, 'dueTime', p_due_time, 'needsPhoto', p_needs_photo, 'groupId', p_group,
    'when', p_when, 'respondHours', p_respond_hours, 'perWeek', p_per_week, 'crewCount', p_crew_count, 'keepsDay', p_keeps_day
  ), now());
  k := public.john_kind_for(h, p_kind, p_kind_name);

  update public.johns
  set name = c ->> 'name',
      john_kind_id = case when k is not null then k when p_no_kind or public.no_kind_name(p_kind_name) then null else john_kind_id end,
      points = (c ->> 'points')::smallint,
      every_weeks = (c ->> 'every_weeks')::smallint,
      every_months = (c ->> 'every_months')::smallint,
      week_of_month = (c ->> 'week_of_month')::smallint,
      anchor_month = (c ->> 'anchor_month')::int,
      due_weekday = (c ->> 'due_weekday')::smallint,
      due_time = (c ->> 'due_time')::time,
      needs_photo = (c ->> 'needs_photo')::boolean,
      group_id = (c ->> 'group_id')::uuid,
      kind = c ->> 'kind',
      respond_hours = (c ->> 'respond_hours')::smallint,
      per_week = (c ->> 'per_week')::smallint,
      crew_count = (c ->> 'crew_count')::smallint,
      keeps_day = (c ->> 'keeps_day')::boolean,
      pay_minor = coalesce(p_pay_minor, pay_minor),
      min_age = case when p_min_age is null then min_age else p_min_age end
  where id = p_john and archived_at is null;
  if not found then
    raise exception 'admins_only' using errcode = '42501';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.first_john_month(p_at timestamp with time zone, p_zone text, p_week_starts smallint, p_week_of_month smallint, p_due_weekday smallint)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with this_week as (
    select public.week_starts_on(p_at, p_zone, p_week_starts) as starts_on
  ),
  days as (
    select w, (starts_on + 7 + w * 7 + ((p_due_weekday - p_week_starts + 7) % 7))::date as day
    from this_week, generate_series(0, 79) w
  )
  select (extract(year from day)::int * 12 + extract(month from day)::int - 1)
  from days
  where case
    when p_week_of_month = 5 then extract(day from day)::int + 7 > extract(day from (date_trunc('month', day) + interval '1 month - 1 day'))::int
    else ceil(extract(day from day)::int / 7.0)::int = p_week_of_month
  end
  order by w
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.house_history(p_house uuid, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 60)
 RETURNS TABLE(id uuid, kind text, done_by uuid, subject_user_id uuid, assignment_id uuid, target_id uuid, data jsonb, created_at timestamp with time zone, undone_at timestamp with time zone, undone_by uuid, reach text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select x.id, x.kind, x.done_by, x.subject_user_id, x.assignment_id, x.target_id, x.data - 'snapshot', x.created_at, x.undone_at, x.undone_by,
         public.undo_reach(x)
  from public.house_actions x
  where x.house_id = p_house and public.can(p_house, 'history:read')
    and (p_before is null or x.created_at < p_before)
    and (x.created_at >= now() - interval '28 days' or public.house_has_pass(p_house))
  order by x.created_at desc
  limit least(greatest(coalesce(p_limit, 60), 1), 200);
$function$;

CREATE OR REPLACE FUNCTION public.owner_messages_find(p_q text DEFAULT ''::text, p_audience text DEFAULT NULL::text, p_way text DEFAULT NULL::text, p_after timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(id uuid, sent_at timestamp with time zone, audience text, to_name text, subject text, body text, by_push boolean, by_wall boolean, by_email boolean, people_count integer, wall_count integer, waiting bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  q text := replace(replace(replace(lower(btrim(coalesce(p_q, ''))), '\', '\\'), '%', '\%'), '_', '\_');
begin
  if not public.can_app('admin:read') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  return query
    select m.id, m.sent_at, m.audience,
      case m.audience when 'person' then p.display_name when 'house' then h.name end,
      m.subject, m.body, m.by_push, m.by_wall, m.by_email, m.people_count, m.wall_count,
      (select count(*) from public.owner_message_outbox o where o.message_id = m.id)
    from public.owner_messages m
    left join public.profiles p on p.id = m.person_id
    left join public.houses h on h.id = m.house_id
    where (p_audience is null or m.audience = p_audience)
      and (p_way is null
        or (p_way = 'push' and m.by_push)
        or (p_way = 'wall' and m.by_wall)
        or (p_way = 'email' and m.by_email))
      and (p_after is null or m.sent_at > p_after)
      and (p_before is null or m.sent_at <= p_before)
      and (q = ''
        or m.id::text like q || '%'
        or lower(m.subject) like '%' || q || '%'
        or lower(m.body) like '%' || q || '%'
        or lower(p.display_name) like '%' || q || '%'
        or lower(h.name) like '%' || q || '%');
end;
$function$;

CREATE OR REPLACE FUNCTION public.owner_messages_page(p_q text DEFAULT ''::text, p_audience text DEFAULT NULL::text, p_way text DEFAULT NULL::text, p_after timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 51)
 RETURNS TABLE(id uuid, sent_at timestamp with time zone, audience text, to_name text, subject text, body text, by_push boolean, by_wall boolean, by_email boolean, people_count integer, wall_count integer, waiting bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return query
    select f.*
    from public.owner_messages_find(p_q, p_audience, p_way, p_after, p_before) f
    where p_cursor_at is null or (f.sent_at, f.id) < (p_cursor_at, p_cursor_id)
    order by f.sent_at desc, f.id desc
    limit least(greatest(coalesce(p_limit, 51), 1), 201);
end;
$function$;

CREATE OR REPLACE FUNCTION public.push_action(p_user uuid, p_assignment uuid, p_dispute uuid, p_upholds boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_user is null or (p_assignment is null) = (p_dispute is null)
     or (p_dispute is not null and p_upholds is null) then
    raise exception 'push_action' using errcode = '22023';
  end if;
  -- auth.uid() reads these; is_local, so they end with this call.
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  if p_assignment is not null then
    perform public.mark_done(p_assignment, null);
  else
    perform public.cast_vote(p_dispute, p_upholds);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_notifications(p_wants_reminders boolean, p_wants_checks boolean, p_wants_flags boolean, p_wants_deal boolean, p_quiet_from smallint, p_quiet_until smallint, p_timezone text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  insert into public.notification_prefs (user_id, wants_reminders, wants_checks, wants_flags, wants_deal, quiet_from, quiet_until, timezone, updated_at)
  values ((select auth.uid()), p_wants_reminders, p_wants_checks, p_wants_flags, p_wants_deal, p_quiet_from, p_quiet_until, p_timezone, now())
  on conflict (user_id) do update
    set wants_reminders = excluded.wants_reminders, wants_checks = excluded.wants_checks, wants_flags = excluded.wants_flags, wants_deal = excluded.wants_deal,
        quiet_from = excluded.quiet_from, quiet_until = excluded.quiet_until, timezone = excluded.timezone,
        updated_at = excluded.updated_at;
$function$;

-- Their rights and comments, as before.
revoke all on function public.add_john(uuid, text, smallint, smallint, smallint, text, boolean, uuid, uuid, text, smallint, smallint, integer, integer, text, smallint, smallint, smallint, boolean, integer, smallint) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.add_john(uuid, text, smallint, smallint, smallint, text, boolean, uuid, uuid, text, smallint, smallint, integer, integer, text, smallint, smallint, smallint, boolean, integer, smallint) to authenticated;
comment on function public.add_john(uuid, text, smallint, smallint, smallint, text, boolean, uuid, uuid, text, smallint, smallint, integer, integer, text, smallint, smallint, smallint, boolean, integer, smallint) is 'Add a John to the list, counting from this week; gives its id.';
revoke all on function public.cast_vote(uuid, boolean) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.cast_vote(uuid, boolean) to authenticated;
grant execute on function public.cast_vote(uuid, boolean) to service_role;
revoke all on function public.change_john(uuid, text, smallint, smallint, smallint, text, boolean, uuid, uuid, text, smallint, smallint, integer, integer, text, smallint, smallint, smallint, boolean, integer, smallint, boolean) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.change_john(uuid, text, smallint, smallint, smallint, text, boolean, uuid, uuid, text, smallint, smallint, integer, integer, text, smallint, smallint, smallint, boolean, integer, smallint, boolean) to authenticated;
comment on function public.change_john(uuid, text, smallint, smallint, smallint, text, boolean, uuid, uuid, text, smallint, smallint, integer, integer, text, smallint, smallint, smallint, boolean, integer, smallint, boolean) is 'Change a John on the list, from the next deal.';
revoke all on function public.first_john_month(timestamp with time zone, text, smallint, smallint, smallint) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.first_john_month(timestamp with time zone, text, smallint, smallint, smallint) to authenticated;
comment on function public.first_john_month(timestamp with time zone, text, smallint, smallint, smallint) is 'The month (year * 12 + month - 1) a new monthly John starts in: core startMonths(...)[0].month.';
revoke all on function public.house_history(uuid, timestamp with time zone, integer) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.house_history(uuid, timestamp with time zone, integer) to authenticated;
grant execute on function public.house_history(uuid, timestamp with time zone, integer) to service_role;
revoke all on function public.owner_messages_find(text, text, text, timestamp with time zone, timestamp with time zone) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.owner_messages_find(text, text, text, timestamp with time zone, timestamp with time zone) to authenticated;
revoke all on function public.owner_messages_page(text, text, text, timestamp with time zone, timestamp with time zone, timestamp with time zone, uuid, integer) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.owner_messages_page(text, text, text, timestamp with time zone, timestamp with time zone, timestamp with time zone, uuid, integer) to authenticated;
revoke all on function public.push_action(uuid, uuid, uuid, boolean) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.push_action(uuid, uuid, uuid, boolean) to service_role;
revoke all on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text) to authenticated;
comment on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text) is 'Save what to push you and when to keep quiet.';

-- 5. Functions that name a renamed column: made again with the new name.
CREATE OR REPLACE FUNCTION public.add_johns(p_house uuid, p_johns jsonb)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  j jsonb;
  c jsonb;
  new_id uuid;
begin
  perform public.check_can(p_house, 'johns:write');
  for j in select value from jsonb_array_elements(p_johns) with ordinality order by ordinality loop
    c := public.john_columns(p_house, j, now());
    if c is null then
      raise exception 'admins_only' using errcode = '42501';
    end if;
    insert into public.johns (house_id, anchor_week, name, john_kind_id, points, every_weeks, every_months,
                              week_of_month, anchor_month, due_weekday, due_time, needs_photo, group_id, kind, respond_hours,
                              per_week, crew_count, keeps_day, pay_minor, min_age)
    values (p_house, (c ->> 'anchor_week')::int, c ->> 'name',
            public.john_kind_for(p_house, (j ->> 'kindId')::uuid, j ->> 'kindName'), (c ->> 'points')::smallint,
            (c ->> 'every_weeks')::smallint, (c ->> 'every_months')::smallint, (c ->> 'week_of_month')::smallint,
            (c ->> 'anchor_month')::int, (c ->> 'due_weekday')::smallint, (c ->> 'due_time')::time,
            (c ->> 'needs_photo')::boolean, (c ->> 'group_id')::uuid, c ->> 'kind', (c ->> 'respond_hours')::smallint,
            (c ->> 'per_week')::smallint, (c ->> 'crew_count')::smallint, (c ->> 'keeps_day')::boolean,
            coalesce((c ->> 'pay_minor')::int, 0), (c ->> 'min_age')::smallint)
    returning id into new_id;
    return next new_id;
  end loop;
end;
$function$;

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
  month_now text;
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
  sharers uuid[];
  s uuid;
  snapshot jsonb;
  action uuid;
  event uuid;
  v_subject uuid;
  v_name text;
  v_month text;
  w_month text;
begin
  select * into h from public.houses where id = p_house;
  if h.id is null or not public.user_can(p_house, p_actor, 'history:write') then
    raise exception 'admins_only' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('johns.members:' || p_house::text, 0));
  month_now := to_char(now() at time zone h.timezone, 'YYYY-MM');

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
    select coalesce(-sum(amount_minor), 0)::integer into old_forfeit
    from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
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
    sharers := public.flag_sharers(a.john_id);
    foreach s in array sharers loop
      people := public.reset_bump(people, s, 'points', round(a.points::numeric / greatest(cardinality(sharers), 1), 2));
    end loop;
    select coalesce(-sum(amount_minor), 0)::integer into old_forfeit
    from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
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
      for sh in select user_id, share from public.week_shares where week_id = w.id loop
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
    'on_call', case when p_kind = 'redeal' then coalesce(
      (select jsonb_agg(to_jsonb(oc)) from public.on_call_picks oc where oc.week_id = w.id), '[]'::jsonb) else '[]'::jsonb end,
    'skipped_at', w.skipped_at
  );

  -- --- The change.
  if p_kind = 'result' then
    a := target;
    month_of := to_char(a.due_at at time zone h.timezone, 'YYYY-MM');
    closed := exists (select 1 from public.month_closes where house_id = p_house and month_closes.month = month_of);
    select coalesce(-sum(amount_minor), 0)::integer into old_forfeit
    from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
    new_forfeit := case v_outcome
      when 'late' then coalesce((p_forfeits ->> 'late')::integer, 0)
      when 'missed' then coalesce((p_forfeits ->> 'missed')::integer, 0)
      else 0 end;
    if closed then
      added := added || public.add_correction(p_house, a.user_id, old_forfeit - new_forfeit, month_now, a.id);
    else
      delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
      if new_forfeit > 0 then
        insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month, assignment_id)
        values (p_house, a.user_id, 'forfeit', -new_forfeit, month_of, a.id)
        returning id into lid;
        added := added || lid;
      end if;
    end if;
    update public.assignments
    set outcome = v_outcome,
        settled_at = coalesce(settled_at, now()),
        excused = v_outcome = 'excused',
        covered_by = null,
        done_at = case when v_outcome in ('done', 'late') then coalesce(done_at, least(now(), due_at)) end,
        changed_by = p_actor,
        changed_at = now()
    where id = a.id;
    delete from public.events where assignment_id = a.id and kind in ('missed', 'covered')
      and v_outcome <> 'missed';
  elsif p_kind in ('person_week', 'week', 'redeal') then
    for a in select * from public.assignments where id = any (ids) or id = any (flag_ids) loop
      month_of := to_char(a.due_at at time zone h.timezone, 'YYYY-MM');
      closed := exists (select 1 from public.month_closes where house_id = p_house and month_closes.month = month_of);
      select coalesce(-sum(amount_minor), 0)::integer into old_forfeit
      from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
      if old_forfeit <> 0 and closed then
        added := added || public.add_correction(p_house, a.user_id, old_forfeit, month_now, a.id);
      else
        delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
      end if;
    end loop;
    delete from public.disputes where assignment_id = any (ids) or assignment_id = any (flag_ids);
    delete from public.events
    where (assignment_id = any (ids)) and kind in ('done', 'late', 'covered', 'missed', 'immunity_used');
    -- A flag goes with its points (and, with it, its Wall post).
    for a in select * from public.assignments where id = any (flag_ids) loop
      sharers := public.flag_sharers(a.john_id);
      update public.week_shares
      set share = greatest(share - round(a.points::numeric / greatest(cardinality(sharers), 1), 2), 0)
      where week_id = a.week_id and user_id = any (sharers);
    end loop;
    delete from public.assignments where id = any (flag_ids);
    update public.assignments
    set done_at = null, photo_path = null, covered_by = null, outcome = null, settled_at = null,
        excused = false, changed_by = p_actor, changed_at = now()
    where id = any (ids);
  elsif p_kind = 'skip' then
    for a in select * from public.assignments where id = any (ids) loop
      month_of := to_char(a.due_at at time zone h.timezone, 'YYYY-MM');
      closed := exists (select 1 from public.month_closes where house_id = p_house and month_closes.month = month_of);
      select coalesce(-sum(amount_minor), 0)::integer into old_forfeit
      from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
      if old_forfeit <> 0 and closed then
        added := added || public.add_correction(p_house, a.user_id, old_forfeit, month_now, a.id);
      else
        delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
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
        -- The month's forfeits, cap refunds and shares, each person's net, handed back.
        for r in
          select user_id, sum(amount_minor)::integer as net from public.ledger_entries
          where house_id = p_house and ledger_entries.month = v_month and kind in ('forfeit', 'cap_refund', 'share')
          group by user_id having sum(amount_minor) <> 0
        loop
          insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month)
          values (p_house, r.user_id, 'correction', -r.net, month_now)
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

CREATE OR REPLACE FUNCTION public.answer_swap(p_offer uuid, p_accept boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  o public.swap_offers;
  given public.assignments;
  taken public.assignments;
begin
  select * into o from public.swap_offers where id = p_offer for update;
  if o.id is null or o.asked_user_id <> me or not public.can(o.house_id, 'swaps:write_own') then
    raise exception 'not_found' using errcode = '42501';
  end if;
  if o.answer is not null or o.expires_at <= now() then
    raise exception 'swap_gone';
  end if;
  if not coalesce(p_accept, false) then
    update public.swap_offers set answer = 'declined', answered_at = now() where id = o.id;
    return;
  end if;
  select * into given from public.assignments where id = o.asker_assignment_id for update;
  select * into taken from public.assignments where id = o.asked_assignment_id for update;
  if given.id is null or taken.id is null or given.user_id <> o.asked_by or taken.user_id <> o.asked_user_id
     or given.done_at is not null or given.outcome is not null or given.absent_at is not null
     or taken.done_at is not null or taken.outcome is not null or taken.absent_at is not null then
    raise exception 'not_swappable';
  end if;
  update public.assignments set user_id = o.asked_user_id, reminder_count = 0 where id = given.id;
  update public.assignments set user_id = o.asked_by, reminder_count = 0 where id = taken.id;
  update public.swap_offers set answer = 'accepted', answered_at = now() where id = o.id;
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (o.house_id, 'swap_used', o.asked_by, taken.id,
          jsonb_build_object('gave', given.name, 'took', taken.name, 'with', o.asked_user_id, 'asked', true));
end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_john(p_assignment uuid, p_crew uuid[] DEFAULT NULL::uuid[], p_photo_path text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    insert into public.crew_members (job_id, user_id, assignment_id, house_id, is_helper, points, created_at)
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
    insert into public.crew_members (job_id, user_id, assignment_id, house_id, is_helper, points, created_at)
    select a.id, x, a.id, a.house_id, true, a.points::numeric / cardinality(people), tick
    from unnest(people) as x;
  end if;
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (a.house_id, 'covered', me, a.id,
          jsonb_build_object('name', a.name, 'points', a.points, 'photo', photo is not null, 'for', a.user_id, 'claimed', true)
          || case when cardinality(people) > 1 then jsonb_build_object('with', to_jsonb(array_remove(people, me))) else '{}' end);
  return cardinality(people);
end;
$function$;

CREATE OR REPLACE FUNCTION public.close_week(p_week uuid, p_members jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  w public.weeks;
  x jsonb;
  perk text;
  member uuid;
begin
  update public.weeks set closed_at = now()
  where id = p_week and closed_at is null
  returning * into w;
  if w.id is null then
    return false;
  end if;
  for x in select * from jsonb_array_elements(p_members) loop
    member := (x ->> 'user_id')::uuid;
    update public.members set streak = (x ->> 'streak')::smallint
    where house_id = w.house_id and user_id = member;
    for perk in select jsonb_array_elements_text(coalesce(x -> 'earn', '[]'::jsonb)) loop
      if perk = 'immunity' then
        update public.members set immunity_token_count = immunity_token_count + 1
        where house_id = w.house_id and user_id = member and immunity_token_count < 2;
      elsif perk = 'swap' then
        update public.members set swap_token_count = swap_token_count + 1
        where house_id = w.house_id and user_id = member and swap_token_count < 1;
      else
        continue;
      end if;
      if found then
        insert into public.events (house_id, kind, user_id, data)
        values (w.house_id, perk || '_earned', member,
                jsonb_build_object('streak', (x ->> 'streak')::int, 'week', w.starts_on));
      end if;
    end loop;
  end loop;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.end_away(p_away uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.away_periods;
  tz text;
  today date;
begin
  select * into a from public.away_periods where id = p_away for update;
  if a.id is null then
    return;
  end if;
  select timezone into tz from public.houses where id = a.house_id;
  today := (now() at time zone tz)::date;
  if a.ends_on < today then
    return;
  end if;

  update public.assignments
  set due_at = original_due_at, original_due_at = null, reminder_count = 0
  where house_id = a.house_id and user_id = a.user_id
    and done_at is null and outcome is null
    and original_due_at is not null and original_due_at > now()
    and (original_due_at at time zone tz)::date between greatest(a.starts_on, today) and a.ends_on;

  update public.assignments x
  set user_id = x.handed_from_user_id, excused = false, reminder_count = 0, handed_from_user_id = null, handed_by_away_period_id = null
  where x.handed_by_away_period_id = a.id
    and x.done_at is null and x.outcome is null and x.covered_by is null and x.absent_at is null
    and (x.due_at at time zone tz)::date >= today
    and ((x.user_id = x.handed_from_user_id and x.excused) or (x.user_id <> x.handed_from_user_id and not x.excused))
    and exists (select 1 from public.members m where m.house_id = x.house_id and m.user_id = x.handed_from_user_id);

  if a.starts_on >= today then
    delete from public.away_periods where id = a.id;
    update public.events set data = data || jsonb_build_object('cancelled', true)
    where house_id = a.house_id and kind = 'away' and data ->> 'away' = a.id::text;
  else
    update public.away_periods set ends_on = today - 1 where id = a.id;
    update public.events set data = data || jsonb_build_object('back_on', today)
    where house_id = a.house_id and kind = 'away' and data ->> 'away' = a.id::text;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.house_month(p_house uuid, p_month text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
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
      from public.week_shares s where s.week_id in (select id from recent)
    ), '[]'::jsonb),
    'totals', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'owed', b.owed, 'credited', b.credited,
                                          'start_balance', b.start_balance, 'standing', b.standing) order by b.user_id)
      from public.house_balances(p_house, h.this_week) b
    ), '[]'::jsonb)
  )
  from h;
$function$;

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
        'claimed', a.claimed, 'photo_path', a.photo_path, 'john_id', a.john_id, 'group_name', a.group_name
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

CREATE OR REPLACE FUNCTION public.house_today(p_house uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select public.check_can(p_house, 'house:read');
  with h as (
    select * from public.houses where id = p_house
  ),
  w as (
    select wk.id, wk.starts_on, wk.starts_at, wk.ends_at, wk.waiting, wk.ahead
    from public.weeks wk, h
    where wk.house_id = p_house and wk.starts_on = public.week_starts_on(now(), h.timezone, h.week_starts)
  ),
  -- This week's Johns by when they're due, then any still open from before
  -- (a flag, or one due late on its last day): it stays with whoever had it.
  dealt as (
    select a.*, 0 as part from public.assignments a join w on a.week_id = w.id
    union all
    select a.*, 1 as part from public.assignments a, w
    where a.house_id = p_house and a.week_id <> w.id and a.outcome is null
  )
  select jsonb_build_object(
    'house', to_jsonb(h),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'role', m.role, 'streak', m.streak, 'immunity_token_count', m.immunity_token_count,
        'swap_token_count', m.swap_token_count, 'suits_days', to_jsonb(m.suits_days), 'best_time', m.best_time, 'rather', m.rather,
        'moving_out_on', m.moving_out_on, 'signs_in', m.signs_in, 'born_year', m.born_year,
        'name', p.display_name, 'photo', p.avatar_url
      ) order by m.joined_at)
      from public.members m left join public.profiles p on p.id = m.user_id
      where m.house_id = p_house
    ), '[]'::jsonb),
    'week', (select to_jsonb(w) from w),
    'assignments', coalesce((
      select jsonb_agg(to_jsonb(d) - 'part' || jsonb_build_object(
        'every_weeks', j.every_weeks,
        'every_months', j.every_months,
        -- '' for a John with no kind; null when the John is gone.
        'kind_name', case when j.id is not null then coalesce(k.name, '') end,
        'kind_colour', k.colour,
        'crew', coalesce((
          select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'is_helper', c.is_helper, 'points', c.points))
          from public.crew_members c where c.assignment_id = d.id
        ), '[]'::jsonb)
      ) order by d.part, case when d.part = 0 then d.due_at end, d.id)
      from dealt d
      left join public.johns j on j.id = d.john_id
      left join public.john_kinds k on k.id = j.john_kind_id
    ), '[]'::jsonb),
    'disputes', case when exists (select 1 from w) then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'assignment_id', x.assignment_id, 'raised_by', x.raised_by, 'reason', x.reason,
        'closes_at', x.closes_at, 'photo_path', x.photo_path,
        'votes', coalesce((
          select jsonb_agg(jsonb_build_object('user_id', v.user_id, 'upholds', v.upholds))
          from public.dispute_votes v where v.dispute_id = x.id
        ), '[]'::jsonb)
      ) order by x.closes_at, x.id)
      from public.disputes x
      where x.house_id = p_house and x.resolution is null
    ), '[]'::jsonb) else '[]'::jsonb end,
    'on_call', coalesce((
      select jsonb_agg(jsonb_build_object(
        'john_id', o.john_id, 'user_id', o.user_id,
        'john', case when j.id is null then null else jsonb_build_object(
          'name', j.name, 'kind_name', coalesce(k.name, ''), 'kind_colour', k.colour,
          'needs_photo', j.needs_photo, 'archived_at', j.archived_at
        ) end
      ) order by o.john_id, o.user_id)
      from public.on_call_picks o join w on o.week_id = w.id
      left join public.johns j on j.id = o.john_id
      left join public.john_kinds k on k.id = j.john_kind_id
    ), '[]'::jsonb),
    'offers', case when exists (select 1 from w) then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'mine', s.asker_assignment_id, 'theirs', s.asked_assignment_id,
        'asked_by', s.asked_by, 'asked_user_id', s.asked_user_id, 'expires_at', s.expires_at
      ) order by s.expires_at, s.id)
      from public.swap_offers s
      where s.house_id = p_house and s.answer is null and s.expires_at > now()
    ), '[]'::jsonb) else '[]'::jsonb end,
    'moves', jsonb_build_object(
      'last_moved_out', (select max(e.created_at) from public.events e where e.house_id = p_house and e.kind = 'moved_out'),
      'last_joined', (select max(e.created_at) from public.events e where e.house_id = p_house and e.kind = 'joined')
    )
  )
  from h;
$function$;

CREATE OR REPLACE FUNCTION public.john_columns(p_house uuid, p_john jsonb, p_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'name', p_john ->> 'name',
    'points', (p_john ->> 'points')::smallint,
    'every_weeks', case when monthly then 1 else (p_john ->> 'everyWeeks')::smallint end,
    'every_months', case when monthly then (p_john ->> 'everyMonths')::smallint end,
    'week_of_month', case when monthly then (p_john ->> 'weekOfMonth')::smallint end,
    'anchor_month', case when monthly then coalesce(
      (p_john ->> 'anchorMonth')::int,
      public.first_john_month(p_at, h.timezone, h.week_starts, (p_john ->> 'weekOfMonth')::smallint, (p_john ->> 'dueWeekday')::smallint)
    ) end,
    'anchor_week', public.week_index_at(p_at, h.timezone, h.week_starts),
    'due_weekday', (p_john ->> 'dueWeekday')::smallint,
    'due_time', (p_john ->> 'dueTime')::time,
    'needs_photo', (p_john ->> 'needsPhoto')::boolean,
    'group_id', (p_john ->> 'groupId')::uuid,
    'kind', p_john ->> 'when',
    'respond_hours', (p_john ->> 'respondHours')::smallint,
    'per_week', (p_john ->> 'perWeek')::smallint,
    'crew_count', case when p_john ->> 'when' = 'on_call' then 1 else (p_john ->> 'crewCount')::smallint end,
    'keeps_day', p_john ->> 'when' <> 'on_call' and (p_john ->> 'keepsDay')::boolean,
    'pay_minor', (p_john ->> 'payMinor')::int,
    'min_age', (p_john ->> 'minAge')::smallint
  )
  from public.houses h,
       lateral (select (p_john ->> 'everyMonths') is not null and (p_john ->> 'weekOfMonth') is not null as monthly) m
  where h.id = p_house;
$function$;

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
        'per_week', j.per_week, 'crew_count', j.crew_count, 'keeps_day', j.keeps_day, 'pay_minor', j.pay_minor, 'min_age', j.min_age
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

CREATE OR REPLACE FUNCTION public.my_notifications()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('wants_reminders', p.wants_reminders, 'wants_checks', p.wants_checks, 'wants_flags', p.wants_flags, 'wants_deal', p.wants_deal,
                            'quiet_from', p.quiet_from, 'quiet_until', p.quiet_until, 'timezone', p.timezone)
  from public.notification_prefs p
  where p.user_id = (select auth.uid());
$function$;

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

  insert into public.week_shares (week_id, house_id, user_id, share)
  select w.id, j.house_id, s.id, round(j.points::numeric / cardinality(sharers), 2)
  from unnest(sharers) as s (id)
  on conflict (week_id, user_id) do update set share = public.week_shares.share + excluded.share;

  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (j.house_id, 'flagged', holder, flag,
          jsonb_build_object('name', j.name, 'by', p_by, 'due_at', p_at + make_interval(hours => j.respond_hours)));
  return flag;
end;
$function$;

CREATE OR REPLACE FUNCTION public.owner_delete_house(p_house uuid, p_reason text DEFAULT NULL::text, p_subject text DEFAULT NULL::text, p_body text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  h public.houses;
  sub text;
  people integer;
  msg uuid;
begin
  if not public.can_app('houses:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  select * into h from public.houses where id = p_house for update;
  if h.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if (p_subject is null) <> (p_body is null)
    or p_subject is not null and (char_length(btrim(p_subject)) not between 1 and 80 or char_length(btrim(p_body)) not between 1 and 500) then
    raise exception 'message_who' using errcode = 'P0001';
  end if;

  select b.stripe_subscription_id into sub from public.house_pass_billing b where b.house_id = h.id;
  select count(*) into people from public.members m where m.house_id = h.id;

  -- Told before it goes, while the house still says who lives there.
  if p_subject is not null then
    select count(*) into people from public.owner_message_people('house', null, h.id);
    if people > 0 then
      insert into public.owner_messages (sent_by, audience, house_id, subject, body, by_push, by_wall, by_email, people_count, wall_count)
      values (auth.uid(), 'house', h.id, btrim(p_subject), btrim(p_body), true, false, true, people, 0)
      returning id into msg;
      insert into public.owner_message_outbox (message_id, user_id)
      select msg, w.user_id from public.owner_message_people('house', null, h.id) w;
    end if;
  end if;

  insert into public.admin_audit (actor, action, target_kind, target_id, reason, before, after)
  values (
    auth.uid(), 'house.delete', 'house', h.id::text, nullif(btrim(coalesce(p_reason, '')), ''),
    jsonb_build_object(
      'name', h.name, 'kind', h.kind, 'people', people, 'created_at', h.created_at,
      'pass_plan', h.pass_plan, 'pass_ends_at', h.pass_ends_at, 'subscription', sub
    ),
    jsonb_build_object('told', msg is not null, 'message', msg)
  );

  delete from public.houses where id = h.id;

  return jsonb_build_object('name', h.name, 'people', people, 'subscription', sub, 'message', msg);
end;
$function$;

CREATE OR REPLACE FUNCTION public.owner_send_message(p_audience text, p_person uuid, p_house uuid, p_subject text, p_body text, p_push boolean, p_wall boolean, p_email boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  msg public.owner_messages;
  wall boolean := coalesce(p_wall, false) and p_audience in ('house', 'everyone');
  n integer;
  houses integer := 0;
begin
  if not public.can_app('messages:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if p_audience not in ('person', 'house', 'everyone', 'test') then
    raise exception 'message_audience' using errcode = 'P0001';
  end if;
  if p_audience = 'person' and p_person is null or p_audience = 'house' and p_house is null then
    raise exception 'message_who' using errcode = 'P0001';
  end if;
  -- A Wall is the whole house's: a message to one person never goes on it.
  if coalesce(p_wall, false) and p_audience = 'person' then
    raise exception 'message_wall_person' using errcode = 'P0001';
  end if;
  if not (coalesce(p_push, false) or wall or coalesce(p_email, false)) then
    raise exception 'message_no_way' using errcode = 'P0001';
  end if;

  select count(*) into n from public.owner_message_people(p_audience, p_person, p_house);
  if wall then
    select count(distinct m.house_id) into houses
    from public.members m
    where p_audience = 'everyone' or m.house_id = p_house;
  end if;
  if n = 0 and houses = 0 then
    raise exception 'message_nobody' using errcode = 'P0001';
  end if;

  insert into public.owner_messages (
    sent_by, audience, person_id, house_id, subject, body, by_push, by_wall, by_email, people_count, wall_count
  )
  values (
    auth.uid(), p_audience,
    case when p_audience = 'person' then p_person end,
    case when p_audience = 'house' then p_house end,
    btrim(p_subject), btrim(p_body),
    coalesce(p_push, false), wall, coalesce(p_email, false), n, houses
  )
  returning * into msg;

  if msg.by_push or msg.by_email then
    insert into public.owner_message_outbox (message_id, user_id)
    select msg.id, w.user_id from public.owner_message_people(p_audience, p_person, p_house) w;
  end if;

  if wall then
    insert into public.events (house_id, kind, data)
    select distinct m.house_id, 'jonz_message',
      jsonb_build_object('subject', msg.subject, 'body', msg.body, 'message', msg.id)
    from public.members m
    where p_audience = 'everyone' or m.house_id = p_house;
  end if;

  insert into public.admin_audit (actor, action, target_kind, target_id, after)
  values (
    auth.uid(),
    case when p_audience = 'test' then 'message.test' else 'message.send' end,
    'message', msg.id::text,
    jsonb_build_object(
      'audience', msg.audience, 'person', msg.person_id, 'house', msg.house_id,
      'subject', msg.subject, 'body', msg.body,
      'push', msg.by_push, 'wall', msg.by_wall, 'email', msg.by_email,
      'people', msg.people_count, 'walls', msg.wall_count
    )
  );

  return jsonb_build_object('id', msg.id, 'people_count', msg.people_count, 'wall_count', msg.wall_count);
end;
$function$;

CREATE OR REPLACE FUNCTION public.pass_on_johns(p_house uuid, p_user uuid, p_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  h public.houses;
  a public.assignments;
  pick public.on_call_picks;
  sharers uuid[];
  holder uuid;
  due_day date;
  handed integer := 0;
  excused integer := 0;
begin
  select * into h from public.houses where id = p_house;
  for a in
    select * from public.assignments x
    where x.house_id = p_house and x.user_id = p_user
      and x.done_at is null and x.absent_at is null and x.outcome is null and not x.excused
      and x.due_at > p_at
    order by x.due_at
    for update
  loop
    due_day := (a.due_at at time zone h.timezone)::date;
    select coalesce(array_agg(gm.user_id), '{}') into sharers
    from public.johns j join public.group_members gm on gm.group_id = j.group_id and gm.house_id = j.house_id
    where j.id = a.john_id;
    if cardinality(sharers) = 0 then
      select coalesce(array_agg(m.user_id), '{}') into sharers from public.members m where m.house_id = p_house;
    end if;

    select m.user_id into holder
    from public.members m
    where m.house_id = p_house and m.user_id = any (sharers) and m.user_id <> p_user
      -- Not someone who will have moved out by then.
      and (m.moving_out_on is null or m.moving_out_on > due_day)
      and not exists (
        select 1 from public.away_periods w
        where w.house_id = p_house and w.user_id = m.user_id and due_day between w.starts_on and w.ends_on
      )
      and not (a.job_id is not null and exists (
        select 1 from public.assignments y where y.job_id = a.job_id and y.user_id = m.user_id
      ))
    order by (
      select coalesce(sum(x.points), 0) from public.assignments x where x.week_id = a.week_id and x.user_id = m.user_id
    ), m.user_id
    limit 1;

    -- One that came from someone away keeps saying so: it still goes back to them if they cancel.
    if holder is null then
      update public.assignments
      set excused = true, handed_from_user_id = case when handed_by_away_period_id is null then p_user else handed_from_user_id end
      where id = a.id;
      excused := excused + 1;
    else
      update public.assignments
      set user_id = holder, reminder_count = 0,
          handed_from_user_id = case when handed_by_away_period_id is null then p_user else handed_from_user_id end
      where id = a.id;
      handed := handed + 1;
    end if;
  end loop;

  -- On call this week (or a week dealt ahead): whoever stays and has least
  -- that week is on call instead. With nobody, a flag finds its own holder.
  for pick in
    select oc.* from public.on_call_picks oc join public.weeks w on w.id = oc.week_id
    where oc.house_id = p_house and oc.user_id = p_user and w.ends_at > p_at
    for update of oc
  loop
    select coalesce(array_agg(gm.user_id), '{}') into sharers
    from public.johns j join public.group_members gm on gm.group_id = j.group_id and gm.house_id = j.house_id
    where j.id = pick.john_id;
    if cardinality(sharers) = 0 then
      select coalesce(array_agg(m.user_id), '{}') into sharers from public.members m where m.house_id = p_house;
    end if;
    select m.user_id into holder
    from public.members m
    where m.house_id = p_house and m.user_id = any (sharers) and m.user_id <> p_user
      and (m.moving_out_on is null or m.moving_out_on > (p_at at time zone h.timezone)::date)
    order by (
      select coalesce(sum(x.points), 0) from public.assignments x where x.week_id = pick.week_id and x.user_id = m.user_id
    ), m.user_id
    limit 1;
    if holder is null then
      delete from public.on_call_picks where week_id = pick.week_id and john_id = pick.john_id;
    else
      update public.on_call_picks set user_id = holder where week_id = pick.week_id and john_id = pick.john_id;
    end if;
  end loop;

  -- An ask to swap with someone who has gone can't be answered.
  delete from public.swap_offers
  where house_id = p_house and (asked_by = p_user or asked_user_id = p_user) and answer is null;

  return jsonb_build_object('handed', handed, 'excused', excused);
end;
$function$;

CREATE OR REPLACE FUNCTION public.plan_john(p_assignment uuid, p_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  a public.assignments;
  ends timestamptz;
begin
  select * into a from public.assignments where id = p_assignment for update;
  if a.id is null or not public.can(a.house_id, 'ticks:write_own') then
    raise exception 'not_found' using errcode = '42501';
  end if;
  if a.user_id <> me then
    raise exception 'not_your_john' using errcode = '42501';
  end if;
  if a.outcome is not null or a.done_at is not null or a.absent_at is not null then
    raise exception 'already_settled';
  end if;
  select w.ends_at into ends from public.weeks w where w.id = a.week_id;
  if p_at is not null and (p_at < now() - interval '5 minutes' or p_at > ends) then
    raise exception 'plan_time';
  end if;
  -- A new plan gets its own reminder.
  update public.assignments
  set planned_at = p_at, reminder_count = case when reminder_count = 3 then 0 else reminder_count end
  where id = p_assignment;
end;
$function$;

CREATE OR REPLACE FUNCTION public.raise_dispute(p_assignment uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  a public.assignments;
  h public.houses;
  checked uuid;
  dispute uuid;
begin
  select * into a from public.assignments where id = p_assignment;
  if a.id is null or not public.can(a.house_id, 'disputes:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  checked := public.checked_place(a);
  select * into a from public.assignments where id = checked for update;
  if coalesce(a.covered_by, a.user_id) = me or public.owns_covered(a, me) then
    raise exception 'own_john' using errcode = '42501';
  end if;
  select * into h from public.houses where id = a.house_id;
  if a.done_at is null or a.outcome is not null
     or now() >= a.done_at + make_interval(hours => h.dispute_hours) then
    raise exception 'not_disputable';
  end if;
  insert into public.disputes (assignment_id, house_id, raised_by, reason, tick_at, closes_at)
  values (a.id, a.house_id, me, btrim(p_reason), a.done_at,
          now() + make_interval(hours => greatest(h.dispute_hours, 12)))
  returning id into dispute;
  insert into public.dispute_votes (dispute_id, user_id, upholds) values (dispute, me, true);
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (a.house_id, 'disputed', me, a.id,
          jsonb_build_object('name', a.name, 'against', coalesce(a.covered_by, a.user_id), 'reason', btrim(p_reason)));
  return dispute;
exception
  when unique_violation then
    raise exception 'already_disputed';
end;
$function$;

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
            jsonb_build_object('name', a.name, 'done_at', a.done_at, 'late', new.kind = 'late', 'event', new.id));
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

CREATE OR REPLACE FUNCTION public.record_member_action()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      'immunity_token_count', old.immunity_token_count, 'swap_token_count', old.swap_token_count, 'start_balance', old.start_balance));
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.record_vote_action()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.disputes;
  a public.assignments;
begin
  if not public.recording() then
    return null;
  end if;
  select * into d from public.disputes where id = new.dispute_id;
  if d.raised_by = new.user_id then
    return null;
  end if;
  select * into a from public.assignments where id = d.assignment_id;
  insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, target_id, data)
  values (d.house_id, new.user_id, coalesce(a.covered_by, a.user_id), 'vote', a.id, d.id,
          jsonb_build_object('name', a.name, 'upholds', new.upholds));
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reset_reach(x house_actions)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ids uuid[];
  h public.houses;
begin
  if not public.can(x.house_id, 'history:write') then
    return null;
  end if;
  select * into h from public.houses where id = x.house_id;
  if exists (
    select 1 from public.month_closes c
    where c.house_id = x.house_id
      and c.month in (x.data ->> 'month', x.data ->> 'week_month', to_char(x.created_at at time zone h.timezone, 'YYYY-MM'))
  ) and x.data ->> 'what' <> 'letoff' then
    return null;
  end if;
  if x.data ->> 'what' = 'letoff' and exists (
    select 1 from public.month_closes c
    where c.house_id = x.house_id and c.month = to_char(x.created_at at time zone h.timezone, 'YYYY-MM')
  ) then
    return null;
  end if;
  select coalesce(array_agg((s ->> 'id')::uuid), '{}') into ids
  from jsonb_array_elements(x.data -> 'snapshot' -> 'assignments') s;
  if exists (
    select 1 from public.assignments a
    where (a.id = any (ids) or (x.data ->> 'what' in ('week', 'redeal') and a.week_id = x.target_id))
      and (a.done_at > x.created_at or a.flagged_at > x.created_at)
  ) then
    return null;
  end if;
  return 'admin';
end;
$function$;

CREATE OR REPLACE FUNCTION public.roll_call(p_assignment uuid, p_crew uuid[], p_photo_path text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.assignments := public.my_open_assignment(p_assignment);
  photo text := nullif(btrim(coalesce(p_photo_path, '')), '');
  job uuid := coalesce(a.job_id, a.id);
  people uuid[];
  total integer;
  absent uuid[];
  tick timestamptz := now();
begin
  if a.done_at is not null then
    raise exception 'already_done';
  end if;
  select coalesce(array_agg(distinct x), '{}') into people from unnest(p_crew) as x where x is not null;
  if not (a.user_id = any (people)) then
    raise exception 'not_in_crew';
  end if;
  if exists (
    select 1 from unnest(people) as x
    where not exists (select 1 from public.members m where m.house_id = a.house_id and m.user_id = x)
  ) then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  if a.needs_photo and photo is null and public.house_has_pass(a.house_id) then
    raise exception 'photo_required';
  end if;
  if photo is not null and photo not like a.house_id::text || '/' || a.id::text || '/%' then
    raise exception 'photo_path' using errcode = '22023';
  end if;

  -- The job's places, locked: two roll calls racing settle it once.
  perform 1 from public.assignments where a.job_id is not null and job_id = a.job_id for update;
  if exists (
    select 1 from public.assignments
    where a.job_id is not null and job_id = a.job_id and (done_at is not null or absent_at is not null)
  ) then
    raise exception 'already_done';
  end if;

  select coalesce(sum(p.points), 0) into total
  from public.assignments p
  where (p.id = a.id or (a.job_id is not null and p.job_id = a.job_id))
    and p.done_at is null and p.covered_by is null
    and ((p.outcome is null and not p.excused) or (p.excused and p.user_id = any (people)));

  update public.assignments p
  set done_at = tick, photo_path = case when p.id = a.id then photo end
  where (p.id = a.id or (a.job_id is not null and p.job_id = a.job_id))
    and p.outcome is null and p.done_at is null and not p.excused
    and p.user_id = any (people);

  with left_off as (
    update public.assignments p
    set absent_at = tick
    where a.job_id is not null and p.job_id = a.job_id
      and p.outcome is null and p.done_at is null and p.absent_at is null and not p.excused
      and not (p.user_id = any (people))
    returning p.user_id
  )
  select coalesce(array_agg(user_id), '{}') into absent from left_off;

  insert into public.crew_members (job_id, user_id, assignment_id, house_id, is_helper, points, created_at)
  select job, x, a.id, a.house_id,
         not exists (
           select 1 from public.assignments p
           where (p.id = a.id or (a.job_id is not null and p.job_id = a.job_id))
             and p.user_id = x and (p.done_at = tick or p.excused)
         ),
         total::numeric / cardinality(people), tick
  from unnest(people) as x;

  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (
    a.house_id,
    case when tick > a.due_at then 'late' else 'done' end,
    a.user_id,
    a.id,
    jsonb_build_object(
      'name', a.name, 'points', a.points, 'photo', photo is not null,
      'with', to_jsonb(array_remove(people, a.user_id)), 'absent', to_jsonb(absent), 'total', total
    )
  );
  return cardinality(people);
end;
$function$;

CREATE OR REPLACE FUNCTION public.start_away(p_user uuid, p_starts date, p_ends date, p_note text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := p_user;
  h public.houses;
  today date;
  away_id uuid;
  departure timestamptz;
  moved integer := 0;
  handed integer := 0;
  excused integer := 0;
  a public.assignments;
  sharers uuid[];
  holder uuid;
  soon boolean;
begin
  select houses.* into h
  from public.houses join public.members m on m.house_id = houses.id
  where m.user_id = me;
  if h.id is null then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  today := (now() at time zone h.timezone)::date;
  if p_starts is null or p_ends is null or p_starts < today then
    raise exception 'away_in_past';
  end if;
  if p_ends < p_starts then
    raise exception 'away_backwards';
  end if;
  if p_ends - p_starts > 91 then
    raise exception 'away_too_long';
  end if;
  if exists (
    select 1 from public.away_periods
    where house_id = h.id and user_id = me and starts_on <= p_ends and ends_on >= p_starts
  ) then
    raise exception 'away_overlaps';
  end if;

  insert into public.away_periods (house_id, user_id, starts_on, ends_on, note)
  values (h.id, me, p_starts, p_ends, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into away_id;

  departure := (p_starts::timestamp at time zone h.timezone) - interval '1 minute';
  soon := departure < now() + interval '12 hours';

  if not soon then
    update public.assignments x
    set original_due_at = coalesce(x.original_due_at, x.due_at), due_at = departure, reminder_count = 0
    where x.house_id = h.id and x.user_id = me
      and x.done_at is null and x.outcome is null and x.job_id is null
      and (x.due_at at time zone h.timezone)::date between p_starts and p_ends
      and x.due_at > departure;
    get diagnostics moved = row_count;
  end if;

  for a in
    select * from public.assignments x
    where x.house_id = h.id and x.user_id = me
      and x.done_at is null and x.absent_at is null and x.outcome is null and not x.excused
      and (x.due_at at time zone h.timezone)::date between p_starts and p_ends
      and x.due_at > now()
      and (soon or x.job_id is not null)
    order by x.due_at
    for update
  loop
    select coalesce(array_agg(gm.user_id), '{}') into sharers
    from public.johns j join public.group_members gm on gm.group_id = j.group_id and gm.house_id = j.house_id
    where j.id = a.john_id;
    if cardinality(sharers) = 0 then
      select array_agg(m.user_id) into sharers from public.members m where m.house_id = h.id;
    end if;

    select s.id into holder
    from unnest(sharers) as s (id)
    where s.id <> me
      and not exists (
        select 1 from public.away_periods w
        where w.house_id = h.id and w.user_id = s.id
          and (a.due_at at time zone h.timezone)::date between w.starts_on and w.ends_on
      )
      and not (a.job_id is not null and exists (
        select 1 from public.assignments y where y.job_id = a.job_id and y.user_id = s.id
      ))
    order by (
      select coalesce(sum(x.points), 0) from public.assignments x where x.week_id = a.week_id and x.user_id = s.id
    ), s.id
    limit 1;

    if holder is null then
      update public.assignments set excused = true, handed_from_user_id = me, handed_by_away_period_id = away_id where id = a.id;
      excused := excused + 1;
    else
      update public.assignments set user_id = holder, reminder_count = 0, handed_from_user_id = me, handed_by_away_period_id = away_id where id = a.id;
      handed := handed + 1;
    end if;
  end loop;
  moved := moved + handed + excused;

  insert into public.events (house_id, kind, user_id, data)
  values (h.id, 'away', me, jsonb_build_object(
    'away', away_id, 'starts_on', p_starts, 'ends_on', p_ends, 'moved', moved,
    'handed', handed, 'excused', excused));
  return moved;
end;
$function$;

CREATE OR REPLACE FUNCTION public.start_house_from(p_from uuid, p_name text, p_timezone text, p_currency text, p_week_starts smallint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  house uuid;
begin
  if not exists (
    select 1 from public.moves
    where user_id = me and from_house_id = p_from and how is null and left_at > now() - interval '90 days'
  ) then
    raise exception 'not_your_move' using errcode = '42501';
  end if;
  house := public.create_house(
    p_name, p_timezone, p_currency, p_week_starts,
    (select h.kind from public.houses h where h.id = p_from)
  );
  update public.houses n set pocket_cap_minor = o.pocket_cap_minor
  from public.houses o
  where n.id = house and o.id = p_from and o.kind = 'family';
  delete from public.john_kinds where house_id = house;
  insert into public.john_kinds (house_id, name, colour, position, preset)
  select house, k.name, k.colour, k.position, k.preset
  from public.john_kinds k
  where k.house_id = p_from;
  insert into public.johns (
    house_id, name, john_kind_id, points, every_weeks, anchor_week, every_months, anchor_month,
    week_of_month, due_weekday, due_time, needs_photo, kind, respond_hours, per_week, crew_count, keeps_day, pay_minor
  )
  select house, j.name, nk.id, j.points, j.every_weeks, j.anchor_week, j.every_months, j.anchor_month,
    j.week_of_month, j.due_weekday, j.due_time, j.needs_photo, j.kind, j.respond_hours, j.per_week, j.crew_count, j.keeps_day, j.pay_minor
  from public.johns j
  left join public.john_kinds ok on ok.id = j.john_kind_id
  left join public.john_kinds nk on nk.house_id = house and nk.name = ok.name
  where j.house_id = p_from and j.archived_at is null
  order by j.created_at;
  update public.moves set how = 'copied'
  where user_id = me and to_house_id = house;
  return house;
end;
$function$;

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
            case when x.kind = 'flag' then null else x.assignment_id end,
            jsonb_build_object('by', me, 'what', x.kind, 'name', x.data ->> 'name', 'action', x.id));
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.undo_latest(p_kind text, p_about uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.require_user();
  found_id uuid;
begin
  select id into found_id from public.house_actions
  where done_by = me and kind = p_kind and undone_at is null
    and (p_about is null or assignment_id = p_about or target_id = p_about or subject_user_id = p_about)
  order by created_at desc limit 1;
  if found_id is null then
    raise exception 'cannot_undo';
  end if;
  perform public.undo_action(found_id);
  return found_id;
end;
$function$;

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
    -- Still this tick (not struck and ticked again), not under dispute, not covered.
    if a.done_at is distinct from (x.data ->> 'done_at')::timestamptz or a.covered_by is not null or open_dispute then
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
    update public.weeks set skipped_at = (snap ->> 'skipped_at')::timestamptz,
      skipped_by = case when snap ->> 'skipped_at' is null then null else skipped_by end
    where id = x.target_id;
  end if;

  delete from public.events where id = (x.data ->> 'event')::uuid;
  perform public.recount_streaks(x.house_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.use_immunity(p_assignment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  update public.members set immunity_token_count = immunity_token_count - 1
  where house_id = a.house_id and user_id = a.user_id and immunity_token_count > 0;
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
    set user_id = holder, handed_from_user_id = a.user_id, reminder_count = 0,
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
$function$;

CREATE OR REPLACE FUNCTION public.use_swap(p_mine uuid, p_theirs uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  update public.members set swap_token_count = swap_token_count - 1
  where house_id = mine.house_id and user_id = mine.user_id and swap_token_count > 0;
  if not found then
    raise exception 'no_swap';
  end if;
  update public.assignments set user_id = theirs.user_id, reminder_count = 0 where id = mine.id;
  update public.assignments set user_id = mine.user_id, reminder_count = 0 where id = theirs.id;
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (mine.house_id, 'swap_used', mine.user_id, theirs.id,
          jsonb_build_object('gave', mine.name, 'took', theirs.name, 'with', theirs.user_id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.wipe_house_data(p_house uuid, p_by uuid, p_everything boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  set streak = 0, immunity_token_count = 0, swap_token_count = 0, start_balance = 0
  where house_id = p_house;
  select count(*) into people from public.members where house_id = p_house;

  update public.houses set first_dealt_at = null where id = p_house;

  insert into public.events (house_id, kind, user_id, data)
  values (p_house, 'started_over', p_by, jsonb_build_object('everything', p_everything));

  return jsonb_build_object('weeks', weeks, 'people', people);
end;
$function$;
