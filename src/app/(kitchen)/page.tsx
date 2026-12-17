import { recipeListQuery } from "@/domain/pagination";
import { filtersFromSearchParams, planSearch } from "@/domain/search";
import { RecipePagination } from "@/components/recipe-pagination";
import { RecipeSummary } from "@/components/recipe-summary";
import { SearchForm } from "@/components/search-form";
import { searchRecipePage, type RecipePageResult } from "@/server/queries";

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = filtersFromSearchParams({ q: params.q, c: params.c, m: params.m });
  const list = recipeListQuery({ page: params.page, size: params.size });
  let result: RecipePageResult | null = null;
  let message: string | null = null;
  try {
    result = await searchRecipePage(filters, list);
  } catch (error) {
    message = error instanceof Error ? error.message : "Search failed.";
  }
  const plan = planSearch(filters);
  return (
    <div className="grid gap-6">
      <h1 className="text-4xl">Recipes</h1>
      <SearchForm
        filters={filters}
        action="/"
        idPrefix="recipes"
        syncPageSize
        listPosition={result ? { page: result.page, size: result.size } : null}
      />
      {message ? <p role="status">{message}</p> : null}
      {result !== null && result.total === 0 ? (
        <p>{plan.kind === "search" ? "No recipes matched." : "Nothing is in this course."}</p>
      ) : null}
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
            {result.cards.map((card) => (
              <li key={card.id}>
                <RecipeSummary card={card} />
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
