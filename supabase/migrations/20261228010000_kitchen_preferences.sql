-- Per-user kitchen preferences. Week start defaults to Monday, matching the
-- current meal-plan grid. Reads are limited to the signed-in member's row.
-- Writes go through set_week_starts_on.

create table if not exists public.kitchen_preferences (
  user_id uuid primary key references public.kitchen_members (user_id) on delete cascade,
  week_starts_on text not null default 'monday'
    check (week_starts_on in ('monday', 'sunday')),
  updated_at timestamptz not null default now()
);

alter table public.kitchen_preferences enable row level security;

revoke all on table public.kitchen_preferences from public;
revoke all on table public.kitchen_preferences from anon;
revoke all on table public.kitchen_preferences from authenticated;
grant select on table public.kitchen_preferences to authenticated;
grant select, insert, update, delete, references, trigger, truncate
  on table public.kitchen_preferences to service_role;

drop policy if exists "kitchen_preferences select" on public.kitchen_preferences;
create policy "kitchen_preferences select"
  on public.kitchen_preferences
  for select
  to authenticated
  using (
    (select public.is_kitchen_member())
    and user_id = (select auth.uid())
  );

create or replace function public.set_week_starts_on(p_week_starts_on text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not public.is_kitchen_member() then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if p_week_starts_on is null or p_week_starts_on not in ('monday', 'sunday') then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  insert into public.kitchen_preferences (user_id, week_starts_on, updated_at)
  values (v_user, p_week_starts_on, now())
  on conflict (user_id) do update
    set week_starts_on = excluded.week_starts_on,
        updated_at = now();

  return jsonb_build_object('ok', true, 'week_starts_on', p_week_starts_on);
end;
$fn$;

revoke all on function public.set_week_starts_on(text) from public;
revoke all on function public.set_week_starts_on(text) from anon;
grant execute on function public.set_week_starts_on(text) to authenticated;
grant execute on function public.set_week_starts_on(text) to service_role;

comment on table public.kitchen_preferences is
  'Per-user kitchen settings. week_starts_on is monday or sunday. A missing row means monday.';

comment on function public.set_week_starts_on(text) is
  'Upserts the signed-in kitchen member week start. Rejects values other than monday or sunday.';

notify pgrst, 'reload schema';
