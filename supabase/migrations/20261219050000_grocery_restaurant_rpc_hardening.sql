-- Grocery and restaurant RPCs become security definer so table writes can stay revoked.
-- Also: JWT requester label, reject bad UPCs, restaurant length bounds, case-insensitive names,
-- accurate check_violation mapping, and a fixed trigger search_path.

alter function public.set_restaurant_updated_at() set search_path = public;

alter table public.restaurants
  drop constraint if exists restaurants_name_check;
alter table public.restaurants
  add constraint restaurants_name_check
  check (char_length(btrim(name)) between 1 and 80);

alter table public.restaurants
  drop constraint if exists restaurants_notes_check;
alter table public.restaurants
  add constraint restaurants_notes_check
  check (notes is null or char_length(notes) <= 500);

alter table public.restaurants
  drop constraint if exists restaurants_cuisine_check;
alter table public.restaurants
  add constraint restaurants_cuisine_check
  check (cuisine is null or char_length(cuisine) <= 80);

alter table public.restaurants
  drop constraint if exists restaurants_menu_url_length_check;
alter table public.restaurants
  add constraint restaurants_menu_url_length_check
  check (menu_url is null or char_length(menu_url) <= 500);

alter table public.restaurant_orders
  drop constraint if exists restaurant_orders_member_name_check;
alter table public.restaurant_orders
  add constraint restaurant_orders_member_name_check
  check (char_length(btrim(member_name)) between 1 and 80);

alter table public.restaurant_orders
  drop constraint if exists restaurant_orders_order_text_check;
alter table public.restaurant_orders
  add constraint restaurant_orders_order_text_check
  check (char_length(order_text) <= 2000);

alter table public.restaurants drop constraint if exists restaurants_name_key;
drop index if exists public.restaurants_name_key;
create unique index if not exists restaurants_name_lower_key
  on public.restaurants (lower(name));

create or replace function public.add_grocery_item(
  p_name text,
  p_requested_label text,
  p_upc text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_label text := nullif(btrim(coalesce(auth.jwt() ->> 'email', '')), '');
  v_upc_raw text := regexp_replace(btrim(coalesce(p_upc, '')), '[[:space:]-]', '', 'g');
  v_upc text := v_upc_raw;
  v_list uuid;
  v_id uuid;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if v_label is not null and char_length(v_label) > 200 then
    v_label := left(v_label, 200);
  end if;

  if v_upc_raw <> '' and v_upc_raw !~ '^([0-9]{6,8}|[0-9]{12,14})$' then
    return jsonb_build_object('ok', false, 'reason', 'upc');
  end if;

  if v_upc = '' then
    v_upc := null;
  end if;

  if v_name = '' then
    return jsonb_build_object('ok', false, 'reason', 'blank');
  end if;

  if char_length(v_name) > 200 then
    return jsonb_build_object('ok', false, 'reason', 'long');
  end if;

  perform pg_advisory_xact_lock(81420117::bigint);

  select id
  into v_list
  from public.grocery_lists
  where status = 'open'
  for update;

  if v_list is null then
    begin
      insert into public.grocery_lists (status, opened_by)
      values ('open', auth.uid())
      returning id into v_list;
    exception
      when unique_violation then
        select id
        into v_list
        from public.grocery_lists
        where status = 'open';
    end;
  end if;

  if v_list is null then
    return jsonb_build_object('ok', false, 'reason', 'no-list');
  end if;

  insert into public.grocery_list_items (list_id, name, held, requested_by, requested_label, upc)
  values (v_list, v_name, false, auth.uid(), v_label, v_upc)
  returning id into v_id;

  update public.grocery_lists
  set updated_at = now()
  where id = v_list;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.set_grocery_item_held(p_id uuid, p_held boolean)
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

  if p_id is null or p_held is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  select i.id
  into v_id
  from public.grocery_list_items as i
  join public.grocery_lists as l on l.id = i.list_id
  where i.id = p_id
    and l.status = 'open'
  for update of i;

  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  update public.grocery_list_items
  set held = p_held,
      updated_at = now()
  where id = v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.rename_grocery_item(p_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_id is null or v_name = '' then
    return jsonb_build_object('ok', false, 'reason', case when p_id is null then 'missing' else 'blank' end);
  end if;

  if char_length(v_name) > 200 then
    return jsonb_build_object('ok', false, 'reason', 'long');
  end if;

  select i.id
  into v_id
  from public.grocery_list_items as i
  join public.grocery_lists as l on l.id = i.list_id
  where i.id = p_id
    and l.status = 'open'
  for update of i;

  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  update public.grocery_list_items
  set name = v_name,
      updated_at = now()
  where id = v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.delete_grocery_item(p_id uuid)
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

  select i.id
  into v_id
  from public.grocery_list_items as i
  join public.grocery_lists as l on l.id = i.list_id
  where i.id = p_id
    and l.status = 'open'
  for update of i;

  if v_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  delete from public.grocery_list_items
  where id = v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.order_grocery_list()
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_list uuid;
  v_next uuid;
  v_count bigint;
  v_held bigint;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  perform pg_advisory_xact_lock(81420117::bigint);

  select id
  into v_list
  from public.grocery_lists
  where status = 'open'
  for update;

  if v_list is null then
    return jsonb_build_object('ok', false, 'reason', 'no-list');
  end if;

  perform 1
  from public.grocery_list_items
  where list_id = v_list
  order by id
  for update;

  select count(*), count(*) filter (where held)
  into v_count, v_held
  from public.grocery_list_items
  where list_id = v_list;

  if v_count = 0 then
    return jsonb_build_object('ok', false, 'reason', 'empty');
  end if;

  update public.grocery_lists
  set status = 'closed',
      closed_at = now(),
      updated_at = now()
  where id = v_list;

  if v_held = 0 then
    return jsonb_build_object('ok', true, 'nextListId', null);
  end if;

  insert into public.grocery_lists (status, opened_by)
  values ('open', auth.uid())
  returning id into v_next;

  if v_next is null then
    raise exception 'grocery: could not open the next list';
  end if;

  insert into public.grocery_list_items (list_id, name, held, requested_by, requested_label, created_at, upc)
  select v_next, name, false, requested_by, requested_label, created_at, upc
  from public.grocery_list_items
  where list_id = v_list
    and held = true
  order by created_at, id;

  delete from public.grocery_list_items
  where list_id = v_list
    and held = true;

  return jsonb_build_object('ok', true, 'nextListId', v_next);
end;
$fn$;

create or replace function public.save_restaurant(
  p_id uuid,
  p_name text,
  p_notes text,
  p_cuisine text,
  p_menu_url text,
  p_orders jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_cuisine text := nullif(btrim(coalesce(p_cuisine, '')), '');
  v_menu_url text := nullif(btrim(coalesce(p_menu_url, '')), '');
  v_id uuid := p_id;
  v_count integer;
  v_index integer;
  v_sort integer := 0;
  v_item jsonb;
  v_member text;
  v_member_key text;
  v_text text;
  v_order_id uuid;
  v_seen text[] := array[]::text[];
  v_keep uuid[] := array[]::uuid[];
  v_constraint text;
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if v_name = '' then
    return jsonb_build_object('ok', false, 'reason', 'blank-name');
  end if;

  if char_length(v_name) > 80
    or (v_notes is not null and char_length(v_notes) > 500)
    or (v_cuisine is not null and char_length(v_cuisine) > 80)
    or (v_menu_url is not null and char_length(v_menu_url) > 500) then
    return jsonb_build_object('ok', false, 'reason', 'too-long');
  end if;

  if v_menu_url is not null
    and v_menu_url !~* '^https?://[^[:space:]]+$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid-menu-url');
  end if;

  if p_orders is null or jsonb_typeof(p_orders) <> 'array' then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  v_count := jsonb_array_length(p_orders);
  for v_index in 0 .. v_count - 1 loop
    v_item := p_orders -> v_index;
    if jsonb_typeof(v_item) <> 'object' then
      return jsonb_build_object('ok', false, 'reason', 'missing');
    end if;

    v_member := btrim(coalesce(v_item->>'memberName', ''));
    if v_member = '' then
      continue;
    end if;

    if char_length(v_member) > 80 or char_length(btrim(coalesce(v_item->>'orderText', ''))) > 2000 then
      return jsonb_build_object('ok', false, 'reason', 'too-long');
    end if;

    v_member_key := lower(v_member);
    if v_member_key = any (v_seen) then
      return jsonb_build_object('ok', false, 'reason', 'duplicate-member');
    end if;
    v_seen := array_append(v_seen, v_member_key);

    if v_id is not null and coalesce(v_item->>'id', '') <> '' then
      begin
        v_order_id := (v_item->>'id')::uuid;
      exception
        when invalid_text_representation then
          return jsonb_build_object('ok', false, 'reason', 'missing');
      end;
      if v_order_id = any (v_keep) then
        return jsonb_build_object('ok', false, 'reason', 'missing');
      end if;
      v_keep := array_append(v_keep, v_order_id);
    end if;
  end loop;

  if v_id is not null and not exists (select 1 from public.restaurants where id = v_id) then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if v_id is not null and exists (
    select 1
    from unnest(v_keep) as kept(id)
    where not exists (
      select 1
      from public.restaurant_orders as existing
      where existing.id = kept.id
        and existing.restaurant_id = v_id
    )
  ) then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  begin
    if v_id is null then
      insert into public.restaurants (name, notes, cuisine, menu_url)
      values (v_name, v_notes, v_cuisine, v_menu_url)
      returning id into v_id;
    else
      update public.restaurants
      set name = v_name,
          notes = v_notes,
          cuisine = v_cuisine,
          menu_url = v_menu_url
      where id = v_id;

      delete from public.restaurant_orders
      where restaurant_id = v_id;
    end if;

    if v_id is null then
      return jsonb_build_object('ok', false, 'reason', 'missing');
    end if;

    for v_index in 0 .. v_count - 1 loop
      v_item := p_orders -> v_index;
      v_member := btrim(coalesce(v_item->>'memberName', ''));
      if v_member = '' then
        continue;
      end if;
      v_text := btrim(coalesce(v_item->>'orderText', ''));
      v_order_id := null;
      if p_id is not null and coalesce(v_item->>'id', '') <> '' then
        v_order_id := (v_item->>'id')::uuid;
      end if;

      if v_order_id is null then
        insert into public.restaurant_orders (restaurant_id, member_name, order_text, sort_order)
        values (v_id, v_member, v_text, v_sort);
      else
        insert into public.restaurant_orders (id, restaurant_id, member_name, order_text, sort_order)
        values (v_order_id, v_id, v_member, v_text, v_sort);
      end if;
      v_sort := v_sort + 1;
    end loop;
  exception
    when unique_violation then
      return jsonb_build_object(
        'ok',
        false,
        'reason',
        case
          when sqlerrm ilike '%restaurants_name%' then 'duplicate-name'
          else 'duplicate-member'
        end
      );
    when check_violation then
      get stacked diagnostics v_constraint = constraint_name;
      return jsonb_build_object(
        'ok',
        false,
        'reason',
        case
          when v_constraint = 'restaurants_menu_url_check' then 'invalid-menu-url'
          when v_constraint in (
            'restaurants_name_check',
            'restaurants_notes_check',
            'restaurants_cuisine_check',
            'restaurants_menu_url_length_check',
            'restaurant_orders_member_name_check',
            'restaurant_orders_order_text_check'
          ) then 'too-long'
          else 'missing'
        end
      );
  end;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.delete_restaurant(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  delete from public.restaurants
  where id = p_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$fn$;

create or replace function public.mark_restaurant_ordered(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  update public.restaurants
  set times_ordered = times_ordered + 1
  where id = p_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$fn$;

revoke all on function public.add_grocery_item(text, text, text) from public;
revoke all on function public.add_grocery_item(text, text, text) from anon;
grant execute on function public.add_grocery_item(text, text, text) to authenticated;
grant execute on function public.add_grocery_item(text, text, text) to service_role;

revoke all on function public.set_grocery_item_held(uuid, boolean) from public;
revoke all on function public.set_grocery_item_held(uuid, boolean) from anon;
grant execute on function public.set_grocery_item_held(uuid, boolean) to authenticated;
grant execute on function public.set_grocery_item_held(uuid, boolean) to service_role;

revoke all on function public.rename_grocery_item(uuid, text) from public;
revoke all on function public.rename_grocery_item(uuid, text) from anon;
grant execute on function public.rename_grocery_item(uuid, text) to authenticated;
grant execute on function public.rename_grocery_item(uuid, text) to service_role;

revoke all on function public.delete_grocery_item(uuid) from public;
revoke all on function public.delete_grocery_item(uuid) from anon;
grant execute on function public.delete_grocery_item(uuid) to authenticated;
grant execute on function public.delete_grocery_item(uuid) to service_role;

revoke all on function public.order_grocery_list() from public;
revoke all on function public.order_grocery_list() from anon;
grant execute on function public.order_grocery_list() to authenticated;
grant execute on function public.order_grocery_list() to service_role;

revoke all on function public.save_restaurant(uuid, text, text, text, text, jsonb) from public;
revoke all on function public.save_restaurant(uuid, text, text, text, text, jsonb) from anon;
grant execute on function public.save_restaurant(uuid, text, text, text, text, jsonb) to authenticated;
grant execute on function public.save_restaurant(uuid, text, text, text, text, jsonb) to service_role;

revoke all on function public.delete_restaurant(uuid) from public;
revoke all on function public.delete_restaurant(uuid) from anon;
grant execute on function public.delete_restaurant(uuid) to authenticated;
grant execute on function public.delete_restaurant(uuid) to service_role;

revoke all on function public.mark_restaurant_ordered(uuid) from public;
revoke all on function public.mark_restaurant_ordered(uuid) from anon;
grant execute on function public.mark_restaurant_ordered(uuid) to authenticated;
grant execute on function public.mark_restaurant_ordered(uuid) to service_role;

notify pgrst, 'reload schema';
