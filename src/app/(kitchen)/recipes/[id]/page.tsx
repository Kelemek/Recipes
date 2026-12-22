import { notFound } from "next/navigation";
import { utcIsoDateMinusOne } from "@/domain/calendar";
import { isUuid, type Nutrition, type RecipeDetail } from "@/domain/recipes";
import { recipeSearchFromParams } from "@/domain/recipe-scale";
import { AddToPlanForm } from "@/components/add-to-plan-form";
import { RecipeIngredients } from "@/components/recipe-ingredients";
import { RecipePhoto } from "@/components/recipe-photo";
import { UpcomingMeals } from "@/components/upcoming-meals";
import { getRecipe, listUpcomingMeals } from "@/server/queries";

const NUTRITION_LABELS: Record<keyof Nutrition, string> = {
  calories: "Calories",
  fat: "Fat",
  protein: "Protein",
  carbohydrate: "Carbohydrate",
  fiber: "Fiber",
  sugar: "Sugar",
  sodium: "Sodium",
  cholesterol: "Cholesterol",
};

export default async function RecipePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const fromDate = utcIsoDateMinusOne(new Date());
  const [recipe, upcoming, query] = await Promise.all([
    getRecipe(id),
    listUpcomingMeals(id, fromDate),
    searchParams ?? Promise.resolve({}),
  ]);
  if (!recipe) notFound();
  return (
    <article className="grid min-w-0 gap-6">
      <RecipePhoto title={recipe.title} photoPath={recipe.photoPath} zoomable />
      <header className="grid gap-2">
        <h1 className="text-4xl">{recipe.title}</h1>
        <p>{metaLine(recipe)}</p>
        {recipe.description ? <p>{recipe.description}</p> : null}
        {recipe.hasMushrooms ? <p>Contains mushrooms.</p> : null}
        <SourceLine recipe={recipe} />
      </header>
      {recipe.ingredients.length > 0 ? (
        <RecipeIngredients
          ingredients={recipe.ingredients}
          servings={recipe.servings}
          initialSearch={recipeSearchFromParams(query)}
        />
      ) : null}
      {recipe.directions.length > 0 ? (
        <section>
          <h2 className="text-2xl">Directions</h2>
          <ol className="mt-2 list-decimal pl-5">
            {recipe.directions.map((line, index) => (
              <li key={`${index}-${line}`}>{line}</li>
            ))}
          </ol>
        </section>
      ) : null}
      {recipe.tags.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {recipe.tags.map((tag) => (
            <li key={tag} className="rounded-full bg-green/15 px-3 py-1 text-sm">
              {tag}
            </li>
          ))}
        </ul>
      ) : null}
      <NutritionList nutrition={recipe.nutrition} />
      <section className="grid min-w-0 gap-3">
        <h2 className="text-2xl">On the plan</h2>
        <UpcomingMeals entries={upcoming} />
        <AddToPlanForm recipeId={recipe.id} />
      </section>
    </article>
  );
}

function metaLine(recipe: RecipeDetail): string {
  const bits: string[] = [];
  if (recipe.course) bits.push(recipe.course);
  if (recipe.cuisine) bits.push(recipe.cuisine);
  if (recipe.mainIngredient) bits.push(recipe.mainIngredient);
  if (recipe.prepMinutes !== null) bits.push(`Prep ${recipe.prepMinutes} min`);
  if (recipe.cookMinutes !== null) bits.push(`Cook ${recipe.cookMinutes} min`);
  if (recipe.totalMinutes !== null) bits.push(`Total ${recipe.totalMinutes} min`);
  if (recipe.servings !== null) bits.push(`Serves ${recipe.servings}`);
  if (recipe.yieldText) bits.push(recipe.yieldText);
  if (recipe.rating !== null) bits.push(`Rating ${recipe.rating}`);
  return bits.join(", ");
}

function SourceLine({ recipe }: { recipe: RecipeDetail }) {
  const sourceUrl = httpUrl(recipe.sourceUrl);
  if (!recipe.source && !sourceUrl) return null;
  return (
    <p className="flex flex-wrap gap-3">
      {recipe.source ? <span>{recipe.source}</span> : null}
      {sourceUrl ? (
        <a href={sourceUrl} className="text-tomato underline" target="_blank" rel="noreferrer">
          {recipe.urlHost ?? "Source"}
        </a>
      ) : null}
    </p>
  );
}

function NutritionList({ nutrition }: { nutrition: Nutrition | null }) {
  if (!nutrition) return null;
  const rows = nutritionRows(nutrition);
  if (rows.length === 0) return null;
  return (
    <section>
      <h2 className="text-2xl">Nutrition</h2>
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-sm text-muted">{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function nutritionRows(nutrition: Nutrition): { label: string; value: string }[] {
  const keys: (keyof Nutrition)[] = [
    "calories",
    "fat",
    "protein",
    "carbohydrate",
    "fiber",
    "sugar",
    "sodium",
    "cholesterol",
  ];
  const rows: { label: string; value: string }[] = [];
  for (const key of keys) {
    const value = nutrition[key];
    if (value === null) continue;
    rows.push({ label: NUTRITION_LABELS[key], value });
  }
  return rows;
}

function httpUrl(value: string | null): string | null {
  if (!value) return null;
  if (value.startsWith("https://") || value.startsWith("http://")) return value;
  return null;
}
