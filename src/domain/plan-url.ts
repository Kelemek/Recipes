import type { PlanView } from "@/domain/calendar";
import { searchHref, type SearchFilters } from "@/domain/search";

export function planHref(input: { anchor: string; view: PlanView; filters: SearchFilters }): string {
  return searchHref("/plan", input.filters, [
    { name: "anchor", value: input.anchor },
    { name: "view", value: input.view },
  ]);
}
