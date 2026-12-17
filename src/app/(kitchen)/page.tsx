import { filtersFromSearchParams, planSearch } from "@/domain/search";
import type { RecipeCard } from "@/domain/recipes";
import { RecipeSummary } from "@/components/recipe-summary";
import { SearchForm } from "@/components/search-form";
import { searchRecipeCards } from "@/server/queries";

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = filtersFromSearchParams({ q: params.q, c: params.c, m: params.m });
  let cards: RecipeCard[] = [];
  let message: string | null = null;
  try {
    cards = await searchRecipeCards(filters);
  } catch (error) {
    message = error instanceof Error ? error.message : "Search failed.";
  }
  const plan = planSearch(filters);
  return (
    <div className="grid gap-6">
      <h1 className="text-4xl">Recipes</h1>
      <SearchForm filters={filters} action="/" idPrefix="recipes" />
      {message ? <p role="status">{message}</p> : null}
      {cards.length === 0 && message === null ? (
        <p>
          {plan.kind === "search"
            ? "No recipes matched. Change the word or turn off Hide mushrooms."
            : "Nothing is in this course."}
        </p>
      ) : (
        <>
          {cards.length === 48 ? <p>Showing the first 48.</p> : null}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => (
              <li key={card.id}>
                <RecipeSummary card={card} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
