import Link from "next/link";
import { isIsoDate, monthGrid, planView, rangeLabel, shiftAnchor, weekDates } from "@/domain/calendar";
import { planHref } from "@/domain/plan-url";
import { filtersFromSearchParams, trayIsActive, type SearchFilterChoices, type SearchFilters } from "@/domain/search";
import type { RecipeCard } from "@/domain/recipes";
import { PlanBoard } from "@/components/plan-board";
import { PlanBootstrap } from "@/components/plan-nav";
import { SearchForm } from "@/components/search-form";
import { getWeekStartsOn, listMeals, listRecipeFilterOptions, searchRecipeCards } from "@/server/queries";
import { KITCHEN_READ_ERROR } from "@/server/kitchen-error";

const emptyChoices: SearchFilterChoices = { cuisines: [], mainIngredients: [] };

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
  const weekStartsOn = await getWeekStartsOn();
  const filters = filtersFromSearchParams({
    q: params.q,
    c: params.c,
    u: params.u,
    i: params.i,
    m: params.m,
  });
  const weeks = view === "week" ? [weekDates(anchor, weekStartsOn)] : monthGrid(anchor, weekStartsOn);
  const flat = weeks.flat();
  const start = flat[0];
  const end = flat[flat.length - 1];
  const mealsPromise = start && end ? listMeals(start, end) : Promise.resolve([]);
  const trayActive = trayIsActive(filters);
  const trayPromise = trayActive
    ? searchRecipeCards(filters).then(
        (cards) => ({ cards, message: null as string | null }),
        () => ({
          cards: [] as RecipeCard[],
          message: KITCHEN_READ_ERROR,
        }),
      )
    : Promise.resolve({ cards: [] as RecipeCard[], message: null as string | null });
  const choicesPromise = listRecipeFilterOptions().then(
    (value) => ({ value, failed: false }),
    () => ({ value: emptyChoices, failed: true }),
  );
  const [entries, trayResult, choiceResult] = await Promise.all([mealsPromise, trayPromise, choicesPromise]);
  const tray = trayResult.cards;
  const trayMessage = trayResult.message;
  const controlClass =
    "min-h-11 rounded-md border border-ink/20 px-3 py-1.5 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl">Meal plan</h1>
          <p>{rangeLabel(anchor, view, weekStartsOn)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={controlClass} href={planHref({ anchor: shiftAnchor(anchor, view, -1), view, filters })}>
            Previous
          </Link>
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
        choices={choiceResult.value}
        hidden={[
          { name: "anchor", value: anchor },
          { name: "view", value: view },
        ]}
      />
      {trayMessage ? <p role="status">{trayMessage}</p> : null}
      {choiceResult.failed ? <p role="status">Cuisine and ingredient choices could not be loaded.</p> : null}
      <PlanBoard
        anchor={anchor}
        view={view}
        weeks={weeks}
        entries={entries}
        tray={tray}
        searched={trayActive}
        filters={filters}
      />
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
