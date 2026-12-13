-- The owner writes the site's articles on the admin pages (12 December 2026,
-- the Jonz site plan's part 3; Glyn: "do this and everything else too").
--
-- site:write lets the owner (not support) write the site. Here, it lets
-- them save an article, publish or
-- archive it, change its address (the old one keeps leading to it) and
-- delete one that isn't published. Every change is in the audit log. The
-- admin pages list them a page at a time, as they do notices.
--
-- article_previews holds a draft as the editor has it, unsaved edits and
-- all, for an hour, so the site can draw it at jonz.app/articles/preview/<id>
-- exactly as it will look. Only the server reads the table: the site asks
-- the API for one preview by its id, which nobody can guess.

-- --- Who may write them ------------------------------------------------------------------

insert into public.permissions (name, about, scope) values
  ('site:write', 'Write the site: save, publish, archive or delete an article, upload pictures, and change its settings', 'app');
insert into public.app_role_permissions (role, permission) values ('owner', 'site:write');
update public.permissions
  set about = 'See every admin page: Overview, Inbox, Houses, Messages, Notices, Promotions, Site, Deletions and the audit log'
  where name = 'admin:read';

-- --- The admin pages' list ---------------------------------------------------------------

create function public.owner_articles_matching(p_q text, p_topic text, p_state text)
returns setof public.articles
language sql stable
set search_path = ''
as $$
  select a.* from public.articles a
  where (p_topic is null or a.topic = p_topic)
    and (p_state is null or a.state = p_state)
    and (
      nullif(btrim(p_q), '') is null
      or a.title ilike '%' || btrim(p_q) || '%'
      or a.slug ilike '%' || btrim(p_q) || '%'
      or a.name ilike '%' || btrim(p_q) || '%'
      or a.meta ilike '%' || btrim(p_q) || '%'
    );
$$;

revoke all on function public.owner_articles_matching(text, text, text) from public, anon, authenticated;
grant all on function public.owner_articles_matching(text, text, text) to authenticated, service_role;
comment on function public.owner_articles_matching(text, text, text) is
  'The articles a search, topic and state pick out, as the caller may read them (the owner reads every one).';

create function public.owner_articles_page(
  p_q text default null, p_topic text default null, p_state text default null,
  p_limit integer default 50, p_cursor_at timestamptz default null, p_cursor_id uuid default null
)
returns table (
  id uuid, slug text, title text, name text, meta text, topic text, state text,
  written_on date, updated_at timestamptz
)
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select a.id, a.slug, a.title, a.name, a.meta, a.topic, a.state, a.written_on, a.updated_at
  from public.owner_articles_matching(p_q, p_topic, p_state) a
  where p_cursor_at is null or (a.updated_at, a.id) < (p_cursor_at, p_cursor_id)
  order by a.updated_at desc, a.id desc
  limit p_limit;
$$;

revoke all on function public.owner_articles_page(text, text, text, integer, timestamptz, uuid) from public, anon, authenticated;
grant all on function public.owner_articles_page(text, text, text, integer, timestamptz, uuid) to authenticated, service_role;
comment on function public.owner_articles_page(text, text, text, integer, timestamptz, uuid) is
  'Every article, the last changed first, a page at a time.';

create function public.owner_articles_count(p_q text default null, p_topic text default null, p_state text default null)
returns integer
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select count(*)::integer from public.owner_articles_matching(p_q, p_topic, p_state);
$$;

revoke all on function public.owner_articles_count(text, text, text) from public, anon, authenticated;
grant all on function public.owner_articles_count(text, text, text) to authenticated, service_role;
comment on function public.owner_articles_count(text, text, text) is 'How many articles a search, topic and state pick out.';

create function public.owner_article(p_id uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select to_jsonb(a) - 'created_at' from public.articles a where a.id = p_id;
$$;

revoke all on function public.owner_article(uuid) from public, anon, authenticated;
grant all on function public.owner_article(uuid) to authenticated, service_role;
comment on function public.owner_article(uuid) is 'One article as the editor opens it, every field, draft or not; null when there''s none.';

-- --- Saving one ---------------------------------------------------------------------------

create function public.save_article(
  p_id uuid, p_slug text, p_title text, p_name text, p_meta text, p_about text,
  p_topic text, p_body text, p_state text, p_written_on date, p_shows_updated boolean
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.articles;
  new_row public.articles;
  new_slug text := lower(btrim(p_slug));
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.articles a
    where a.id is distinct from p_id and (a.slug = new_slug or new_slug = any (a.old_slugs))
  ) then
    raise exception 'article_slug_taken';
  end if;

  if p_id is null then
    insert into public.articles (slug, title, name, meta, about, topic, body, state, written_on, shows_updated)
    values (
      new_slug, btrim(p_title), btrim(p_name), btrim(p_meta), btrim(p_about), p_topic, p_body,
      p_state, coalesce(p_written_on, current_date), coalesce(p_shows_updated, false)
    )
    returning * into new_row;
  else
    select * into old_row from public.articles a where a.id = p_id for update;
    if not found then
      raise exception 'not_found';
    end if;
    update public.articles a set
      slug = new_slug,
      -- A new address keeps the old one leading here; going back to an old one takes it off the list.
      old_slugs = case
        when old_row.slug = new_slug then old_row.old_slugs
        else array_append(array_remove(old_row.old_slugs, new_slug), old_row.slug)
      end,
      title = btrim(p_title),
      name = btrim(p_name),
      meta = btrim(p_meta),
      about = btrim(p_about),
      topic = p_topic,
      body = p_body,
      state = p_state,
      written_on = coalesce(p_written_on, old_row.written_on),
      shows_updated = coalesce(p_shows_updated, old_row.shows_updated)
    where a.id = p_id
    returning * into new_row;
  end if;

  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (
    auth.uid(), 'article.save', 'article', new_row.id::text,
    case when old_row.id is null then null else to_jsonb(old_row) - 'body' end, to_jsonb(new_row) - 'body'
  );
  return new_row.id;
end;
$$;

revoke all on function public.save_article(uuid, text, text, text, text, text, text, text, text, date, boolean) from public, anon, authenticated;
grant all on function public.save_article(uuid, text, text, text, text, text, text, text, text, date, boolean) to authenticated, service_role;
comment on function public.save_article(uuid, text, text, text, text, text, text, text, text, date, boolean) is
  'Save an article (a new one without an id): its words, address, topic and state. A new address keeps the old one leading to it. Owner only, in the audit log.';

create function public.delete_article(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.articles;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  select * into old_row from public.articles a where a.id = p_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  -- A published article has readers and links: archive it first, so deleting is never the first step.
  if old_row.state = 'published' then
    raise exception 'article_published';
  end if;
  delete from public.articles a where a.id = p_id;
  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'article.delete', 'article', p_id::text, to_jsonb(old_row), null);
end;
$$;

revoke all on function public.delete_article(uuid) from public, anon, authenticated;
grant all on function public.delete_article(uuid) to authenticated, service_role;
comment on function public.delete_article(uuid) is 'Delete an article that isn''t published (archive it first). Owner only, in the audit log with its words.';

-- --- Previews -----------------------------------------------------------------------------

create table public.article_previews (
  id uuid primary key default gen_random_uuid(),
  article jsonb not null constraint article_previews_article_check check (pg_column_size(article) <= 200000),
  created_by uuid references public.profiles (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '1 hour',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index article_previews_expires_at_idx on public.article_previews (expires_at);
create index article_previews_created_by_idx on public.article_previews (created_by);

comment on table public.article_previews is 'A draft article as the editor has it, for the site to draw for an hour. Server only; the site asks for one by its id.';
comment on column public.article_previews.article is 'The article as the site reads one (slug, title, name, meta, about, topic, writtenOn, updatedOn, body).';

create trigger article_previews_set_updated_at before update on public.article_previews
  for each row execute function public.set_updated_at();

alter table public.article_previews enable row level security;
revoke all on public.article_previews from public, anon, authenticated;
grant select, insert, delete on public.article_previews to service_role;

create function public.save_article_preview(p_article jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  made uuid;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  delete from public.article_previews p where p.expires_at < now();
  insert into public.article_previews (article, created_by) values (p_article, auth.uid()) returning id into made;
  return made;
end;
$$;

revoke all on function public.save_article_preview(jsonb) from public, anon, authenticated;
grant all on function public.save_article_preview(jsonb) to authenticated, service_role;
comment on function public.save_article_preview(jsonb) is 'Keep a draft for an hour for the site to draw, and say where. Owner only.';
