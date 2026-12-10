-- Where new houses come from (docs/specs/house-sources.md; the marketing
-- plan of 10 December 2026, "Be the answer": count where each house comes
-- from before spending anything on reaching more).
--
-- house_sources keeps, for a house started on the web, the link that first
-- brought its starter to jonz.app in that visit (its ref and utm tags), the
-- site that sent them (its host only) and the page they landed on (ids and
-- codes taken out), and their answer to the optional "How did you find
-- Jonz?" on Start your house. Server only: nobody in the house reads it.
--
-- create_house takes them as p_source and p_found_by, both optional, so an
-- app from before this (while Vercel and Supabase catch up with each other)
-- starts houses as it did. It keeps a row only when it was given something.
--
-- owner_overview adds the span's new houses by source (moving on, a tagged
-- link, a site, straight here, or not known) and by what their starters said.

create table public.house_sources (
  house_id uuid primary key references public.houses (id) on delete cascade,
  ref text check (char_length(ref) <= 100),
  utm_source text check (char_length(utm_source) <= 100),
  utm_medium text check (char_length(utm_medium) <= 100),
  utm_campaign text check (char_length(utm_campaign) <= 100),
  referrer_host text check (char_length(referrer_host) <= 100),
  landing_path text check (char_length(landing_path) <= 200),
  found_by text constraint house_sources_found_by_check
    check (found_by in ('someone', 'search', 'ai', 'reddit', 'social', 'article', 'other')),
  created_at timestamptz not null default now()
);

comment on table public.house_sources is 'Where each house started on the web came from: the first link''s ref and utm tags, the referring site''s host, the landing page, and how its starter said they found Jonz. Server only.';

alter table public.house_sources enable row level security;
revoke all on public.house_sources from public, anon, authenticated;
grant select, insert, delete on public.house_sources to service_role;

-- --- create_house takes where its starter came from -------------------------------------

-- Two more arguments, so it is made again rather than replaced.
drop function public.create_house(text, text, text, smallint, text, boolean);

create function public.create_house(
  p_name text,
  p_timezone text,
  p_currency text,
  p_week_starts smallint,
  p_kind text default 'housemates',
  p_money boolean default true,
  p_source jsonb default null,
  p_found_by text default null
) returns uuid
    language plpgsql security definer
    set search_path to ''
    as $$
declare
  me uuid := public.require_user();
  house uuid;
  family boolean := coalesce(p_kind, 'housemates') = 'family';
  money boolean := not family and coalesce(p_money, true);
begin
  if coalesce(p_kind, 'housemates') not in ('housemates', 'family') then
    raise exception 'bad_kind' using errcode = '22023';
  end if;
  if exists (select 1 from public.members where user_id = me) then
    raise exception 'already_in_house';
  end if;
  insert into public.houses (
    name, timezone, currency, week_starts, created_by, kind,
    stake_minor, late_forfeit_minor, missed_forfeit_minor, dispute_hours, pocket_cap_minor
  )
  values (
    btrim(p_name), p_timezone, p_currency, p_week_starts, me, coalesce(p_kind, 'housemates'),
    case when money then 2000 else 0 end,
    case when money then 100 else 0 end,
    case when money then 300 else 0 end,
    case when family then 0 else 24 end,
    case when family then 1000 else 0 end
  )
  returning id into house;
  insert into public.members (house_id, user_id, role) values (house, me, 'admin');
  insert into public.events (house_id, kind, user_id, data) values (house, 'joined', me, jsonb_build_object('started', true));
  perform public.record_moved_on(me, house, 'started');
  -- Where they came from, cut to size so a long tag never stops a house starting.
  if p_source is not null or p_found_by is not null then
    insert into public.house_sources (house_id, ref, utm_source, utm_medium, utm_campaign, referrer_host, landing_path, found_by)
    values (
      house,
      nullif(left(lower(btrim(p_source ->> 'ref')), 100), ''),
      nullif(left(lower(btrim(p_source ->> 'utmSource')), 100), ''),
      nullif(left(lower(btrim(p_source ->> 'utmMedium')), 100), ''),
      nullif(left(lower(btrim(p_source ->> 'utmCampaign')), 100), ''),
      nullif(left(lower(btrim(p_source ->> 'referrer')), 100), ''),
      nullif(left(btrim(p_source ->> 'landing'), 200), ''),
      p_found_by
    );
  end if;
  return house;
end;
$$;

alter function public.create_house(text, text, text, smallint, text, boolean, jsonb, text) owner to postgres;

revoke all on function public.create_house(text, text, text, smallint, text, boolean, jsonb, text) from public;
grant all on function public.create_house(text, text, text, smallint, text, boolean, jsonb, text) to authenticated;
grant all on function public.create_house(text, text, text, smallint, text, boolean, jsonb, text) to service_role;

comment on function public.create_house(text, text, text, smallint, text, boolean, jsonb, text) is
  'Start a house with you as its admin. p_money false starts it with no stake and no fines; a family never plays for money. p_source (the first link''s ref and utm tags, the referring host, the landing page) and p_found_by (how you found Jonz) are kept in house_sources.';

-- --- The Overview counts new houses by source -------------------------------------------

create or replace function public.owner_overview(p_span text default 'week', p_zone text default 'Europe/London') returns jsonb
    language plpgsql stable security definer
    set search_path to ''
    as $$
declare
  span text := case when p_span = 'month' then 'month' else 'week' end;
  zone text := case when exists (select 1 from pg_catalog.pg_timezone_names where name = p_zone) then p_zone else 'Europe/London' end;
  step interval := case when p_span = 'month' then interval '1 month' else interval '1 week' end;
  since timestamptz := date_trunc(span, now() at time zone zone) at time zone zone;
  before timestamptz := (date_trunc(span, now() at time zone zone) - step) at time zone zone;
  before_now timestamptz := now() - step;
  sources jsonb;
  said jsonb;
  result jsonb;
begin
  if not public.can_app('admin:read') then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  -- The span's new houses by where their starter came from: moving on
  -- first (they came from a house on Jonz), then the link's ref or
  -- utm_source, then the site that sent them, then straight here; no record
  -- at all is "unknown". The six biggest, then the rest as one row.
  with fresh as (
    select
      case
        when exists (select 1 from public.moves m where m.to_house_id = h.id and m.how in ('copied', 'started')) then 'moving'
        when s.house_id is null then 'unknown'
        when coalesce(s.ref, s.utm_source) is not null then 'link'
        when s.referrer_host is not null then 'site'
        else 'direct'
      end as kind,
      coalesce(s.ref, s.utm_source, s.referrer_host) as name,
      s.found_by
    from public.houses h
    left join public.house_sources s on s.house_id = h.id
    where h.created_at >= since
  ),
  counted as (
    select f.kind, case when f.kind in ('link', 'site') then f.name end as name, count(*)::int as houses
    from fresh f
    group by 1, 2
  ),
  ranked as (
    select c.*, row_number() over (order by c.houses desc, c.kind, c.name) as place from counted c
  )
  select
    coalesce((
      select jsonb_agg(jsonb_build_object('kind', r.kind, 'name', r.name, 'houses', r.houses) order by r.place)
      from (
        select kind, name, houses, place from ranked where place <= 6
        union all
        select 'others', null, sum(houses)::int, 7 from ranked where place > 6 having count(*) > 0
      ) r
    ), '[]'::jsonb),
    -- What they said on Start your house, most first and Didn't say last.
    -- Moving on doesn't ask, so a move that didn't say isn't counted as not
    -- saying.
    coalesce((
      select jsonb_agg(jsonb_build_object('answer', a.found_by, 'houses', a.houses) order by a.found_by is null, a.houses desc, a.found_by)
      from (
        select f.found_by, count(*)::int as houses
        from fresh f
        where f.found_by is not null or f.kind <> 'moving'
        group by f.found_by
      ) a
    ), '[]'::jsonb)
  into sources, said;

  select jsonb_build_object(
    'span', span,
    'from', since,
    'houses', (select count(*) from public.houses),
    'housesNew', (select count(*) from public.houses where created_at >= since),
    'housesNewBefore', (select count(*) from public.houses where created_at >= before and created_at <= before_now),
    'people', (select count(*) from public.profiles where deleted_at is null),
    'inHouses', (select count(distinct m.user_id) from public.members m),
    'active', (select count(distinct a.house_id) from public.assignments a where a.done_at >= since),
    'passes', (
      select jsonb_build_object(
        'monthly', count(*) filter (where pass_plan = 'monthly'),
        'yearly', count(*) filter (where pass_plan = 'yearly'),
        'founding', count(*) filter (where pass_plan = 'founding'),
        'trial', count(*) filter (where pass_plan = 'trial')
      )
      from public.houses
      where pass_ends_at is null or pass_ends_at > now()
    ),
    'onTime', (
      select jsonb_build_object(
        'onTime', count(*) filter (where outcome in ('done', 'covered')),
        'late', count(*) filter (where outcome = 'late'),
        'missed', count(*) filter (where outcome = 'missed')
      )
      from public.assignments
      where due_at >= since and due_at <= now() and outcome in ('done', 'covered', 'late', 'missed')
    ),
    'ask', (
      select jsonb_build_object(
        'turns', count(*),
        'failed', count(*) filter (where outcome = 'failed')
      )
      from public.house_drafts
      where created_at >= since
    ),
    -- Ten weeks of active houses, oldest first, the last ending now.
    'weeks', (
      select coalesce(jsonb_agg(jsonb_build_object('ends', w.ends, 'active', w.active) order by w.ends), '[]'::jsonb)
      from (
        select k.ends,
          (select count(distinct a.house_id) from public.assignments a
            where a.done_at > k.ends - interval '7 days' and a.done_at <= k.ends) as active
        from (select now() - make_interval(weeks => g) as ends from generate_series(0, 9) g) k
      ) w
    ),
    'clock', (select max(ticked_at) from public.houses),
    'reports', (select count(*) from public.reports where state = 'new'),
    'needs', (
      select coalesce(jsonb_agg(n order by n->>'at'), '[]'::jsonb)
      from (
        (
          select jsonb_build_object(
            'kind', 'report', 'id', r.id, 'name', p.display_name, 'words', left(r.words, 120),
            'house', h.name, 'at', r.created_at
          ) as n
          from public.reports r
          left join public.profiles p on p.id = r.user_id
          left join public.houses h on h.id = r.house_id
          where r.state = 'new'
          order by r.created_at
          limit 3
        )
        union all
        (
          select jsonb_build_object(
            'kind', 'deletion', 'id', d.user_id, 'name', p.display_name, 'words', null,
            'house', h.name, 'at', d.deletes_at
          )
          from public.account_deletions d
          join public.profiles p on p.id = d.user_id
          left join public.members m on m.user_id = d.user_id
          left join public.houses h on h.id = m.house_id
          where d.state = 'pending' and d.deletes_at <= now() + interval '1 day'
          order by d.deletes_at
          limit 3
        )
      ) x
    ),
    'sources', sources,
    'said', said
  ) into result;
  return result;
end;
$$;


