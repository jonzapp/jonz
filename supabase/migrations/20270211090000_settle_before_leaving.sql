-- Leaving waits until you've settled up (Glyn, 8 Dec 2026): someone who
-- still owes money from a month already split can't leave the house, or
-- hand it over and leave, until it's marked paid. Only your own leaving
-- waits: an admin can still take someone out, the moving-out day still
-- comes (move_out_due) and deleting an account still goes ahead, and what
-- they owe stays on the ledger to settle up with someone who moved out
-- (20270210090000_pay_with_leavers). This month's fees aren't split until
-- the month ends, so they never hold anyone back.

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
  if p_user = me and exists (
    select 1 from public.house_ledger_money(p_house) m where m.user_id = me and m.still_owed < 0
  ) then
    raise exception 'settle_first';
  end if;
  perform public.member_leaves(p_house, p_user, me, now());
end;
$$;

comment on function public.remove_member(uuid, uuid) is
  'Takes someone out of the house: yourself (members:write_own), once you owe nothing from a month already split (settle_first), or someone else (members:write). A house keeps an admin (last_admin). hand_over leaves through it too.';

revoke all on function public.remove_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated, service_role;
