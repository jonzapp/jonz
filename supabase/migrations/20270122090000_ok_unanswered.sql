-- A kid's tick no longer waits for a parent's OK for ever
-- (docs/specs/family-houses.md, step 2; the game logic review of
-- 29 November 2026, finding 7).
--
-- Until now a tick nobody answered stayed open with no closing time, and
-- one open John holds its week from closing, and every week and month after
-- it. Now a tick with no answer after three days counts as OK: the clock
-- lets it stand and says so on the Wall. Which ticks have waited long enough
-- is the engine's to say (core's okStandsAt): it hands them in as p_ids.

create function public.ok_unanswered(p_house uuid, p_at timestamptz, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  said_posts integer;
begin
  with stood as (
    update public.assignments a
    set awaits_ok = false, okayed_at = p_at
    where a.house_id = p_house and a.id = any (p_ids)
      and a.awaits_ok and a.outcome is null and a.done_at is not null
    returning a.id, a.job_id, a.name, a.user_id, a.covered_by
  ), said as (
    -- A Together John's places share one tick: it is said once.
    insert into public.events (house_id, kind, user_id, assignment_id, data)
    select distinct on (coalesce(s.job_id, s.id))
      p_house, 'okayed', null, s.id,
      jsonb_build_object('name', s.name, 'against', coalesce(s.covered_by, s.user_id), 'unanswered', true)
    from stood s
    order by coalesce(s.job_id, s.id), s.id
    returning 1
  )
  select count(*) into said_posts from said;
  return said_posts;
end;
$$;

comment on function public.ok_unanswered(uuid, timestamptz, uuid[]) is
  'The clock''s: each of these ticks of the house that still waits for a parent''s OK counts as OK from p_at, with an okayed post that names nobody. Answers how many ticks.';

revoke all on function public.ok_unanswered(uuid, timestamptz, uuid[]) from public, anon, authenticated;
grant all on function public.ok_unanswered(uuid, timestamptz, uuid[]) to service_role;
