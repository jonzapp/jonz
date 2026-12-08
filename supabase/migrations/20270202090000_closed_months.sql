-- An admin changes any John in history, its month's money split or not
-- (Glyn, 8 December 2026: "an admin should be able to change anything in
-- history even if closed, then if money has already been paid it will auto
-- adjust like it would in Splitwise based on what's been settled up").
--
-- Before, a change to a month whose money was split went in as a
-- correction in the month that was open, owed only once that one was
-- split too, and Change who did it was refused (month_shared). Now the
-- difference goes into the John's own month: what anyone owes moves at
-- once, and payments already made stay as they were, as Splitwise does
-- when an old expense changes. The money is put right against what its
-- holder pays for it as it stands, earlier changes included, so changing
-- the same John twice doesn't count the first twice; and a month an admin
-- let everyone off after it was split keeps its money as the let-off left
-- it. Undo still ends once the month's money is split: change it again.

-- --- Money for one John ------------------------------------------------------

-- What a John's holder pays for it as it stands: its forfeit, with every
-- change made to it after its month's money was split.
create function public.forfeit_of(a public.assignments)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(-sum(l.amount_minor), 0)::integer
  from public.ledger_entries l
  where l.assignment_id = a.id and l.user_id = a.user_id and l.kind in ('forfeit', 'correction');
$$;

comment on function public.forfeit_of(public.assignments) is
  'What a John''s holder pays for it as it stands: its forfeit and any change since its month''s money was split.';
revoke all on function public.forfeit_of(public.assignments) from public, anon, authenticated;
grant execute on function public.forfeit_of(public.assignments) to service_role;

-- Who gets a John's forfeit: whoever covered it, everyone who did a
-- Together John its holder didn't turn up for, or (null) the whole house.
create function public.forfeit_to(a public.assignments)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select case
    when a.outcome = 'covered' then array[a.covered_by]
    when a.absent_at is not null then (
      select array_agg(c.user_id order by c.user_id) from public.crew_members c where c.job_id = a.job_id
    )
  end;
$$;

comment on function public.forfeit_to(public.assignments) is
  'Who gets a John''s forfeit: its coverer, the people who did a Together John without its holder, or null for the whole house.';
revoke all on function public.forfeit_to(public.assignments) from public, anon, authenticated;
grant execute on function public.forfeit_to(public.assignments) to service_role;

-- Money moved after a month was split: p_amount to p_user (less than
-- nothing: from them), the other way between p_to, or with p_to null
-- between everyone else (add_correction). Each side's rows name the other;
-- they sum to nothing. Gives the rows' ids.
create function public.correct_money(p_house uuid, p_user uuid, p_amount integer, p_to uuid[], p_month text, p_assignment uuid)
returns bigint[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  them uuid[];
  ids bigint[] := '{}';
  n integer;
  base integer;
  extra integer;
  i integer := 0;
  o uuid;
  lid bigint;
begin
  if p_amount = 0 then
    return ids;
  end if;
  if p_to is null then
    return public.add_correction(p_house, p_user, p_amount, p_month, p_assignment);
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into them from unnest(p_to) as x where x is not null and x <> p_user;
  n := cardinality(them);
  if n = 0 then
    return ids;
  end if;
  insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month, assignment_id, counterparty_user_id, doers)
  values (p_house, p_user, 'correction', p_amount, p_month, p_assignment,
          case when n = 1 then them[1] end, case when n > 1 then them end)
  returning id into lid;
  ids := ids || lid;
  base := abs(p_amount) / n;
  extra := abs(p_amount) - base * n;
  foreach o in array them loop
    i := i + 1;
    if base + (case when i <= extra then 1 else 0 end) = 0 then
      continue;
    end if;
    insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month, assignment_id, counterparty_user_id)
    values (p_house, o, 'correction', -sign(p_amount)::integer * (base + case when i <= extra then 1 else 0 end),
            p_month, p_assignment, p_user)
    returning id into lid;
    ids := ids || lid;
  end loop;
  return ids;
end;
$$;

comment on function public.correct_money(uuid, uuid, integer, uuid[], text, uuid) is
  'Moves money after a month was split: to one person, from whoever p_to names, or from everyone else; the rows sum to nothing.';
revoke all on function public.correct_money(uuid, uuid, integer, uuid[], text, uuid) from public, anon, authenticated;
grant execute on function public.correct_money(uuid, uuid, integer, uuid[], text, uuid) to service_role;

-- A John changed after its month's money was split, put right in that
-- month: what its holder pays as it stands (p_before) goes back to whoever
-- got it, and p_new, what they pay now (p_after), to whoever gets it now.
-- One line each way when it goes to the same people.
create function public.correct_forfeit(p_house uuid, p_before public.assignments, p_after public.assignments, p_new integer, p_month text)
returns bigint[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  old integer := public.forfeit_of(p_before);
  old_to uuid[] := public.forfeit_to(p_before);
  new_to uuid[] := public.forfeit_to(p_after);
begin
  if old_to is not distinct from new_to then
    return public.correct_money(p_house, p_before.user_id, old - p_new, old_to, p_month, p_before.id);
  end if;
  return public.correct_money(p_house, p_before.user_id, old, old_to, p_month, p_before.id)
      || public.correct_money(p_house, p_before.user_id, -p_new, new_to, p_month, p_before.id);
end;
$$;

comment on function public.correct_forfeit(uuid, public.assignments, public.assignments, integer, text) is
  'Puts a John''s money right in its own month once that month is split: its forfeit as it stands goes back, and the new one is paid.';
revoke all on function public.correct_forfeit(uuid, public.assignments, public.assignments, integer, text) from public, anon, authenticated;
grant execute on function public.correct_forfeit(uuid, public.assignments, public.assignments, integer, text) to service_role;

-- --- Who did it: now any John, its money split or not -------------------------

-- An admin's change to who did a John (admin_reset's 'crew'), from p_target
-- {assignment, crew}: the first in crew did it. Without its holder it's
-- someone else's, a claim if done before its cover opened and a cover after
-- (claims.md), and once settled its result follows, as the clock would
-- have settled it. A job's holders stay as its roll call left them. Once
-- its month's money is split, the money that moves goes into that month.
CREATE OR REPLACE FUNCTION public.reset_crew(p_actor uuid, p_house uuid, p_target jsonb, p_forfeits jsonb, p_apply boolean)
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
  closed boolean;
  let_off boolean;
  old_to uuid[];
  new_to uuid[];
  moves boolean;
  before public.assignments;
  added bigint[] := '{}';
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
  -- Once its month's money is split, what changes goes into that month (correct_forfeit).
  closed := not public.month_open(p_house, a.due_at);
  let_off := closed and exists (select 1 from public.month_let_offs l where l.house_id = p_house and l.month = month_of);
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
  old_forfeit := public.forfeit_of(a);
  new_forfeit := case
    when a.outcome is null or let_off then old_forfeit
    when new_outcome = 'late' then coalesce((p_forfeits ->> 'late')::integer, 0)
    when new_outcome = 'covered' then coalesce((p_forfeits ->> 'missed')::integer, 0)
    else 0 end;
  old_to := public.forfeit_to(a);
  new_to := case when new_outcome = 'covered' then array[new_covered] end;
  moves := a.outcome is not null and not let_off
           and (old_forfeit <> new_forfeit or (old_forfeit <> 0 and old_to is distinct from new_to));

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
    'ledger', coalesce((select jsonb_agg(to_jsonb(l)) from public.ledger_entries l
                        where l.assignment_id = a.id and l.kind = 'forfeit'), '[]'::jsonb),
    'crew', coalesce((select jsonb_agg(to_jsonb(c)) from public.crew_members c
                      where c.job_id = coalesce(a.job_id, a.id)), '[]'::jsonb),
    'disputes', '[]'::jsonb,
    'votes', '[]'::jsonb,
    'events', '[]'::jsonb,
    'shares', '[]'::jsonb
  );

  before := a;
  update public.assignments
  set covered_by = new_covered, claimed = new_claimed, outcome = new_outcome,
      changed_by = p_actor, changed_at = now()
  where id = a.id
  returning * into a;
  if closed then
    if moves then
      added := public.correct_forfeit(p_house, before, a, new_forfeit, month_of);
    end if;
  elsif a.outcome is not null and old_forfeit <> new_forfeit then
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
                             'added', to_jsonb(added), 'told', to_jsonb(told), 'snapshot', snapshot))
  returning id into action;
  return jsonb_build_object('action', action, 'told', to_jsonb(told));
end;
$$;

comment on function public.reset_crew(uuid, uuid, jsonb, jsonb, boolean) is
  'admin_reset''s crew: an admin changes who did a John; without its holder it''s a claim or a cover; once its month''s money is split, what moves goes into that month.';

-- --- Every other change to a John: its money into its own month --------------

-- admin_reset as it was, but a month whose money is split takes the
-- difference itself (correct_forfeit), not the month that's open, against
-- what its holder pays as it stands; and Let everyone off hands a split
-- month's money back in that month.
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
  sharers uuid[];
  s uuid;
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
    sharers := public.flag_sharers(a.john_id);
    foreach s in array sharers loop
      people := public.reset_bump(people, s, 'points', round(a.points::numeric / greatest(cardinality(sharers), 1), 2));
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
