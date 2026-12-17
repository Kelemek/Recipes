import { createClient } from "@/server/supabase";
import { SEARCH_LEG_LIMIT, SEARCH_PAGE_LIMIT, mergeSearchHits, planSearch, type SearchFilters } from "@/domain/search";
import { isUuid, parseRecipeCards, parseRecipeDetail, type RecipeCard, type RecipeDetail } from "@/domain/recipes";
import { parseMealEntries, parseMealEntry, type MealEntry, type MealType } from "@/domain/meals";
import {
  groceryNamesFromRows,
  parseGroceryItems,
  parseGroceryList,
  suggestGroceryNames,
  type GroceryItem,
  type GroceryList,
} from "@/domain/grocery";

const CARD_COLUMNS = "id, title, course, photo_path, total_time, has_mushrooms";
const DETAIL_COLUMNS =
  "id, title, course, photo_path, total_time, has_mushrooms, cuisine, main_ingredient, description, source, url, url_host, prep_time, cook_time, servings, yield, ingredients, directions, tags, rating, nutrition";
const MEAL_COLUMNS = "id, plan_date, meal_type, recipe_id, title, notes, sort_order";
const GROCERY_LIST_COLUMNS = "id, status";
const GROCERY_ITEM_COLUMNS = "id, list_id, name, held, requested_by, requested_label";

async function rows(result: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<RecipeCard[]> {
  const { data, error } = await result;
  if (error) throw new Error(error.message);
  return parseRecipeCards(data);
}

export async function searchRecipeCards(filters: SearchFilters): Promise<RecipeCard[]> {
  const plan = planSearch(filters);
  const supabase = await createClient();
  const base = () => {
    let query = supabase.from("recipes").select(CARD_COLUMNS);
    if (plan.course !== null) query = query.eq("course", plan.course);
    if (plan.hideMushrooms) query = query.eq("has_mushrooms", false);
    return query;
  };

  switch (plan.kind) {
    case "browse":
      return rows(base().order("title", { ascending: true }).limit(SEARCH_PAGE_LIMIT));
    case "search": {
      const prefix = plan.prefix;
      const [titleHits, webHits, prefixHits] = await Promise.all([
        rows(base().ilike("title", plan.titlePattern).order("title", { ascending: true }).limit(SEARCH_LEG_LIMIT)),
        rows(
          base()
            .textSearch("search_tsv", plan.websearch, { type: "websearch", config: "english" })
            .order("title", { ascending: true })
            .limit(SEARCH_LEG_LIMIT),
        ),
        prefix === null
          ? Promise.resolve([])
          : rows(
              base()
                .textSearch("search_tsv", prefix, { config: "english" })
                .order("title", { ascending: true })
                .limit(SEARCH_LEG_LIMIT),
            ),
      ]);
      const merged = mergeSearchHits([titleHits, webHits, prefixHits]);
      if (merged.length > 0) return merged;
      return rows(
        base().ilike("ingredients", plan.titlePattern).order("title", { ascending: true }).limit(SEARCH_LEG_LIMIT),
      );
    }
    default: {
      const unreachable: never = plan;
      return unreachable;
    }
  }
}

export async function getRecipe(id: string): Promise<RecipeDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("recipes").select(DETAIL_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return parseRecipeDetail(data);
}

export async function listMeals(start: string, end: string): Promise<MealEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meal_plan_entries")
    .select(MEAL_COLUMNS)
    .gte("plan_date", start)
    .lte("plan_date", end)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  return parseMealEntries(data);
}

export async function listSlot(planDate: string, mealType: MealType): Promise<MealEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meal_plan_entries")
    .select(MEAL_COLUMNS)
    .eq("plan_date", planDate)
    .eq("meal_type", mealType)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  return parseMealEntries(data);
}

export async function getMeal(id: string): Promise<MealEntry | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("meal_plan_entries").select(MEAL_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return parseMealEntry(data);
}

export async function getOpenGroceryList(): Promise<GroceryList | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_lists")
    .select(GROCERY_LIST_COLUMNS)
    .eq("status", "open")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data === null) return null;
  const list = parseGroceryList(data);
  if (!list) throw new Error("Unexpected grocery list.");
  return list;
}

export async function listGroceryItems(listId: string): Promise<GroceryItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_list_items")
    .select(GROCERY_ITEM_COLUMNS)
    .eq("list_id", listId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(error.message);
  const items = parseGroceryItems(data);
  if (!items) throw new Error("Unexpected grocery items.");
  return items;
}

export async function listGrocerySuggestions(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_list_items")
    .select("name")
    .order("created_at", { ascending: false })
    .limit(400);
  if (error) throw new Error(error.message);
  return suggestGroceryNames(groceryNamesFromRows(data), "", 40);
}

export async function listUpcomingMeals(recipeId: string, fromDate: string): Promise<MealEntry[]> {
  if (!isUuid(recipeId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meal_plan_entries")
    .select(MEAL_COLUMNS)
    .eq("recipe_id", recipeId)
    .gte("plan_date", fromDate)
    .order("plan_date", { ascending: true })
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  return parseMealEntries(data);
}
