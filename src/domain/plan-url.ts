import type { PlanView } from "@/domain/calendar";
import type { SearchFilters } from "@/domain/search";

export function planHref(input: { anchor: string; view: PlanView; filters: SearchFilters }): string {
  const params = new URLSearchParams();
  params.set("anchor", input.anchor);
  params.set("view", input.view);
  if (input.filters.query !== "") params.set("q", input.filters.query);
  if (input.filters.course !== null) params.set("c", input.filters.course);
  if (!input.filters.hideMushrooms) params.set("m", "show");
  return `/plan?${params.toString()}`;
}
