"use client";

import Link from "next/link";
import { mealPlanHref } from "@/domain/plan-url";
import { useLocalToday } from "@/components/use-local-today";

export function MealPlanLink({ className, current = false }: { className: string; current?: boolean }) {
  const href = mealPlanHref(useLocalToday());
  return (
    <Link href={href} className={className} aria-current={current ? "page" : undefined}>
      Meal plan
    </Link>
  );
}
