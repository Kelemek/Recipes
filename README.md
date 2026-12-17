# Larson Family Recipes

Family recipe search and drag-and-drop meal planner at `https://recipes.romans8.net`.

- **Stack:** Next.js (App Router, TypeScript, Tailwind CSS) + Supabase (`Recipe/Resume/Portfolio`, ref `jlfafedgfvkkbwcxfkdh`) + Vercel (`recipes.romans8.net`).
- **Auth:** Invite-only Supabase Auth. Sign in with the 6-digit email code. The browser keeps that sign-in for 400 days, and each visit renews it. There is no password, password reset, or signup screen.
- **Data:** `public.recipes` (3,272 recipes), `public.meal_plan_entries` (Lunch & Dinner meal planner), and `public.grocery_lists` / `public.grocery_list_items` (one shared grocery list), plus 3,112 recipe photos in public Supabase Storage bucket `recipe-photos` proxied at `/photos/:path*`.

Recipe photos are served from this app at `/photos/...`. Next.js rewrites that path to the public `recipe-photos` bucket, so a page can use the stored photo path as an image address.

## Grocery list

Signed-in people on the invite list share one open list at `/grocery`. The tab label is **Grocery list**. An item is a name. **Hold** grays that row and leaves it on the open list. **Unhold** makes it active again. **Ordered** closes the list: items that were not held stay on the closed list as what was purchased, and held items move onto a new open list as active (`held = false`). If nothing was held, no new list is opened until the next item is added.

Apply `supabase/migrations/20261217200000_grocery_list.sql` on Supabase project `jlfafedgfvkkbwcxfkdh` before the page can read or write those tables. The app does not publish a grocery HTTP API.

Grokbot reads the open list with the Supabase MCP `execute_sql` tool on that project:

```sql
select i.name,
       i.held,
       i.requested_label,
       i.created_at
from public.grocery_list_items as i
join public.grocery_lists as l on l.id = i.list_id
where l.status = 'open'
order by i.created_at, i.id;
```

Changes go through `public.add_grocery_item(name, requested_label)`, `public.set_grocery_item_held(id, held)`, `public.rename_grocery_item(id, name)`, `public.delete_grocery_item(id)`, and `public.order_grocery_list()`. Those functions keep a single open list and make Ordered one transaction. Do not insert a second open `grocery_lists` row by hand.

## Run the app

Install dependencies:

```bash
npm install
```

Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` plus `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. If the publishable key is unset, the app reads `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

Start the dev server:

```bash
npm run dev
```

Check the app:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
