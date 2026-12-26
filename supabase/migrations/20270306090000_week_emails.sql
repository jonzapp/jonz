-- Your Johns this week, by email (docs/specs/week-email.md; the review by
-- the app's goals, 21 December 2026, improvement 2): each week, once it's
-- dealt, everyone in a house whose reminders are off on every device gets
-- an email of the Johns they were dealt. Free for every house.
--
-- week_emails keeps one row for each house and week sent, written by the
-- clock just before it sends, so two clocks never send one twice and a week
-- dealt again isn't sent again. Server only: nobody in the house reads it.
--
-- notification_prefs.wants_week_email says whether you want it: yes until
-- you say no. save_notifications takes it as p_wants_week_email, optional,
-- so an app from before this saves as it did and leaves it as it is.
-- my_notifications reads it.
--
-- weeks_to_email(now) is the houses' weeks still to send: dealt, running and
-- not sent, while it's daytime where the house is, so a week dealt at
-- midnight is told in the morning. week_email_readers(house) is who gets a
-- house's: everyone living there who signs in, has no device with reminders
-- on and hasn't said no, with their address, name, language and time zone.
-- Both server only.
--
-- Weeks already running as this arrives count as sent, so nobody gets one
-- halfway through a week: the first go out with the next deal.

-- --- Whether you want it -----------------------------------------------------------------

alter table public.notification_prefs add column wants_week_email boolean not null default true;

comment on column public.notification_prefs.wants_week_email is 'Whether to email this person their Johns each week while no device of theirs has reminders on.';

grant insert (wants_week_email), update (wants_week_email) on public.notification_prefs to authenticated;

-- One more argument, so it is made again rather than replaced.
drop function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean);

create function public.save_notifications(
  p_wants_reminders boolean,
  p_wants_checks boolean,
  p_wants_flags boolean,
  p_wants_deal boolean,
  p_quiet_from smallint,
  p_quiet_until smallint,
  p_timezone text,
  p_wants_month_report boolean default null,
  p_wants_week_email boolean default null
) returns void
    language sql
    set search_path to ''
    as $$
  insert into public.notification_prefs as p (
    user_id, wants_reminders, wants_checks, wants_flags, wants_deal, quiet_from, quiet_until, timezone, wants_month_report, wants_week_email, updated_at
  )
  values (
    (select auth.uid()), p_wants_reminders, p_wants_checks, p_wants_flags, p_wants_deal, p_quiet_from, p_quiet_until, p_timezone,
    coalesce(p_wants_month_report, true), coalesce(p_wants_week_email, true), now()
  )
  on conflict (user_id) do update
    set wants_reminders = excluded.wants_reminders, wants_checks = excluded.wants_checks, wants_flags = excluded.wants_flags,
        wants_deal = excluded.wants_deal, quiet_from = excluded.quiet_from, quiet_until = excluded.quiet_until,
        timezone = excluded.timezone,
        -- Left out, each stays as it was.
        wants_month_report = coalesce(p_wants_month_report, p.wants_month_report),
        wants_week_email = coalesce(p_wants_week_email, p.wants_week_email),
        updated_at = excluded.updated_at;
$$;

alter function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean, boolean) owner to postgres;
revoke all on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean, boolean) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean, boolean) to authenticated;
comment on function public.save_notifications(boolean, boolean, boolean, boolean, smallint, smallint, text, boolean, boolean) is
  'Save what to push you, when to keep quiet, and whether to email you the monthly report and your Johns each week (left out, each stays as it was).';

create or replace function public.my_notifications()
 returns jsonb
 language sql
 stable
 set search_path to ''
as $$
  select jsonb_build_object('wants_reminders', p.wants_reminders, 'wants_checks', p.wants_checks, 'wants_flags', p.wants_flags, 'wants_deal', p.wants_deal,
                            'quiet_from', p.quiet_from, 'quiet_until', p.quiet_until, 'timezone', p.timezone,
                            'wants_month_report', p.wants_month_report, 'wants_week_email', p.wants_week_email)
  from public.notification_prefs p
  where p.user_id = (select auth.uid());
$$;

-- --- Each house's weeks sent -------------------------------------------------------------

create table public.week_emails (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses (id) on delete cascade,
  starts_on date not null,
  reader_count integer not null constraint week_emails_reader_count_check check (reader_count >= 0),
  created_at timestamptz not null default now(),
  constraint week_emails_house_id_starts_on_key unique (house_id, starts_on)
);

comment on table public.week_emails is 'Each week whose Johns were emailed: the house, the day the week starts on and how many people it went to, written as it starts sending. Server only.';

alter table public.week_emails enable row level security;
revoke all on public.week_emails from public, anon, authenticated;
grant select, insert, delete on public.week_emails to service_role;

-- Weeks running now were dealt before this email was: they count as sent, to nobody.
insert into public.week_emails (house_id, starts_on, reader_count)
select w.house_id, w.starts_on, 0
from public.weeks w
where w.starts_at <= now() and w.ends_at > now();

-- --- The weeks to send, and who gets one -------------------------------------------------

create function public.weeks_to_email(p_now timestamptz)
returns table (house_id uuid, name text, kind text, timezone text, week_starts smallint, week_id uuid, starts_on date)
language sql
stable
security definer
set search_path = ''
as $$
  select h.id, h.name, h.kind, h.timezone, h.week_starts, w.id, w.starts_on
  from public.houses h
  join public.weeks w on w.house_id = h.id
  where w.starts_at <= p_now
    and w.ends_at > p_now
    and w.skipped_at is null
    -- From 08:00 up to 21:00 where the house is.
    and extract(hour from p_now at time zone h.timezone) between 8 and 20
    and not exists (select 1 from public.week_emails e where e.house_id = w.house_id and e.starts_on = w.starts_on)
  order by w.starts_at, h.id;
$$;

comment on function public.weeks_to_email(timestamptz) is 'The houses whose week is dealt, running and not yet emailed at this moment, while it is daytime (08:00 to 21:00) where the house is.';
revoke all on function public.weeks_to_email(timestamptz) from public, anon, authenticated, jonz_api;
grant execute on function public.weeks_to_email(timestamptz) to service_role;


create function public.week_email_readers(p_house uuid)
returns table (user_id uuid, email text, name text, language text, timezone text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, u.email::text, pr.display_name, pr.language, n.timezone
  from public.members m
  join public.profiles pr on pr.id = m.user_id
  join auth.users u on u.id = m.user_id
  left join public.notification_prefs n on n.user_id = m.user_id
  where m.house_id = p_house
    and m.signs_in
    and pr.deleted_at is null
    and u.email is not null
    and coalesce(n.wants_week_email, true)
    -- A device with reminders on already says the week is dealt.
    and not exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
  order by m.joined_at, m.user_id;
$$;

comment on function public.week_email_readers(uuid) is 'Who gets a house''s weekly email of their Johns: everyone living there who signs in, has reminders off on every device and wants it, with their address, name, language and time zone.';
revoke all on function public.week_email_readers(uuid) from public, anon, authenticated, jonz_api;
grant execute on function public.week_email_readers(uuid) to service_role;
