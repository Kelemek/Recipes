create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint restaurants_name_key unique (name)
);

create table if not exists public.restaurant_orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  member_name text not null,
  order_text text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint restaurant_orders_restaurant_id_member_name_key unique (restaurant_id, member_name)
);

create index if not exists idx_restaurant_orders_restaurant_id
  on public.restaurant_orders (restaurant_id, sort_order);

create or replace function public.set_restaurant_updated_at()
returns trigger
language plpgsql
as $fn$
begin
  new.updated_at = now();
  return new;
end;
$fn$;

drop trigger if exists trg_restaurants_updated_at on public.restaurants;
create trigger trg_restaurants_updated_at
  before update on public.restaurants
  for each row
  execute function public.set_restaurant_updated_at();

drop trigger if exists trg_restaurant_orders_updated_at on public.restaurant_orders;
create trigger trg_restaurant_orders_updated_at
  before update on public.restaurant_orders
  for each row
  execute function public.set_restaurant_updated_at();

alter table public.restaurants enable row level security;
alter table public.restaurant_orders enable row level security;

drop policy if exists "restaurants select" on public.restaurants;
create policy "restaurants select"
  on public.restaurants
  for select
  to authenticated
  using (true);

drop policy if exists "restaurants insert" on public.restaurants;
create policy "restaurants insert"
  on public.restaurants
  for insert
  to authenticated
  with check (true);

drop policy if exists "restaurants update" on public.restaurants;
create policy "restaurants update"
  on public.restaurants
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "restaurants delete" on public.restaurants;
create policy "restaurants delete"
  on public.restaurants
  for delete
  to authenticated
  using (true);

drop policy if exists "restaurant_orders select" on public.restaurant_orders;
create policy "restaurant_orders select"
  on public.restaurant_orders
  for select
  to authenticated
  using (true);

drop policy if exists "restaurant_orders insert" on public.restaurant_orders;
create policy "restaurant_orders insert"
  on public.restaurant_orders
  for insert
  to authenticated
  with check (true);

drop policy if exists "restaurant_orders update" on public.restaurant_orders;
create policy "restaurant_orders update"
  on public.restaurant_orders
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "restaurant_orders delete" on public.restaurant_orders;
create policy "restaurant_orders delete"
  on public.restaurant_orders
  for delete
  to authenticated
  using (true);

revoke all on table public.restaurants from public;
revoke all on table public.restaurants from anon;
revoke all on table public.restaurant_orders from public;
revoke all on table public.restaurant_orders from anon;

grant select, insert, update, delete on table public.restaurants to authenticated;
grant select, insert, update, delete on table public.restaurant_orders to authenticated;

grant select, insert, update, delete, references, trigger, truncate
  on table public.restaurants to service_role;
grant select, insert, update, delete, references, trigger, truncate
  on table public.restaurant_orders to service_role;

create or replace function public.save_restaurant(
  p_id uuid,
  p_name text,
  p_notes text,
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
      insert into public.restaurants (name, notes)
      values (v_name, v_notes)
      returning id into v_id;
    else
      update public.restaurants
      set name = v_name,
          notes = v_notes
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
  end;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.delete_restaurant(p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $fn$
begin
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

revoke all on function public.save_restaurant(uuid, text, text, jsonb) from public;
revoke all on function public.save_restaurant(uuid, text, text, jsonb) from anon;
grant execute on function public.save_restaurant(uuid, text, text, jsonb) to authenticated;
grant execute on function public.save_restaurant(uuid, text, text, jsonb) to service_role;

revoke all on function public.delete_restaurant(uuid) from public;
revoke all on function public.delete_restaurant(uuid) from anon;
grant execute on function public.delete_restaurant(uuid) to authenticated;
grant execute on function public.delete_restaurant(uuid) to service_role;

comment on table public.restaurants is
  'Shared restaurant list. Any signed-in person can read and edit every place.';

comment on table public.restaurant_orders is
  'One usual order per person at a restaurant. member_name is unique within the place.';

comment on function public.save_restaurant(uuid, text, text, jsonb) is
  'Creates or replaces a restaurant and its orders in one transaction. Blank people are dropped. A null id creates a place.';

comment on function public.delete_restaurant(uuid) is
  'Deletes one restaurant. Orders go with it.';

notify pgrst, 'reload schema';
