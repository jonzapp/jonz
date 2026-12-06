-- The John list keeps its order (the screen review of 5 December 2026,
-- item 18).
--
-- The list is oldest first. Johns added together (Describe your house, or
-- several added at once) share the moment they were made, so among them
-- the order fell to their ids, which mean nothing to anyone. Now a tie goes
-- by name, so they read in a sensible order and nothing else moves. Only
-- the johns list's order changes.

create or replace function public.john_list(p_house uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.check_can(p_house, 'johns:read');
  select jsonb_build_object(
    'johns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', j.id, 'name', j.name, 'john_kind_id', j.john_kind_id, 'points', j.points,
        'every_weeks', j.every_weeks, 'every_months', j.every_months, 'week_of_month', j.week_of_month,
        'anchor_month', j.anchor_month, 'anchor_week', j.anchor_week, 'due_dow', j.due_dow, 'due_time', j.due_time,
        'needs_photo', j.needs_photo, 'group_id', j.group_id, 'kind', j.kind, 'respond_hours', j.respond_hours,
        'per_week', j.per_week, 'crew', j.crew, 'keep_day', j.keep_day, 'pay_minor', j.pay_minor, 'min_age', j.min_age
      ) order by j.created_at, j.name, j.id)
      from public.johns j
      where j.house_id = p_house and j.archived_at is null
    ), '[]'::jsonb),
    'kinds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.id, 'name', k.name, 'colour', k.colour, 'position', k.position, 'preset', k.preset
      ) order by k.position, k.created_at, k.id)
      from public.john_kinds k
      where k.house_id = p_house
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name,
        'members', coalesce((select jsonb_agg(gm.user_id order by gm.user_id) from public.group_members gm where gm.group_id = g.id), '[]'::jsonb)
      ) order by g.name, g.id)
      from public.groups g
      where g.house_id = p_house
    ), '[]'::jsonb)
  )
  where exists (select 1 from public.houses where id = p_house);
$$;

comment on function public.john_list(uuid) is 'The house''s list of Johns, oldest first (Johns made together by name), its kinds in order, and its groups with who is in each.';
