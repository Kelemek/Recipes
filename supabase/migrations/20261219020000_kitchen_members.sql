-- Household allowlist for the shared Recipe/Resume/Portfolio Auth project.
-- Seed current Auth users so the family stays allowed. Later Auth users are blocked
-- until someone inserts their user_id. No emails are stored here.

create table if not exists public.kitchen_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.kitchen_members enable row level security;

revoke all on table public.kitchen_members from public;
revoke all on table public.kitchen_members from anon;
revoke all on table public.kitchen_members from authenticated;

grant select, insert, update, delete, references, trigger, truncate
  on table public.kitchen_members to service_role;

create or replace function public.is_kitchen_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select exists (
    select 1
    from public.kitchen_members
    where user_id = auth.uid()
  );
$fn$;

revoke all on function public.is_kitchen_member() from public;
revoke all on function public.is_kitchen_member() from anon;
grant execute on function public.is_kitchen_member() to authenticated;
grant execute on function public.is_kitchen_member() to service_role;

insert into public.kitchen_members (user_id)
select id from auth.users
on conflict do nothing;

comment on table public.kitchen_members is
  'Auth users allowed to read and write the kitchen. Portfolio logins on the shared project are not members unless listed here.';

comment on function public.is_kitchen_member() is
  'True when the current JWT subject is on the kitchen allowlist.';

notify pgrst, 'reload schema';
