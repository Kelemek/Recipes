import type { PlanView } from "@/domain/calendar";
import { searchHref, type SearchFilters } from "@/domain/search";

export function planHref(input: { anchor: string; view: PlanView; filters: SearchFilters }): string {
  return searchHref("/plan", input.filters, [
    { name: "anchor", value: input.anchor },
    { name: "view", value: input.view },
  ]);
}

const blankFilters: SearchFilters = {
  query: "",
  course: null,
  cuisine: null,
  mainIngredient: null,
  hideMushrooms: true,
};

export function mealPlanHref(today: string | null): string {
  if (today === null || today === "") return "/plan";
  return planHref({ anchor: today, view: "week", filters: blankFilters });
}
