-- Changing the day a house's week starts on waits for the week in hand
-- (docs/specs/steady-weeks.md, "Changing the day the week starts on"; the
-- game logic review of 29 November 2026, finding 4). Until now the new day
-- took hold at once: the clock looked for a week starting on the new day,
-- found none, and dealt a second week over the one still running.
--
-- Now houses.week_starts stays as it is while a week is running, so that
-- week and everything read against it keep their days, and the day asked
-- for waits in houses.next_week_starts. The clock takes it up once the
-- week has ended (lib/engine/tick.ts), and deals the next week from the
-- new day nearest to that end (core dealsNow).

alter table public.houses
  add column next_week_starts smallint,
  add constraint houses_next_week_starts check (
    next_week_starts is null or (next_week_starts between 1 and 7 and next_week_starts <> week_starts)
  );

comment on column public.houses.next_week_starts is
  'The day the week will start on (1 Monday to 7 Sunday) once the week in hand has ended; null when nothing is waiting. Kept by the hold_week_start trigger: nobody is granted it.';

-- Every way of changing week_starts goes through this: Rules' form
-- (save_house_rules), the API, or the column itself. It reads the house's
-- weeks as their owner, so whether a week is running never depends on what
-- the person saving may read.
create or replace function public.hold_week_start()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.week_starts = old.week_starts then
    -- The day it already is: nothing waits any more.
    if new.next_week_starts is not distinct from old.next_week_starts then
      new.next_week_starts := null;
    end if;
  elsif new.next_week_starts is distinct from old.next_week_starts then
    -- The clock taking up the day that waited: it sets both itself.
    null;
  elsif exists (select 1 from public.weeks w where w.house_id = new.id and w.ends_at > now()) then
    new.next_week_starts := new.week_starts;
    new.week_starts := old.week_starts;
  else
    new.next_week_starts := null;
  end if;
  return new;
end;
$$;

comment on function public.hold_week_start() is
  'Trigger on houses: a new week start waits in next_week_starts while a week is running, and picking the day it already is drops whatever was waiting.';

revoke all on function public.hold_week_start() from public, anon, authenticated;
grant all on function public.hold_week_start() to service_role;

create trigger hold_week_start
  before update of week_starts on public.houses
  for each row execute function public.hold_week_start();
