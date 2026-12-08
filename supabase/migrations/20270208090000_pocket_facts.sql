-- One ledger for points and money, part 3c of 4 (docs/specs/one-ledger.md):
-- pocket money worked out from what happened.
--
-- Until now each John a kid did earned a row (pocket_earnings), written by a
-- trigger when the John settled done and deleted if it stopped being done,
-- by the house's kind, cap and the kid's role that day. Now the earnings are
-- worked out on every read (house_pocket_earnings) from the facts: each done
-- John and what it pays, the house's kind and monthly cap when it settled
-- (house_rule_changes, which now keeps both), and whether whoever did it was
-- a parent then (member_roles, new). Paid (pocket_pays) stays as it is: it's
-- a fact.
--
-- No family house has earned anything on the live database (8 December
-- 2026: no pocket_earnings rows, no John that pays), so nothing moves.
-- pocket_earnings stays, unwritten, until part 4 drops it with a copy kept.
-- Nothing in the engine writes pocket money, so Vercel and Supabase can
-- catch up with each other in either order.

-- --- The house's kind and cap, kept with its rules -------------------------------------

alter table public.house_rule_changes
  add column kind text not null default 'housemates',
  add column pocket_cap_minor integer not null default 0,
  add constraint house_rule_changes_kind_check check (kind in ('housemates', 'family')),
  add constraint house_rule_changes_pocket_cap_minor_check check (pocket_cap_minor >= 0);

-- Their past wasn't kept: every row so far carries the house's kind and cap
-- as they are now (no house has earned pocket money yet).
update public.house_rule_changes r
set kind = h.kind, pocket_cap_minor = h.pocket_cap_minor
from public.houses h
where h.id = r.house_id;

alter table public.house_rule_changes
  alter column kind drop default,
  alter column pocket_cap_minor drop default;

comment on table public.house_rule_changes is
  'The house''s rules from each moment they changed: fees, cap, time zone, House Pass, kind and pocket money cap, for the ledger. Server only.';

create or replace function public.keep_house_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (new.timezone, new.stake_minor, new.late_forfeit_minor, new.missed_forfeit_minor, new.pass_plan, new.pass_ends_at, new.kind, new.pocket_cap_minor)
     is not distinct from (old.timezone, old.stake_minor, old.late_forfeit_minor, old.missed_forfeit_minor, old.pass_plan, old.pass_ends_at, old.kind, old.pocket_cap_minor) then
    return null;
  end if;
  insert into public.house_rule_changes (house_id, starts_at, timezone, stake_minor, late_forfeit_minor, missed_forfeit_minor, pass_plan, pass_ends_at, kind, pocket_cap_minor)
  values (new.id, case when tg_op = 'INSERT' then new.created_at else now() end, new.timezone, new.stake_minor,
          new.late_forfeit_minor, new.missed_forfeit_minor, new.pass_plan, new.pass_ends_at, new.kind, new.pocket_cap_minor);
  return null;
end;
$$;

comment on function public.keep_house_rules() is 'Keeps the house''s rules each time they change (house_rule_changes), its kind and pocket money cap too.';

drop trigger keep_house_rules on public.houses;
create trigger keep_house_rules
after insert or update of timezone, stake_minor, late_forfeit_minor, missed_forfeit_minor, pass_plan, pass_ends_at, kind, pocket_cap_minor
on public.houses
for each row execute function public.keep_house_rules();

-- --- Who was a parent (an admin) when ---------------------------------------------------

create table public.member_roles (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null,
  starts_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint member_roles_role_check check (role in ('admin', 'member'))
);

create index member_roles_house_id_user_id_starts_at_idx on public.member_roles (house_id, user_id, starts_at);
create index member_roles_user_id_idx on public.member_roles (user_id);

comment on table public.member_roles is
  'Each person''s role in a house from each moment it changed (an admin is a parent in a family), for the ledger: leaving keeps them. Server only.';

alter table public.member_roles enable row level security;
revoke all on public.member_roles from public, anon, authenticated;
grant select, insert on public.member_roles to service_role;

-- Everyone here now: their role from when they joined, as each recorded
-- change (house_actions of kind 'role') says it was, then each change.
insert into public.member_roles (house_id, user_id, role, starts_at)
select m.house_id, m.user_id,
  coalesce((
    select x.data ->> 'from' from public.house_actions x
    where x.house_id = m.house_id and x.subject_user_id = m.user_id and x.kind = 'role' and x.created_at >= m.joined_at
    order by x.created_at limit 1
  ), m.role),
  m.joined_at
from public.members m;

insert into public.member_roles (house_id, user_id, role, starts_at)
select x.house_id, x.subject_user_id, x.data ->> 'to', x.created_at
from public.house_actions x
join public.members m on m.house_id = x.house_id and m.user_id = x.subject_user_id
where x.kind = 'role' and x.created_at >= m.joined_at and x.data ->> 'to' in ('admin', 'member');

-- Everyone who left: the role an admin's removal kept, or a member's.
insert into public.member_roles (house_id, user_id, role, starts_at)
select pm.house_id, pm.user_id,
  coalesce((
    select x.data ->> 'role' from public.house_actions x
    where x.house_id = pm.house_id and x.subject_user_id = pm.user_id and x.kind = 'remove'
      and x.data ->> 'role' in ('admin', 'member')
    order by abs(extract(epoch from x.created_at - pm.left_at)) limit 1
  ), 'member'),
  pm.joined_at
from public.past_members pm
where not exists (select 1 from public.member_roles r where r.house_id = pm.house_id and r.user_id = pm.user_id);

-- From now on, every role is kept as it's given.
create function public.keep_member_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.role is not distinct from old.role then
    return null;
  end if;
  insert into public.member_roles (house_id, user_id, role, starts_at)
  values (new.house_id, new.user_id, new.role, case when tg_op = 'INSERT' then new.joined_at else now() end);
  return null;
end;
$$;

comment on function public.keep_member_role() is 'Keeps each person''s role in a house as it''s given (member_roles).';
revoke all on function public.keep_member_role() from public, anon, authenticated;

create trigger keep_member_role
after insert or update of role on public.members
for each row execute function public.keep_member_role();

-- Someone's role in a house at a moment: the newest at or before it, or the
-- first they had when the moment is before them all.
create function public.role_at(p_house uuid, p_user uuid, p_at timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select r.role from public.member_roles r
  where r.house_id = p_house and r.user_id = p_user
  order by (r.starts_at <= p_at) desc,
           case when r.starts_at <= p_at then r.starts_at end desc nulls last,
           r.starts_at, r.created_at desc
  limit 1;
$$;

comment on function public.role_at(uuid, uuid, timestamptz) is 'Someone''s role in a house at a moment (null if they were never in it).';
revoke all on function public.role_at(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.role_at(uuid, uuid, timestamptz) to service_role;

-- --- Pocket money, worked out -----------------------------------------------------------

-- Each John done (on time, its tick standing) that pays something earns it
-- for whoever did it, if they weren't a parent and the house was a family
-- with a cap when it settled, up to that cap a month: in the order they
-- settled, the month the John was due in.
create function public.house_pocket_earnings(p_house uuid)
returns table (assignment_id uuid, user_id uuid, month text, amount_minor integer)
language plpgsql
stable
set search_path = ''
as $$
declare
  a record;
  r public.house_rule_changes;
  at timestamptz;
  earner uuid;
  earner_role text;
  m text;
  so_far jsonb := '{}'::jsonb;
  had integer;
  amount integer;
begin
  for a in
    select x.id, x.user_id, x.covered_by, x.due_at, x.pay_minor, coalesce(x.settled_at, x.done_at, x.due_at) as settled
    from public.assignments x
    where x.house_id = p_house and x.outcome = 'done' and x.pay_minor > 0
    order by coalesce(x.settled_at, x.done_at, x.due_at), x.id
  loop
    at := a.settled;
    r := public.house_rule_at(p_house, at);
    if r.kind is distinct from 'family' or r.pocket_cap_minor <= 0 then
      continue;
    end if;
    earner := coalesce(a.covered_by, a.user_id);
    earner_role := public.role_at(p_house, earner, at);
    if earner_role is null or earner_role = 'admin' then
      continue;
    end if;
    m := to_char(a.due_at at time zone (public.house_rule_at(p_house, a.due_at)).timezone, 'YYYY-MM');
    had := coalesce((so_far ->> (earner::text || ' ' || m))::integer, 0);
    amount := least(a.pay_minor, greatest(r.pocket_cap_minor - had, 0));
    if amount > 0 then
      so_far := so_far || jsonb_build_object(earner::text || ' ' || m, had + amount);
      assignment_id := a.id;
      user_id := earner;
      month := m;
      amount_minor := amount;
      return next;
    end if;
  end loop;
end;
$$;

comment on function public.house_pocket_earnings(uuid) is
  'What each kid has earned for each John, worked out from what happened: done Johns that pay, by the family''s cap a month and who was a parent when each settled.';
revoke all on function public.house_pocket_earnings(uuid) from public, anon, authenticated;
grant execute on function public.house_pocket_earnings(uuid) to service_role;

create or replace function public.house_pocket(p_house uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.check_can(p_house, 'pocket_money:read');
  select jsonb_build_object(
    'earnings', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', e.user_id, 'month', e.month, 'amount_minor', e.amount_minor) order by e.month, e.user_id)
      from public.house_pocket_earnings(p_house) e
    ), '[]'::jsonb),
    'pays', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'month', p.month, 'amount_minor', p.amount_minor, 'paid_by', p.paid_by, 'created_at', p.created_at)
                       order by p.created_at, p.user_id)
      from public.pocket_pays p where p.house_id = p_house
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$$;

comment on function public.house_pocket(uuid) is
  'In a family: what each kid has earned each month (house_pocket_earnings), and what they''ve been paid.';

create or replace function public.pay_pocket_money(p_house uuid, p_kid uuid, p_month text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
  h public.houses;
  owed bigint;
begin
  if not public.is_member(p_house) then
    raise exception 'not_your_house' using errcode = '42501';
  end if;
  if not public.can(p_house, 'pocket_money:write') then
    raise exception 'parents_only' using errcode = '42501';
  end if;
  select * into h from public.houses where id = p_house;
  if p_month is null or p_month !~ '^\d{4}-\d{2}$' then
    raise exception 'nothing_to_pay';
  end if;
  if p_month >= to_char(now() at time zone h.timezone, 'YYYY-MM') then
    raise exception 'not_pay_day_yet';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('jonz.pocket:' || p_house::text || p_kid::text, 0));
  select coalesce((select sum(e.amount_minor) from public.house_pocket_earnings(p_house) e
                   where e.user_id = p_kid and e.month = p_month), 0)
       - coalesce((select sum(amount_minor) from public.pocket_pays
                   where house_id = p_house and user_id = p_kid and month = p_month), 0)
    into owed;
  if owed <= 0 then
    raise exception 'nothing_to_pay';
  end if;
  insert into public.pocket_pays (house_id, user_id, month, amount_minor, paid_by)
  values (p_house, p_kid, p_month, owed, me);
  insert into public.events (house_id, kind, user_id, data)
  values (p_house, 'pocket_paid', me, jsonb_build_object('to', p_kid, 'amount', owed, 'month', p_month));
  return owed;
end;
$$;

-- --- Nothing writes earnings any more -----------------------------------------------------

drop trigger assignments_pocket_earn on public.assignments;
drop function public.pocket_earn();

comment on table public.pocket_earnings is
  'Family houses: pocket money a kid earned for a John, written until 8 December 2026; nothing reads it (house_pocket_earnings works it out). Part 4 of the ledger drops it.';
