-- Jonz's weekly Instagram post (14 December 2026). Glyn: "Could we automate
-- these kind of posting things weekly which I review in Claude", and picked
-- "Yes, build it" (docs/specs/instagram.md).
--
-- Claude drafts a post each week from one of the site's articles: its
-- pictures (what each one shows, which the API draws) and a caption. Glyn
-- looks at it in the project thread, and it goes out only when he approves
-- post_to_instagram with his code, like anything else that goes live.
--
-- They're the site's (its articles, told another way), so site:write, the
-- owner's and not support's, covers drafting, deleting and posting them.
-- instagram_posts is read and written only through the functions below.
-- instagram_tokens is the server's: the account's access token, renewed by
-- the API before it runs out (Instagram's last 60 days).

-- --- Who may post ------------------------------------------------------------------------

update public.permissions
  set about = 'Write the site: save, publish, archive or delete an article, upload pictures, change its settings, and post its articles on Jonz''s Instagram'
  where name = 'site:write';

-- --- The posts ---------------------------------------------------------------------------

create table public.instagram_posts (
  id uuid primary key default gen_random_uuid(),
  -- An article with a post can't be deleted (the post says where it came from).
  page_id uuid not null references public.pages (id) on delete restrict,
  slides jsonb not null
    constraint instagram_posts_slides_check check (jsonb_typeof(slides) = 'array' and jsonb_array_length(slides) between 2 and 10),
  caption text not null constraint instagram_posts_caption_check check (char_length(btrim(caption)) between 1 and 2200),
  state text not null default 'draft' constraint instagram_posts_state_check check (state in ('draft', 'posted', 'failed')),
  media_id text constraint instagram_posts_media_id_check check (char_length(media_id) <= 100),
  permalink text constraint instagram_posts_permalink_check check (permalink ~ '^https://www\.instagram\.com/'),
  failure text constraint instagram_posts_failure_check check (char_length(failure) <= 500),
  posted_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint instagram_posts_posted_check check ((state = 'posted') = (posted_at is not null and media_id is not null))
);

comment on table public.instagram_posts is
  'Server only. Jonz''s Instagram posts: the article each is made from, what its pictures show, its caption, and whether it went out. Read and written through the owner''s functions; the API draws the pictures.';
comment on column public.instagram_posts.slides is 'What each picture shows, in order (core InstagramSlide): the cover, steps, diagrams, and the one about Jonz.';

create index instagram_posts_page_id_idx on public.instagram_posts (page_id);
create index instagram_posts_created_by_idx on public.instagram_posts (created_by);
create index instagram_posts_updated_at_idx on public.instagram_posts (updated_at desc, id desc);

create trigger instagram_posts_set_updated_at before update on public.instagram_posts
  for each row execute function public.set_updated_at();

alter table public.instagram_posts enable row level security;
revoke all on public.instagram_posts from public, anon, authenticated;
grant all on public.instagram_posts to service_role;

-- --- The account's token -----------------------------------------------------------------

create table public.instagram_tokens (
  id uuid primary key default gen_random_uuid(),
  token text not null constraint instagram_tokens_token_check check (char_length(token) between 20 and 2000),
  -- When Instagram gave it: it lasts 60 days, and the API renews it once it's a week old.
  issued_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table public.instagram_tokens is
  'Server only. The Instagram account''s access tokens as the API renewed them, the newest in use (the first comes from INSTAGRAM_TOKEN).';

create index instagram_tokens_issued_at_idx on public.instagram_tokens (issued_at desc);

alter table public.instagram_tokens enable row level security;
revoke all on public.instagram_tokens from public, anon, authenticated;
grant all on public.instagram_tokens to service_role;

-- --- The owner's reads -------------------------------------------------------------------

create function public.owner_instagram_posts_page(
  p_state text default null, p_limit integer default 50, p_cursor_at timestamptz default null, p_cursor_id uuid default null
)
returns table (
  id uuid, page_id uuid, page_title text, state text, caption text, picture_count integer,
  permalink text, posted_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.check_can_app('admin:read');
  return query
    select p.id, p.page_id, a.title, p.state, p.caption, jsonb_array_length(p.slides), p.permalink, p.posted_at, p.updated_at
    from public.instagram_posts p
    join public.pages a on a.id = p.page_id
    where (p_state is null or p.state = p_state)
      and (p_cursor_at is null or (p.updated_at, p.id) < (p_cursor_at, p_cursor_id))
    order by p.updated_at desc, p.id desc
    limit p_limit;
end;
$$;

revoke all on function public.owner_instagram_posts_page(text, integer, timestamptz, uuid) from public, anon, authenticated;
grant all on function public.owner_instagram_posts_page(text, integer, timestamptz, uuid) to authenticated, service_role;
comment on function public.owner_instagram_posts_page(text, integer, timestamptz, uuid) is
  'Jonz''s Instagram posts, drafts too, the last changed first, a page of the list at a time.';

create function public.owner_instagram_post(p_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.check_can_app('admin:read');
  return (
    select (to_jsonb(p) - 'created_at') || jsonb_build_object('page', jsonb_build_object('slug', a.slug, 'title', a.title, 'state', a.state))
    from public.instagram_posts p
    join public.pages a on a.id = p.page_id
    where p.id = p_id
  );
end;
$$;

revoke all on function public.owner_instagram_post(uuid) from public, anon, authenticated;
grant all on function public.owner_instagram_post(uuid) to authenticated, service_role;
comment on function public.owner_instagram_post(uuid) is
  'One Instagram post in full: its pictures, caption and state, and the article it''s made from; null when there''s none.';

-- --- The owner's writes ------------------------------------------------------------------

create function public.save_instagram_post(p_id uuid, p_page uuid, p_slides jsonb, p_caption text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.instagram_posts;
  new_row public.instagram_posts;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  -- Its link in bio sends people to the article, so it must be one of the
  -- site's articles (not a guide page), and out.
  if not exists (select 1 from public.pages a where a.id = p_page and a.kind = 'article' and a.state = 'published') then
    raise exception 'page_not_published';
  end if;

  if p_id is null then
    insert into public.instagram_posts (page_id, slides, caption, created_by)
    values (p_page, p_slides, btrim(p_caption), auth.uid())
    returning * into new_row;
  else
    select * into old_row from public.instagram_posts p where p.id = p_id for update;
    if not found then
      raise exception 'not_found';
    end if;
    if old_row.state = 'posted' then
      raise exception 'instagram_post_out';
    end if;
    -- A changed post is a draft again, so it waits for Glyn's OK again.
    update public.instagram_posts p
      set page_id = p_page, slides = p_slides, caption = btrim(p_caption), state = 'draft', failure = null
      where p.id = p_id
      returning * into new_row;
  end if;

  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'instagram.save', 'instagram_post', new_row.id::text,
          case when old_row.id is null then null else to_jsonb(old_row) end, to_jsonb(new_row));
  return new_row.id;
end;
$$;

revoke all on function public.save_instagram_post(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant all on function public.save_instagram_post(uuid, uuid, jsonb, text) to authenticated, service_role;
comment on function public.save_instagram_post(uuid, uuid, jsonb, text) is
  'Save a draft Instagram post from a published article (a new one without an id), or change one that isn''t out. Owner only, in the audit log.';

create function public.delete_instagram_post(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  old_row public.instagram_posts;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  select * into old_row from public.instagram_posts p where p.id = p_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  -- One that's out stays as the record of it: take it down on Instagram itself.
  if old_row.state = 'posted' then
    raise exception 'instagram_post_out';
  end if;
  delete from public.instagram_posts p where p.id = p_id;
  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'instagram.delete', 'instagram_post', p_id::text, to_jsonb(old_row), null);
end;
$$;

revoke all on function public.delete_instagram_post(uuid) from public, anon, authenticated;
grant all on function public.delete_instagram_post(uuid) to authenticated, service_role;
comment on function public.delete_instagram_post(uuid) is 'Delete an Instagram post that isn''t out. Owner only, in the audit log.';

-- Posting: the API's post_to_instagram (lib/moves/instagram.ts) takes the post
-- as the person here, holding it until the operation ends so it can't go
-- out twice, sends it to Instagram, then says how it went with
-- instagram_post_sent, in the same transaction.
create function public.post_to_instagram(p_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  post public.instagram_posts;
begin
  if not public.can_app('site:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  select * into post from public.instagram_posts p where p.id = p_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  if post.state = 'posted' then
    raise exception 'instagram_post_out';
  end if;
  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (auth.uid(), 'instagram.post', 'instagram_post', p_id::text, null, jsonb_build_object('caption', post.caption));
  return jsonb_build_object('id', post.id, 'slides', post.slides, 'caption', post.caption, 'updated_at', post.updated_at);
end;
$$;

revoke all on function public.post_to_instagram(uuid) from public, anon, authenticated;
grant all on function public.post_to_instagram(uuid) to authenticated, service_role;
comment on function public.post_to_instagram(uuid) is
  'Take an Instagram post that isn''t out to send it, holding it until the operation ends. Owner only, in the audit log; the API sends it.';

create function public.instagram_post_sent(p_id uuid, p_media_id text, p_permalink text, p_failure text)
returns void
language sql
set search_path = ''
as $$
  update public.instagram_posts p set
    state = case when p_media_id is null then 'failed' else 'posted' end,
    media_id = p_media_id,
    permalink = case when p_permalink ~ '^https://www\.instagram\.com/' then p_permalink end,
    failure = case when p_media_id is null then left(p_failure, 500) end,
    posted_at = case when p_media_id is null then null else now() end
  where p.id = p_id;
$$;

revoke all on function public.instagram_post_sent(uuid, text, text, text) from public, anon, authenticated;
grant all on function public.instagram_post_sent(uuid, text, text, text) to service_role;
comment on function public.instagram_post_sent(uuid, text, text, text) is
  'Server only. How sending a post went: out (Instagram''s id and link) or refused (why).';

-- --- What the API reads as the server ----------------------------------------------------

create function public.instagram_post_to_draw(p_id uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'slides', p.slides, 'updated_at', p.updated_at,
    'page', jsonb_build_object('slug', a.slug, 'title', a.title, 'name', a.name, 'meta', a.meta)
  )
  from public.instagram_posts p
  join public.pages a on a.id = p.page_id
  where p.id = p_id;
$$;

revoke all on function public.instagram_post_to_draw(uuid) from public, anon, authenticated;
grant all on function public.instagram_post_to_draw(uuid) to service_role;
comment on function public.instagram_post_to_draw(uuid) is
  'Server only. What a post''s pictures show and the article they''re drawn from, for the API to draw them at their public address.';

create function public.instagram_token()
returns table (token text, issued_at timestamptz)
language sql stable
set search_path = ''
as $$
  select t.token, t.issued_at from public.instagram_tokens t order by t.issued_at desc limit 1;
$$;

revoke all on function public.instagram_token() from public, anon, authenticated;
grant all on function public.instagram_token() to service_role;
comment on function public.instagram_token() is 'Server only. The newest Instagram token the API keeps, and when Instagram gave it.';

create function public.keep_instagram_token(p_token text, p_issued_at timestamptz)
returns void
language sql
set search_path = ''
as $$
  -- Only the newest is used: the ones before it go as it's kept.
  delete from public.instagram_tokens t where t.issued_at <= p_issued_at;
  insert into public.instagram_tokens (token, issued_at) values (p_token, p_issued_at);
$$;

revoke all on function public.keep_instagram_token(text, timestamptz) from public, anon, authenticated;
grant all on function public.keep_instagram_token(text, timestamptz) to service_role;
comment on function public.keep_instagram_token(text, timestamptz) is 'Server only. Keep a renewed Instagram token, dropping the older ones.';
