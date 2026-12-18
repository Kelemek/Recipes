-- Distinct cuisine and main-ingredient values for recipe filters.
-- Replaces paging thousands of recipe rows on every home and plan render.

create or replace function public.list_recipe_filter_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_cuisines jsonb;
  v_ingredients jsonb;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('cuisines', '[]'::jsonb, 'mainIngredients', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(cuisine order by cuisine), '[]'::jsonb)
  into v_cuisines
  from (
    select distinct btrim(cuisine) as cuisine
    from public.recipes
    where cuisine is not null
      and btrim(cuisine) <> ''
    order by 1
    limit 120
  ) as listed;

  select coalesce(jsonb_agg(main_ingredient order by main_ingredient), '[]'::jsonb)
  into v_ingredients
  from (
    select distinct btrim(main_ingredient) as main_ingredient
    from public.recipes
    where main_ingredient is not null
      and btrim(main_ingredient) <> ''
    order by 1
    limit 120
  ) as listed;

  return jsonb_build_object(
    'cuisines', v_cuisines,
    'mainIngredients', v_ingredients
  );
end;
$fn$;

revoke all on function public.list_recipe_filter_options() from public;
revoke all on function public.list_recipe_filter_options() from anon;
grant execute on function public.list_recipe_filter_options() to authenticated;
grant execute on function public.list_recipe_filter_options() to service_role;

notify pgrst, 'reload schema';
