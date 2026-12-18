# Larson Family Recipes

Family recipe search and drag-and-drop meal planner at `https://recipes.romans8.net`.

- **Stack:** Next.js (App Router, TypeScript, Tailwind CSS) + Supabase (`Recipe/Resume/Portfolio`, ref `jlfafedgfvkkbwcxfkdh`) + Vercel (`recipes.romans8.net`).
- **Auth:** Invite-only Supabase Auth. Sign in with the 6-digit email code. The browser keeps that sign-in for 400 days, and each visit renews it. There is no password, password reset, or signup screen. **Settings** holds the theme and sign out. Desktop shows it in the top nav. The phone has no top header; Settings is the last bottom tab. Theme is System, Paper, or Night. System follows the device. Paper and Night stay in this browser.
- **Data:** `public.recipes` (3,272 recipes), `public.meal_plan_entries` (Lunch & Dinner meal planner), `public.grocery_lists` / `public.grocery_list_items` (one shared grocery list), and `public.restaurants` / `public.restaurant_orders` (shared usual orders), plus 3,112 recipe photos in public Supabase Storage bucket `recipe-photos` proxied at `/photos/:path*`.

Recipe photos are served from this app at `/photos/...`. Next.js rewrites that path to the public `recipe-photos` bucket, so a page can use the stored photo path as an image address.

## Grocery list

Signed-in people on the invite list share one open list at `/grocery`. The tab label is **Grocery list**. An item is a name. **Scan**, beside the item field, opens the camera and reads a UPC or EAN barcode. The name is filled from Open Food Facts as the brand and product, with the package quantity in parentheses when that size is not already in the name. You can edit the name before **Add**. The barcode is saved with the item and is not shown on the list. History suggestions stay on the item field. Choosing a past name keeps the newest barcode stored for that name. **Hold** grays that row and leaves it on the open list. **Unhold** makes it active again. **Ordered** closes the list: items that were not held stay on the closed list as what was purchased, and held items move onto a new open list as active (`held = false`), including their barcode. If nothing was held, no new list is opened until the next item is added.

Apply `supabase/migrations/20261217200000_grocery_list.sql` and `supabase/migrations/20261218050000_grocery_item_upc.sql` on Supabase project `jlfafedgfvkkbwcxfkdh` before the page can read or write `upc`. Saving an item still goes through the grocery database functions. **Scan** looks up a barcode with `GET /api/open-food-facts`, which calls Open Food Facts and does not need an API key.

Grokbot reads the open list with the Supabase MCP `execute_sql` tool on that project:

```sql
select i.name,
       i.upc,
       i.held,
       i.requested_label,
       i.created_at
from public.grocery_list_items as i
join public.grocery_lists as l on l.id = i.list_id
where l.status = 'open'
order by i.created_at, i.id;
```

Changes go through `public.add_grocery_item(name, requested_label, upc)`, `public.set_grocery_item_held(id, held)`, `public.rename_grocery_item(id, name)`, `public.delete_grocery_item(id)`, and `public.order_grocery_list()`. `upc` may be omitted. Those functions keep a single open list and make Ordered one transaction. Do not insert a second open `grocery_lists` row by hand.

## Restaurant orders

Signed-in people share one list of places at `/restaurants`. Desktop nav label is **Restaurant orders**. The phone tab label is **Restaurants**. Search matches the place name, the note, the cuisine, a person's name, and the order text. **Filters**, on the same line as search, narrows the list by cuisine and by how many times the place has been ordered. Open a place to read orders in large type. **Ordered**, at the bottom right, asks before it adds one to that count. The count is listed on each card under the people's names. **Edit** changes the name, the note, the cuisine, and anyone's order. **Add place** starts with Dad, Mom, Corey, and Taylor. Saving and deleting go through `public.save_restaurant` and `public.delete_restaurant`. Marking a visit goes through `public.mark_restaurant_ordered`.

Apply `supabase/migrations/20261218030000_restaurants.sql`, `supabase/migrations/20261218040000_restaurant_cuisine_counts.sql`, and `supabase/migrations/20261218060000_restaurant_menu_url.sql` on Supabase project `jlfafedgfvkkbwcxfkdh`. The first creates the tables only when they are missing. The second adds cuisine and the order count, and fills cuisine only where it is still empty. The third adds an optional `menu_url` for a link to each place's online menu. None of them reload the orders already stored there.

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

## CI

GitHub Actions runs `npm test`, `npm run lint`, and `npm run typecheck` on pull requests and on pushes to `main`. Vercel runs the production build.
