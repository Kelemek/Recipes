import { recipeListQuery } from "@/domain/pagination";
import { filtersFromSearchParams, planSearch, type SearchFilterChoices, type SearchPlan } from "@/domain/search";
import { RecipePagination } from "@/components/recipe-pagination";
import { RecipeSummary } from "@/components/recipe-summary";
import { SearchForm } from "@/components/search-form";
import { listRecipeFilterOptions, searchRecipePage, type RecipePageResult } from "@/server/queries";
import { KITCHEN_READ_ERROR } from "@/server/kitchen-error";

const emptyChoices: SearchFilterChoices = { cuisines: [], mainIngredients: [] };

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = filtersFromSearchParams({
    q: params.q,
    c: params.c,
    u: params.u,
    i: params.i,
    m: params.m,
  });
  const list = recipeListQuery({ page: params.page, size: params.size });
  const [pageSettled, choicesSettled] = await Promise.allSettled([
    searchRecipePage(filters, list),
    listRecipeFilterOptions(),
  ]);
  let result: RecipePageResult | null = null;
  let message: string | null = null;
  if (pageSettled.status === "fulfilled") {
    result = pageSettled.value;
  } else {
    message = KITCHEN_READ_ERROR;
  }
  let choices = emptyChoices;
  let choicesMessage: string | null = null;
  if (choicesSettled.status === "fulfilled") {
    choices = choicesSettled.value;
  } else {
    choicesMessage = "Cuisine and ingredient choices could not be loaded.";
  }
  const plan = planSearch(filters);
  return (
    <div className="grid gap-6">
      <h1 className="text-4xl">Recipes</h1>
      <SearchForm
        filters={filters}
        action="/"
        idPrefix="recipes"
        choices={choices}
        syncPageSize
        listPosition={result ? { page: result.page, size: result.size } : null}
      />
      {message ? <p role="status">{message}</p> : null}
      {choicesMessage ? <p role="status">{choicesMessage}</p> : null}
      {result !== null && result.total === 0 ? <p>{emptyLabel(plan, filters.hideMushrooms)}</p> : null}
      {result !== null && result.total > 0 ? (
        <>
          <RecipePagination
            id="recipes-page-size-top"
            label="Recipe pages"
            filters={filters}
            list={result}
            sizeInUrl={list.sizeInUrl}
          />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {result.cards.map((card, index) => (
              <li key={card.id}>
                <RecipeSummary card={card} priority={index < 3} />
              </li>
            ))}
          </ul>
          <RecipePagination
            id="recipes-page-size-bottom"
            label="Recipe pages, bottom"
            filters={filters}
            list={result}
            sizeInUrl={list.sizeInUrl}
          />
        </>
      ) : null}
    </div>
  );
}

function emptyLabel(plan: SearchPlan, hideMushrooms: boolean): string {
  if (plan.kind === "search" || plan.cuisine !== null || plan.mainIngredient !== null || !plan.hideMushrooms) {
    return hideMushrooms ? "No recipes matched. Mushrooms are hidden. Open Filters to include them." : "No recipes matched.";
  }
  return hideMushrooms
    ? "Nothing is in this course. Mushrooms are hidden. Open Filters to include them."
    : "Nothing is in this course.";
}
