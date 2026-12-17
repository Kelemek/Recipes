create table public.grocery_lists (
  id uuid primary key default gen_random_uuid(),
  status text not null,
  opened_by uuid references auth.users (id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint grocery_lists_status_check check (status in ('open', 'closed')),
  constraint grocery_lists_closed_check check (
    (status = 'open' and closed_at is null)
    or (status = 'closed' and closed_at is not null)
  )
);

create unique index grocery_lists_one_open
  on public.grocery_lists (status)
  where status = 'open';

create table public.grocery_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.grocery_lists (id) on delete cascade,
  name text not null,
  held boolean not null default false,
  requested_by uuid references auth.users (id) on delete set null,
  requested_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint grocery_list_items_name_check check (char_length(btrim(name)) between 1 and 200)
);

create index grocery_list_items_list_created
  on public.grocery_list_items (list_id, created_at, id);

alter table public.grocery_lists enable row level security;
alter table public.grocery_list_items enable row level security;

create policy "grocery_lists select"
  on public.grocery_lists
  for select
  to authenticated
  using (true);

create policy "grocery_lists insert"
  on public.grocery_lists
  for insert
  to authenticated
  with check (true);

create policy "grocery_lists update"
  on public.grocery_lists
  for update
  to authenticated
  using (true)
  with check (true);

create policy "grocery_lists delete"
  on public.grocery_lists
  for delete
  to authenticated
  using (true);

create policy "grocery_list_items select"
  on public.grocery_list_items
  for select
  to authenticated
  using (true);

create policy "grocery_list_items insert"
  on public.grocery_list_items
  for insert
  to authenticated
  with check (true);

create policy "grocery_list_items update"
  on public.grocery_list_items
  for update
  to authenticated
  using (true)
  with check (true);

create policy "grocery_list_items delete"
  on public.grocery_list_items
  for delete
  to authenticated
  using (true);

revoke all on table public.grocery_lists from public;
revoke all on table public.grocery_lists from anon;
revoke all on table public.grocery_list_items from public;
revoke all on table public.grocery_list_items from anon;

grant select, insert, update, delete on table public.grocery_lists to authenticated;
grant select, insert, update, delete on table public.grocery_list_items to authenticated;

grant select, insert, update, delete, references, trigger, truncate
  on table public.grocery_lists to service_role;
grant select, insert, update, delete, references, trigger, truncate
  on table public.grocery_list_items to service_role;

create or replace function public.add_grocery_item(p_name text, p_requested_label text)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $fn$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_label text := nullif(btrim(coalesce(p_requested_label, '')), '');
  v_list uuid;
  v_id uuid;
begin
  if v_label is not null and char_length(v_label) > 200 then
    v_label := left(v_label, 200);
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

  insert into public.grocery_list_items (list_id, name, held, requested_by, requested_label)
  values (v_list, v_name, false, auth.uid(), v_label)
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
security invoker
set search_path = public
as $fn$
declare
  v_id uuid;
begin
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
security invoker
set search_path = public
as $fn$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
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
security invoker
set search_path = public
as $fn$
declare
  v_id uuid;
begin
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

  insert into public.grocery_list_items (list_id, name, held, requested_by, requested_label, created_at)
  select v_next, name, false, requested_by, requested_label, created_at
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

revoke all on function public.add_grocery_item(text, text) from public;
revoke all on function public.add_grocery_item(text, text) from anon;
grant execute on function public.add_grocery_item(text, text) to authenticated;
grant execute on function public.add_grocery_item(text, text) to service_role;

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

comment on table public.grocery_lists is
  'Shared grocery lists. At most one row has status open.';

comment on table public.grocery_list_items is
  'Names on a grocery list. A held row stays on the open list until Ordered moves it to the next list.';

comment on column public.grocery_list_items.held is
  'When true, the row stays on the open list and is shown inactive. Ordered moves it to the next open list and sets held false.';

comment on function public.order_grocery_list() is
  'Closes the open grocery list when it has at least one item. Non-held items stay on the closed list. Held items move to a new open list with held set false. If no item is held, no new list is created.';

notify pgrst, 'reload schema';
