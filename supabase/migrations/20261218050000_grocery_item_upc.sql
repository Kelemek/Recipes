alter table public.grocery_list_items
  add column if not exists upc text;

alter table public.grocery_list_items
  drop constraint if exists grocery_list_items_upc_check;

alter table public.grocery_list_items
  add constraint grocery_list_items_upc_check
  check (upc is null or upc ~ '^([0-9]{6,8}|[0-9]{12,14})$');

comment on column public.grocery_list_items.upc is
  'Product barcode when known. Null when the item was typed without a code. Digits only, 6–8 or 12–14, matching normalizeProductBarcode. Not shown on the list.';

drop function if exists public.add_grocery_item(text, text);
drop function if exists public.add_grocery_item(text, text, text);

create function public.add_grocery_item(
  p_name text,
  p_requested_label text,
  p_upc text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $fn$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_label text := nullif(btrim(coalesce(p_requested_label, '')), '');
  v_upc text := regexp_replace(btrim(coalesce(p_upc, '')), '[[:space:]-]', '', 'g');
  v_list uuid;
  v_id uuid;
begin
  if v_label is not null and char_length(v_label) > 200 then
    v_label := left(v_label, 200);
  end if;

  if v_upc = '' or v_upc !~ '^([0-9]{6,8}|[0-9]{12,14})$' then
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

create or replace function public.order_grocery_list()
returns jsonb
language plpgsql
security invoker
set search_path = public
as $fn$
declare
  v_list uuid;
  v_next uuid;
  v_count bigint;
  v_held bigint;
begin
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

revoke all on function public.add_grocery_item(text, text, text) from public;
revoke all on function public.add_grocery_item(text, text, text) from anon;
grant execute on function public.add_grocery_item(text, text, text) to authenticated;
grant execute on function public.add_grocery_item(text, text, text) to service_role;

comment on function public.order_grocery_list() is
  'Closes the open grocery list when it has at least one item. Non-held items stay on the closed list. Held items move to a new open list with held set false, keeping the name, requester, and upc. If no item is held, no new list is created.';

notify pgrst, 'reload schema';
