-- The site's pictures and settings, written on the owner's admin pages (12
-- December 2026, the Jonz site plan's part 3; Glyn: "Should be able to
-- configure things we might want to change over time").
--
-- Pictures: the owner uploads them to the private site-pictures bucket at
-- <id>.<jpg|png|webp> (the API hands out the upload link; the bucket's rule
-- lets only site:write put a file there), then site_pictures keeps each
-- one's name, what it shows (its alt text), size and shape. An article
-- shows one with <Figure picture="<id>" />, the front door by its slots in
-- the settings, so replacing a picture changes every page at once. A
-- picture that's used can't be deleted. Readers get the files through the
-- API (/files/picture/...), read with the server's key.
--
-- Settings: one record of the site's settings by name (site_settings.settings),
-- typed in core (SiteSettings), so a new setting needs no migration, as
-- account_settings has it. One left out is the code's own words.

-- --- Pictures -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, avif_autodetection, file_size_limit, allowed_mime_types, type)
values ('site-pictures', 'site-pictures', false, false, 5242880, '{image/jpeg,image/png,image/webp}', 'STANDARD');

create policy "the owner uploads the site's pictures" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-pictures' and (select public.can_app('site:write')));

create table public.site_pictures (
  id uuid primary key default gen_random_uuid(),
  path text not null
    constraint site_pictures_path_check check (path ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
  name text not null constraint site_pictures_name_check check (length(btrim(name)) between 1 and 80),
  alt text not null default '' constraint site_pictures_alt_check check (length(alt) <= 200),
  width integer not null constraint site_pictures_width_check check (width between 1 and 20000),
  height integer not null constraint site_pictures_height_check check (height between 1 and 20000),
  bytes integer not null constraint site_pictures_bytes_check check (bytes > 0),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint site_pictures_path_key unique (path)
);

comment on table public.site_pictures is
  'The site''s pictures: each file in the site-pictures bucket, its name, what it shows, size and shape. Only the owner reads it; the API reads it as the server for the site.';

create index site_pictures_created_by_idx on public.site_pictures (created_by);
create index site_pictures_updated_at_idx on public.site_pictures (updated_at desc, id desc);

create trigger site_pictures_set_updated_at before update on public.site_pictures
  for each row execute function public.set_updated_at();

alter table public.site_pictures enable row level security;

create policy "the owner reads the site's pictures" on public.site_pictures
  for select to authenticated using ((select public.can_app('admin:read')));

revoke all on public.site_pictures from public, anon, authenticated;
grant select on public.site_pictures to authenticated;
grant select, insert, update, delete on public.site_pictures to service_role;

-- --- Settings -----------------------------------------------------------------------------

create table public.site_settings (
  id boolean primary key default true constraint site_settings_id_check check (id),
  settings jsonb not null default '{}'::jsonb
    constraint site_settings_settings_check check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 65536),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.site_settings is
  'The site''s settings by name, one record (core SiteSettings); a name left out is the code''s own words. Only the owner reads it; the API reads it as the server for the site.';

create index site_settings_updated_by_idx on public.site_settings (updated_by);

create trigger site_settings_set_updated_at before update on public.site_settings
  for each row execute function public.set_updated_at();

alter table public.site_settings enable row level security;

create policy "the owner reads the site's settings" on public.site_settings
  for select to authenticated using ((select public.can_app('admin:read')));

revoke all on public.site_settings from public, anon, authenticated;
grant select on public.site_settings to authenticated;
grant select, insert, update, delete on public.site_settings to service_role;

insert into public.site_settings (id, settings) values (true, '{}'::jsonb);

-- --- Where a picture is used ----------------------------------------------------------------

create function public.site_picture_uses(p_id uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(u.use order by u.place, u.title), '[]'::jsonb)
  from (
    select 1 as place, a.title, jsonb_build_object('kind', 'article', 'id', a.id, 'title', a.title, 'slug', a.slug, 'state', a.state) as use
    from public.articles a
    where position('picture="' || p_id::text || '"' in a.body) > 0
    union all
    select 0, d.key, jsonb_build_object('kind', 'door', 'slot', d.key)
    from public.site_settings s, jsonb_each_text(coalesce(s.settings -> 'doorPictures', '{}'::jsonb)) d
    where jsonb_typeof(s.settings -> 'doorPictures') = 'object' and d.value = p_id::text
  ) u;
$$;

revoke all on function public.site_picture_uses(uuid) from public, anon, authenticated;
grant all on function public.site_picture_uses(uuid) to authenticated, service_role;
comment on function public.site_picture_uses(uuid) is
  'Where a picture shows: each article naming it (<Figure picture="id" />) and each front door place set to it, as the caller may read them.';

-- --- The admin pages' list ----------------------------------------------------------------

create function public.owner_pictures_matching(p_q text, p_used text)
returns table (picture public.site_pictures, uses jsonb)
language sql stable
set search_path = ''
as $$
  select p, public.site_picture_uses(p.id)
  from public.site_pictures p
  where nullif(btrim(p_q), '') is null
    or p.name ilike '%' || btrim(p_q) || '%'
    or p.alt ilike '%' || btrim(p_q) || '%'
    or exists (
      select 1 from public.articles a
      where position('picture="' || p.id::text || '"' in a.body) > 0 and a.title ilike '%' || btrim(p_q) || '%'
    );
$$;

revoke all on function public.owner_pictures_matching(text, text) from public, anon, authenticated;
grant all on function public.owner_pictures_matching(text, text) to authenticated, service_role;
comment on function public.owner_pictures_matching(text, text) is
  'The pictures a search picks out (a name, what it shows, or an article it''s in), each with where it''s used, as the caller may read them.';

create function public.owner_pictures_page(
  p_q text default null, p_used text default null,
  p_limit integer default 50, p_cursor_at timestamptz default null, p_cursor_id uuid default null
)
returns table (
  id uuid, path text, name text, alt text, width integer, height integer, bytes integer,
  uses jsonb, created_at timestamptz, updated_at timestamptz
)
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select (m.picture).id, (m.picture).path, (m.picture).name, (m.picture).alt, (m.picture).width, (m.picture).height,
    (m.picture).bytes, m.uses, (m.picture).created_at, (m.picture).updated_at
  from public.owner_pictures_matching(p_q, p_used) m
  where (p_used is null or (p_used = 'yes') = (jsonb_array_length(m.uses) > 0))
    and (p_cursor_at is null or ((m.picture).updated_at, (m.picture).id) < (p_cursor_at, p_cursor_id))
  order by (m.picture).updated_at desc, (m.picture).id desc
  limit p_limit;
$$;

revoke all on function public.owner_pictures_page(text, text, integer, timestamptz, uuid) from public, anon, authenticated;
grant all on function public.owner_pictures_page(text, text, integer, timestamptz, uuid) to authenticated, service_role;
comment on function public.owner_pictures_page(text, text, integer, timestamptz, uuid) is
  'Every picture, the last changed first, a page at a time, each with where it''s used.';

create function public.owner_pictures_count(p_q text default null, p_used text default null)
returns integer
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select count(*)::integer from public.owner_pictures_matching(p_q, p_used) m
  where p_used is null or (p_used = 'yes') = (jsonb_array_length(m.uses) > 0);
$$;

revoke all on function public.owner_pictures_count(text, text) from public, anon, authenticated;
grant all on function public.owner_pictures_count(text, text) to authenticated, service_role;
comment on function public.owner_pictures_count(text, text) is 'How many pictures a search and Used pick out.';

-- --- Saving and deleting a picture ---------------------------------------------------------

create function public.save_site_picture(p_id uuid, p_path text, p_name text, p_alt text, p_width integer, p_height integer)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.site_pictures;
  new_row public.site_pictures;
  size integer;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if p_id is not null then
    select * into old_row from public.site_pictures p where p.id = p_id for update;
    if not found then
      raise exception 'not_found';
    end if;
  end if;
  -- A new file (a new picture, or a replacement) must be in the bucket already.
  if old_row.id is null or old_row.path <> p_path then
    select (o.metadata ->> 'size')::integer into size
    from storage.objects o where o.bucket_id = 'site-pictures' and o.name = p_path;
    if size is null then
      raise exception 'picture_not_uploaded';
    end if;
  end if;

  if old_row.id is null then
    insert into public.site_pictures (path, name, alt, width, height, bytes, created_by)
    values (p_path, btrim(p_name), btrim(coalesce(p_alt, '')), p_width, p_height, size, auth.uid())
    returning * into new_row;
  else
    update public.site_pictures p set
      path = p_path,
      name = btrim(p_name),
      alt = btrim(coalesce(p_alt, '')),
      width = p_width,
      height = p_height,
      bytes = coalesce(size, old_row.bytes)
    where p.id = p_id
    returning * into new_row;
  end if;

  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'picture.save', 'picture', new_row.id::text, to_jsonb(old_row), to_jsonb(new_row));
  return jsonb_build_object(
    'id', new_row.id,
    'replaced', case when old_row.path is distinct from new_row.path then old_row.path end
  );
end;
$$;

revoke all on function public.save_site_picture(uuid, text, text, text, integer, integer) from public, anon, authenticated;
grant all on function public.save_site_picture(uuid, text, text, text, integer, integer) to authenticated, service_role;
comment on function public.save_site_picture(uuid, text, text, text, integer, integer) is
  'Keep an uploaded picture (a new one without an id), or change its name, what it shows, or its file; says which file it replaced, for the API to delete. Owner only, in the audit log.';

create function public.delete_site_picture(p_id uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.site_pictures;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  select * into old_row from public.site_pictures p where p.id = p_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  if jsonb_array_length(public.site_picture_uses(p_id)) > 0 then
    raise exception 'picture_in_use';
  end if;
  delete from public.site_pictures p where p.id = p_id;
  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'picture.delete', 'picture', old_row.id::text, to_jsonb(old_row), null);
  return old_row.path;
end;
$$;

revoke all on function public.delete_site_picture(uuid) from public, anon, authenticated;
grant all on function public.delete_site_picture(uuid) to authenticated, service_role;
comment on function public.delete_site_picture(uuid) is
  'Delete a picture nothing uses; returns its file, for the API to delete. Owner only, in the audit log.';

-- --- The settings ---------------------------------------------------------------------------

create function public.owner_site_settings()
returns jsonb
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select jsonb_build_object('settings', s.settings, 'updatedAt', s.updated_at) from public.site_settings s where s.id;
$$;

revoke all on function public.owner_site_settings() from public, anon, authenticated;
grant all on function public.owner_site_settings() to authenticated, service_role;
comment on function public.owner_site_settings() is 'The site''s settings as the owner''s page opens them, and when they last changed.';

create function public.save_site_settings(p_settings jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.site_settings;
  new_row public.site_settings;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  select * into old_row from public.site_settings s where s.id for update;
  update public.site_settings s set settings = p_settings, updated_by = auth.uid()
  where s.id
  returning * into new_row;
  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'site.settings', 'site', 'settings', old_row.settings, new_row.settings);
end;
$$;

revoke all on function public.save_site_settings(jsonb) from public, anon, authenticated;
grant all on function public.save_site_settings(jsonb) to authenticated, service_role;
comment on function public.save_site_settings(jsonb) is
  'Save the site''s settings (core SiteSettings, checked by the API): every one at once. Owner only, in the audit log.';
