-- Split the Pass (docs/specs/house-pass.md, "Split the Pass"): the House
-- Pass's cost goes into the house's month-end money, so everyone who lives
-- here owes whoever bought it their share. Glyn picked the tuned House Pass
-- on 10 December 2026 (https://claude.ai/artifact/CgaQ2VR7Z8kDvPJTxYU4uw).
-- Jonz still moves no money: it records what the buyer paid Stripe, and the
-- ledger works each month's share out from that on every read, as it does
-- forfeits (docs/specs/one-ledger.md).
--
--   pass_payments   what the buyer paid for the house's Pass, and the time it
--                   paid for (one row per paid Stripe invoice). Server only.
--   splits_pass     whether the house splits it: off until the buyer turns
--                   it on (Glyn, 10 Dec 2026: "the buyer should be able to
--                   turn that off and it should default to off"), kept over
--                   time with the house's other rules (house_rule_changes),
--                   so a month splits by its own.
--
-- Each payment is spread over the months it pays for: a yearly one in twelve
-- parts from the month it starts, a monthly one in the month it starts. A
-- month's part is split between everyone who shares that month's money (as
-- its forfeits, house_month_sharers), each owing the buyer an equal share;
-- the buyer keeps any odd pennies. Nothing is split in a family (parents
-- pay), when the buyer doesn't live here that month, or in a house of one.

-- --- What the buyer paid --------------------------------------------------------------------

create table public.pass_payments (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses (id) on delete cascade,
  paid_by uuid references public.profiles (id) on delete set null,
  amount_minor integer not null,
  currency text not null,
  paid_at timestamptz not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  stripe_invoice_id text not null,
  created_at timestamptz not null default now(),
  constraint pass_payments_amount_minor_check check (amount_minor > 0),
  constraint pass_payments_currency_check check (currency in ('GBP', 'CAD', 'USD', 'EUR')),
  constraint pass_payments_ends_at_check check (ends_at > starts_at),
  constraint pass_payments_stripe_invoice_id_key unique (stripe_invoice_id)
);

create index pass_payments_house_id_starts_at_idx on public.pass_payments (house_id, starts_at);
create index pass_payments_paid_by_idx on public.pass_payments (paid_by);

comment on table public.pass_payments is
  'What a House Pass buyer paid Stripe for the house''s Pass, and the time it paid for, so the ledger can split it. Server only.';

alter table public.pass_payments enable row level security;
revoke all on public.pass_payments from public, anon, authenticated;
grant select, insert on public.pass_payments to service_role;

-- --- Whether the house splits it -------------------------------------------------------------

alter table public.houses add column splits_pass boolean not null default false;
comment on column public.houses.splits_pass is
  'Whether the House Pass''s cost is split in the month''s money: off until its buyer turns it on (set_pass_split).';

alter table public.house_rule_changes add column splits_pass boolean not null default false;
alter table public.house_rule_changes alter column splits_pass drop default;

comment on table public.house_rule_changes is
  'The house''s rules from each moment they changed: fees, cap, time zone, House Pass and whether it is split, kind and pocket money cap, for the ledger. Server only.';

create or replace function public.keep_house_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (new.timezone, new.stake_minor, new.late_forfeit_minor, new.missed_forfeit_minor, new.pass_plan, new.pass_ends_at, new.kind, new.pocket_cap_minor, new.splits_pass)
     is not distinct from (old.timezone, old.stake_minor, old.late_forfeit_minor, old.missed_forfeit_minor, old.pass_plan, old.pass_ends_at, old.kind, old.pocket_cap_minor, old.splits_pass) then
    return null;
  end if;
  insert into public.house_rule_changes (house_id, starts_at, timezone, stake_minor, late_forfeit_minor, missed_forfeit_minor, pass_plan, pass_ends_at, kind, pocket_cap_minor, splits_pass)
  values (new.id, case when tg_op = 'INSERT' then new.created_at else now() end, new.timezone, new.stake_minor,
          new.late_forfeit_minor, new.missed_forfeit_minor, new.pass_plan, new.pass_ends_at, new.kind, new.pocket_cap_minor, new.splits_pass);
  return null;
end;
$$;

comment on function public.keep_house_rules() is
  'Keeps the house''s rules each time they change (house_rule_changes): money, Pass and whether it is split, kind and pocket money cap.';

drop trigger keep_house_rules on public.houses;
create trigger keep_house_rules
after insert or update of timezone, stake_minor, late_forfeit_minor, missed_forfeit_minor, pass_plan, pass_ends_at, kind, pocket_cap_minor, splits_pass
on public.houses
for each row execute function public.keep_house_rules();

-- A housemate's change to the rules is posted, so the clock tells everyone
-- else (tell.ts): the buyer turning the split on or off too.
create or replace function public.post_rule_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changes jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then
    return null;
  end if;
  if new.stake_minor is distinct from old.stake_minor then
    changes := changes || jsonb_build_object('stake_minor', jsonb_build_array(old.stake_minor, new.stake_minor));
  end if;
  if new.late_forfeit_minor is distinct from old.late_forfeit_minor then
    changes := changes || jsonb_build_object('late_forfeit_minor', jsonb_build_array(old.late_forfeit_minor, new.late_forfeit_minor));
  end if;
  if new.missed_forfeit_minor is distinct from old.missed_forfeit_minor then
    changes := changes || jsonb_build_object('missed_forfeit_minor', jsonb_build_array(old.missed_forfeit_minor, new.missed_forfeit_minor));
  end if;
  if new.dispute_hours is distinct from old.dispute_hours then
    changes := changes || jsonb_build_object('dispute_hours', jsonb_build_array(old.dispute_hours, new.dispute_hours));
  end if;
  if new.late_hours is distinct from old.late_hours then
    changes := changes || jsonb_build_object('late_hours', jsonb_build_array(old.late_hours, new.late_hours));
  end if;
  if new.cover_grace_hours is distinct from old.cover_grace_hours then
    changes := changes || jsonb_build_object('cover_grace_hours', jsonb_build_array(old.cover_grace_hours, new.cover_grace_hours));
  end if;
  if new.splits_pass is distinct from old.splits_pass then
    changes := changes || jsonb_build_object('splits_pass', jsonb_build_array(old.splits_pass, new.splits_pass));
  end if;
  if changes = '{}'::jsonb then
    return null;
  end if;
  insert into public.events (house_id, kind, user_id, data)
  values (new.id, 'rules', auth.uid(), jsonb_build_object('changes', changes, 'currency', new.currency));
  return null;
end;
$$;

-- The buyer, and only the buyer, turns splitting their Pass on or off. It
-- counts from the month it's in: a month splits by the rule at its end.
create function public.set_pass_split(p_house uuid, p_splits boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
begin
  if p_house is null or not public.can(p_house, 'billing:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  if p_splits is null then
    raise exception 'bad_split' using errcode = '22023';
  end if;
  if not exists (select 1 from public.houses h where h.id = p_house and h.pass_bought_by = me) then
    raise exception 'not_buyer';
  end if;
  update public.houses set splits_pass = p_splits where id = p_house and splits_pass is distinct from p_splits;
end;
$$;

comment on function public.set_pass_split(uuid, boolean) is
  'Whoever bought the House Pass turns splitting its cost with the house on or off.';
revoke all on function public.set_pass_split(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_pass_split(uuid, boolean) to authenticated, service_role;

-- --- Who shares a month's money ---------------------------------------------------------------

-- When a month ends, in the house's time zone as it began.
create function public.house_month_ends_at(p_house uuid, p_month text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((p_month || '-01')::date + interval '1 month')::timestamp
         at time zone (public.house_rule_at(p_house, (p_month || '-01')::timestamp at time zone 'UTC')).timezone;
$$;

comment on function public.house_month_ends_at(uuid, text) is 'When a month of the house ends, in its time zone.';
revoke all on function public.house_month_ends_at(uuid, text) from public, anon, authenticated;
grant execute on function public.house_month_ends_at(uuid, text) to service_role;

-- Who shares a month's money: who lived here when it was split (or, for a
-- month not yet split, who lives here now) and moved in before it ended, in
-- the order they moved in.
create function public.house_month_sharers(p_house uuid, p_month text, p_closed_at timestamptz)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select array(
    select x.user_id from (
      select mb.user_id, mb.joined_at from public.members mb
      where mb.house_id = p_house and (p_closed_at is null or mb.joined_at <= p_closed_at)
      union all
      select pm.user_id, pm.joined_at from public.past_members pm
      where pm.house_id = p_house and p_closed_at is not null and pm.joined_at <= p_closed_at and pm.left_at > p_closed_at
    ) x
    where x.joined_at < public.house_month_ends_at(p_house, p_month)
    order by x.joined_at, x.user_id
  );
$$;

comment on function public.house_month_sharers(uuid, text, timestamptz) is
  'Who shares a month''s money: who lived here when it was split (or now, before), and moved in before it ended, in the order they moved in.';
revoke all on function public.house_month_sharers(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.house_month_sharers(uuid, text, timestamptz) to service_role;

-- Each month's split of the forfeits, as before, with its sharers and end
-- from the two above (one home for who shares a month).
create or replace function public.house_ledger_months(p_house uuid)
returns table (month text, closed_at timestamptz, user_id uuid, charged bigint, cap_back bigint, share bigint)
language plpgsql
stable
set search_path = ''
as $$
declare
  fees jsonb;
  m record;
  rules public.house_rule_changes;
begin
  select coalesce(jsonb_agg(jsonb_build_object('user_id', f.user_id, 'amount', f.fee, 'to', to_jsonb(f.to_user_ids), 'month', f.month)
                            order by f.due_at, f.assignment_id), '[]'::jsonb)
  into fees
  from public.house_ledger_fees(p_house) f
  where not f.let_off;

  for m in
    select distinct x ->> 'month' as month, c.closed_at
    from jsonb_array_elements(fees) x
    left join public.month_closes c on c.house_id = p_house and c.month = x ->> 'month'
    order by 1
  loop
    rules := public.house_rule_at(p_house, public.house_month_ends_at(p_house, m.month) - interval '1 microsecond');
    return query
    select m.month, m.closed_at, s.user_id, s.charged, s.cap_back, s.share
    from public.ledger_month(
      public.house_month_sharers(p_house, m.month, m.closed_at), rules.stake_minor,
      (select jsonb_agg(x order by o) from jsonb_array_elements(fees) with ordinality as t(x, o) where x ->> 'month' = m.month),
      m.month) s;
  end loop;
end;
$$;

-- --- The Pass's cost, month by month ---------------------------------------------------------

-- What each buyer paid for the house's Pass in each month: every payment in
-- the house's currency, spread over the months it pays for (a year is
-- twelve, a month one) from the month it starts, the odd pennies in the
-- first months, up to this month (a yearly payment's later months come as
-- they come).
create function public.house_pass_costs(p_house uuid)
returns table (month text, paid_by uuid, cost_minor bigint)
language sql
stable
set search_path = ''
as $$
  with pays as (
    select p.paid_by, p.amount_minor, r.timezone as zone, p.starts_at,
      greatest(1, round(extract(epoch from p.ends_at - p.starts_at) / 2629746.0))::integer as parts
    from public.pass_payments p
    join public.houses h on h.id = p.house_id and h.currency = p.currency
    cross join lateral public.house_rule_at(p.house_id, p.starts_at) r
    where p.house_id = p_house and p.paid_by is not null
  ),
  parts as (
    select to_char(date_trunc('month', p.starts_at at time zone p.zone) + make_interval(months => k), 'YYYY-MM') as month,
      p.paid_by,
      p.amount_minor / p.parts + case when k < p.amount_minor % p.parts then 1 else 0 end as cost
    from pays p
    cross join lateral generate_series(0, p.parts - 1) k
  )
  select x.month, x.paid_by, sum(x.cost)::bigint
  from parts x
  where x.month <= to_char(now() at time zone (select h.timezone from public.houses h where h.id = p_house), 'YYYY-MM')
  group by x.month, x.paid_by;
$$;

comment on function public.house_pass_costs(uuid) is
  'What each buyer paid for the house''s House Pass in each month, each payment spread over the months it pays for.';
revoke all on function public.house_pass_costs(uuid) from public, anon, authenticated;
grant execute on function public.house_pass_costs(uuid) to service_role;

-- Each month's split of the Pass's cost: everyone who shares the month owes
-- the buyer an equal share (amount_minor, minus), and the buyer is owed what
-- they all owe (plus), keeping any odd pennies. Only in a housemates house
-- that splits it at the month's end, with the buyer living here, and
-- someone else to share it.
create function public.house_ledger_pass(p_house uuid)
returns table (month text, closed_at timestamptz, user_id uuid, paid_by uuid, cost_minor bigint, amount_minor bigint)
language plpgsql
stable
set search_path = ''
as $$
declare
  c record;
  rules public.house_rule_changes;
  sharers uuid[];
  n integer;
  each_minor bigint;
begin
  for c in
    select x.month, x.paid_by, x.cost_minor, mc.closed_at
    from public.house_pass_costs(p_house) x
    left join public.month_closes mc on mc.house_id = p_house and mc.month = x.month
    order by x.month, x.paid_by
  loop
    rules := public.house_rule_at(p_house, public.house_month_ends_at(p_house, c.month) - interval '1 microsecond');
    if not coalesce(rules.splits_pass, false) or rules.kind is distinct from 'housemates' then
      continue;
    end if;
    sharers := public.house_month_sharers(p_house, c.month, c.closed_at);
    n := cardinality(sharers);
    if n < 2 or not c.paid_by = any (sharers) then
      continue;
    end if;
    each_minor := c.cost_minor / n;
    if each_minor = 0 then
      continue;
    end if;
    return query
    select c.month, c.closed_at, s, c.paid_by, c.cost_minor,
      case when s = c.paid_by then each_minor * (n - 1) else -each_minor end
    from unnest(sharers) as s;
  end loop;
end;
$$;

comment on function public.house_ledger_pass(uuid) is
  'Each month''s split of the House Pass''s cost: what everyone sharing the month owes its buyer, and what the buyer is owed.';
revoke all on function public.house_ledger_pass(uuid) from public, anon, authenticated;
grant execute on function public.house_ledger_pass(uuid) to service_role;

-- --- The ledger's readers, with the Pass ----------------------------------------------------

-- Each person's money: each month's net, forfeits and the Pass together,
-- and what they still owe or are owed (split months and payments).
create or replace function public.house_ledger_money(p_house uuid)
returns table (user_id uuid, months jsonb, still_owed bigint)
language sql
stable
set search_path = ''
as $$
  with lines as (
    select m.user_id, m.month, m.closed_at is not null as closed, m.cap_back + m.share - m.charged as net
    from public.house_ledger_months(p_house) m
    union all
    select p.user_id, p.month, p.closed_at is not null, p.amount_minor
    from public.house_ledger_pass(p_house) p
  ),
  month_net as (
    select l.user_id, l.month, bool_or(l.closed) as closed, sum(l.net) as net
    from lines l
    group by l.user_id, l.month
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

comment on function public.house_ledger_money(uuid) is
  'Each person''s money by month (forfeits and the House Pass''s split) and still owed, from the ledger.';

-- Every line of the house's ledger, as before, and a month's split of the
-- Pass (pass): what each person owes its buyer, and what the buyer is owed,
-- once the month is split.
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
  -- The Pass's split, once its month is split.
  union all
  select 'pass:' || x.month || ':' || x.paid_by, 'pass', x.closed_at, null, x.month, null, null, null, x.user_id, 0, x.amount_minor
  from public.house_ledger_pass(p_house) x where x.closed_at is not null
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

-- The house's money as the Stake reads it, as before, and each split
-- month's Pass rows (pass): what each person owes the buyer (minus, naming
-- the buyer) and what the buyer is owed (plus).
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
    select 'pass', x.user_id, x.amount_minor, x.month, case when x.user_id <> x.paid_by then x.paid_by end, null, x.closed_at, 4, null
    from public.house_ledger_pass(p_house) x where x.closed_at is not null
    union all
    select 'payment', l.user_id, l.amount_minor, l.month, l.counterparty_user_id, null, l.created_at, 5, null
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
  'The house''s money: the ledger''s forfeits, cap refunds, shares, the House Pass''s split and payments, newest first, and the months closed.';
