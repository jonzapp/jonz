-- Settling up with someone who moved out, as Splitwise does
-- (docs/specs/one-ledger.md, "Settling up with someone who moved out").
--
-- What someone owes, or is owed, stays theirs when they move out: a month
-- split while they lived here keeps them in it. Until now only a payment
-- between two people living here could be marked, so a debt with someone
-- who had left stayed on Settle up for good ("They've left, so it can't be
-- marked here"). Glyn, 8 December 2026: "Do what Splitwise does", where a
-- balance with someone stays until it's settled and either side can record
-- the payment. So:
--
-- - Whoever was paid marks it received, as ever, now also from someone who
--   moved out (anyone in past_members).
-- - Paying someone who moved out, who can't mark it here, whoever paid
--   marks it paid themselves (p_to). Between two people living here only
--   the one paid can, as before.
--
-- Never more than either is owed. The payment's move keeps who it was with
-- (record_event_action), so Undo and History work either way round.

-- --- confirm_payment: also with someone who moved out --------------------------------------

drop function public.confirm_payment(uuid, uuid, integer, text);

create function public.confirm_payment(p_house uuid, p_from uuid, p_amount integer, p_via text default null, p_to uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_user();
  payee uuid := coalesce(p_to, me);
  h public.houses;
  owed_to bigint;
  owed_by bigint;
  month text;
begin
  if not public.can(p_house, 'payments:write_own') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  -- Paid to me, by anyone who lives or lived here; or paid by me to someone
  -- who moved out and has not moved back, who cannot say so here.
  if p_amount <= 0 or p_from = payee or (p_via is not null and p_via <> 'splitwise')
     or not (
       (payee = me and (exists (select 1 from public.members where house_id = p_house and user_id = p_from)
                        or exists (select 1 from public.past_members where house_id = p_house and user_id = p_from)))
       or (p_from = me and not exists (select 1 from public.members where house_id = p_house and user_id = payee)
                       and exists (select 1 from public.past_members where house_id = p_house and user_id = payee))
     ) then
    raise exception 'bad_payment' using errcode = '22023';
  end if;
  -- One payment at a time per house, so two cannot both fit under the same balance.
  perform pg_advisory_xact_lock(hashtextextended('johns.payment:' || p_house::text, 0));
  select coalesce(sum(m.still_owed) filter (where m.user_id = payee), 0),
         coalesce(sum(m.still_owed) filter (where m.user_id = p_from), 0)
  into owed_to, owed_by
  from public.house_ledger_money(p_house) m;
  if p_amount > owed_to or p_amount > -owed_by then
    raise exception 'more_than_owed';
  end if;
  select * into h from public.houses where id = p_house;
  month := to_char(now() at time zone h.timezone, 'YYYY-MM');
  insert into public.ledger_entries (house_id, user_id, kind, amount_minor, month, counterparty_user_id)
  values (p_house, p_from, 'payment', p_amount, month, payee),
         (p_house, payee, 'payment', -p_amount, month, p_from);
  insert into public.events (house_id, kind, user_id, data)
  values (p_house, 'paid', p_from,
          jsonb_build_object('to', payee, 'amount', p_amount)
            || case when p_via is null then '{}'::jsonb else jsonb_build_object('via', p_via) end);
end;
$$;

comment on function public.confirm_payment(uuid, uuid, integer, text, uuid) is
  'Marks money paid: to you, by anyone who lives or lived here; or by you to someone who moved out (p_to). Never more than either is owed (house_ledger_money).';
revoke all on function public.confirm_payment(uuid, uuid, integer, text, uuid) from public, anon, authenticated;
grant execute on function public.confirm_payment(uuid, uuid, integer, text, uuid) to authenticated, service_role;

-- --- A payment's move, whichever side said it ----------------------------------------------

CREATE OR REPLACE FUNCTION public.record_event_action()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := (select auth.uid());
  a public.assignments;
  j public.johns;
  sharers uuid[];
  other uuid;
begin
  if not public.recording() then
    return null;
  end if;
  if new.kind in ('done', 'late') then
    select * into a from public.assignments where id = new.assignment_id;
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
    values (new.house_id, me, new.user_id, 'tick', new.assignment_id,
            jsonb_build_object('name', a.name, 'done_at', a.done_at, 'late', new.kind = 'late', 'event', new.id)
            -- Done early: who it added a share for, as a flag keeps them, so taking it back takes them off.
            || case when a.done_early then jsonb_build_object(
                 'points', a.points, 'sharers', to_jsonb(public.flag_sharers(a.john_id)),
                 'group', (select jj.group_id from public.johns jj where jj.id = a.john_id
                           and exists (select 1 from public.group_members g where g.group_id = jj.group_id)))
               else '{}'::jsonb end);
  elsif new.kind = 'covered' then
    select * into a from public.assignments where id = new.assignment_id;
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
    values (new.house_id, me, a.user_id, 'cover', new.assignment_id,
            jsonb_build_object('name', a.name, 'done_at', a.done_at, 'event', new.id));
  elsif new.kind = 'flagged' then
    -- Who shared the flag's points when it was raised, as open_flag counted
    -- them, so undoing it can take them back off.
    select * into a from public.assignments where id = new.assignment_id;
    select * into j from public.johns where id = a.john_id;
    select coalesce(array_agg(gm.user_id), '{}') into sharers
    from public.group_members gm where gm.group_id = j.group_id and gm.house_id = j.house_id;
    if j.group_id is null or cardinality(sharers) = 0 then
      select array_agg(m.user_id) into sharers from public.members m where m.house_id = new.house_id;
    end if;
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
    values (new.house_id, me, new.user_id, 'flag', new.assignment_id,
            jsonb_build_object('name', a.name, 'points', a.points, 'sharers', to_jsonb(sharers)));
  elsif new.kind = 'swap_used' then
    -- new.assignment_id is the John taken; the one given away now belongs
    -- to whoever it was taken from.
    select x.id into other from public.assignments x
    join public.assignments t on t.id = new.assignment_id
    where x.week_id = t.week_id and x.user_id = (new.data ->> 'with')::uuid
      and x.name = new.data ->> 'gave' and x.done_at is null and x.outcome is null
    order by x.due_at limit 1;
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, target_id, data)
    values (new.house_id, me, (new.data ->> 'with')::uuid, 'swap', new.assignment_id, other,
            jsonb_build_object('name', new.data ->> 'took', 'gave', new.data ->> 'gave', 'event', new.id));
  elsif new.kind = 'immunity_used' then
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, data)
    values (new.house_id, me, new.user_id, 'immunity', new.assignment_id,
            jsonb_build_object('name', new.data ->> 'name', 'event', new.id));
  elsif new.kind = 'disputed' then
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, assignment_id, target_id, data)
    select new.house_id, me, (new.data ->> 'against')::uuid, 'dispute', new.assignment_id, d.id,
           jsonb_build_object('name', new.data ->> 'name', 'event', new.id)
    from public.disputes d
    where d.assignment_id = new.assignment_id and d.resolution is null;
  elsif new.kind = 'paid' then
    -- Both halves of the payment were written in this same call, said by
    -- whoever was paid or, paying someone who moved out, by whoever paid
    -- (sent). The move is about the other one of the two.
    other := coalesce((new.data ->> 'to')::uuid, me);
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, data)
    select new.house_id, me, case when new.user_id = me then other else new.user_id end, 'payment',
           jsonb_build_object('amount', (new.data ->> 'amount')::integer, 'event', new.id,
                              'ledger', coalesce(jsonb_agg(l.id), '[]'::jsonb))
             || case when new.user_id = me then jsonb_build_object('sent', true) else '{}'::jsonb end
    from public.ledger_entries l
    where l.house_id = new.house_id and l.kind = 'payment' and l.created_at = new.created_at
      and ((l.user_id = new.user_id and l.counterparty_user_id = other) or (l.user_id = other and l.counterparty_user_id = new.user_id));
  elsif new.kind = 'away' then
    insert into public.house_actions (house_id, done_by, subject_user_id, kind, target_id, data)
    values (new.house_id, me, new.user_id, 'away', (new.data ->> 'away')::uuid,
            jsonb_build_object('starts_on', new.data ->> 'starts_on', 'ends_on', new.data ->> 'ends_on'));
  end if;
  return null;
end;
$function$;
