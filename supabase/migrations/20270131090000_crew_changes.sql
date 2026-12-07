-- Changing who did a John afterwards (docs/specs/claims.md, "Changing who
-- did it", Glyn's pick 7 Dec 2026): while a tick is being checked, whoever
-- did it changes who helped, anyone named on it adds others or takes
-- themselves off, and anyone else says they helped; an admin changes who
-- did any John until its month's money is split. The time it was done
-- never changes. Each change is a house_actions row (History, Undo) and a
-- post on the Wall.

alter table public.events drop constraint events_kind_check;
alter table public.events add constraint events_kind_check check (kind = any (array[
  'started_over', 'rules', 'kind_changed', 'pocket_paid', 'okayed', 'not_yet', 'jonz_message', 'moved_out',
  'moving_out', 'reset', 'undone', 'joined', 'done', 'late', 'missed', 'disputed', 'upheld', 'rejected',
  'immunity_earned', 'immunity_used', 'swap_earned', 'swap_used', 'week_dealt', 'month_closed', 'paid', 'away',
  'flagged', 'covered', 'crew'
]));

alter table public.house_actions drop constraint house_actions_kind_check;
alter table public.house_actions add constraint house_actions_kind_check check (kind = any (array[
  'reset', 'tick', 'cover', 'flag', 'swap', 'immunity', 'dispute', 'vote', 'payment', 'away', 'role', 'remove', 'crew'
]));

-- Who did a John, as it stands: its crew, or whoever ticked it alone.
create function public.crew_of(p_assignment uuid)
returns table (user_id uuid, is_helper boolean, points numeric)
language sql
stable
set search_path = ''
as $$
  select c.user_id, c.is_helper, c.points
  from public.assignments a join public.crew_members c on c.job_id = coalesce(a.job_id, a.id)
  where a.id = p_assignment
  union all
  select coalesce(a.covered_by, a.user_id), false, a.points::numeric
  from public.assignments a
  where a.id = p_assignment and a.done_at is not null
    and not exists (select 1 from public.crew_members c where c.job_id = coalesce(a.job_id, a.id));
$$;

comment on function public.crew_of(uuid) is
  'Who did a ticked John and the points each earns: its crew_members rows, or whoever ticked it alone.';
revoke all on function public.crew_of(uuid) from public, anon, authenticated;
grant execute on function public.crew_of(uuid) to service_role;

-- Writes a John's crew again: its points split evenly between p_people, the
-- ones in p_doers did it and the rest helped (a claim's are all helpers, as
-- claim_john writes them). A John done by one alone keeps no rows.
create function public.write_crew(a public.assignments, p_people uuid[], p_doers uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  job uuid := coalesce(a.job_id, a.id);
  place uuid;
  at timestamptz;
  total numeric;
begin
  select min(c.created_at), sum(c.points), (array_agg(c.assignment_id))[1] into at, total, place
  from public.crew_members c where c.job_id = job;
  delete from public.crew_members where job_id = job;
  if cardinality(p_people) > 1 or a.job_id is not null then
    insert into public.crew_members (job_id, user_id, assignment_id, house_id, is_helper, points, created_at)
    select job, x, coalesce(place, a.id), a.house_id, a.claimed or not (x = any (p_doers)),
           coalesce(total, a.points::numeric) / cardinality(p_people), coalesce(at, a.done_at)
    from unnest(p_people) as x;
  end if;
end;
$$;

comment on function public.write_crew(public.assignments, uuid[], uuid[]) is
  'Writes who did a John again, its points split evenly; no rows for a John done by one alone.';
revoke all on function public.write_crew(public.assignments, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.write_crew(public.assignments, uuid[], uuid[]) to service_role;

-- A tick being checked, by anyone in the house. Whoever did it (its ticker,
-- the holders of a job, whoever claimed it) stays on it: taking them off is
-- Undo, or an admin's change. They add and take off helpers; a helper adds
-- others and takes themselves off; anyone else adds only themselves.
create function public.change_crew(p_assignment uuid, p_crew uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
  a public.assignments;
  job uuid;
  doer uuid;
  before_people uuid[];
  doers uuid[];
  people uuid[];
  added uuid[];
  removed uuid[];
  before_rows jsonb;
  how text;
  event uuid;
begin
  select * into a from public.assignments where id = p_assignment for update;
  if a.id is null or not public.can(a.house_id, 'ticks:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  if a.done_at is null or a.excused or a.absent_at is not null then
    raise exception 'not_done';
  end if;
  if a.outcome is not null then
    raise exception 'already_settled';
  end if;
  if exists (select 1 from public.disputes where assignment_id = a.id and resolution is null) then
    raise exception 'disputed';
  end if;
  job := coalesce(a.job_id, a.id);
  doer := coalesce(a.covered_by, a.user_id);
  perform 1 from public.crew_members where job_id = job for update;
  -- Each place a roll call ticked is its own row; the crew is keyed by its job.
  if a.job_id is not null and not exists (select 1 from public.crew_members where job_id = job and assignment_id = a.id) then
    raise exception 'not_found';
  end if;

  select coalesce(array_agg(c.user_id), '{}'),
         coalesce(array_agg(c.user_id) filter (where not c.is_helper or c.user_id = a.covered_by), '{}')
  into before_people, doers
  from public.crew_of(a.id) c;
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into before_rows from public.crew_members c where c.job_id = job;
  select coalesce(array_agg(x order by n), '{}') into people
  from (select x, min(n) as n from unnest(p_crew) with ordinality as t(x, n) where x is not null group by x) s;

  if exists (
    select 1 from unnest(people) as x
    where not exists (select 1 from public.members m where m.house_id = a.house_id and m.user_id = x)
  ) then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  select coalesce(array_agg(x), '{}') into added from unnest(people) as x where not (x = any (before_people));
  select coalesce(array_agg(x), '{}') into removed from unnest(before_people) as x where not (x = any (people));
  if cardinality(added) + cardinality(removed) = 0 then
    raise exception 'no_change';
  end if;
  if exists (select 1 from unnest(doers) as d where not (d = any (people))) then
    raise exception 'doer_stays';
  end if;
  if not (me = any (doers)) then
    if me = any (before_people) then
      if exists (select 1 from unnest(removed) as r where r <> me) then
        raise exception 'only_yourself' using errcode = '42501';
      end if;
    elsif added <> array[me] or cardinality(removed) > 0 then
      raise exception 'only_yourself' using errcode = '42501';
    end if;
  end if;
  -- Someone its roll call left off disputes it instead: their place is a miss, not a helper's.
  if a.job_id is not null and exists (
    select 1 from public.assignments p where p.job_id = a.job_id and p.user_id = any (added)
  ) then
    raise exception 'holders_stay';
  end if;

  perform public.write_crew(a, people, doers);

  -- How the Wall and History say it: you helped, you came off, or who you added or took off.
  how := case
    when added = array[me] and cardinality(removed) = 0 then 'joined'
    when removed = array[me] and cardinality(added) = 0 then 'left'
    when cardinality(removed) = 0 then 'added'
    when cardinality(added) = 0 then 'removed'
    else 'changed' end;
  insert into public.events (house_id, kind, user_id, assignment_id, data)
  values (a.house_id, 'crew', me, a.id,
          jsonb_build_object('name', a.name, 'for', doer, 'how', how, 'added', to_jsonb(added),
                             'removed', to_jsonb(removed), 'crew', to_jsonb(people)))
  returning id into event;
  insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
  values (a.house_id, me, doer, 'crew', a.id,
          jsonb_build_object('name', a.name, 'how', how, 'added', to_jsonb(added), 'removed', to_jsonb(removed),
                             'done_at', a.done_at, 'event', event, 'before', before_rows));
  return cardinality(people);
end;
$$;

comment on function public.change_crew(uuid, uuid[]) is
  'Changes who did a ticked John while it''s being checked: whoever did it changes its helpers, a helper adds others or comes off, anyone else says they helped.';
revoke all on function public.change_crew(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.change_crew(uuid, uuid[]) to authenticated;

-- An admin's change to who did a John (admin_reset's 'crew'), from p_target
-- {assignment, crew}: the first in crew did it. Without its holder it's
-- someone else's, a claim if done before its cover opened and a cover after
-- (claims.md), and once settled its result follows, as the clock would
-- have settled it. A job's holders stay as its roll call left them. Refused
-- once its month's money is split.
create function public.reset_crew(p_actor uuid, p_house uuid, p_target jsonb, p_forfeits jsonb, p_apply boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
  lid bigint;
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
  if not public.month_open(p_house, a.due_at) then
    raise exception 'month_shared';
  end if;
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
  select coalesce(-sum(amount_minor), 0)::integer into old_forfeit
  from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
  new_forfeit := case
    when a.outcome is null then old_forfeit
    when new_outcome = 'late' then coalesce((p_forfeits ->> 'late')::integer, 0)
    when new_outcome = 'covered' then coalesce((p_forfeits ->> 'missed')::integer, 0)
    else 0 end;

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
      'correction', false,
      'nothing', nothing
    );
  end if;
  if nothing then
    raise exception 'nothing_to_reset';
  end if;

  snapshot := jsonb_build_object(
    'assignments', jsonb_build_array(to_jsonb(a)),
    'ledger', coalesce((select jsonb_agg(to_jsonb(l)) from public.ledger_entries l
                        where l.assignment_id = a.id and l.kind = 'forfeit'), '[]'::jsonb),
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
  if a.outcome is not null and old_forfeit <> new_forfeit then
    delete from public.ledger_entries where assignment_id = a.id and kind = 'forfeit';
    if new_forfeit > 0 then
      insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month, assignment_id, counterparty_user_id)
      values (p_house, a.user_id, 'forfeit', -new_forfeit, month_of, a.id,
              case when a.outcome = 'covered' then a.covered_by end)
      returning id into lid;
    end if;
  elsif a.outcome = 'covered' then
    update public.ledger_entries set counterparty_user_id = a.covered_by where assignment_id = a.id and kind = 'forfeit';
  end if;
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
$$;

comment on function public.reset_crew(uuid, uuid, jsonb, jsonb, boolean) is
  'admin_reset''s crew: an admin changes who did a John until its month''s money is split; without its holder it''s a claim or a cover.';
revoke all on function public.reset_crew(uuid, uuid, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.reset_crew(uuid, uuid, jsonb, jsonb, boolean) to service_role;

-- admin_reset hands 'crew' to reset_crew; the rest is as it was.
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
  if p_kind = 'crew' then
    -- Who did one John: its own function (reset_crew), with the same preview and History.
    return public.reset_crew(p_actor, p_house, p_target, p_forfeits, p_apply);
  end if;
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

-- Undo: a change to who did a John, while it still stands as it left it.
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

  if x.kind in ('tick', 'cover', 'flag', 'swap', 'immunity', 'crew') then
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
  when 'crew' then
    -- Still as it left it: the same tick, not under dispute, and nobody has changed who did it since.
    if a.done_at is distinct from (x.data ->> 'done_at')::timestamptz or open_dispute
       or exists (
         select 1 from public.house_actions y
         where y.assignment_id = x.assignment_id and y.kind in ('crew', 'reset')
           and y.created_at > x.created_at and y.undone_at is null
       ) then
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
  when 'crew' then
    -- Back to who did it before, and its post goes.
    delete from public.crew_members where job_id = coalesce(a.job_id, a.id);
    insert into public.crew_members
    select r.* from jsonb_populate_recordset(null::public.crew_members, x.data -> 'before') r;
    delete from public.events where id = (x.data ->> 'event')::uuid;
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
    update public.weeks set skipped_at = (snap ->> 'skipped_at')::timestamptz,
      skipped_by = case when snap ->> 'skipped_at' is null then null else skipped_by end
    where id = x.target_id;
  end if;

  delete from public.events where id = (x.data ->> 'event')::uuid;
  perform public.recount_streaks(x.house_id);
end;
$function$;
