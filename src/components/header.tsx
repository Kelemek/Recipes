import Link from "next/link";
import { signOut } from "@/server/actions";
import { MealPlanLink } from "@/components/meal-plan-link";
import { MobileNav } from "@/components/mobile-nav";

const linkClass =
  "rounded-md px-2 py-1 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

export function Header() {
  return (
    <>
      <header className="border-b border-ink/15">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-4">
          <Link href="/" className={`${linkClass} font-display text-2xl`}>
            Larson recipes
          </Link>
          <nav aria-label="Sections" className="hidden items-center gap-2 md:flex">
            <Link href="/" className={linkClass}>
              Recipes
            </Link>
            <MealPlanLink className={linkClass} />
            <Link href="/grocery" className={linkClass}>
              Grocery list
            </Link>
          </nav>
          <form action={signOut} className="ml-auto">
            <button
              type="submit"
              className="rounded-md border border-ink/20 px-3 py-1.5 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>
      <MobileNav />
    </>
  );
}
