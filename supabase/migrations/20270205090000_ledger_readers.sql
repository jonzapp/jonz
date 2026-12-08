-- One ledger for points and money, part 2 of 4 (docs/specs/one-ledger.md).
--
-- Every reader moves over to the ledger: the reads keep their shapes on the
-- outside, and inside they come from the ledger, so the deal, House, the
-- Track record, the month sheet, the Stake, Settle up, Ask Jonz and the MCP
-- can never disagree. Nothing is written differently yet (part 3).
--
--   house_ledger_points     the points lines alone (a week's share, the part
--                           let off, each John's work), the one place points
--                           are worked out
--   house_ledger_standings  each person's points as at a day, from those
--   house_ledger_money      each person's money by month and still owed
--   house_balances          now the standings, as the deal has always read them
--   house_stake             now the ledger's money lines, in the rows it gave
--   house_record            also carries each John's and week's points lines,
--                           for the Track record's Where it comes from
--   confirm_payment         what's owed, from the ledger

-- --- Points ------------------------------------------------------------------------------

-- The points lines, as house_balances added them up until now, in weeks that
-- weren't skipped:
--   dealt          a week's share of the Johns dealt (minus), as the deal wrote it (week_shares)
--   share_let_off  the part of that share let off with Johns an admin let off or skipped
--   a John         its points to whoever did it (its holder, coverer or claimer, or its
--                  crew); a row for its holder too, at 0 when the work wasn't theirs
create function public.house_ledger_points(p_house uuid)
returns table (line_id text, week_id uuid, week_on date, assignment_id uuid, user_id uuid, points numeric)
language sql
stable
set search_path = ''
as $$
  with wk as (
    select w.id, w.starts_on from public.weeks w where w.house_id = p_house and w.skipped_at is null
  ),
  totals as (
    select s.week_id, sum(s.share) as total from public.week_shares s join wk on wk.id = s.week_id group by s.week_id
  ),
  excused as (
    select a.week_id, sum(a.points)::numeric as points
    from public.assignments a join wk on wk.id = a.week_id
    where a.covered_by is null and (a.excused or a.outcome is not distinct from 'excused')
    group by a.week_id
  ),
  places as (
    select a.id, a.user_id, a.covered_by, a.outcome, a.excused, a.absent_at, a.job_id, a.points, a.week_id, wk.starts_on as week_on
    from public.assignments a join wk on wk.id = a.week_id
    where a.house_id = p_house
  ),
  moved as (
    -- The holder, at 0 unless the work below is theirs.
    select p.id, p.user_id, 0::numeric as points from places p
    union all
    -- The work, to whoever did it: not for a miss or a let-off, nor when they're on its crew.
    select p.id, coalesce(p.covered_by, p.user_id), p.points::numeric
    from places p
    where (p.covered_by is not null or p.outcome is distinct from 'missed')
      and (p.covered_by is not null or not (p.excused or p.outcome is not distinct from 'excused'))
      and p.absent_at is null
      and not exists (
        select 1 from public.crew_members c where c.job_id = coalesce(p.job_id, p.id) and c.user_id = coalesce(p.covered_by, p.user_id)
      )
    union all
    -- A John done together or with help: each of its crew their part.
    select c.assignment_id, c.user_id, c.points
    from public.crew_members c join places p on p.id = c.assignment_id
  )
  select 'dealt:' || s.week_id, s.week_id, wk.starts_on, null::uuid, s.user_id, -s.share::numeric
  from public.week_shares s join wk on wk.id = s.week_id
  union all
  select 'share_let_off:' || s.week_id, s.week_id, wk.starts_on, null, s.user_id, s.share * least(1, e.points / t.total)
  from public.week_shares s
  join wk on wk.id = s.week_id
  join totals t on t.week_id = s.week_id and t.total > 0
  join excused e on e.week_id = s.week_id and e.points > 0
  union all
  select 'john:' || m.id, p.week_id, p.week_on, m.id, m.user_id, sum(m.points)
  from moved m join places p on p.id = m.id
  group by m.id, m.user_id, p.week_id, p.week_on;
$$;

comment on function public.house_ledger_points(uuid) is 'The points lines of the house''s ledger: each week''s share, the part let off, and each John''s work.';
revoke all on function public.house_ledger_points(uuid) from public, anon, authenticated;
grant execute on function public.house_ledger_points(uuid) to service_role;

-- Each person's points as at p_before (the start of a week): their share
-- and the work they did in the weeks before it, and their standing against
-- the people at home that week, as the deal reads it. Everyone who lives
-- here, and anyone who left with a share or work behind them (no standing).
create function public.house_ledger_standings(p_house uuid, p_before date)
returns table (user_id uuid, lives_here boolean, start_balance numeric, share numeric, done numeric, standing numeric)
language sql
stable
set search_path = ''
as $$
  with pts as (
    select p.user_id,
      -sum(p.points) filter (where p.assignment_id is null) as share,
      sum(p.points) filter (where p.assignment_id is not null) as done
    from public.house_ledger_points(p_house) p
    where p.week_on < p_before
    group by p.user_id
  ),
  people as (
    select coalesce(x.user_id, m.user_id) as user_id, coalesce(x.share, 0) as share, coalesce(x.done, 0) as done,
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
    from pts x
    full join (select * from public.members where house_id = p_house) m on m.user_id = x.user_id
  ),
  level as (
    -- The average the deal goes by: the people home that week, or everyone when nobody is.
    select coalesce(
      (select avg(p.start_balance + p.done - p.share) from people p where p.home and p.start_balance is not null),
      (select avg(p.start_balance + p.done - p.share) from people p where p.lives_here and p.start_balance is not null),
      0) as average
  )
  select p.user_id, p.lives_here, p.start_balance, p.share, p.done,
    case
      when not p.lives_here then null
      when p.start_balance is null then 0
      else p.start_balance + p.done - p.share - l.average
    end
  from people p
  cross join level l;
$$;

comment on function public.house_ledger_standings(uuid, date) is 'Each person''s points as at the start of a week, from the ledger''s points lines.';
revoke all on function public.house_ledger_standings(uuid, date) from public, anon, authenticated;
grant execute on function public.house_ledger_standings(uuid, date) to service_role;

-- --- Money -------------------------------------------------------------------------------

-- Each person's money: what each month comes to for them (split or, for
-- the month in hand, as if it were split now), and what's still owed:
-- every split month plus payments.
create function public.house_ledger_money(p_house uuid)
returns table (user_id uuid, months jsonb, still_owed bigint)
language sql
stable
set search_path = ''
as $$
  with month_net as (
    select m.user_id, m.month, m.closed_at is not null as closed, sum(m.cap_back + m.share - m.charged) as net
    from public.house_ledger_months(p_house) m
    group by m.user_id, m.month, m.closed_at
  ),
  nets as (
    select n.user_id, jsonb_object_agg(n.month, n.net order by n.month) filter (where n.net <> 0) as months,
           sum(n.net) filter (where n.closed) as owed
    from month_net n group by n.user_id
  ),
  paid as (
    select l.user_id, sum(l.amount_minor) as money
    from public.ledger_entries l
    where l.house_id = p_house and l.kind = 'payment'
    group by l.user_id
  )
  select coalesce(n.user_id, p.user_id), coalesce(n.months, '{}'::jsonb), (coalesce(n.owed, 0) + coalesce(p.money, 0))::bigint
  from nets n
  full join paid p on p.user_id = n.user_id;
$$;

comment on function public.house_ledger_money(uuid) is 'Each person''s money by month and still owed, from the ledger.';
revoke all on function public.house_ledger_money(uuid) from public, anon, authenticated;
grant execute on function public.house_ledger_money(uuid) to service_role;

-- --- The whole ledger, on top of those ---------------------------------------------------

-- Every line of the house's ledger, one row for each person a line moves:
-- the points lines (house_ledger_points) with each John's fee on its
-- holder's row, then a month let off, the cap back and the split, and
-- payments. A John in a skipped week has no points but keeps its fee.
create or replace function public.house_ledger_rows(p_house uuid)
returns table (line_id text, kind text, at timestamptz, week_on date, month text, assignment_id uuid, john_id uuid, john_name text, user_id uuid, points numeric, money_minor bigint)
language sql
stable
set search_path = ''
as $$
  with pts as (select * from public.house_ledger_points(p_house)),
  fees as (select * from public.house_ledger_fees(p_house)),
  months as (select * from public.house_ledger_months(p_house)),
  johns as (
    select coalesce(x.assignment_id, f.assignment_id) as id, coalesce(x.user_id, f.user_id) as user_id,
           coalesce(x.points, 0) as points, -coalesce(f.fee, 0)::bigint as money
    from (select * from pts where pts.assignment_id is not null) x
    full join fees f on f.assignment_id = x.assignment_id and f.user_id = x.user_id
  )
  -- A week's shares.
  select p.line_id, split_part(p.line_id, ':', 1), w.starts_at, p.week_on, null::text, null::uuid, null::uuid, null::text,
         p.user_id, p.points, 0::bigint
  from pts p join public.weeks w on w.id = p.week_id
  where p.assignment_id is null
  -- Each John.
  union all
  select 'john:' || a.id,
    case
      when a.covered_by is not null then case when a.claimed then 'claimed' else 'covered' end
      when a.outcome = 'missed' then 'missed'
      when a.excused or a.outcome = 'excused' then 'let_off'
      when a.outcome is null then 'open'
      when a.outcome = 'late' then 'late'
      else 'done'
    end,
    coalesce(a.done_at, a.absent_at, a.settled_at, a.due_at),
    w.starts_on,
    f.month, a.id, a.john_id, a.name, j.user_id, j.points, j.money
  from johns j
  join public.assignments a on a.id = j.id
  left join public.weeks w on w.id = a.week_id and w.skipped_at is null
  left join fees f on f.assignment_id = a.id
  -- Months.
  union all
  select 'month_let_off:' || f.month, 'month_let_off', l.created_at, null, f.month, null, null, null,
         f.user_id, 0, sum(f.fee)::bigint
  from fees f
  join public.month_let_offs l on l.house_id = p_house and l.month = f.month
  where f.let_off
  group by f.month, l.created_at, f.user_id
  union all
  select 'cap_back:' || m.month, 'cap_back', m.closed_at, null, m.month, null, null, null, m.user_id, 0, m.cap_back
  from months m where m.closed_at is not null and m.cap_back > 0
  union all
  select 'split:' || m.month, 'split', m.closed_at, null, m.month, null, null, null, m.user_id, 0, m.share
  from months m where m.closed_at is not null and m.share > 0
  -- Payments: the payer's row (+) names the payee; both rows are one line.
  union all
  select 'payment:' || coalesce(
           case when l.amount_minor > 0 then l.id end,
           (select min(o.id) from public.ledger_entries o
            where o.house_id = l.house_id and o.kind = 'payment' and o.created_at = l.created_at
              and o.user_id = l.counterparty_user_id and o.amount_minor = -l.amount_minor),
           l.id)::text,
         'payment', l.created_at, null, l.month, null, null, null, l.user_id, 0, l.amount_minor
  from public.ledger_entries l
  where l.house_id = p_house and l.kind = 'payment';
$$;

-- Each person's totals as at p_before: their points (house_ledger_standings)
-- and their money (house_ledger_money). Someone who left keeps where they
-- started, from when they left.
create or replace function public.house_ledger_people(p_house uuid, p_before date)
returns table (user_id uuid, lives_here boolean, start_balance numeric, share numeric, done numeric, standing numeric, months jsonb, still_owed bigint)
language sql
stable
set search_path = ''
as $$
  select coalesce(s.user_id, mo.user_id),
    coalesce(s.lives_here, false),
    coalesce(s.start_balance, (select pm.start_balance from public.past_members pm
                               where pm.house_id = p_house and pm.user_id = coalesce(s.user_id, mo.user_id)
                                 and not coalesce(s.lives_here, false)
                               order by pm.left_at desc limit 1)),
    coalesce(s.share, 0), coalesce(s.done, 0), s.standing,
    coalesce(mo.months, '{}'::jsonb), coalesce(mo.still_owed, 0)
  from public.house_ledger_standings(p_house, p_before) s
  full join public.house_ledger_money(p_house) mo on mo.user_id = s.user_id;
$$;

-- --- The reads that were there before, now from the ledger -------------------------------

-- Each person's points owed and done over every week before one, where they
-- started and their standing (below zero is behind), as the deal reads it:
-- the ledger's standings. Signed-in people need weeks:read; the server (the
-- clock's deal) reads it as itself.
create or replace function public.house_balances(p_house uuid, p_before date)
returns table (user_id uuid, owed numeric, credited numeric, start_balance numeric, standing numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and (p_house is null or not public.can(p_house, 'weeks:read')) then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  return query
  select s.user_id, s.share, s.done, s.start_balance, s.standing
  from public.house_ledger_standings(p_house, p_before) s
  -- A house with no weeks yet has nothing to sum.
  where exists (select 1 from public.weeks w where w.house_id = p_house);
end;
$$;

comment on function public.house_balances(uuid, date) is
  'Each person''s points owed and done over every week before one, where they started and their standing: the ledger''s standings.';

-- The house's money as the Stake reads it: the ledger's money lines in the
-- rows it has always given (a forfeit for each late or missed John, unless
-- its month was let off before its split; the cap back and the split of each
-- split month; payments), newest first, and the months split.
create or replace function public.house_stake(p_house uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.check_can(p_house, 'payments:read');
  with lines as (
    select 'forfeit' as kind, f.user_id, -f.fee::bigint as amount, f.month,
      case when a.outcome = 'covered' then a.covered_by end as counterparty,
      case when a.outcome <> 'covered' then f.to_user_ids end as doers,
      coalesce(a.settled_at, a.due_at) as at, 1 as sort, a.id as assignment_id
    from public.house_ledger_fees(p_house) f
    join public.assignments a on a.id = f.assignment_id
    where not f.let_off
    union all
    select 'cap_refund', m.user_id, m.cap_back, m.month, null, null, m.closed_at, 2, null
    from public.house_ledger_months(p_house) m where m.closed_at is not null and m.cap_back > 0
    union all
    select 'share', m.user_id, m.share, m.month, null, null, m.closed_at, 3, null
    from public.house_ledger_months(p_house) m where m.closed_at is not null and m.share > 0
    union all
    select 'payment', l.user_id, l.amount_minor, l.month, l.counterparty_user_id, null, l.created_at, 4, null
    from public.ledger_entries l
    where l.house_id = p_house and l.kind = 'payment'
  ),
  numbered as (
    select l.*, row_number() over (order by l.at, l.sort, l.user_id, l.assignment_id) as id from lines l
  )
  select jsonb_build_object(
    'ledger', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'user_id', n.user_id, 'kind', n.kind, 'amount_minor', n.amount, 'month', n.month,
        'counterparty_user_id', n.counterparty, 'doers', to_jsonb(n.doers), 'created_at', n.at,
        'john', case when a.id is null then null else jsonb_build_object('name', a.name, 'outcome', a.outcome, 'due_at', a.due_at) end
      ) order by n.id desc)
      from numbered n
      left join public.assignments a on a.id = n.assignment_id
    ), '[]'::jsonb),
    'closed_months', coalesce((
      select jsonb_agg(mc.month order by mc.month) from public.month_closes mc where mc.house_id = p_house
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$$;

comment on function public.house_stake(uuid) is
  'The house''s money: the ledger''s forfeits, cap refunds, shares and payments, newest first, and the months closed.';

-- The Track record's read, as before, with the ledger's points lines
-- (points): each week's share less the part let off, and each John's work,
-- for each person it moved (none at 0). Where it comes from adds these up
-- rather than working them out again.
create or replace function public.house_record(p_house uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
    ), '[]'::jsonb),
    -- The ledger's points lines: a week's share (no John) or a John's work.
    'points', coalesce((
      select jsonb_agg(jsonb_build_object('week_id', x.week_id, 'assignment_id', x.assignment_id, 'user_id', x.user_id, 'points', round(x.points, 2))
                       order by x.week_id, x.assignment_id nulls first, x.user_id)
      from (
        select p.week_id, p.assignment_id, p.user_id, sum(p.points) as points
        from public.house_ledger_points(p_house) p
        group by p.week_id, p.assignment_id, p.user_id
        having sum(p.points) <> 0
      ) x
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$$;

-- --- Payments ----------------------------------------------------------------------------

-- Say a payment arrived, as before, with what each side still owes from the
-- ledger: nobody records more than the payer owes or the payee is owed.
create or replace function public.confirm_payment(p_house uuid, p_from uuid, p_amount integer, p_via text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
  h public.houses;
  mine bigint;
  theirs bigint;
  month text;
begin
  if not public.can(p_house, 'payments:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  if p_from = me or p_amount <= 0 or (p_via is not null and p_via <> 'splitwise')
     or not exists (select 1 from public.members where house_id = p_house and user_id = p_from) then
    raise exception 'bad_payment' using errcode = '22023';
  end if;
  -- One payment at a time per house, so two confirmations cannot both fit
  -- under the same balance.
  perform pg_advisory_xact_lock(hashtextextended('johns.payment:' || p_house::text, 0));
  select coalesce(sum(m.still_owed) filter (where m.user_id = me), 0),
         coalesce(sum(m.still_owed) filter (where m.user_id = p_from), 0)
  into mine, theirs
  from public.house_ledger_money(p_house) m;
  if p_amount > mine or p_amount > -theirs then
    raise exception 'more_than_owed';
  end if;
  select * into h from public.houses where id = p_house;
  month := to_char(now() at time zone h.timezone, 'YYYY-MM');
  insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month, counterparty_user_id)
  values (p_house, p_from, 'payment', p_amount, month, me),
         (p_house, me, 'payment', -p_amount, month, p_from);
  insert into public.events (house_id, kind, user_id, data)
  values (p_house, 'paid', p_from,
          jsonb_build_object('to', me, 'amount', p_amount)
            || case when p_via is null then '{}'::jsonb else jsonb_build_object('via', p_via) end);
end;
$$;

-- --- The side-by-side check --------------------------------------------------------------

-- Points now come only from the ledger (house_balances reads it), so the
-- check is the money: each split month against its stored rows (forfeits,
-- cap refunds, shares, corrections), and each month not yet split against
-- its stored forfeits and corrections, until part 3 stops writing them.
-- p_before is kept so callers don't change.
create or replace function public.ledger_check(p_house uuid, p_before date)
returns table (user_id uuid, what text, month text, ledger numeric, today numeric)
language sql
stable
set search_path = ''
as $$
  with ledger_months as (
    select m.user_id, m.month, sum(m.cap_back + m.share - m.charged) filter (where m.closed_at is not null) as closed,
           -sum(m.charged) filter (where m.closed_at is null) as open
    from public.house_ledger_months(p_house) m
    group by m.user_id, m.month
  ),
  ledger_money as (
    select l.user_id, l.month, coalesce(l.closed, l.open) as money from ledger_months l
  ),
  stored as (
    select e.user_id, e.month,
      sum(e.amount_minor) filter (where c.month is not null or e.kind in ('forfeit', 'correction')) as money
    from public.ledger_entries e
    left join public.month_closes c on c.house_id = e.house_id and c.month = e.month
    where e.house_id = p_house and e.kind <> 'payment'
    group by e.user_id, e.month
  ),
  money as (
    select coalesce(l.user_id, s.user_id) as user_id, coalesce(l.month, s.month) as month,
           coalesce(l.money, 0)::numeric as ledger, coalesce(s.money, 0)::numeric as today
    from ledger_money l
    full join stored s on s.user_id = l.user_id and s.month = l.month
  )
  select m.user_id, 'money', m.month, m.ledger, m.today
  from money m
  where m.ledger <> m.today and p_before is not null
  order by 3, 1;
$$;

comment on function public.ledger_check(uuid, date) is 'Where the ledger''s money and the stored money rows disagree for one house; empty when they agree.';
