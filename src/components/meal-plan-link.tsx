"use client";

import Link from "next/link";
import { mealPlanHref } from "@/domain/plan-url";
import { useLocalToday } from "@/components/use-local-today";

export function MealPlanLink({ className }: { className: string }) {
  const href = mealPlanHref(useLocalToday());
  return (
    <Link href={href} className={className}>
      Meal plan
    </Link>
  );
}
