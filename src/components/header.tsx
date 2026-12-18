"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/server/actions";
import { MealPlanLink } from "@/components/meal-plan-link";
import { MobileNav } from "@/components/mobile-nav";
import { kitchenSection } from "@/domain/sections";

const linkClass =
  "rounded-md px-2 py-1 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

function navClass(current: boolean): string {
  return current ? `${linkClass} font-semibold text-tomato` : linkClass;
}

export function Header() {
  const section = kitchenSection(usePathname());
  return (
    <>
      <header className="border-b border-ink/15">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-4">
          <Link href="/" className={`${linkClass} font-display text-2xl`}>
            Larson recipes
          </Link>
          <nav aria-label="Sections" className="hidden items-center gap-2 md:flex">
            <Link href="/" className={navClass(section === "recipes")} aria-current={section === "recipes" ? "page" : undefined}>
              Recipes
            </Link>
            <MealPlanLink className={navClass(section === "plan")} current={section === "plan"} />
            <Link
              href="/grocery"
              className={navClass(section === "grocery")}
              aria-current={section === "grocery" ? "page" : undefined}
            >
              Grocery list
            </Link>
            <Link
              href="/restaurants"
              className={navClass(section === "restaurants")}
              aria-current={section === "restaurants" ? "page" : undefined}
            >
              Restaurant orders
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
