-- Recipes are read-only for kitchen JWTs. Grocery, restaurant, and meal-plan
-- writes go through RPCs. Direct PostgREST writes and TRUNCATE are revoked.

drop policy if exists "recipes select" on public.recipes;
drop policy if exists "recipes insert" on public.recipes;
drop policy if exists "recipes update" on public.recipes;
drop policy if exists "recipes delete" on public.recipes;

create policy "recipes select"
  on public.recipes
  for select
  to authenticated
  using (public.is_kitchen_member());

revoke all on table public.recipes from public;
revoke all on table public.recipes from anon;
revoke all on table public.recipes from authenticated;
grant select on table public.recipes to authenticated;
grant select, insert, update, delete, references, trigger, truncate
  on table public.recipes to service_role;

drop policy if exists "meal_plan select" on public.meal_plan_entries;
drop policy if exists "meal_plan insert" on public.meal_plan_entries;
drop policy if exists "meal_plan update" on public.meal_plan_entries;
drop policy if exists "meal_plan delete" on public.meal_plan_entries;
drop policy if exists "meal_plan_entries select" on public.meal_plan_entries;

create policy "meal_plan select"
  on public.meal_plan_entries
  for select
  to authenticated
  using (public.is_kitchen_member());

revoke all on table public.meal_plan_entries from public;
revoke all on table public.meal_plan_entries from anon;
revoke all on table public.meal_plan_entries from authenticated;
grant select on table public.meal_plan_entries to authenticated;
grant select, insert, update, delete, references, trigger, truncate
  on table public.meal_plan_entries to service_role;

drop policy if exists "grocery_lists select" on public.grocery_lists;
drop policy if exists "grocery_lists insert" on public.grocery_lists;
drop policy if exists "grocery_lists update" on public.grocery_lists;
drop policy if exists "grocery_lists delete" on public.grocery_lists;
drop policy if exists "grocery_list_items select" on public.grocery_list_items;
drop policy if exists "grocery_list_items insert" on public.grocery_list_items;
drop policy if exists "grocery_list_items update" on public.grocery_list_items;
drop policy if exists "grocery_list_items delete" on public.grocery_list_items;

create policy "grocery_lists select"
  on public.grocery_lists
  for select
  to authenticated
  using (public.is_kitchen_member());

create policy "grocery_list_items select"
  on public.grocery_list_items
  for select
  to authenticated
  using (public.is_kitchen_member());

revoke all on table public.grocery_lists from public;
revoke all on table public.grocery_lists from anon;
revoke all on table public.grocery_lists from authenticated;
revoke all on table public.grocery_list_items from public;
revoke all on table public.grocery_list_items from anon;
revoke all on table public.grocery_list_items from authenticated;
grant select on table public.grocery_lists to authenticated;
grant select on table public.grocery_list_items to authenticated;
grant select, insert, update, delete, references, trigger, truncate
  on table public.grocery_lists to service_role;
grant select, insert, update, delete, references, trigger, truncate
  on table public.grocery_list_items to service_role;

drop policy if exists "restaurants select" on public.restaurants;
drop policy if exists "restaurants insert" on public.restaurants;
drop policy if exists "restaurants update" on public.restaurants;
drop policy if exists "restaurants delete" on public.restaurants;
drop policy if exists "restaurant_orders select" on public.restaurant_orders;
drop policy if exists "restaurant_orders insert" on public.restaurant_orders;
drop policy if exists "restaurant_orders update" on public.restaurant_orders;
drop policy if exists "restaurant_orders delete" on public.restaurant_orders;

create policy "restaurants select"
  on public.restaurants
  for select
  to authenticated
  using (public.is_kitchen_member());

create policy "restaurant_orders select"
  on public.restaurant_orders
  for select
  to authenticated
  using (public.is_kitchen_member());

revoke all on table public.restaurants from public;
revoke all on table public.restaurants from anon;
revoke all on table public.restaurants from authenticated;
revoke all on table public.restaurant_orders from public;
revoke all on table public.restaurant_orders from anon;
revoke all on table public.restaurant_orders from authenticated;
grant select on table public.restaurants to authenticated;
grant select on table public.restaurant_orders to authenticated;
grant select, insert, update, delete, references, trigger, truncate
  on table public.restaurants to service_role;
grant select, insert, update, delete, references, trigger, truncate
  on table public.restaurant_orders to service_role;

notify pgrst, 'reload schema';
