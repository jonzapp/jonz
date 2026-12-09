-- Admins change any month, closed or not (Glyn, 9 Dec 2026: "as an admin
-- i can't change things if the month is closed, i thought that we would be
-- able to do this with the ledger changes"). Every point and penny is now
-- worked out from what happened each time it's read (docs/specs/one-ledger.md),
-- so undoing a move in a month whose money is already split just moves what
-- anyone owes in that month at once, as a change there already did
-- (20270202090000_closed_months.sql), and payments made stay as they are.
--
-- So Undo reaches as far for an admin in a split month as in an open one:
-- undo_reach no longer asks month_open for a tick, cover, change to who
-- did it (crew), skip used (immunity), payment or role, and reset_reach no
-- longer refuses a reset whose month is split. A reset still can't be undone once one of its Johns
-- has been ticked or flagged since, and nothing else changes: a member's own
-- Undo keeps its own limits.

create or replace function public.undo_reach(x public.house_actions)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    return case when admin then 'admin' end;
  when 'cover' then
    if a.done_at is distinct from (x.data ->> 'done_at')::timestamptz or a.covered_by is distinct from x.done_by
       or open_dispute then
      return null;
    end if;
    if mine and a.outcome is null then
      return 'own';
    end if;
    return case when admin then 'admin' end;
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
    return case when admin then 'admin' end;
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
    return case when admin then 'admin' end;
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
    return case when admin then 'admin' end;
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
    return case when admin then 'admin' end;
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
$$;

create or replace function public.reset_reach(x public.house_actions)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
-- Any month: a split month's money is worked out again from the facts put back.
declare
  ids uuid[];
begin
  if not public.can(x.house_id, 'history:write') then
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
$$;
