"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { mealPlanHref } from "@/domain/plan-url";
import { kitchenSection } from "@/domain/sections";
import { useLocalToday } from "@/components/use-local-today";

export function MobileNav() {
  const pathname = usePathname();
  const section = kitchenSection(pathname);
  const planHref = mealPlanHref(useLocalToday());

  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/15 bg-paper md:hidden"
    >
      <div className="mx-auto grid w-full max-w-5xl grid-cols-5 pb-[env(safe-area-inset-bottom)]">
        <Tab href="/" label="Recipes" current={section === "recipes"}>
          <RecipesIcon />
        </Tab>
        <Tab href={planHref} label="Meal plan" current={section === "plan"}>
          <PlanIcon />
        </Tab>
        <Tab href="/grocery" label="Grocery list" current={section === "grocery"}>
          <GroceryIcon />
        </Tab>
        <Tab href="/restaurants" label="Restaurants" current={section === "restaurants"}>
          <RestaurantsIcon />
        </Tab>
        <Tab href="/settings" label="Settings" current={section === "settings"}>
          <SettingsIcon />
        </Tab>
      </div>
    </nav>
  );
}

function Tab({
  href,
  label,
  current,
  children,
}: {
  href: string;
  label: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`flex min-h-14 flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tomato ${
        current ? "text-tomato" : "text-ink/70"
      }`}
    >
      {children}
      <span className="max-w-full text-center leading-tight">{label}</span>
    </Link>
  );
}

function RecipesIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6">
      <path
        d="M5 4.5h9.5A2.5 2.5 0 0 1 17 7v13.5H7.5A2.5 2.5 0 0 1 5 18V4.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M8 8.5h6M8 12h6M8 15.5h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function GroceryIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6">
      <path
        d="M6.5 8.5h11l-.9 11H7.4l-.9-11Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M9 8.5V7a3 3 0 0 1 6 0v1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RestaurantsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6">
      <path
        d="M4.5 10.5 12 4.75l7.5 5.75V19a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4.5 19v-8.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M9.5 20.5v-6h5v6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6">
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M12 3.25v2.1M12 18.65v2.1M3.25 12h2.1M18.65 12h2.1M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PlanIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6">
      <rect
        x="3.5"
        y="5"
        width="17"
        height="15.5"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M3.5 9.5h17M8 3.25v3.5M16 3.25v3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
