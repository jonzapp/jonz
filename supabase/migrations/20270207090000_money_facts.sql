-- One ledger for points and money, part 3b of 4 (docs/specs/one-ledger.md):
-- only facts are written, for money.
--
-- Until now each penny was a row kept by hand: settling wrote each late or
-- missed John's forfeit with what the rules said that day, closing a month
-- wrote its cap refunds and shares, and every admin change, undo, claim and
-- let-off deleted, rewrote or corrected those rows. Since part 2 nothing
-- reads them: the ledger works each month out from the facts (house_ledger_
-- fees, house_ledger_months). Now nothing writes them either. A John's fee
-- is what the house's rules said when it was due (rule_fee); a month closes
-- with only its date; an admin change, an undo or a let-off changes the fact
-- (the John's result, the week skipped, the month let off) and the money
-- follows. Payments stay as they are: they are facts.
--
-- Two things now read the same everywhere, as the admin changes made them:
--   * A month let off is let off whenever it was, also after its money was
--     split: its fees are handed back in that month and what anyone paid
--     stays paid, Splitwise-style.
--   * A skipped week's Johns cost nothing, also ones already settled late
--     or missed when it was skipped.
--
-- An engine from before this (while Vercel and Supabase catch up with each
-- other) still sends forfeits, closing entries and the fees for a reset; they
-- are ignored. The rows already written stay until part 4, a month on, which
-- drops them with a copy kept, with admin_reset's p_forfeits and close_month's
-- p_entries.

-- --- What a John costs ---------------------------------------------------------------------

create function public.rule_fee(a public.assignments)
returns integer
language sql
stable
set search_path = ''
as $$
  select case
    when a.outcome is null or a.outcome not in ('late', 'missed', 'covered') then 0
    when exists (select 1 from public.weeks w where w.id = a.week_id and w.skipped_at is not null) then 0
    -- As core's hasPass: Founding, or a Pass that hadn't ended (one with no end date isn't one).
    when not (r.pass_plan = 'founding' or coalesce(r.pass_ends_at > a.due_at, false)) then 0
    when a.outcome = 'late' then r.late_forfeit_minor
    else r.missed_forfeit_minor
  end
  from public.house_rule_at(a.house_id, a.due_at) r;
$$;

comment on function public.rule_fee(public.assignments) is
  'What a John''s result costs its holder by the house''s rules and House Pass when it was due: late, missed or covered, in a week that wasn''t skipped.';
revoke all on function public.rule_fee(public.assignments) from public, anon, authenticated;
grant execute on function public.rule_fee(public.assignments) to service_role;

create or replace function public.forfeit_of(a public.assignments)
returns integer
language sql
stable
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.month_let_offs l
      where l.house_id = a.house_id
        and l.month = to_char(a.due_at at time zone (public.house_rule_at(a.house_id, a.due_at)).timezone, 'YYYY-MM')
    ) then 0
    else coalesce(public.rule_fee(a), 0)
  end;
$$;

comment on function public.forfeit_of(public.assignments) is
  'What a John''s holder pays for it as it stands: its fee (rule_fee), or nothing in a month let off.';

create or replace function public.house_ledger_fees(p_house uuid)
returns table (assignment_id uuid, user_id uuid, due_at timestamptz, month text, fee integer, to_user_ids uuid[], let_off boolean)
language sql
stable
set search_path = ''
as $$
  with fees as (
    select a.id, a.user_id, a.due_at,
      to_char(a.due_at at time zone r.timezone, 'YYYY-MM') as month,
      coalesce(public.rule_fee(a), 0) as fee,
      public.forfeit_to(a) as to_user_ids
    from public.assignments a
    cross join lateral public.house_rule_at(a.house_id, a.due_at) r
    where a.house_id = p_house and a.outcome in ('late', 'missed', 'covered')
  )
  select f.id, f.user_id, f.due_at, f.month, f.fee, f.to_user_ids,
    exists (select 1 from public.month_let_offs l where l.house_id = p_house and l.month = f.month)
  from fees f
  where f.fee > 0;
$$;

comment on function public.house_ledger_fees(uuid) is
  'What each settled John of the house costs (rule_fee), and whether its month was let off.';

-- --- Settling and closing a month write only facts ---------------------------------------

create or replace function public.settle_assignments(p_items jsonb)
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

create or replace function public.close_month(p_house uuid, p_month text, p_entries jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

-- --- Admin changes change the fact; the money follows ------------------------------------

create or replace function public.admin_reset(p_actor uuid, p_house uuid, p_kind text, p_target jsonb, p_forfeits jsonb DEFAULT '{}'::jsonb, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

create or replace function public.reset_crew(p_actor uuid, p_house uuid, p_target jsonb, p_forfeits jsonb, p_apply boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    delete from public.assignments where week_id = x.target_id and not (id = any (ids));
    delete from public.on_call_picks where week_id = x.target_id;
    insert into public.on_call_picks select * from jsonb_populate_recordset(null::public.on_call_picks, snap -> 'on_call');
  end if;

  -- Money follows the facts put back: a let-off month is charged again.
  if x.data ->> 'what' = 'letoff' then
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

-- --- Claims and Undo: nothing to delete ----------------------------------------------------

create or replace function public.claim_next_turn(p_john uuid, p_week uuid, p_crew uuid[] DEFAULT NULL::uuid[], p_photo_path text DEFAULT NULL::text)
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
    if public.forfeit_of(a) > 0 and not public.month_open(a.house_id, a.due_at) then
      raise exception 'month_shared';
    end if;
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

create or replace function public.undo_action(p_action uuid)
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
      -- Back to open, and with it whatever its result cost; the engine
      -- settles it again from here (missed, if its John has closed).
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

create or replace function public.undo_reach(x house_actions)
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
    month_ok := public.month_open(x.house_id, a.due_at);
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

-- --- Nothing corrects money by hand any more ----------------------------------------------

drop function public.correct_forfeit(uuid, public.assignments, public.assignments, integer, text);
drop function public.correct_money(uuid, uuid, integer, uuid[], text, uuid);
drop function public.add_correction(uuid, uuid, integer, text, uuid);
-- It set the rows kept by hand against the ledger; there are no new rows to check.
drop function public.ledger_check(uuid, date);

comment on table public.ledger_entries is
  'Payments between housemates (kind payment). Its other kinds (forfeit, cap_refund, share, correction) were written before 9 December 2026 and nothing reads them; part 4 of the ledger drops them.';
comment on function public.settle_assignments(jsonb) is
  'The clock settles Johns: each one''s result, and a missed event. What a result costs is worked out from it (rule_fee).';
comment on function public.close_month(uuid, text, jsonb) is
  'The clock closes a month: its date only (p_entries is ignored). The ledger splits its money from the facts (house_ledger_months).';
