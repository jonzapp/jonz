-- A John let off gives its share back to whoever shared it, and nobody else
-- (docs/specs/one-ledger.md, "Who shares each John's points"). Found by the
-- ledger's tests (apps/api/tests/db/ledger-points.test.ts).
--
-- Until now a John an admin let off (or skipped by an immunity token) took
-- its points off its week's shares in proportion to everyone's share of the
-- whole week: right when everyone shared every John alike, wrong when they
-- didn't. Letting off Upstairs' Bath (Ava and Ben's) took part of Cal's
-- share of Hob too, gave Ava and Ben back less than they'd owed for Bath,
-- and left Upstairs' pool owing for a John nobody had to do. Since part 3a
-- each John keeps who shares its points (john_sharers), so a John let off
-- now gives each of its sharers back their own share of it, in the house's
-- and its group's pool alike.
--
-- A John dealt before part 3a has no sharers kept, only its week's shares
-- (week_shares, week_group_shares): letting one of those off still takes
-- the same part off everyone's share of its week, as it always did, so no
-- week dealt before changes. Only a flag or an early turn moved into
-- john_sharers by part 3a and since let off reads differently, towards what
-- happened.

-- --- The ledger's points lines -----------------------------------------------------------

create or replace function public.house_ledger_points(p_house uuid)
returns table (line_id text, week_id uuid, week_on date, assignment_id uuid, user_id uuid, points numeric)
language sql
stable
set search_path = ''
as $$
  with wk as (
    select w.id, w.starts_on from public.weeks w where w.house_id = p_house and w.skipped_at is null
  ),
  shares as (
    select s.week_id, s.user_id, s.share from public.house_week_shares(p_house) s join wk on wk.id = s.week_id
  ),
  totals as (
    select s.week_id, sum(s.share) as total from shares s group by s.week_id
  ),
  let_off as (
    select a.id, a.week_id, a.points,
      exists (select 1 from public.john_sharers js where js.assignment_id = a.id) as kept
    from public.assignments a join wk on wk.id = a.week_id
    where a.covered_by is null and (a.excused or a.outcome is not distinct from 'excused')
  ),
  -- Dealt before part 3a: no sharers kept, so the same part of everyone's share of its week.
  excused as (
    select l.week_id, sum(l.points)::numeric as points from let_off l where not l.kept group by l.week_id
  ),
  given_back as (
    select s.week_id, s.user_id, s.share * least(1, e.points / t.total) as points
    from shares s
    join totals t on t.week_id = s.week_id and t.total > 0
    join excused e on e.week_id = s.week_id and e.points > 0
    union all
    -- Its own sharers, each their share of it, to the penny as a week's share is kept.
    select l.week_id, js.user_id, round(sum(js.share), 2)
    from let_off l join public.john_sharers js on js.assignment_id = l.id
    group by l.week_id, js.user_id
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
  select 'dealt:' || s.week_id, s.week_id, wk.starts_on, null::uuid, s.user_id, -s.share
  from shares s join wk on wk.id = s.week_id
  union all
  select 'share_let_off:' || g.week_id, g.week_id, wk.starts_on, null, g.user_id, sum(g.points)
  from given_back g join wk on wk.id = g.week_id
  group by g.week_id, wk.starts_on, g.user_id
  having sum(g.points) <> 0
  union all
  select 'john:' || m.id, p.week_id, p.week_on, m.id, m.user_id, sum(m.points)
  from moved m join places p on p.id = m.id
  group by m.id, m.user_id, p.week_id, p.week_on;
$$;

comment on function public.house_ledger_points(uuid) is
  'The points lines of the house''s ledger: each week''s share, the part let off (a John''s own sharers'' shares of it, or for one dealt before its sharers were kept, the same part of everyone''s), and each John''s work.';

-- --- Each group's pool --------------------------------------------------------------------

create or replace function public.house_group_balances(p_house uuid, p_before date)
returns table (user_id uuid, group_id uuid, owed numeric, credited numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is not null and (p_house is null or not public.can(p_house, 'weeks:read')) then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  return query
  with past as (
    select w.id from public.weeks w
    where w.house_id = p_house and w.starts_on < p_before and w.skipped_at is null
  ),
  totals as (
    select s.week_id, sum(s.share) as total
    from public.house_week_shares(p_house) s
    where s.week_id in (select id from past)
    group by s.week_id
  ),
  group_shares as (
    select g.week_id, g.group_id, g.user_id, g.share
    from public.house_week_group_shares(p_house) g
    where g.week_id in (select id from past)
  ),
  let_off as (
    select a.id, a.week_id, a.points,
      exists (select 1 from public.john_sharers js where js.assignment_id = a.id) as kept
    from public.assignments a
    where a.week_id in (select id from past)
      and a.covered_by is null
      and (a.excused or a.outcome is not distinct from 'excused')
  ),
  -- Dealt before part 3a: no sharers kept, so the same part of everyone's share of its week.
  excused as (
    select l.week_id, sum(l.points)::numeric as points from let_off l where not l.kept group by l.week_id
  ),
  owed_parts as (
    -- What a week dealt before part 3a kept for the group, less that part.
    select g.week_id, g.group_id, g.user_id,
           g.share * case when t.total > 0 then greatest(0, 1 - coalesce(e.points, 0) / t.total) else 1 end as owed
    from public.week_group_shares g
    join totals t on t.week_id = g.week_id
    left join excused e on e.week_id = g.week_id
    where g.house_id = p_house and g.week_id in (select id from past)
    union all
    -- Each John's sharers since, less each one's share of a John let off.
    select a.week_id, js.group_id, js.user_id,
           round(sum(js.share), 2) - coalesce(round(sum(js.share) filter (where l.id is not null), 2), 0)
    from public.assignments a
    join public.john_sharers js on js.assignment_id = a.id
    left join let_off l on l.id = a.id
    where a.house_id = p_house and a.week_id in (select id from past) and js.group_id is not null
    group by a.week_id, js.group_id, js.user_id
  ),
  owed as (
    select o.user_id, o.group_id, sum(o.owed) as owed from owed_parts o group by o.user_id, o.group_id
  ),
  kept as (
    select distinct g.week_id, g.group_id from group_shares g
  ),
  grouped as (
    select a.*, j.group_id
    from public.assignments a
    join public.johns j on j.id = a.john_id
    join kept k on k.week_id = a.week_id and k.group_id = j.group_id
    where a.flagged_at is null
  ),
  work as (
    select coalesce(a.covered_by, a.user_id) as user_id, a.group_id, a.points::numeric as points
    from grouped a
    where (a.covered_by is not null or a.outcome is distinct from 'missed')
      and (a.covered_by is not null or not (a.excused or a.outcome is not distinct from 'excused'))
      and a.absent_at is null
      and not exists (
        select 1 from public.crew_members c where c.job_id = coalesce(a.job_id, a.id) and c.user_id = coalesce(a.covered_by, a.user_id)
      )
    union all
    select c.user_id, a.group_id, c.points
    from public.crew_members c
    join grouped a on a.id = c.assignment_id
  ),
  credited as (
    select w.user_id, w.group_id, sum(w.points) as credited from work w group by w.user_id, w.group_id
  )
  select coalesce(o.user_id, c.user_id), coalesce(o.group_id, c.group_id), coalesce(o.owed, 0), coalesce(c.credited, 0)
  from owed o
  full join credited c on c.user_id = o.user_id and c.group_id = o.group_id;
end;
$$;

comment on function public.house_group_balances(uuid, date) is
  'Each person''s points owed and done in each group''s pool over every week before one; a John let off gives its own sharers back their share of it.';

