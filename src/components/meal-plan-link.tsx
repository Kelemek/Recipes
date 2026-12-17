"use client";

import Link from "next/link";
import { useLocalToday } from "@/components/use-local-today";

export function MealPlanLink({ className }: { className: string }) {
  const today = useLocalToday();
  const href = today ? `/plan?anchor=${today}&view=week` : "/plan";
  return (
    <Link href={href} className={className}>
      Meal plan
    </Link>
  );
}
