# Larson Family Recipes

Family recipe search and drag-and-drop meal planner at `https://recipes.romans8.net`.

- **Stack:** Next.js (App Router, TypeScript, Tailwind CSS) + Supabase (`Recipe/Resume/Portfolio`, ref `jlfafedgfvkkbwcxfkdh`) + Vercel (`recipes.romans8.net`). Node 26 or newer.
- **Auth:** Invite-only Supabase Auth. Sign in with the 6-digit email code. The server writes the session cookie as httpOnly for 400 days, and each visit renews it. There is no password, password reset, or signup screen. Kitchen access also requires a row in `public.kitchen_members`. **Settings** holds the theme, the week start, and sign out. Desktop shows it in the top nav. The phone has no top header; Settings is the last bottom tab. Theme is System, Paper, or Night. System follows the device. Paper and Night stay in this browser. Week starts on Monday or Sunday and is saved per signed-in cook. A cook with no saved choice gets Monday.
- **Data:** `public.recipes` (read-only in the app), `public.meal_plan_entries` (Lunch and Dinner), `public.grocery_lists` / `public.grocery_list_items` (one shared grocery list), `public.restaurants` / `public.restaurant_orders` (shared usual orders), `public.kitchen_members` (who may use this kitchen on the shared Auth project), and `public.kitchen_preferences` (per-user week start), plus recipe photos in public Supabase Storage bucket `recipe-photos` proxied at `/photos/:path*`.

Recipe photos are served from this app at `/photos/...`. The photo route fetches the public `recipe-photos` object and caches it for a year, so a page can use the stored photo path as an image address.

## Recipes

`/` searches titles, ingredients, course, cuisine, and main ingredient. Pagination keeps the page size in this browser. Filters hide mushroom recipes unless you choose Include mushrooms. A microphone button records a short clip in the browser and fills the search box after Grok speech-to-text. The same button sits on plan search, restaurant search, the slot sheet, and the grocery item field. Grocery dictation fills the name and does not add the item. **Scan** stops a grocery recording. The meal plan tray uses the same filters, including a filter with an empty search box, and stops at 48 cards.

## Meal plan

`/plan` shows the week or the month. The week and the month grid start on the cook's saved week start, Monday unless Settings says Sunday. On a phone the month stacks each day. Drag a recipe or a meal from its Drag handle. Open a slot to add a recipe, write a note, or move a meal to another date. **On the plan** on a recipe page uses the local calendar date.

## Grocery list

Signed-in kitchen members share one open list at `/grocery`. The tab label is **Grocery list**. An item is a name. The microphone fills the item name. **Scan**, beside the item field, opens the camera and reads a UPC or EAN barcode. Scan stops a recording in progress. The name is filled from Open Food Facts as the brand and product, with the package quantity in parentheses when that size is not already in the name. You can edit the name before **Add**. The barcode is saved with the item and is not shown on the list. History suggestions stay on the item field. Choosing a past name keeps the newest barcode stored for that name. **Hold** grays that row and leaves it on the open list. **Unhold** makes it active again. **Ordered** asks before it closes the list: items that were not held stay on the closed list as what was purchased, and held items move onto a new open list as active (`held = false`), including their barcode. If nothing was held, no new list is opened until the next item is added. **Delete** also asks first.

Apply the grocery migrations on Supabase project `jlfafedgfvkkbwcxfkdh` before the page can read or write `upc`. Saving an item still goes through the grocery database functions. **Scan** looks up a barcode with `GET /api/open-food-facts`, which calls Open Food Facts and does not need an API key.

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

Changes go through `public.add_grocery_item(name, requested_label, upc)`, `public.set_grocery_item_held(id, held)`, `public.rename_grocery_item(id, name)`, `public.delete_grocery_item(id)`, and `public.order_grocery_list()`. `upc` may be omitted. The add function stores the signed-in email from the JWT and rejects a barcode that is not a UPC or EAN. Those functions keep a single open list and make Ordered one transaction. Do not insert a second open `grocery_lists` row by hand.

## Restaurant orders

Signed-in kitchen members share one list of places at `/restaurants`. Desktop nav label is **Restaurant orders**. The phone tab label is **Restaurants**. Search matches the place name, the note, the cuisine, a person's name, and the order text. Search and filters stay in the URL. **Filters**, on the same line as search, narrows the list by cuisine and by how many times the place has been ordered. Open a place to read orders in large type. The detail page shows **Menu** when a menu URL is saved. **Ordered**, at the bottom right, asks before it adds one to that count. The count is listed on each card under the people's names. **Edit** changes the name, the note, the cuisine, and anyone's order. **Add place** starts with Dad, Mom, Corey, and Taylor. Saving and deleting go through `public.save_restaurant` and `public.delete_restaurant`. Marking a visit goes through `public.mark_restaurant_ordered`. Names are unique without regard to case. Name, note, cuisine, menu URL, person, and order text have length limits.

## Schema on the shared Supabase project

Apply these files, in this order, on `jlfafedgfvkkbwcxfkdh` after merge. They touch kitchen tables only.

1. `supabase/migrations/20261217200000_grocery_list.sql`
2. `supabase/migrations/20261218030000_restaurants.sql`
3. `supabase/migrations/20261218040000_restaurant_cuisine_counts.sql`
4. `supabase/migrations/20261218050000_grocery_item_upc.sql`
5. `supabase/migrations/20261218060000_restaurant_menu_url.sql`
6. `supabase/migrations/20261219010000_recipes_meal_plan_baseline.sql`
7. `supabase/migrations/20261219020000_kitchen_members.sql`
8. `supabase/migrations/20261219030000_kitchen_grants_rls.sql`
9. `supabase/migrations/20261219040000_meal_plan_writes.sql`
10. `supabase/migrations/20261219050000_grocery_restaurant_rpc_hardening.sql`
11. `supabase/migrations/20261219060000_recipe_filter_options.sql`
12. `supabase/migrations/20261219070000_rls_initplan_kitchen_member.sql`
13. `supabase/migrations/20261228010000_kitchen_preferences.sql`

`kitchen_members` is seeded from current Auth users. A later Auth user on the shared project cannot read or write the kitchen until someone inserts that `user_id`. Do not put emails in that table.

## Run the app

Install dependencies:

```bash
npm install
```

Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` plus `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. If the publishable key is unset, the app reads `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Set `XAI_API_KEY` on the server for voice input. The browser never sees that key.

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

GitHub Actions runs `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build` on pull requests and on pushes to `main`. The build uses placeholder Supabase environment values. Vercel runs the production build.
