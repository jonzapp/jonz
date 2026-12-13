-- Notices on the site, and the site's Report a problem (12 December 2026,
-- the Jonz site plan's part 3; Glyn: "alert banners should also show on
-- the site" and "report an issue through the site ... that uses the
-- existing stuff").
--
-- Notices: each says where it shows, the app, the site (jonz.app's front
-- door and articles) or both. Those already up stay in the app.
--
-- Reports: the site's /report needs no account. The API checks the bot
-- check, puts the screenshots in report-shots under site/, then calls
-- receive_site_report as the server. It lands in the Inbox like any other
-- report, with source 'site' and the address the visitor gave, so the
-- owner's reply goes by email as an emailed report's does. The address is
-- never taken as an account's: anyone can type anyone's.

-- --- Notices: where each shows ------------------------------------------------------------

alter table public.notices
  add column shows_on text not null default 'app'
    constraint notices_shows_on_check check (shows_on in ('app', 'site', 'both'));

comment on table public.notices is 'Banners the owner shows in the app, on the site, or both.';
comment on column public.notices.shows_on is 'Where the band shows: app, site (jonz.app''s front door and articles) or both.';

-- save_notice gains where it shows; left out, a new notice shows in the app
-- and a changed one stays where it was (Ask Jonz and the MCP tools may leave it out).
drop function public.save_notice(uuid, text, text, text, text, text, timestamptz, timestamptz);

create function public.save_notice(
  p_id uuid, p_kind text, p_title text, p_body text, p_link_label text, p_link_url text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_shows_on text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  old_row public.notices;
  new_row public.notices;
begin
  if not public.can_app('notices:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if p_ends_at is not null and p_ends_at <= coalesce(p_starts_at, now()) then
    raise exception 'notice_ends_first';
  end if;

  if p_id is null then
    insert into public.notices (kind, title, body, link_label, link_url, starts_at, ends_at, created_by, shows_on)
    values (
      p_kind, btrim(p_title), coalesce(btrim(p_body), ''), nullif(btrim(p_link_label), ''),
      nullif(btrim(p_link_url), ''), coalesce(p_starts_at, now()), p_ends_at, auth.uid(), coalesce(p_shows_on, 'app')
    )
    returning * into new_row;
  else
    select * into old_row from public.notices where id = p_id for update;
    if not found then
      raise exception 'not_found';
    end if;
    update public.notices set
      kind = p_kind,
      title = btrim(p_title),
      body = coalesce(btrim(p_body), ''),
      link_label = nullif(btrim(p_link_label), ''),
      link_url = nullif(btrim(p_link_url), ''),
      starts_at = coalesce(p_starts_at, old_row.starts_at),
      ends_at = p_ends_at,
      shows_on = coalesce(p_shows_on, old_row.shows_on),
      updated_at = now()
    where id = p_id
    returning * into new_row;
  end if;

  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (
    auth.uid(), 'notice.save', 'notice', new_row.id::text,
    case when old_row.id is null then null else to_jsonb(old_row) end, to_jsonb(new_row)
  );
  return new_row.id;
end;
$$;

comment on function public.save_notice(uuid, text, text, text, text, text, timestamptz, timestamptz, text) is
  'Puts up a notice, or changes one, and where it shows; owner only, in the audit log.';
revoke all on function public.save_notice(uuid, text, text, text, text, text, timestamptz, timestamptz, text) from public, anon, authenticated;
grant all on function public.save_notice(uuid, text, text, text, text, text, timestamptz, timestamptz, text) to authenticated;

-- The owner's list says where each shows.
drop function public.owner_notices_page(text, text, text, timestamptz, timestamptz, integer, timestamptz, uuid);

create function public.owner_notices_page(
  p_q text default null, p_kind text default null, p_state text default null,
  p_after timestamptz default null, p_before timestamptz default null,
  p_limit integer default 50, p_cursor_at timestamptz default null, p_cursor_id uuid default null
) returns table (
  id uuid, kind text, title text, body text, link_label text, link_url text,
  starts_at timestamptz, ends_at timestamptz, shows_on text
)
language sql stable set search_path = '' as $$
  select public.check_can_app('admin:read');
  select n.id, n.kind, n.title, n.body, n.link_label, n.link_url, n.starts_at, n.ends_at, n.shows_on
  from public.owner_notices_matching(p_q, p_kind, p_state, p_after, p_before) n
  where p_cursor_at is null or (n.starts_at, n.id) < (p_cursor_at, p_cursor_id)
  order by n.starts_at desc, n.id desc
  limit p_limit;
$$;

comment on function public.owner_notices_page(text, text, text, timestamptz, timestamptz, integer, timestamptz, uuid) is
  'Every notice, newest start first, a page at a time.';
revoke all on function public.owner_notices_page(text, text, text, timestamptz, timestamptz, integer, timestamptz, uuid) from public, anon, authenticated;
grant all on function public.owner_notices_page(text, text, text, timestamptz, timestamptz, integer, timestamptz, uuid) to authenticated;

-- What's on now says where each shows too.
create or replace function public.live_notices() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'link_label', n.link_label,
                                               'link_url', n.link_url, 'starts_at', n.starts_at, 'ends_at', n.ends_at,
                                               'shows_on', n.shows_on) order by n.starts_at desc), '[]'::jsonb)
  from (select * from public.notices where starts_at <= now() and (ends_at is null or ends_at > now()) order by starts_at desc limit 50) n;
$$;

-- --- Reports from the site ----------------------------------------------------------------

alter table public.reports drop constraint reports_source_check;
alter table public.reports
  add constraint reports_source_check check (source in ('app', 'email', 'site'));

comment on table public.reports is 'Problems, ideas and questions people sent from the app, by email or from the site.';

create function public.receive_site_report(
  p_kind text, p_words text, p_email text, p_details jsonb default null, p_shots text[] default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  words text := btrim(coalesce(p_words, ''));
  addr text := lower(btrim(coalesce(p_email, '')));
  shots text[] := coalesce(p_shots, '{}');
  shot text;
  made uuid;
begin
  if p_kind is null or p_kind not in ('problem', 'idea', 'question') then
    raise exception 'report_kind' using errcode = 'P0001';
  end if;
  if char_length(words) not between 1 and 2000 then
    raise exception 'report_words' using errcode = 'P0001';
  end if;
  if char_length(addr) > 320 or addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'report_email' using errcode = 'P0001';
  end if;
  if cardinality(shots) > 3 then
    raise exception 'report_shot' using errcode = 'P0001';
  end if;
  foreach shot in array shots loop
    if shot is null
      or shot !~ '^site/[0-9a-f-]{36}\.jpg$'
      or not exists (select 1 from storage.objects o where o.bucket_id = 'report-shots' and o.name = shot) then
      raise exception 'report_shot' using errcode = 'P0001';
    end if;
  end loop;

  -- As many a day from one address as the app lets one person send, and a
  -- cap on the site as a whole, so a flood can't bury the Inbox.
  perform pg_advisory_xact_lock(hashtextextended('jonz.site-reports', 0));
  if (select count(*) from public.reports r
      where r.source = 'site' and lower(r.from_email) = addr and r.created_at > now() - interval '1 day') >= 5
     or (select count(*) from public.reports r
      where r.source = 'site' and r.created_at > now() - interval '1 day') >= 200 then
    raise exception 'report_limit' using errcode = 'P0001';
  end if;

  insert into public.reports (kind, words, details, shots, source, from_email)
  values (p_kind, words, p_details, shots, 'site', addr)
  returning id into made;
  return made;
end;
$$;

comment on function public.receive_site_report(text, text, text, jsonb, text[]) is
  'A report sent from the site''s /report page, with no account: the server calls it once the bot check has passed.';
revoke all on function public.receive_site_report(text, text, text, jsonb, text[]) from public, anon, authenticated;
grant all on function public.receive_site_report(text, text, text, jsonb, text[]) to service_role;
