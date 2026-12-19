-- Evaluate kitchen membership once per statement. Wrapping is_kitchen_member()
-- in a subquery lets Postgres treat it as an InitPlan instead of a per-row call.

drop policy if exists "recipes select" on public.recipes;
create policy "recipes select"
  on public.recipes
  for select
  to authenticated
  using ((select public.is_kitchen_member()));

drop policy if exists "meal_plan select" on public.meal_plan_entries;
create policy "meal_plan select"
  on public.meal_plan_entries
  for select
  to authenticated
  using ((select public.is_kitchen_member()));

drop policy if exists "grocery_lists select" on public.grocery_lists;
create policy "grocery_lists select"
  on public.grocery_lists
  for select
  to authenticated
  using ((select public.is_kitchen_member()));

drop policy if exists "grocery_list_items select" on public.grocery_list_items;
create policy "grocery_list_items select"
  on public.grocery_list_items
  for select
  to authenticated
  using ((select public.is_kitchen_member()));

drop policy if exists "restaurants select" on public.restaurants;
create policy "restaurants select"
  on public.restaurants
  for select
  to authenticated
  using ((select public.is_kitchen_member()));

drop policy if exists "restaurant_orders select" on public.restaurant_orders;
create policy "restaurant_orders select"
  on public.restaurant_orders
  for select
  to authenticated
  using ((select public.is_kitchen_member()));

notify pgrst, 'reload schema';
