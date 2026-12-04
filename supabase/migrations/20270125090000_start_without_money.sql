-- Play for money, or not, from the start (the screen review of 3 December
-- 2026, card 3), and whoever starts a house started it rather than moved in
-- (the same review, L4).
--
-- Start your house asks "Play for money?" as a plain yes or no. Until now
-- every housemates house started on a £20 stake with £1 and £3 fines, and
-- someone who didn't want money had to find it in Rules afterwards. Now
-- create_house takes p_money: false starts the house with no stake and no
-- fines. Left out, it is true, as before. A family never plays for money.
--
-- The Wall's first post, the starter's "joined", said "You moved in, New
-- housemate". create_house now marks it data.started, and the starter's
-- first joined post in every house is marked the same, so the Wall says
-- "You started the house on Jonz".

-- One more argument, so it is made again rather than replaced.
drop function public.create_house(text, text, text, smallint, text);

create function public.create_house(
  p_name text,
  p_timezone text,
  p_currency text,
  p_week_starts smallint,
  p_kind text default 'housemates',
  p_money boolean default true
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
  return house;
end;
$$;

alter function public.create_house(text, text, text, smallint, text, boolean) owner to postgres;

revoke all on function public.create_house(text, text, text, smallint, text, boolean) from public;
grant all on function public.create_house(text, text, text, smallint, text, boolean) to authenticated;
grant all on function public.create_house(text, text, text, smallint, text, boolean) to service_role;

comment on function public.create_house(text, text, text, smallint, text, boolean) is
  'Start a house with you as its admin. p_money false starts it with no stake and no fines; a family never plays for money.';

-- Each house's starter's first post, as create_house now writes it.
update public.events e
set data = e.data || jsonb_build_object('started', true)
from public.houses h
where e.house_id = h.id
  and e.kind = 'joined'
  and e.user_id = h.created_by
  and e.created_at = (
    select min(f.created_at) from public.events f
    where f.house_id = h.id and f.kind = 'joined' and f.user_id = h.created_by
  );
