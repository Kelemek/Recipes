import Link from "next/link";
import { isIsoDate, monthGrid, planView, rangeLabel, shiftAnchor, weekDates } from "@/domain/calendar";
import { planHref } from "@/domain/plan-url";
import { filtersFromSearchParams, type SearchFilters } from "@/domain/search";
import type { RecipeCard } from "@/domain/recipes";
import { PlanBoard } from "@/components/plan-board";
import { PlanBootstrap, TodayButton } from "@/components/plan-nav";
import { SearchForm } from "@/components/search-form";
import { listMeals, searchRecipeCards } from "@/server/queries";

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const anchorValue = first(params.anchor);
  const anchor = anchorValue && isIsoDate(anchorValue) ? anchorValue : null;
  if (!anchor) return <PlanBootstrap />;
  const view = planView(first(params.view));
  const filters = filtersFromSearchParams({ q: params.q, c: params.c, m: params.m });
  const weeks = view === "week" ? [weekDates(anchor)] : monthGrid(anchor);
  const flat = weeks.flat();
  const start = flat[0];
  const end = flat[flat.length - 1];
  const entries = start && end ? await listMeals(start, end) : [];
  let tray: RecipeCard[] = [];
  let trayMessage: string | null = null;
  if (filters.query !== "") {
    try {
      tray = await searchRecipeCards(filters);
    } catch (error) {
      trayMessage = error instanceof Error ? error.message : "Search failed.";
    }
  }
  const controlClass = "rounded-md border border-ink/20 px-3 py-1.5 hover:bg-ink/5";
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl">Meal plan</h1>
          <p>{rangeLabel(anchor, view)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={controlClass} href={planHref({ anchor: shiftAnchor(anchor, view, -1), view, filters })}>
            Previous
          </Link>
          <TodayButton view={view} filters={filters} />
          <Link className={controlClass} href={planHref({ anchor: shiftAnchor(anchor, view, 1), view, filters })}>
            Next
          </Link>
          <ViewLink view="week" current={view} anchor={anchor} filters={filters} className={controlClass} />
          <ViewLink view="month" current={view} anchor={anchor} filters={filters} className={controlClass} />
        </div>
      </div>
      <SearchForm
        filters={filters}
        action="/plan"
        idPrefix="plan"
        hidden={[
          { name: "anchor", value: anchor },
          { name: "view", value: view },
        ]}
      />
      {trayMessage ? <p role="status">{trayMessage}</p> : null}
      <PlanBoard anchor={anchor} view={view} weeks={weeks} entries={entries} tray={tray} searched={filters.query !== ""} />
    </div>
  );
}

function ViewLink({
  view,
  current,
  anchor,
  filters,
  className,
}: {
  view: "week" | "month";
  current: "week" | "month";
  anchor: string;
  filters: SearchFilters;
  className: string;
}) {
  const selected = view === current;
  return (
    <Link
      href={planHref({ anchor, view, filters })}
      aria-current={selected ? "page" : undefined}
      className={`${className} ${selected ? "bg-ink text-paper" : ""}`}
    >
      {view === "week" ? "Week" : "Month"}
    </Link>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}
