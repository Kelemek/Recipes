-- Baseline for live public.recipes and public.meal_plan_entries.
-- Safe to re-run. Does not drop rows. Later migrations tighten grants and RLS.

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  row_index integer,
  title text not null,
  course text,
  cuisine text,
  main_ingredient text,
  description text,
  source text,
  url text,
  url_host text,
  prep_time integer,
  cook_time integer,
  total_time integer,
  servings integer,
  yield text,
  ingredients text,
  directions text,
  tags text[] not null default '{}'::text[],
  rating numeric,
  photo_path text,
  has_mushrooms boolean not null default false,
  nutrition jsonb,
  notion_page_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_tsv tsvector generated always as (
    (
      setweight(to_tsvector('english'::regconfig, coalesce(title, ''::text)), 'A'::"char")
      || setweight(
        to_tsvector(
          'english'::regconfig,
          ((coalesce(course, ''::text) || ' '::text) || coalesce(description, ''::text))
        ),
        'B'::"char"
      )
    ) || setweight(to_tsvector('english'::regconfig, coalesce(ingredients, ''::text)), 'C'::"char")
  ) stored
);

create unique index if not exists recipes_row_index_key on public.recipes (row_index);
create index if not exists recipes_course_idx on public.recipes (course);
create index if not exists recipes_has_mushrooms_idx on public.recipes (has_mushrooms);
create index if not exists recipes_title_idx on public.recipes (title);
create index if not exists recipes_search_tsv_idx on public.recipes using gin (search_tsv);

create table if not exists public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  plan_date date not null,
  meal_type text not null,
  recipe_id uuid references public.recipes (id) on delete set null,
  title text not null,
  notes text,
  sort_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meal_plan_entries_meal_type_check check (meal_type in ('lunch', 'dinner'))
);

create index if not exists meal_plan_entries_date_meal_sort_idx
  on public.meal_plan_entries (plan_date, meal_type, sort_order);
create index if not exists meal_plan_entries_recipe_id_idx
  on public.meal_plan_entries (recipe_id);

alter table public.recipes enable row level security;
alter table public.meal_plan_entries enable row level security;

notify pgrst, 'reload schema';
