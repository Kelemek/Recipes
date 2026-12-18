-- Meal-plan writes lock the slot, assign sort_order in SQL, and report a missing row.

create or replace function public.place_meal_entry(
  p_plan_date date,
  p_meal_type text,
  p_recipe_id uuid,
  p_title text,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_sort integer;
  v_id uuid;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_plan_date is null or p_meal_type is null or p_meal_type not in ('lunch', 'dinner') then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_recipe_id is not null then
    select title
    into v_title
    from public.recipes
    where id = p_recipe_id;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'missing');
    end if;
    v_title := btrim(coalesce(v_title, ''));
  end if;

  if v_title = '' then
    return jsonb_build_object('ok', false, 'reason', 'empty-title');
  end if;

  perform pg_advisory_xact_lock(hashtext(p_plan_date::text || ':' || p_meal_type));

  select coalesce(max(sort_order), -1) + 1
  into v_sort
  from public.meal_plan_entries
  where plan_date = p_plan_date
    and meal_type = p_meal_type;

  insert into public.meal_plan_entries (
    plan_date, meal_type, recipe_id, title, notes, sort_order, created_by
  )
  values (p_plan_date, p_meal_type, p_recipe_id, v_title, v_notes, v_sort, auth.uid())
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.move_meal_entry(
  p_id uuid,
  p_plan_date date,
  p_meal_type text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_current public.meal_plan_entries%rowtype;
  v_sort integer;
  v_src integer;
  v_dst integer;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_id is null or p_plan_date is null or p_meal_type is null or p_meal_type not in ('lunch', 'dinner') then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  select *
  into v_current
  from public.meal_plan_entries
  where id = p_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if v_current.plan_date = p_plan_date and v_current.meal_type = p_meal_type then
    return jsonb_build_object('ok', true, 'id', p_id, 'noop', true);
  end if;

  v_src := hashtext(v_current.plan_date::text || ':' || v_current.meal_type);
  v_dst := hashtext(p_plan_date::text || ':' || p_meal_type);
  if v_src <= v_dst then
    perform pg_advisory_xact_lock(v_src);
    if v_src <> v_dst then
      perform pg_advisory_xact_lock(v_dst);
    end if;
  else
    perform pg_advisory_xact_lock(v_dst);
    perform pg_advisory_xact_lock(v_src);
  end if;

  select *
  into v_current
  from public.meal_plan_entries
  where id = p_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if v_current.plan_date = p_plan_date and v_current.meal_type = p_meal_type then
    return jsonb_build_object('ok', true, 'id', p_id, 'noop', true);
  end if;

  select coalesce(max(sort_order), -1) + 1
  into v_sort
  from public.meal_plan_entries
  where plan_date = p_plan_date
    and meal_type = p_meal_type;

  update public.meal_plan_entries
  set plan_date = p_plan_date,
      meal_type = p_meal_type,
      sort_order = v_sort,
      updated_at = now()
  where id = p_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$fn$;

create or replace function public.edit_meal_entry(
  p_id uuid,
  p_title text,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_id uuid;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if v_title = '' then
    return jsonb_build_object('ok', false, 'reason', 'empty-title');
  end if;

  update public.meal_plan_entries
  set title = v_title,
      notes = v_notes,
      updated_at = now()
  where id = p_id
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.remove_meal_entry(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_id uuid;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  delete from public.meal_plan_entries
  where id = p_id
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

revoke all on function public.place_meal_entry(date, text, uuid, text, text) from public;
revoke all on function public.place_meal_entry(date, text, uuid, text, text) from anon;
grant execute on function public.place_meal_entry(date, text, uuid, text, text) to authenticated;
grant execute on function public.place_meal_entry(date, text, uuid, text, text) to service_role;

revoke all on function public.move_meal_entry(uuid, date, text) from public;
revoke all on function public.move_meal_entry(uuid, date, text) from anon;
grant execute on function public.move_meal_entry(uuid, date, text) to authenticated;
grant execute on function public.move_meal_entry(uuid, date, text) to service_role;

revoke all on function public.edit_meal_entry(uuid, text, text) from public;
revoke all on function public.edit_meal_entry(uuid, text, text) from anon;
grant execute on function public.edit_meal_entry(uuid, text, text) to authenticated;
grant execute on function public.edit_meal_entry(uuid, text, text) to service_role;

revoke all on function public.remove_meal_entry(uuid) from public;
revoke all on function public.remove_meal_entry(uuid) from anon;
grant execute on function public.remove_meal_entry(uuid) to authenticated;
grant execute on function public.remove_meal_entry(uuid) to service_role;

notify pgrst, 'reload schema';
