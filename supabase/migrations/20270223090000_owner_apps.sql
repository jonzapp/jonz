-- The owner's connected app (13 December 2026, the Jonz site plan's part 4;
-- Glyn: "I want Claude to be able to manage all of this from different
-- sessions though the mcp", then picked "Yes, a switch per app", and "must
-- be very secure and locked down, I should be the only one who has access
-- to this").
--
-- A connected app's token is a session of its own that never passed the
-- owner's code (aal1), so every admin read and write refused it. Now the
-- owner can turn on a switch for one app, on Connected apps, with their
-- code this session. The API then counts that app's calls as having passed
-- the code, and the database still checks, on every call, that:
--   * the person holds the owner role (support never can),
--   * the switch is on for exactly this app,
--   * the app's connection is still the one the owner had when they turned
--     it on: its consent isn't revoked, and the token's own session still
--     exists and is older than the switch. Disconnecting ends the session at
--     once, and connecting again makes a new one, so either turns it off.
-- Approving a held admin change needs the code too, and every admin change
-- names the app that made it in the audit log.

-- --- The switch ---------------------------------------------------------------------------

alter table public.connected_apps add column owner_granted_at timestamptz;

comment on column public.connected_apps.owner_granted_at is
  'When the owner let this app use the admin pages as them, with their code; null when it may not. Set only by set_app_owner, and it counts only while the app''s connection is the one they had then.';

-- --- Approvals that need the code ---------------------------------------------------------

alter table public.api_approvals add column needs_owner_code boolean not null default false;

comment on column public.api_approvals.needs_owner_code is
  'An admin page change: approving it needs the owner''s code this session.';

-- --- Which connected app is calling -------------------------------------------------------

-- The connected app a session belongs to. Its token says so too (client_id),
-- but Supabase Auth before v2.198 let an app's token add a second factor and
-- come back without its client_id, under the same session: the session row
-- still names the app, so this asks it. The API reads it for such a token.
create function public.session_app(p_session_id text)
returns text
language sql stable security definer
set search_path = ''
as $$
  select s.oauth_client_id::text from auth.sessions s
  where s.id = case when p_session_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p_session_id::uuid end;
$$;

revoke all on function public.session_app(text) from public, anon, authenticated;
grant all on function public.session_app(text) to jonz_api, service_role;
comment on function public.session_app(text) is
  'The connected app (OAuth client id) a session belongs to, or null for one signed in to Jonz itself.';

-- The connected app making this call: its token's client_id, or else its session's.
create function public.token_app()
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'client_id', public.session_app((select auth.jwt()) ->> 'session_id'));
$$;

revoke all on function public.token_app() from public, anon, authenticated;
grant all on function public.token_app() to service_role;
comment on function public.token_app() is
  'The connected app making this call, by its token or its session, or null in Jonz itself.';

-- Only Jonz itself, never a connected app: now asks the session too.
create or replace function public.require_first_party()
returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
begin
  if public.token_app() is not null then
    raise exception 'Only you can approve this, in Jonz itself.' using errcode = '42501';
  end if;
  return me;
end;
$$;

comment on function public.require_first_party() is
  'The caller, if they are signed in to Jonz itself and not through a connected app (no client_id claim, and a session of Jonz''s own).';

-- --- Which app made an admin change -------------------------------------------------------

-- The app's name, when the change came through a connected app (its token's
-- client_id), for the audit log; null for one made in Jonz itself. Never
-- fails: an app it can't name is shown by its id.
create function public.calling_app()
returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  app text := public.token_app();
  name text;
begin
  if app is null then
    return null;
  end if;
  begin
    select c.client_name into name from auth.oauth_clients c where c.id::text = app;
  exception when others then
    name := null;
  end;
  return left(coalesce(nullif(btrim(name), ''), app), 200);
end;
$$;

revoke all on function public.calling_app() from public, anon, authenticated;
grant all on function public.calling_app() to service_role;
comment on function public.calling_app() is
  'The name of the connected app making this call, or null in Jonz itself. For the audit log.';

alter table public.admin_audit add column app_name text
  constraint admin_audit_app_name_check check (char_length(app_name) <= 200);
alter table public.admin_audit alter column app_name set default public.calling_app();

comment on column public.admin_audit.app_name is
  'The connected app that made the change (Claude, say), or null when it was made in Jonz itself.';

-- --- Whether a connected app may act as the owner -----------------------------------------

-- Only ever called by my_app_role, for a connected app's call.
create function public.connected_app_trusted()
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
      and s.id = sid::uuid
      and s.created_at <= a.owner_granted_at
      and (s.not_after is null or s.not_after > now())
  );
end;
$$;

revoke all on function public.connected_app_trusted() from public, anon, authenticated;
grant all on function public.connected_app_trusted() to service_role;
comment on function public.connected_app_trusted() is
  'Whether the connected app making this call may act as the owner: the owner role, its switch on, its consent standing, and the token''s session older than the switch.';

-- A connected app's call holds an app role only through the switch, even
-- with a second factor: one Jonz itself signs in holds it with the code.
create or replace function public.my_app_role()
returns text
language sql stable security definer
set search_path = ''
as $$
  select o.role from public.app_owners o
  where o.user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    and case when public.token_app() is not null then public.connected_app_trusted() else true end;
$$;

comment on function public.my_app_role() is
  'Your role on the admin pages, with your code this session; a connected app has the owner''s only while the owner''s switch for it is on.';

-- --- Turning it on and off ----------------------------------------------------------------

create function public.set_app_owner(p_client_id text, p_on boolean)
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

revoke all on function public.set_app_owner(text, boolean) from public, anon, authenticated;
grant all on function public.set_app_owner(text, boolean) to authenticated, service_role;
comment on function public.set_app_owner(text, boolean) is
  'Let one of your connected apps use the admin pages as you, or stop it. Turning it on needs the owner role and your code; off needs neither. In the audit log. Refuses a connected app''s own token.';

create or replace function public.my_app_access()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'client_id', a.client_id,
    'access', a.access,
    'owner', a.owner_granted_at is not null
  ) order by a.client_id), '[]'::jsonb)
  from public.connected_apps a
  where a.user_id = public.require_first_party();
$$;

comment on function public.my_app_access() is
  'What each app you connected to Jonz may do, and whether it may use the admin pages as you. Refuses a connected app''s own token.';

-- --- Approving an admin change needs the code ---------------------------------------------

create or replace function public.api_approval(p_id uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id,
    'operation', a.operation,
    'input', a.input,
    'house_id', a.house_id,
    'house_name', h.name,
    'app_name', (select c.client_name from auth.oauth_clients c where c.id::text = a.client_id),
    'needs_owner_code', a.needs_owner_code,
    'created_at', a.created_at,
    'expires_at', a.expires_at,
    'approved_at', a.approved_at,
    'declined_at', a.declined_at,
    'used_at', a.used_at
  )
  from public.api_approvals a
  left join public.houses h on h.id = a.house_id
  where a.id = p_id and a.user_id = public.require_first_party();
$$;

create or replace function public.answer_api_approval(p_id uuid, p_approve boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := public.require_first_party();
  a public.api_approvals;
begin
  select * into a from public.api_approvals where id = p_id and user_id = me for update;
  if not found then
    raise exception 'That request isn''t there.';
  end if;
  if a.approved_at is not null or a.declined_at is not null then
    raise exception 'You''ve already answered that.';
  end if;
  if a.expires_at <= now() then
    raise exception 'That request has expired. Ask again from the app.';
  end if;
  -- An admin change: only the owner, with their code this session. Saying no needs neither.
  if p_approve and a.needs_owner_code and public.my_app_role() is distinct from 'owner' then
    raise exception 'owner_code_needed' using errcode = '42501';
  end if;
  if p_approve then
    update public.api_approvals set approved_at = now() where id = p_id;
  else
    update public.api_approvals set declined_at = now() where id = p_id;
  end if;
end;
$$;

comment on function public.answer_api_approval(uuid, boolean) is
  'Approve or decline a connected app''s request, once, before it expires; approving an admin change needs the owner''s code this session. Refuses a connected app''s own token.';

-- --- The audit log names the app ----------------------------------------------------------

create or replace function public.owner_audit_entry(p_entry bigint)
returns jsonb
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select jsonb_build_object('id', a.id, 'created_at', a.created_at, 'actor', a.actor, 'action', a.action, 'target_kind', a.target_kind,
                            'target_id', a.target_id, 'reason', a.reason, 'before', a.before, 'after', a.after, 'app_name', a.app_name)
  from public.admin_audit a
  where a.id = p_entry;
$$;

drop function public.owner_audit_page(text, text, text, timestamptz, timestamptz, integer, timestamptz, bigint);
create function public.owner_audit_page(
  p_q text default null, p_who text default null, p_what text default null, p_after timestamptz default null,
  p_before timestamptz default null, p_limit integer default 50, p_cursor_at timestamptz default null, p_cursor_id bigint default null)
returns table (id bigint, created_at timestamptz, actor uuid, action text, target_kind text, target_id text, reason text, before jsonb, after jsonb, app_name text)
language sql stable
set search_path = ''
as $$
  select public.check_can_app('admin:read');
  select a.id, a.created_at, a.actor, a.action, a.target_kind, a.target_id, a.reason, a.before, a.after, a.app_name
  from public.owner_audit_matching(p_q, p_who, p_what, p_after, p_before) a
  where p_cursor_at is null or (a.created_at, a.id) < (p_cursor_at, p_cursor_id)
  order by a.created_at desc, a.id desc
  limit p_limit;
$$;

revoke all on function public.owner_audit_page(text, text, text, timestamptz, timestamptz, integer, timestamptz, bigint) from public, anon, authenticated;
grant all on function public.owner_audit_page(text, text, text, timestamptz, timestamptz, integer, timestamptz, bigint) to authenticated, service_role;
comment on function public.owner_audit_page(text, text, text, timestamptz, timestamptz, integer, timestamptz, bigint) is
  'The audit log, newest first, a page at a time, with the connected app that made each change.';
