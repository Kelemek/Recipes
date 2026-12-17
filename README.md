# Larson Family Recipes

Family recipe search and drag-and-drop meal planner at `https://recipes.romans8.net`.

- **Stack:** Next.js (App Router, TypeScript, Tailwind CSS) + Supabase (`Recipe/Resume/Portfolio`, ref `jlfafedgfvkkbwcxfkdh`) + Vercel (`recipes.romans8.net`).
- **Auth:** Invite-only Supabase Auth.
- **Data:** `public.recipes` (3,272 recipes) and `public.meal_plan_entries` (Lunch & Dinner meal planner), plus 3,112 recipe photos in public Supabase Storage bucket `recipe-photos` proxied at `/photos/:path*`.
