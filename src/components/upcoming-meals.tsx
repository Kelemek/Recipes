"use client";

import { longDate } from "@/domain/calendar";
import type { MealEntry } from "@/domain/meals";
import { RemoveMealButton } from "@/components/remove-meal-button";
import { useLocalToday } from "@/components/use-local-today";

export function UpcomingMeals({ entries }: { entries: MealEntry[] }) {
  const today = useLocalToday();
  const upcoming = today === null ? [] : entries.filter((entry) => entry.planDate >= today);
  if (today === null) return <p>Loading the plan.</p>;
  return (
    <>
      {upcoming.length === 0 ? <p>Nothing planned yet.</p> : null}
      <ul className="grid gap-2">
        {upcoming.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {longDate(entry.planDate)}, {entry.mealType === "lunch" ? "Lunch" : "Dinner"}
              {entry.notes !== "" ? ` (${entry.notes})` : ""}
            </span>
            <RemoveMealButton id={entry.id} title={entry.title} />
          </li>
        ))}
      </ul>
    </>
  );
}
