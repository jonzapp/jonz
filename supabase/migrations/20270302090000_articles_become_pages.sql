-- Articles become pages (14 December 2026). Glyn: put the guides in
-- "articles of type guide" and use the same models, and "re-name the db
-- models potentially to make more general". One table will hold everything
-- the owner writes for people to read: the site's articles now, the guide's
-- pages next (thread "Make the guide editable like articles").
--
-- Only names change here: articles is pages, article_previews is
-- page_previews (its article column is page), and the functions that read
-- or write them take the new name (owner_pages_page, owner_pages_count,
-- owner_page, save_page, delete_page, save_page_preview), recreated as
-- Postgres doesn't rewrite a function's body (database standards rule 24).
-- The pictures' "where it's used" reads pages. Every row, rule and grant
-- stays as it was. One step, as only Glyn's house is on the app.

-- --- The tables ---------------------------------------------------------------------------

alter table public.articles rename to pages;
alter table public.pages rename constraint articles_about_check to pages_about_check;
alter table public.pages rename constraint articles_body_check to pages_body_check;
alter table public.pages rename constraint articles_meta_check to pages_meta_check;
alter table public.pages rename constraint articles_name_check to pages_name_check;
alter table public.pages rename constraint articles_slug_check to pages_slug_check;
alter table public.pages rename constraint articles_state_check to pages_state_check;
alter table public.pages rename constraint articles_title_check to pages_title_check;
alter table public.pages rename constraint articles_topic_check to pages_topic_check;
alter index public.articles_pkey rename to pages_pkey;
alter index public.articles_slug_key rename to pages_slug_key;
alter trigger articles_set_updated_at on public.pages rename to pages_set_updated_at;
alter policy "anyone reads the published articles" on public.pages rename to "anyone reads the published pages";
alter policy "people read the published articles, the owner reads every artic" on public.pages
  rename to "people read the published pages, the owner reads every page";

comment on table public.pages is 'What the owner writes for people to read, in MDX: the site''s articles. Everyone reads the published ones, the admin pages every one.';
comment on column public.pages.body is 'Its words in MDX: Markdown and the site''s blocks (Fact, ChoreChart, Diagram, Figure).';

alter table public.article_previews rename to page_previews;
alter table public.page_previews rename column article to page;
alter table public.page_previews rename constraint article_previews_article_check to page_previews_page_check;
alter table public.page_previews rename constraint article_previews_created_by_fkey to page_previews_created_by_fkey;
alter index public.article_previews_pkey rename to page_previews_pkey;
alter index public.article_previews_expires_at_idx rename to page_previews_expires_at_idx;
alter index public.article_previews_created_by_idx rename to page_previews_created_by_idx;
alter trigger article_previews_set_updated_at on public.page_previews rename to page_previews_set_updated_at;

comment on table public.page_previews is 'A draft page as the editor has it, for the site to draw for an hour. Server only; the site asks for one by its id.';
comment on column public.page_previews.page is 'The page as the site reads one (slug, title, name, meta, about, topic, writtenOn, updatedOn, body).';

-- --- The functions, by their new names -----------------------------------------------------

drop function public.owner_articles_page(text, text, text, integer, timestamptz, uuid);
drop function public.owner_articles_count(text, text, text);
drop function public.owner_articles_matching(text, text, text);
drop function public.owner_article(uuid);
drop function public.save_article(uuid, text, text, text, text, text, text, text, text, date, boolean);
drop function public.delete_article(uuid);
drop function public.save_article_preview(jsonb);

create function public.owner_pages_matching(p_q text, p_topic text, p_state text)
returns setof public.pages
language sql stable
set search_path = ''
as $$
  select a.* from public.pages a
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

revoke all on function public.owner_pages_matching(text, text, text) from public, anon, authenticated;
grant all on function public.owner_pages_matching(text, text, text) to authenticated, service_role;
comment on function public.owner_pages_matching(text, text, text) is
  'The pages a search, topic and state pick out, as the caller may read them (the owner reads every one).';

create function public.owner_pages_page(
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
  from public.owner_pages_matching(p_q, p_topic, p_state) a
  where p_cursor_at is null or (a.updated_at, a.id) < (p_cursor_at, p_cursor_id)
  order by a.updated_at desc, a.id desc
  limit p_limit;
$$;

revoke all on function public.owner_pages_page(text, text, text, integer, timestamptz, uuid) from public, anon, authenticated;
grant all on function public.owner_pages_page(text, text, text, integer, timestamptz, uuid) to authenticated, service_role;
comment on function public.owner_pages_page(text, text, text, integer, timestamptz, uuid) is
  'Every page, the last changed first, a page of the list at a time.';

create function public.owner_pages_count(p_q text default null, p_topic text default null, p_state text default null)
returns integer
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select count(*)::integer from public.owner_pages_matching(p_q, p_topic, p_state);
$$;

revoke all on function public.owner_pages_count(text, text, text) from public, anon, authenticated;
grant all on function public.owner_pages_count(text, text, text) to authenticated, service_role;
comment on function public.owner_pages_count(text, text, text) is 'How many pages a search, topic and state pick out.';

create function public.save_page(
  p_id uuid, p_slug text, p_title text, p_name text, p_meta text, p_about text,
  p_topic text, p_body text, p_state text, p_written_on date, p_shows_updated boolean
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.pages;
  new_row public.pages;
  new_slug text := lower(btrim(p_slug));
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.pages a
    where a.id is distinct from p_id and (a.slug = new_slug or new_slug = any (a.old_slugs))
  ) then
    raise exception 'article_slug_taken';
  end if;

  if p_id is null then
    insert into public.pages (slug, title, name, meta, about, topic, body, state, written_on, shows_updated)
    values (
      new_slug, btrim(p_title), btrim(p_name), btrim(p_meta), btrim(p_about), p_topic, p_body,
      p_state, coalesce(p_written_on, current_date), coalesce(p_shows_updated, false)
    )
    returning * into new_row;
  else
    select * into old_row from public.pages a where a.id = p_id for update;
    if not found then
      raise exception 'not_found';
    end if;
    update public.pages a set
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
    auth.uid(), 'page.save', 'page', new_row.id::text,
    case when old_row.id is null then null else to_jsonb(old_row) - 'body' end, to_jsonb(new_row) - 'body'
  );
  return new_row.id;
end;
$$;

revoke all on function public.save_page(uuid, text, text, text, text, text, text, text, text, date, boolean) from public, anon, authenticated;
grant all on function public.save_page(uuid, text, text, text, text, text, text, text, text, date, boolean) to authenticated, service_role;
comment on function public.save_page(uuid, text, text, text, text, text, text, text, text, date, boolean) is
  'Save a page (a new one without an id): its words, address, topic and state. A new address keeps the old one leading to it. Owner only, in the audit log.';

create function public.delete_page(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.pages;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  select * into old_row from public.pages a where a.id = p_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  -- A published page has readers and links: archive it first, so deleting is never the first step.
  if old_row.state = 'published' then
    raise exception 'article_published';
  end if;
  delete from public.pages a where a.id = p_id;
  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'page.delete', 'page', p_id::text, to_jsonb(old_row), null);
end;
$$;

revoke all on function public.delete_page(uuid) from public, anon, authenticated;
grant all on function public.delete_page(uuid) to authenticated, service_role;
comment on function public.delete_page(uuid) is 'Delete a page that isn''t published (archive it first). Owner only, in the audit log with its words.';

create function public.owner_page(p_id uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select to_jsonb(a) - 'created_at' from public.pages a where a.id = p_id;
$$;

revoke all on function public.owner_page(uuid) from public, anon, authenticated;
grant all on function public.owner_page(uuid) to authenticated, service_role;
comment on function public.owner_page(uuid) is 'One page as the editor opens it, every field, draft or not; null when there''s none.';

create function public.save_page_preview(p_page jsonb)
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
  delete from public.page_previews p where p.expires_at < now();
  insert into public.page_previews (page, created_by) values (p_page, auth.uid()) returning id into made;
  return made;
end;
$$;

revoke all on function public.save_page_preview(jsonb) from public, anon, authenticated;
grant all on function public.save_page_preview(jsonb) to authenticated, service_role;
comment on function public.save_page_preview(jsonb) is 'Keep a draft for an hour for the site to draw, and say where. Owner only.';

-- --- Where a picture is used, read from pages ----------------------------------------------

create or replace function public.site_picture_uses(p_id uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(u.use order by u.place, u.title), '[]'::jsonb)
  from (
    select 1 as place, a.title, jsonb_build_object('kind', 'article', 'id', a.id, 'title', a.title, 'slug', a.slug, 'state', a.state) as use
    from public.pages a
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
  'Where a picture shows: each page naming it (<Figure picture="id" />) and each front door place set to it, as the caller may read them.';

create or replace function public.owner_pictures_matching(p_q text, p_used text)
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
      select 1 from public.pages a
      where position('picture="' || p.id::text || '"' in a.body) > 0 and a.title ilike '%' || btrim(p_q) || '%'
    );
$$;

revoke all on function public.owner_pictures_matching(text, text) from public, anon, authenticated;
grant all on function public.owner_pictures_matching(text, text) to authenticated, service_role;
comment on function public.owner_pictures_matching(text, text) is
  'The pictures a search picks out (a name, what it shows, or a page it''s in), each with where it''s used, as the caller may read them.';

-- --- Saved owner chats ---------------------------------------------------------------------

-- A card saved in the owner's Ask Jonz chats names its moves by kind: an
-- article's save and delete are page_save and page_delete now, and a saved
-- page's id is pageId. The chats keep their place in the list.
alter table public.owner_ask_chats disable trigger owner_ask_chats_set_updated_at;
update public.owner_ask_chats
  set turns = replace(replace(replace(turns::text, '"article_save"', '"page_save"'), '"article_delete"', '"page_delete"'), '"articleId"', '"pageId"')::jsonb
  where turns::text ~ '"(article_save|article_delete|articleId)"';
alter table public.owner_ask_chats enable trigger owner_ask_chats_set_updated_at;
