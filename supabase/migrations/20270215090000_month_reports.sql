-- The monthly house report (docs/specs/month-report.md; the money model of
-- 10 December 2026, "Tuned House Pass"): early in each month, a house with
-- the House Pass gets an email of the month before: who did what, streaks,
-- and the money still owed (a family's pocket money).
--
-- month_reports keeps one row for each house and month sent, written by the
-- clock just before it sends, so two clocks never send one twice. Server
-- only: nobody in the house reads it.
--
-- notification_prefs.wants_month_report says whether you want it: yes until
-- you say no. save_notifications takes it as p_wants_month_report, optional,
-- so an app from before this (while Vercel and Supabase catch up with each
-- other) saves as it did and leaves it as it is. my_notifications reads it.
--
-- month_report_readers(house) is who gets a house's report: everyone living
-- there (a family's parents only) who hasn't said no, with their address,
-- name and language. Server only.

-- --- Whether you want it -----------------------------------------------------------------

alter table public.notification_prefs add column wants_month_report boolean not null default true;

comment on column public.notification_prefs.wants_month_report is 'Whether to email this person their house''s monthly report while it has the House Pass.';

grant insert (wants_month_report), update (wants_month_report) on public.notification_prefs to authenticated;

-- One more argument, so it is made again rather than replaced.
drop function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text);

create function public.save_notifications(
  p_wants_reminders boolean,
  p_wants_checks boolean,
  p_wants_flags boolean,
  p_wants_deal boolean,
  p_quiet_from smallint,
  p_quiet_until smallint,
  p_timezone text,
  p_wants_month_report boolean default null
) returns void
    language sql
    set search_path to ''
    as $$
  insert into public.notification_prefs as p (
    user_id, wants_reminders, wants_checks, wants_flags, wants_deal, quiet_from, quiet_until, timezone, wants_month_report, updated_at
  )
  values (
    (select auth.uid()), p_wants_reminders, p_wants_checks, p_wants_flags, p_wants_deal, p_quiet_from, p_quiet_until, p_timezone,
    coalesce(p_wants_month_report, true), now()
  )
  on conflict (user_id) do update
    set wants_reminders = excluded.wants_reminders, wants_checks = excluded.wants_checks, wants_flags = excluded.wants_flags,
        wants_deal = excluded.wants_deal, quiet_from = excluded.quiet_from, quiet_until = excluded.quiet_until,
        timezone = excluded.timezone,
        -- Left out, it stays as it was.
        wants_month_report = coalesce(p_wants_month_report, p.wants_month_report),
        updated_at = excluded.updated_at;
$$;

alter function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean) owner to postgres;
revoke all on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean) to authenticated;
comment on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean) is
  'Save what to push you, when to keep quiet, and whether to email you the monthly report (left out, it stays as it was).';

create or replace function public.my_notifications()
 returns jsonb
 language sql
 stable
 set search_path to ''
as $$
  select jsonb_build_object('wants_reminders', p.wants_reminders, 'wants_checks', p.wants_checks, 'wants_flags', p.wants_flags, 'wants_deal', p.wants_deal,
                            'quiet_from', p.quiet_from, 'quiet_until', p.quiet_until, 'timezone', p.timezone,
                            'wants_month_report', p.wants_month_report)
  from public.notification_prefs p
  where p.user_id = (select auth.uid());
$$;

-- --- Each house's reports sent -----------------------------------------------------------

create table public.month_reports (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses (id) on delete cascade,
  month text not null constraint month_reports_month_check check (month ~ '^\d{4}-\d{2}$'),
  reader_count integer not null constraint month_reports_reader_count_check check (reader_count >= 0),
  created_at timestamptz not null default now(),
  constraint month_reports_house_id_month_key unique (house_id, month)
);

comment on table public.month_reports is 'Each monthly house report sent: the house, the month it was about and how many people it went to, written as it starts sending. Server only.';

alter table public.month_reports enable row level security;
revoke all on public.month_reports from public, anon, authenticated;
grant select, insert, delete on public.month_reports to service_role;

-- --- Who gets it -------------------------------------------------------------------------

create function public.month_report_readers(p_house uuid)
returns table (user_id uuid, email text, name text, language text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, u.email::text, pr.display_name, pr.language
  from public.members m
  join public.houses h on h.id = m.house_id
  join public.profiles pr on pr.id = m.user_id
  join auth.users u on u.id = m.user_id
  left join public.notification_prefs n on n.user_id = m.user_id
  where m.house_id = p_house
    and m.signs_in
    and pr.deleted_at is null
    and u.email is not null
    and coalesce(n.wants_month_report, true)
    -- In a family it goes to the parents.
    and (h.kind <> 'family' or m.role = 'admin')
  order by m.joined_at, m.user_id;
$$;

comment on function public.month_report_readers(uuid) is 'Who gets a house''s monthly report: everyone living there who wants it (a family''s parents), with their address, name and language.';
revoke all on function public.month_report_readers(uuid) from public, anon, authenticated, jonz_api;
grant execute on function public.month_report_readers(uuid) to service_role;
