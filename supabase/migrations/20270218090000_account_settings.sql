-- Your settings follow your account (11 December 2026, Glyn: "put all
-- settings in the db for a user", "in one expandable place in db, so we can
-- extend in future"): what you set or put away in the app is kept here, so
-- every phone and computer you sign in on agrees.
--
-- account_settings holds one row for each person who has set something,
-- with one document of settings by name: Day or Night (look), the laptop's
-- side bar folded (railFolded), the help tours you've seen (toursSeen) and
-- whether you've answered Today's tour offer (tourOfferAnswered) and its
-- reminders offer (reminderOfferAnswered), and the notices you've closed
-- (closedNotices: notice id -> when). A new setting is a new name in the
-- document: no migration. Which names there are, and what each holds, is
-- AccountSettings in packages/core/src/account-settings.ts; /v1 takes only
-- those. A name that isn't there yet means nothing chosen: the app uses
-- that device's. Language, notifications and your days stay where they
-- were (profiles.language, notification_prefs, members), since emails and
-- pushes read them on the server.
--
-- my_settings reads yours; save_settings changes the names it's given and
-- leaves the rest as they are (a null takes one out). Both run as you,
-- under the table's rules.
--
-- The tours you've seen were kept in your sign-in's metadata (`tours`);
-- they're copied in here once, and the app reads them from here from now on.
--
-- finish_account_deletion clears the row with the rest of what's yours.

-- --- The table ---------------------------------------------------------------------------

create table public.account_settings (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  settings jsonb not null default '{}' constraint account_settings_settings_check
    check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.account_settings is 'What each person set or put away in the app (Day or Night, the side bar, tours seen, offers answered, notices closed), one document by name, the same on every device. No row means nothing chosen yet.';
comment on column public.account_settings.settings is 'Each setting by name (AccountSettings in packages/core/src/account-settings.ts); a name not there is not chosen yet.';

create trigger account_settings_set_updated_at before update on public.account_settings
  for each row execute function public.set_updated_at();

alter table public.account_settings enable row level security;

create policy "your own settings" on public.account_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "save your settings" on public.account_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "change your settings" on public.account_settings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.account_settings from public, anon, authenticated;
grant select on public.account_settings to authenticated;
grant insert (user_id, settings), update (settings) on public.account_settings to authenticated;
grant select, insert, update, delete on public.account_settings to service_role;

-- --- The tours you'd seen, from your sign-in's metadata ----------------------------------

insert into public.account_settings (user_id, settings)
select u.id,
       jsonb_build_object(
         'toursSeen', coalesce((
           select jsonb_agg(distinct e.tour)
           from jsonb_array_elements(u.raw_user_meta_data -> 'tours' -> 'seen') as e (tour)
           where jsonb_typeof(e.tour) = 'string'
         ), '[]'::jsonb),
         'tourOfferAnswered', coalesce(u.raw_user_meta_data -> 'tours' -> 'offerDone' = 'true'::jsonb, false)
       )
from auth.users u
join public.profiles p on p.id = u.id
where jsonb_typeof(u.raw_user_meta_data -> 'tours') = 'object'
  and jsonb_typeof(u.raw_user_meta_data -> 'tours' -> 'seen') = 'array'
  and p.deleted_at is null;

-- --- Reading and saving ------------------------------------------------------------------

create function public.my_settings()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select s.settings from public.account_settings s where s.user_id = (select auth.uid());
$$;

alter function public.my_settings() owner to postgres;
revoke all on function public.my_settings() from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.my_settings() to authenticated;
comment on function public.my_settings() is 'Your settings by name, the same on every device, or null before you''ve set any.';

create function public.save_settings(p_settings jsonb)
returns void
language sql
set search_path = ''
as $$
  insert into public.account_settings as s (user_id, settings)
  values ((select auth.uid()), jsonb_strip_nulls(coalesce(p_settings, '{}')))
  on conflict (user_id) do update
    -- The names given replace theirs; the rest stay as they were; a null takes one out.
    set settings = jsonb_strip_nulls(s.settings || coalesce(p_settings, '{}'));
$$;

alter function public.save_settings(jsonb) owner to postgres;
revoke all on function public.save_settings(jsonb) from public, anon, authenticated, service_role, jonz_api;
grant execute on function public.save_settings(jsonb) to authenticated;
comment on function public.save_settings(jsonb) is
  'Change the settings named, the same on every device; the rest stay as they were, and a null takes one out.';

-- --- Deleting an account clears them too ------------------------------------------------

create or replace function public.finish_account_deletion(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.members;
  heir uuid;
begin
  select * into m from public.members where user_id = p_user;
  if m.house_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('johns.members:' || m.house_id::text, 0));
    if m.role = 'admin' and not exists (
      select 1 from public.members where house_id = m.house_id and role = 'admin' and user_id <> p_user
    ) then
      select x.user_id into heir from public.members x
      where x.house_id = m.house_id and x.user_id <> p_user
      order by x.joined_at, x.user_id
      limit 1;
      if heir is not null then
        update public.members set role = 'admin' where house_id = m.house_id and user_id = heir;
      end if;
    end if;
    delete from public.members where house_id = m.house_id and user_id = p_user;
    perform public.pass_on_johns(m.house_id, p_user, now());
  end if;

  update public.houses set pass_bought_by = null where pass_bought_by = p_user;
  delete from public.push_subscriptions where user_id = p_user;
  delete from public.notification_prefs where user_id = p_user;
  delete from public.account_settings where user_id = p_user;
  delete from public.swap_offers where (asked_by = p_user or asked_user_id = p_user) and answer is null;
  -- The Wall said their name when they moved out; it can't look it up now.
  update public.events set data = data || jsonb_build_object('who', 'Someone who left')
  where user_id = p_user and data ? 'who';
  update public.profiles
  set display_name = 'Someone who left', avatar_url = null, deleted_at = coalesce(deleted_at, now())
  where id = p_user;
  update public.reports set shots = '{}', from_email = null, from_name = null
  where user_id = p_user and (shots <> '{}' or from_email is not null or from_name is not null);
end;
$$;
