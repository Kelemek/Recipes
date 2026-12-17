# Larson Family Recipes

Family recipe search and drag-and-drop meal planner at `https://recipes.romans8.net`.

- **Stack:** Next.js (App Router, TypeScript, Tailwind CSS) + Supabase (`Recipe/Resume/Portfolio`, ref `jlfafedgfvkkbwcxfkdh`) + Vercel (`recipes.romans8.net`).
- **Auth:** Invite-only Supabase Auth. Sign in with the 6-digit email code. The browser keeps that sign-in for 400 days, and each visit renews it. There is no password, password reset, or signup screen.
- **Data:** `public.recipes` (3,272 recipes) and `public.meal_plan_entries` (Lunch & Dinner meal planner), plus 3,112 recipe photos in public Supabase Storage bucket `recipe-photos` proxied at `/photos/:path*`.

Recipe photos are served from this app at `/photos/...`. Next.js rewrites that path to the public `recipe-photos` bucket, so a page can use the stored photo path as an image address.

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
