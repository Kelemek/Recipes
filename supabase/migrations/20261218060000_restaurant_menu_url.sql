alter table public.restaurants
  add column if not exists menu_url text;

alter table public.restaurants
  drop constraint if exists restaurants_menu_url_check;

alter table public.restaurants
  add constraint restaurants_menu_url_check
  check (
    menu_url is null
    or menu_url ~* '^https?://[^[:space:]]+$'
  );

drop function if exists public.save_restaurant(uuid, text, text, jsonb);
drop function if exists public.save_restaurant(uuid, text, text, text, jsonb);
drop function if exists public.save_restaurant(uuid, text, text, text, text, jsonb);

create function public.save_restaurant(
  p_id uuid,
  p_name text,
  p_notes text,
  p_cuisine text,
  p_menu_url text,
  p_orders jsonb
)
returns jsonb
language plpgsql
security invoker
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
begin
  if v_name = '' then
    return jsonb_build_object('ok', false, 'reason', 'blank-name');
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
          when sqlerrm ilike '%restaurants_name_key%' then 'duplicate-name'
          else 'duplicate-member'
        end
      );
    when check_violation then
      return jsonb_build_object('ok', false, 'reason', 'invalid-menu-url');
  end;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

revoke all on function public.save_restaurant(uuid, text, text, text, text, jsonb) from public;
revoke all on function public.save_restaurant(uuid, text, text, text, text, jsonb) from anon;
grant execute on function public.save_restaurant(uuid, text, text, text, text, jsonb) to authenticated;
grant execute on function public.save_restaurant(uuid, text, text, text, text, jsonb) to service_role;

comment on column public.restaurants.menu_url is
  'Optional link to the restaurant menu on the web. http and https only.';

comment on function public.save_restaurant(uuid, text, text, text, text, jsonb) is
  'Creates or replaces a restaurant, its cuisine, menu link, and its orders. Leaves the order count alone.';

notify pgrst, 'reload schema';