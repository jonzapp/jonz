-- The audit's last two items (13 December 2026, the permission audit; Glyn:
-- "sure" to doing both).
--
-- 1. The Admin pages switch is only for Claude's own connections. An app
--    registers with the callback its sign-in ends at, and Jonz takes Claude's,
--    ChatGPT's or one on the person's own computer. Only Claude's
--    (claude.ai or claude.com) sends the sign-in's code to Claude alone; a
--    program on a computer can register under any name, "Claude" included.
--    So turning the switch on, and every call it lets through, asks that the
--    app's callbacks are all Claude's. Any switch already on for another app
--    is turned off.
-- 2. Opening a report in the Inbox marks it read, a change: it now needs
--    reports:write, as the registry says, not only admin:read. Owner and
--    support both hold it, so nobody's access changes.

-- --- Claude's own connections ------------------------------------------------------------

create function public.claude_app(p_client_id text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select bool_and(btrim(u) in ('https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'))
    from auth.oauth_clients c
    cross join lateral unnest(string_to_array(c.redirect_uris, ',')) u
    where c.id::text = p_client_id and c.deleted_at is null
  ), false);
$$;

revoke all on function public.claude_app(text) from public, anon, authenticated;
grant all on function public.claude_app(text) to service_role;
comment on function public.claude_app(text) is
  'Whether a connected app is one of Claude''s own connections: every callback it registered is Claude''s (claude.ai or claude.com). Only those may use the admin pages.';

create or replace function public.connected_app_trusted()
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  app text := public.token_app();
  sid text := (select auth.jwt()) ->> 'session_id';
begin
  if app is null or sid is null or sid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return exists (
    select 1
    from public.connected_apps a
    join public.app_owners o on o.user_id = a.user_id and o.role = 'owner'
    join auth.oauth_consents c on c.user_id = a.user_id and c.client_id::text = a.client_id
    join auth.sessions s on s.user_id = a.user_id and s.oauth_client_id::text = a.client_id
    where a.user_id = (select auth.uid())
      and a.client_id = app
      and a.owner_granted_at is not null
      and c.revoked_at is null
      and c.granted_at <= a.owner_granted_at
      and public.claude_app(a.client_id)
      and s.id = sid::uuid
      and s.created_at <= a.owner_granted_at
      and (s.not_after is null or s.not_after > now())
  );
end;
$$;

comment on function public.connected_app_trusted() is
  'Whether the connected app making this call may act as the owner: one of Claude''s own connections, the owner role, its switch on, its consent standing, and the token''s session older than the switch.';

create or replace function public.set_app_owner(p_client_id text, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := public.require_first_party();
  was timestamptz;
begin
  if p_client_id is null or char_length(p_client_id) not between 1 and 100 then
    raise exception 'Which app?' using errcode = '22023';
  end if;
  if p_on is null then
    raise exception 'On or off?' using errcode = '22023';
  end if;
  select a.owner_granted_at into was from public.connected_apps a
  where a.user_id = me and a.client_id = p_client_id
  for update;

  if p_on then
    -- The owner role alone, with their code this session.
    if public.my_app_role() is distinct from 'owner' then
      raise exception 'owner_only' using errcode = '42501';
    end if;
    -- Only one of Claude's own connections: a code it's given only ever reaches Claude.
    if not public.claude_app(p_client_id) then
      raise exception 'claude_only' using errcode = '42501';
    end if;
    insert into public.connected_apps (user_id, client_id, owner_granted_at)
    values (me, p_client_id, now())
    on conflict on constraint connected_apps_user_id_client_id_key do update set owner_granted_at = excluded.owner_granted_at;
  else
    -- Anyone may turn it off, any time, without the code.
    if was is null then
      return;
    end if;
    update public.connected_apps set owner_granted_at = null where user_id = me and client_id = p_client_id;
  end if;

  insert into public.admin_audit (actor, action, target_kind, target_id, before, after)
  values (me, case when p_on then 'app.owner_on' else 'app.owner_off' end, 'app', p_client_id,
          jsonb_build_object('owner', was is not null), jsonb_build_object('owner', p_on));
end;
$$;

comment on function public.set_app_owner(text, boolean) is
  'Let one of your Claude connections use the admin pages as you, or stop any app. Turning it on needs the owner role, your code, and an app whose callbacks are all Claude''s; off needs none of them. In the audit log. Refuses a connected app''s own token.';

create or replace function public.my_app_access()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'client_id', a.client_id,
    'access', a.access,
    'owner', a.owner_granted_at is not null,
    'admin_allowed', public.claude_app(a.client_id)
  ) order by a.client_id), '[]'::jsonb)
  from public.connected_apps a
  where a.user_id = public.require_first_party();
$$;

comment on function public.my_app_access() is
  'What each app you connected to Jonz may do, whether it may use the admin pages as you, and whether it could (only Claude''s own connections). Refuses a connected app''s own token.';

-- Any switch already on for an app that isn't Claude's goes off.
update public.connected_apps set owner_granted_at = null
where owner_granted_at is not null and not public.claude_app(client_id);

-- --- Opening a report needs reports:write ------------------------------------------------

create or replace function public.owner_open_report(p_report uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.reports;
begin
  if not public.can_app('reports:write') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  update public.reports set state = 'open' where id = p_report and state = 'new' returning * into r;
  if r.id is null then
    select * into r from public.reports where id = p_report;
  end if;
  if r.id is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'id', r.id,
    'user_id', r.user_id,
    'name', coalesce((select p.display_name from public.profiles p where p.id = r.user_id), r.from_name, r.from_email),
    'email', coalesce((select u.email::text from auth.users u join public.profiles p on p.id = u.id
      where u.id = r.user_id and p.deleted_at is null), r.from_email),
    'house_id', r.house_id,
    'house_name', (select h.name from public.houses h where h.id = r.house_id),
    'role', (select m.role from public.members m where m.user_id = r.user_id and m.house_id = r.house_id),
    'kind', r.kind,
    'state', r.state,
    'words', r.words,
    'details', r.details,
    'shots', to_jsonb(r.shots),
    'created_at', r.created_at,
    'updated_at', r.last_activity_at,
    'source', r.source,
    'subject', r.subject,
    'same_as', case when r.same_as_report_id is null then null else (
      select jsonb_build_object('id', s.id, 'words', s.words, 'state', s.state,
        'name', coalesce(p.display_name, s.from_name, s.from_email))
      from public.reports s left join public.profiles p on p.id = s.user_id where s.id = r.same_as_report_id
    ) end,
    'also', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'words', d.words, 'state', d.state, 'created_at', d.created_at,
        'name', coalesce(p.display_name, d.from_name, d.from_email)) order by d.created_at, d.id)
      from public.reports d left join public.profiles p on p.id = d.user_id where d.same_as_report_id = r.id
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id::text, 'from_owner', m.from_owner, 'author_name', m.author_name, 'body', m.body, 'at', m.created_at) order by m.created_at, m.id)
      from public.report_messages m where m.report_id = r.id
    ), '[]'::jsonb)
  );
end;
$$;
