-- One ledger, part 4 of 4 (docs/specs/one-ledger.md): the old stored rows go,
-- a copy kept. Glyn asked on 9 December 2026 for this now, not a month on.
--
-- Since parts 3a to 3c (8 December 2026) the ledger works out every point
-- and penny from what happened, and nothing reads these:
-- - the money rows worked out at the time (ledger_entries of kind forfeit,
--   cap_refund, share and correction): only payments stay. On the live
--   database that is 14 forfeits, 1 cap refund and 2 shares; 2 payments stay.
-- - pocket money earned (pocket_earnings): the table goes. It has no rows on
--   the live database.
-- - what an engine from before the ledger still sends: deal_week's p_shares,
--   admin_reset's and reset_crew's p_forfeits, close_month's p_entries.
--
-- The rows go into the archive schema first (archive.ledger_entries,
-- archive.pocket_earnings), which nothing in Jonz reads or can reach.
--
-- What stays: a week dealt before 8 December 2026 keeps the shares its deal
-- worked out (week_shares, week_group_shares). Those are what happened: its
-- Johns don't keep who shared them, so they can't be worked out again.
-- Nothing writes them now but an Undo putting back a week it re-dealt.
--
-- Deploy order: the engine stops sending the old arguments in the same PR.
-- In the few minutes one side runs ahead of the other, an engine from before
-- can't deal a week or close a month; nothing does either until the week
-- starting 14 December 2026, and resets haven't sent p_forfeits since part 3b.

-- --- The copies ---------------------------------------------------------------------------

create schema archive;
comment on schema archive is 'Copies of rows Jonz no longer reads, kept as they were: nothing in the app reads or writes them.';
revoke all on schema archive from public, anon, authenticated;

create table archive.ledger_entries as
select l.*, now() as archived_at from public.ledger_entries l where l.kind <> 'payment';
alter table archive.ledger_entries add primary key (id);
comment on table archive.ledger_entries is
  'The money rows worked out at the time (forfeit, cap_refund, share, correction), as public.ledger_entries kept them until 9 December 2026 (one ledger, part 4).';
alter table archive.ledger_entries enable row level security;
revoke all on archive.ledger_entries from public, anon, authenticated;

create table archive.pocket_earnings as
select e.*, now() as archived_at from public.pocket_earnings e;
alter table archive.pocket_earnings add primary key (assignment_id);
comment on table archive.pocket_earnings is
  'Pocket money earned, as public.pocket_earnings kept it until 9 December 2026 (one ledger, part 4).';
alter table archive.pocket_earnings enable row level security;
revoke all on archive.pocket_earnings from public, anon, authenticated;

-- --- Only payments in ledger_entries ------------------------------------------------------

drop index public.ledger_entries_assignment_id_forfeit_key;
drop index public.ledger_entries_month_close_key;
delete from public.ledger_entries where kind <> 'payment';
alter table public.ledger_entries drop constraint ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check check (kind = 'payment');
comment on table public.ledger_entries is
  'Payments between people: each is two rows, the payer''s and the one paid. The ledger works out the rest (house_ledger). Until 9 December 2026 it also kept the money worked out at the time; those rows are in archive.ledger_entries.';

-- --- pocket_earnings goes -----------------------------------------------------------------

drop table public.pocket_earnings;

-- --- Only what the engine sends now -------------------------------------------------------

drop function public.deal_week(uuid, date, timestamptz, timestamptz, jsonb, jsonb, boolean, jsonb, jsonb);
create function public.deal_week(p_house uuid, p_starts_on date, p_starts_at timestamptz, p_ends_at timestamptz, p_assignments jsonb, p_replace boolean default false, p_on_call jsonb default '[]'::jsonb, p_state jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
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
    -- Each John's sharers go with it; a week dealt before 8 December 2026 drops the shares it kept.
    delete from public.assignments where week_id = week;
    delete from public.week_shares where week_id = week;
    delete from public.week_group_shares where week_id = week;
    delete from public.on_call_picks where week_id = week;
  end if;

  -- Each John with who shares its points (john_sharers): the week's share is their sum.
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

comment on function public.deal_week(uuid, date, timestamptz, timestamptz, jsonb, boolean, jsonb, jsonb) is
  'Saves a week''s deal: each John with who shares its points (john_sharers), who is on call, and the deal''s state.';
revoke all on function public.deal_week(uuid, date, timestamptz, timestamptz, jsonb, boolean, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.deal_week(uuid, date, timestamptz, timestamptz, jsonb, boolean, jsonb, jsonb) to service_role;

drop function public.admin_reset(uuid, uuid, text, jsonb, jsonb, boolean);
drop function public.reset_crew(uuid, uuid, jsonb, jsonb, boolean);
create function public.reset_crew(p_actor uuid, p_house uuid, p_target jsonb, p_apply boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  h public.houses;
  a public.assignments;
  w public.weeks;
  j public.johns;
  people uuid[];
  before_people uuid[];
  holders uuid[];
  doer uuid;
  holder_in boolean;
  new_covered uuid;
  new_claimed boolean;
  new_outcome text;
  old_forfeit integer;
  new_forfeit integer;
  month_of text;
  bumps jsonb := '{}'::jsonb;
  told uuid[];
  r record;
  person uuid;
  each numeric;
  nothing boolean;
  snapshot jsonb;
  event uuid;
  action uuid;
  closed boolean;
  old_to uuid[];
  new_to uuid[];
  moves boolean;
  revised public.assignments;
begin
  select * into h from public.houses where id = p_house;
  select * into a from public.assignments
  where id = (p_target ->> 'assignment')::uuid and house_id = p_house for update;
  if a.id is null then
    raise exception 'not_found';
  end if;
  if a.done_at is null or a.excused or a.absent_at is not null then
    raise exception 'not_done';
  end if;
  if exists (select 1 from public.disputes where assignment_id = a.id and resolution is null) then
    raise exception 'disputed';
  end if;
  month_of := to_char(a.due_at at time zone h.timezone, 'YYYY-MM');
  -- Once its month's money is split, what changes is that month's money, owed at once.
  closed := not public.month_open(p_house, a.due_at);
  select * into w from public.weeks where id = a.week_id;
  select * into j from public.johns where id = a.john_id;

  select coalesce(array_agg(x order by n), '{}') into people
  from (
    select (t.x)::uuid as x, min(t.n) as n
    from jsonb_array_elements_text(coalesce(p_target -> 'crew', '[]'::jsonb)) with ordinality as t(x, n)
    group by t.x
  ) s;
  if cardinality(people) = 0 then
    raise exception 'nobody' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(people) as x
    where not exists (select 1 from public.members m where m.house_id = p_house and m.user_id = x)
  ) then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  perform 1 from public.crew_members where job_id = coalesce(a.job_id, a.id) for update;
  select coalesce(array_agg(c.user_id), '{}') into before_people from public.crew_of(a.id) c;

  if a.job_id is not null then
    -- Its places stay as the roll call left them: only who helped changes.
    select coalesce(array_agg(c.user_id), '{}') into holders
    from public.crew_members c where c.job_id = a.job_id and not c.is_helper;
    if exists (select 1 from unnest(holders) as x where not (x = any (people)))
       or exists (select 1 from public.assignments p where p.job_id = a.job_id and p.user_id = any (people) and not (p.user_id = any (holders))) then
      raise exception 'holders_stay';
    end if;
  end if;

  holder_in := a.user_id = any (people);
  if holder_in then
    doer := a.user_id;
    new_covered := null;
    new_claimed := false;
  else
    if a.job_id is not null or a.flagged_by is not null or j.kind = 'on_call' then
      raise exception 'cannot_claim';
    end if;
    doer := people[1];
    new_covered := doer;
    new_claimed := a.done_at < public.cover_opens_at(a, w.ends_at, h.cover_grace_hours);
  end if;
  holders := case when a.job_id is not null then holders else array[doer] end;

  -- Its result follows whoever did it, as settling would have.
  new_outcome := case
    when a.outcome is null then null
    when new_covered is not null then case when new_claimed then 'claimed' else 'covered' end
    when a.done_at <= a.due_at then 'done'
    else 'late' end;
  -- What it costs, and who gets it, by the rules when it was due (forfeit_of).
  revised := a;
  revised.covered_by := new_covered;
  revised.claimed := new_claimed;
  revised.outcome := new_outcome;
  old_forfeit := public.forfeit_of(a);
  new_forfeit := public.forfeit_of(revised);
  old_to := public.forfeit_to(a);
  new_to := public.forfeit_to(revised);
  moves := old_forfeit <> new_forfeit or (old_forfeit <> 0 and old_to is distinct from new_to);

  -- The tally: each person's points before and after, and the holder's forfeit.
  for r in select c.user_id, c.points from public.crew_of(a.id) c loop
    bumps := public.reset_bump(bumps, r.user_id, 'points', -r.points);
  end loop;
  each := (select coalesce(sum(c.points), a.points::numeric) from public.crew_of(a.id) c) / cardinality(people);
  foreach person in array people loop
    bumps := public.reset_bump(bumps, person, 'points', round(each, 2));
  end loop;
  if old_forfeit <> new_forfeit then
    bumps := public.reset_bump(bumps, a.user_id, 'forfeit', old_forfeit - new_forfeit);
  end if;
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into bumps
  from jsonb_each(bumps) as e(k, v)
  where abs(coalesce((v ->> 'points')::numeric, 0)) >= 0.005 or coalesce((v ->> 'forfeit')::integer, 0) <> 0;
  select coalesce(array_agg(distinct t), '{}') into told
  from unnest(before_people || people || a.user_id) as t where t <> p_actor;
  nothing := (select coalesce(array_agg(x order by x), '{}') from unnest(people) x)
               = (select coalesce(array_agg(x order by x), '{}') from unnest(before_people) x)
             and new_covered is not distinct from a.covered_by;

  if not p_apply then
    return jsonb_build_object(
      'kind', 'crew',
      'week', jsonb_build_object('id', w.id, 'starts_on', w.starts_on, 'starts_at', w.starts_at, 'ends_at', w.ends_at),
      'month', month_of,
      'people', bumps,
      'told', to_jsonb(told),
      'reopened', 0,
      'past_due', 0,
      'flags', 0,
      'disputes', 0,
      'correction', closed and moves,
      'nothing', nothing
    );
  end if;
  if nothing then
    raise exception 'nothing_to_reset';
  end if;

  snapshot := jsonb_build_object(
    'assignments', jsonb_build_array(to_jsonb(a)),
    'crew', coalesce((select jsonb_agg(to_jsonb(c)) from public.crew_members c
                      where c.job_id = coalesce(a.job_id, a.id)), '[]'::jsonb),
    'disputes', '[]'::jsonb,
    'votes', '[]'::jsonb,
    'events', '[]'::jsonb,
    'shares', '[]'::jsonb
  );

  update public.assignments
  set covered_by = new_covered, claimed = new_claimed, outcome = new_outcome,
      changed_by = p_actor, changed_at = now()
  where id = a.id
  returning * into a;
  perform public.write_crew(a, people, holders);
  perform public.recount_streaks(p_house);

  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (p_house, 'reset', p_actor, a.id,
          jsonb_build_object('what', 'crew', 'name', a.name, 'subject', a.user_id, 'crew', to_jsonb(people)))
  returning id into event;
  insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, target_id, data)
  values (p_house, p_actor, a.user_id, 'reset', a.id, null,
          jsonb_build_object('what', 'crew', 'name', a.name, 'crew', to_jsonb(people), 'month', month_of,
                             'week_month', to_char(w.starts_at at time zone h.timezone, 'YYYY-MM'), 'event', event,
                             'added', '[]'::jsonb, 'told', to_jsonb(told), 'snapshot', snapshot))
  returning id into action;
  return jsonb_build_object('action', action, 'told', to_jsonb(told));
end;
$function$;

comment on function public.reset_crew(uuid, uuid, jsonb, boolean) is
  'admin_reset''s crew: an admin changes who did a John; without its holder it''s a claim or a cover; the ledger works the money out again, also in a month already split.';
revoke all on function public.reset_crew(uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.reset_crew(uuid, uuid, jsonb, boolean) to service_role;

create function public.admin_reset(p_actor uuid, p_house uuid, p_kind text, p_target jsonb, p_apply boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  h public.houses;
  w public.weeks;
  a public.assignments;
  revised public.assignments;
  target public.assignments;
  v_outcome text;
  month_of text;
  closed boolean;
  people jsonb := '{}'::jsonb;
  told uuid[] := '{}';
  ids uuid[] := '{}';
  flag_ids uuid[] := '{}';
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
begin
  select * into h from public.houses where id = p_house;
  if h.id is null or not public.user_can(p_house, p_actor, 'history:write') then
    raise exception 'admins_only' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('johns.members:' || p_house::text, 0));
  if p_kind = 'crew' then
    -- Who did one John: its own function (reset_crew), with the same preview and History.
    return public.reset_crew(p_actor, p_house, p_target, p_apply);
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
    -- Every John the month charged for (house_ledger_fees).
    select coalesce(array_agg(distinct f.assignment_id), '{}') into ids
    from public.house_ledger_fees(p_house) f where f.month = v_month;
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
      -- What the new result costs by the rules when it was due (nothing in a month let off).
      revised := a;
      revised.outcome := v_outcome;
      revised.covered_by := null;
      new_forfeit := public.forfeit_of(revised);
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
    -- The tally is the month's fees, per person.
    people := '{}'::jsonb;
    declare
      r record;
    begin
      for r in
        select f.user_id, sum(f.fee)::integer as amount from public.house_ledger_fees(p_house) f
        where f.month = v_month group by f.user_id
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
    -- Its money follows its result, in its own month (split or not).
    a := target;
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
    delete from public.events where assignment_id = a.id and kind in ('missed', 'covered')
      and v_outcome <> 'missed';
  elsif p_kind in ('person_week', 'week', 'redeal') then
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
    -- A skipped week's Johns cost nothing (rule_fee).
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
    -- Its fees are handed back in that month, split or not (house_ledger_fees).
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
                             'added', '[]'::jsonb, 'told', to_jsonb(told), 'snapshot', snapshot))
  returning id into action;

  return jsonb_build_object('action', action, 'told', to_jsonb(told));
end;
$function$;

comment on function public.admin_reset(uuid, uuid, text, jsonb, boolean) is
  'An admin puts a result, a week or a month''s forfeits right: what it would change (a preview), or done (p_apply), with Undo in History.';
revoke all on function public.admin_reset(uuid, uuid, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.admin_reset(uuid, uuid, text, jsonb, boolean) to service_role;

drop function public.close_month(uuid, text, jsonb);
create function public.close_month(p_house uuid, p_month text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  inserted text;
begin
  insert into public.month_closes (house_id, month) values (p_house, p_month)
  on conflict do nothing
  returning month into inserted;
  if inserted is null then
    return false;
  end if;
  insert into public.events (house_id, kind, data)
  values (p_house, 'month_closed', jsonb_build_object('month', p_month));
  return true;
end;
$function$;

comment on function public.close_month(uuid, text) is
  'The clock closes a month: its date only. The ledger splits its money from the facts (house_ledger_months).';
revoke all on function public.close_month(uuid, text) from public, anon, authenticated;
grant execute on function public.close_month(uuid, text) to service_role;
