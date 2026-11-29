-- Leaving mid-week no longer strands Johns, and a moving-out date is kept
-- (docs/specs/moving-on.md; the game logic review of 29 November 2026,
-- findings 5 and 6).
--
-- Until now remove_member took someone out of the house and left every
-- John dealt to them where it was: nobody could tick it, so it was missed.
-- And someone past their moving-out date stayed a member until they left
-- by hand, so a flag, a John handed on by someone going away, a vote or a
-- month's shares could still land on a person who had gone.
--
-- Now a leaver's Johns not yet due pass to whoever stays, picked as time
-- away at short notice picks (start_away): of those who share the John and
-- are home that day, whoever has least this week; with nobody to take one,
-- it is skipped. Their on-call Johns get someone else on call the same way.
-- And the clock moves someone out the day after their date.

-- A leaver's open Johns, handed on. Called once their member row has gone.
create function public.pass_on_johns(p_house uuid, p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  h public.houses;
  a public.assignments;
  pick public.on_call_picks;
  sharers uuid[];
  holder uuid;
  due_day date;
  handed integer := 0;
  excused integer := 0;
begin
  select * into h from public.houses where id = p_house;
  for a in
    select * from public.assignments x
    where x.house_id = p_house and x.user_id = p_user
      and x.done_at is null and x.absent_at is null and x.outcome is null and not x.excused
      and x.due_at > p_at
    order by x.due_at
    for update
  loop
    due_day := (a.due_at at time zone h.timezone)::date;
    select coalesce(array_agg(gm.user_id), '{}') into sharers
    from public.johns j join public.group_members gm on gm.group_id = j.group_id and gm.house_id = j.house_id
    where j.id = a.john_id;
    if cardinality(sharers) = 0 then
      select coalesce(array_agg(m.user_id), '{}') into sharers from public.members m where m.house_id = p_house;
    end if;

    select m.user_id into holder
    from public.members m
    where m.house_id = p_house and m.user_id = any (sharers) and m.user_id <> p_user
      -- Not someone who will have moved out by then.
      and (m.moving_out_on is null or m.moving_out_on > due_day)
      and not exists (
        select 1 from public.away_periods w
        where w.house_id = p_house and w.user_id = m.user_id and due_day between w.starts_on and w.ends_on
      )
      and not (a.job_id is not null and exists (
        select 1 from public.assignments y where y.job_id = a.job_id and y.user_id = m.user_id
      ))
    order by (
      select coalesce(sum(x.points), 0) from public.assignments x where x.week_id = a.week_id and x.user_id = m.user_id
    ), m.user_id
    limit 1;

    -- One that came from someone away keeps saying so: it still goes back to them if they cancel.
    if holder is null then
      update public.assignments
      set excused = true, handed_from_user_id = case when handed_by_away_period_id is null then p_user else handed_from_user_id end
      where id = a.id;
      excused := excused + 1;
    else
      update public.assignments
      set user_id = holder, reminded = 0,
          handed_from_user_id = case when handed_by_away_period_id is null then p_user else handed_from_user_id end
      where id = a.id;
      handed := handed + 1;
    end if;
  end loop;

  -- On call this week (or a week dealt ahead): whoever stays and has least
  -- that week is on call instead. With nobody, a flag finds its own holder.
  for pick in
    select oc.* from public.on_call_picks oc join public.weeks w on w.id = oc.week_id
    where oc.house_id = p_house and oc.user_id = p_user and w.ends_at > p_at
    for update of oc
  loop
    select coalesce(array_agg(gm.user_id), '{}') into sharers
    from public.johns j join public.group_members gm on gm.group_id = j.group_id and gm.house_id = j.house_id
    where j.id = pick.john_id;
    if cardinality(sharers) = 0 then
      select coalesce(array_agg(m.user_id), '{}') into sharers from public.members m where m.house_id = p_house;
    end if;
    select m.user_id into holder
    from public.members m
    where m.house_id = p_house and m.user_id = any (sharers) and m.user_id <> p_user
      and (m.moving_out_on is null or m.moving_out_on > (p_at at time zone h.timezone)::date)
    order by (
      select coalesce(sum(x.points), 0) from public.assignments x where x.week_id = pick.week_id and x.user_id = m.user_id
    ), m.user_id
    limit 1;
    if holder is null then
      delete from public.on_call_picks where week_id = pick.week_id and john_id = pick.john_id;
    else
      update public.on_call_picks set user_id = holder where week_id = pick.week_id and john_id = pick.john_id;
    end if;
  end loop;

  -- An ask to swap with someone who has gone can't be answered.
  delete from public.swap_offers
  where house_id = p_house and (asked_by = p_user or asked_user_id = p_user) and answer is null;

  return jsonb_build_object('handed', handed, 'excused', excused);
end;
$$;

comment on function public.pass_on_johns(uuid, uuid, timestamptz) is
  'Hands a leaver''s Johns not yet due to whoever stays (least this week, of those who share it and are home that day), or skips them with nobody to take them, and puts someone else on call in their place. Answers how many Johns of each.';

revoke all on function public.pass_on_johns(uuid, uuid, timestamptz) from public, anon, authenticated;
grant all on function public.pass_on_johns(uuid, uuid, timestamptz) to service_role;

-- Someone leaving the house: remove_member's own work once it has checked
-- who is asking, and the clock's for someone past their date. p_by is who
-- did it: the person themselves, an admin, or (the clock) the person, since
-- the date was theirs.
create function public.member_leaves(p_house uuid, p_user uuid, p_by uuid, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  leaving public.members;
  h public.houses;
  move uuid;
  grace timestamptz;
  passed jsonb;
begin
  delete from public.members where house_id = p_house and user_id = p_user
  returning * into leaving;
  if leaving.user_id is null then
    return;
  end if;
  passed := public.pass_on_johns(p_house, p_user, p_at);
  if p_user <> p_by then
    update public.houses set join_code = public.new_join_code() where id = p_house;
  end if;
  if p_user = p_by or leaving.moving_out_on is not null then
    insert into public.moves (user_id, from_house_id) values (p_user, p_house) returning id into move;

    -- The buyer leaving themselves takes the Pass, unless it moved in the last 30 days.
    select * into h from public.houses where id = p_house for update;
    if p_user = p_by and h.pass_bought_by = p_user and public.house_has_paid_pass(p_house)
      and not exists (
        select 1 from public.moves
        where user_id = p_user and pass_state = 'moved' and pass_placed_at > p_at - interval '30 days'
      )
    then
      update public.moves
      set pass_plan = h.pass_plan, pass_ends_at = h.pass_ends_at, pass_state = 'waiting'
      where id = move;
      insert into public.moving_pass_billing (move_id, stripe_customer_id, stripe_subscription_id)
      select move, b.stripe_customer_id, b.stripe_subscription_id
      from public.house_pass_billing b where b.house_id = p_house;
      delete from public.house_pass_billing where house_id = p_house;
      -- The house keeps the extras for 30 days (no longer than was paid for), as a free month it can buy from.
      grace := least(coalesce(h.pass_ends_at, 'infinity'), p_at + interval '30 days');
      update public.houses set pass_plan = 'trial', pass_ends_at = grace, pass_bought_by = null where id = p_house;
    end if;

    -- Their name goes with the post: once they've gone, the Wall can't look it up.
    -- With the Pass gone too, the day the house's extras last until; and how
    -- many of their Johns went to someone else or were skipped.
    if exists (select 1 from public.members where house_id = p_house) then
      insert into public.events (house_id, kind, user_id, data)
      select p_house, 'moved_out', p_user,
        jsonb_build_object('who', p.display_name)
          || case when grace is null then '{}'::jsonb else jsonb_build_object('pass_until', (grace at time zone h.timezone)::date) end
          || case when (passed ->> 'handed')::int + (passed ->> 'excused')::int > 0 then passed else '{}'::jsonb end
      from public.profiles p where p.id = p_user;
    end if;
  end if;
end;
$$;

comment on function public.member_leaves(uuid, uuid, uuid, timestamptz) is
  'Takes someone out of a house: their Johns not yet due pass on, the join code changes if someone else removed them, and their own leaving (or a moving-out date) makes a move, takes their Pass with them and posts moved_out.';

revoke all on function public.member_leaves(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;
grant all on function public.member_leaves(uuid, uuid, uuid, timestamptz) to service_role;

create or replace function public.remove_member(p_house uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
begin
  perform pg_advisory_xact_lock(hashtextextended('johns.members:' || p_house::text, 0));
  if not public.can(p_house, case when p_user = me then 'members:write_own' else 'members:write' end) then
    raise exception 'admins_only' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.members where house_id = p_house and user_id = p_user and role = 'admin'
  ) and not exists (
    select 1 from public.members where house_id = p_house and role = 'admin' and user_id <> p_user
  ) and exists (
    select 1 from public.members where house_id = p_house and user_id <> p_user
  ) then
    raise exception 'last_admin';
  end if;
  perform public.member_leaves(p_house, p_user, me, now());
end;
$$;

-- The clock: everyone whose moving-out date has passed leaves, as if they
-- had left themselves that day. A house keeps an admin: when the only one
-- moves out, whoever has lived there longest and signs in takes over, as
-- when the only admin's account is deleted (finish_account_deletion). In a
-- family, or with nobody to take over, they stay until they hand over.
create function public.move_out_due(p_house uuid, p_at timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  h public.houses;
  m public.members;
  heir uuid;
  moved integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('johns.members:' || p_house::text, 0));
  select * into h from public.houses where id = p_house;
  if h.id is null then
    return 0;
  end if;
  for m in
    select * from public.members x
    where x.house_id = p_house and x.moving_out_on < (p_at at time zone h.timezone)::date
    order by x.moving_out_on, x.user_id
  loop
    if m.role = 'admin'
      and not exists (select 1 from public.members where house_id = p_house and role = 'admin' and user_id <> m.user_id)
      and exists (select 1 from public.members where house_id = p_house and user_id <> m.user_id)
    then
      heir := null;
      if h.kind <> 'family' then
        select x.user_id into heir from public.members x
        where x.house_id = p_house and x.user_id <> m.user_id and x.signs_in
          and (x.moving_out_on is null or x.moving_out_on >= (p_at at time zone h.timezone)::date)
        order by x.joined_at, x.user_id
        limit 1;
      end if;
      if heir is null then
        continue;
      end if;
      update public.members set role = 'admin' where house_id = p_house and user_id = heir;
    end if;
    perform public.member_leaves(p_house, m.user_id, m.user_id, p_at);
    moved := moved + 1;
  end loop;
  return moved;
end;
$$;

comment on function public.move_out_due(uuid, timestamptz) is
  'The clock''s: everyone in the house whose moving-out date was before today (the house''s day at p_at) leaves, as if they had left themselves. Answers how many.';

revoke all on function public.move_out_due(uuid, timestamptz) from public, anon, authenticated;
grant all on function public.move_out_due(uuid, timestamptz) to service_role;

-- Deleting an account takes its person out of their house too: their Johns
-- pass on the same way. The rest is as it was.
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
