-- Why the deal gave one John to whom it did (assignments.dealt), for the
-- John sheet's "Why?" on a John from an earlier week. The Track record
-- doesn't carry it, as it would about double the record, so the sheet
-- reads it for the one John it opens. Anyone who may read the house's
-- weeks may read it: this week's board already shows it to them.

create function public.deal_why(p_assignment uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  house uuid;
  why jsonb;
begin
  select a.house_id, a.dealt into house, why from public.assignments a where a.id = p_assignment;
  if house is null or not public.can(house, 'weeks:read') then
    raise exception 'not_in_house' using errcode = '42501';
  end if;
  return why;
end;
$$;

comment on function public.deal_why(uuid) is 'Why the deal gave one John to whom it did (assignments.dealt), or null when it didn''t say.';
revoke all on function public.deal_why(uuid) from public, anon, authenticated;
grant execute on function public.deal_why(uuid) to authenticated;
