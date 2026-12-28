import { createClient } from "@/server/supabase";
import { pageOffset, pageTierSpans, pageWindow, type PageSize, type PageWindow } from "@/domain/pagination";
import {
  SEARCH_LEG_LIMIT,
  SEARCH_PAGE_LIMIT,
  mergeSearchHits,
  parseRecipeFilterOptions,
  planSearch,
  type SearchFilterChoices,
  type SearchFilters,
  type SearchPlan,
} from "@/domain/search";
import { isUuid, parseRecipeCards, parseRecipeDetail, type RecipeCard, type RecipeDetail } from "@/domain/recipes";
import { parseWeekStartsOn, type WeekStartsOn } from "@/domain/calendar";
import { parseMealEntries, parseMealEntry, type MealEntry, type MealType } from "@/domain/meals";
import {
  groceryHistoryFromRows,
  grocerySuggestionsFromRows,
  parseGroceryItems,
  parseGroceryList,
  type GroceryItem,
  type GroceryList,
  type GrocerySuggestion,
} from "@/domain/grocery";
import { parseCuisineRows, parseRestaurant, parseRestaurants, type Restaurant } from "@/domain/restaurants";
import { kitchenReadFailure, KITCHEN_READ_ERROR, logKitchenError } from "@/server/kitchen-error";

const CARD_COLUMNS = "id, title, course, photo_path, total_time, has_mushrooms";
const DETAIL_COLUMNS =
  "id, title, course, photo_path, total_time, has_mushrooms, cuisine, main_ingredient, description, source, url, url_host, prep_time, cook_time, servings, yield, ingredients, directions, tags, rating, nutrition";
const MEAL_COLUMNS = "id, plan_date, meal_type, recipe_id, title, notes, sort_order";
const GROCERY_LIST_COLUMNS = "id, status";
const GROCERY_ITEM_COLUMNS = "id, list_id, name, held, requested_by, requested_label, upc";
const RESTAURANT_COLUMNS =
  "id, name, notes, cuisine, menu_url, times_ordered, restaurant_orders(id, member_name, order_text, sort_order)";

async function rows(result: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<RecipeCard[]> {
  const { data, error } = await result;
  if (error) kitchenReadFailure("recipes", error);
  const cards = parseRecipeCards(data);
  if (!cards) {
    logKitchenError("recipes", "unexpected recipe cards");
    throw new Error(KITCHEN_READ_ERROR);
  }
  return cards;
}

export type RecipePageResult = PageWindow & {
  cards: RecipeCard[];
};

type RecipeClient = Awaited<ReturnType<typeof createClient>>;
type SearchTier = "title" | "web" | "prefix";
type TextPlan = Extract<SearchPlan, { kind: "search" }>;

export async function searchRecipePage(
  filters: SearchFilters,
  list: { page: number; size: PageSize },
): Promise<RecipePageResult> {
  const plan = planSearch(filters);
  const supabase = await createClient();
  switch (plan.kind) {
    case "browse":
      return loadSimplePage(supabase, plan, "browse", list.page, list.size);
    case "search":
      return loadTextPage(supabase, plan, list.page, list.size);
    default: {
      const unreachable: never = plan;
      return unreachable;
    }
  }
}

export async function searchRecipeCards(filters: SearchFilters): Promise<RecipeCard[]> {
  const plan = planSearch(filters);
  const supabase = await createClient();
  const base = () => {
    let query = supabase.from("recipes").select(CARD_COLUMNS);
    query = scopeRecipes(query, plan);
    return query;
  };

  switch (plan.kind) {
    case "browse":
      return rows(base().order("title", { ascending: true }).limit(SEARCH_PAGE_LIMIT));
    case "search": {
      const prefix = plan.prefix;
      const [titleHits, webHits, prefixHits] = await Promise.all([
        rows(matchSearchText(base(), "title", plan).order("title", { ascending: true }).limit(SEARCH_LEG_LIMIT)),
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
        matchSearchText(base(), "ingredients", plan).order("title", { ascending: true }).limit(SEARCH_LEG_LIMIT),
      );
    }
    default: {
      const unreachable: never = plan;
      return unreachable;
    }
  }
}

async function loadSimplePage(
  supabase: RecipeClient,
  plan: SearchPlan,
  mode: "browse" | "ingredients",
  requestedPage: number,
  size: PageSize,
): Promise<RecipePageResult> {
  const first = await fetchSimple(supabase, plan, mode, requestedPage, size);
  const settled = pageWindow(requestedPage, size, first.total);
  if (settled.page === requestedPage) return { ...settled, cards: first.cards };
  const second = await fetchSimple(supabase, plan, mode, settled.page, size);
  return { ...pageWindow(settled.page, size, second.total), cards: second.cards };
}

async function fetchSimple(
  supabase: RecipeClient,
  plan: SearchPlan,
  mode: "browse" | "ingredients",
  page: number,
  size: PageSize,
): Promise<{ cards: RecipeCard[]; total: number }> {
  let query = supabase.from("recipes").select(CARD_COLUMNS, { count: "exact" });
  query = scopeRecipes(query, plan);
  if (mode === "ingredients") {
    if (plan.kind !== "search") throw new Error("Search did not return a total.");
    query = matchSearchText(query, "ingredients", plan);
  }
  const offset = pageOffset(page, size);
  const { data, error, count } = await query
    .order("title", { ascending: true })
    .order("id", { ascending: true })
    .range(offset, offset + size - 1);
  if (error) kitchenReadFailure("recipes", error);
  if (count === null) throw new Error(KITCHEN_READ_ERROR);
  const cards = parseRecipeCards(data);
  if (!cards) {
    logKitchenError("recipes", "unexpected recipe cards");
    throw new Error(KITCHEN_READ_ERROR);
  }
  return { cards, total: count };
}

async function loadTextPage(
  supabase: RecipeClient,
  plan: TextPlan,
  requestedPage: number,
  size: PageSize,
): Promise<RecipePageResult> {
  const tiers: SearchTier[] = plan.prefix === null ? ["title", "web"] : ["title", "web", "prefix"];
  const counts = await Promise.all(tiers.map((tier) => countTier(supabase, plan, tier)));
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) return loadSimplePage(supabase, plan, "ingredients", requestedPage, size);
  const settled = pageWindow(requestedPage, size, total);
  const spans = pageTierSpans(counts, pageOffset(settled.page, size), size);
  const groups = await Promise.all(
    spans.map((span) => {
      const tier = tiers[span.tier];
      if (tier === undefined) throw new Error(KITCHEN_READ_ERROR);
      return fetchTier(supabase, plan, tier, span.offset, span.limit);
    }),
  );
  return { ...settled, cards: uniqueCards(groups) };
}

async function countTier(supabase: RecipeClient, plan: TextPlan, tier: SearchTier): Promise<number> {
  let query = supabase.from("recipes").select("id", { count: "exact", head: true });
  query = scopeRecipes(query, plan);
  const { count, error } = await applyTier(query, plan, tier);
  if (error) kitchenReadFailure("recipes", error);
  if (count === null) throw new Error(KITCHEN_READ_ERROR);
  return count;
}

async function fetchTier(
  supabase: RecipeClient,
  plan: TextPlan,
  tier: SearchTier,
  offset: number,
  limit: number,
): Promise<RecipeCard[]> {
  let query = supabase.from("recipes").select(CARD_COLUMNS);
  query = scopeRecipes(query, plan);
  return rows(
    applyTier(query, plan, tier)
      .order("title", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + limit - 1),
  );
}

function scopeRecipes<Q extends { eq(column: string, value: string | boolean): Q }>(
  query: Q,
  plan: SearchPlan,
): Q {
  let next = query;
  if (plan.course !== null) next = next.eq("course", plan.course);
  if (plan.cuisine !== null) next = next.eq("cuisine", plan.cuisine);
  if (plan.mainIngredient !== null) next = next.eq("main_ingredient", plan.mainIngredient);
  if (plan.hideMushrooms) next = next.eq("has_mushrooms", false);
  return next;
}

type TextQuery<Q> = {
  ilike(column: string, pattern: string): Q;
  regexIMatch(column: string, pattern: string): Q;
  not(column: string, operator: string, value: string): Q;
  or(filters: string): Q;
  textSearch(
    column: string,
    query: string,
    options?: { config?: string; type?: "plain" | "phrase" | "websearch" },
  ): Q;
};

function matchSearchText<Q extends TextQuery<Q>>(query: Q, column: "title" | "ingredients", plan: TextPlan): Q {
  if (plan.titleRegexes.length === 0) return query.ilike(column, plan.titlePattern);
  let next = query;
  for (const pattern of plan.titleRegexes) {
    next = next.regexIMatch(column, pattern);
  }
  return next;
}

function excludeTitleMatch<Q extends TextQuery<Q>>(query: Q, plan: TextPlan): Q {
  if (plan.titleRegexes.length === 0) return query.not("title", "ilike", plan.titlePattern);
  const [first, ...rest] = plan.titleRegexes;
  if (first !== undefined && rest.length === 0) return query.not("title", "imatch", first);
  return query.or(plan.titleRegexes.map((pattern) => `title.not.imatch."${pattern}"`).join(","));
}

function applyTier<Q extends TextQuery<Q>>(query: Q, plan: TextPlan, tier: SearchTier): Q {
  switch (tier) {
    case "title":
      return matchSearchText(query, "title", plan);
    case "web":
      return excludeTitleMatch(query, plan).textSearch("search_tsv", plan.websearch, {
        type: "websearch",
        config: "english",
      });
    case "prefix":
      if (plan.prefix === null) return query;
      return excludeTitleMatch(query, plan)
        .not("search_tsv", "wfts(english)", plan.websearch)
        .textSearch("search_tsv", plan.prefix, { config: "english" });
    default: {
      const unreachable: never = tier;
      return unreachable;
    }
  }
}

export async function listRecipeFilterOptions(): Promise<SearchFilterChoices> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_recipe_filter_options");
  if (error) kitchenReadFailure("recipe filters", error);
  const parsed = parseRecipeFilterOptions(data);
  if (!parsed) {
    logKitchenError("recipe filters", "unexpected filter options");
    throw new Error(KITCHEN_READ_ERROR);
  }
  return parsed;
}

function uniqueCards(groups: readonly (readonly RecipeCard[])[]): RecipeCard[] {
  const seen = new Set<string>();
  const cards: RecipeCard[] = [];
  for (const group of groups) {
    for (const card of group) {
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      cards.push(card);
    }
  }
  return cards;
}

export async function getRecipe(id: string): Promise<RecipeDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("recipes").select(DETAIL_COLUMNS).eq("id", id).maybeSingle();
  if (error) kitchenReadFailure("recipe", error);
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
  if (error) kitchenReadFailure("meals", error);
  return mealRows(data);
}

export async function listSlot(planDate: string, mealType: MealType): Promise<MealEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meal_plan_entries")
    .select(MEAL_COLUMNS)
    .eq("plan_date", planDate)
    .eq("meal_type", mealType)
    .order("sort_order", { ascending: true });
  if (error) kitchenReadFailure("slot", error);
  return mealRows(data);
}

export async function getMeal(id: string): Promise<MealEntry | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("meal_plan_entries").select(MEAL_COLUMNS).eq("id", id).maybeSingle();
  if (error) kitchenReadFailure("meal", error);
  return parseMealEntry(data);
}

export async function getOpenGroceryList(): Promise<GroceryList | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_lists")
    .select(GROCERY_LIST_COLUMNS)
    .eq("status", "open")
    .maybeSingle();
  if (error) kitchenReadFailure("grocery list", error);
  if (data === null) return null;
  const list = parseGroceryList(data);
  if (!list) {
    logKitchenError("grocery list", "unexpected grocery list");
    throw new Error(KITCHEN_READ_ERROR);
  }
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
  if (error) kitchenReadFailure("grocery items", error);
  const items = parseGroceryItems(data);
  if (!items) {
    logKitchenError("grocery items", "unexpected grocery items");
    throw new Error(KITCHEN_READ_ERROR);
  }
  return items;
}

export async function listRestaurantCuisines(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("restaurants").select("cuisine");
  if (error) kitchenReadFailure("restaurant cuisines", error);
  return parseCuisineRows(data);
}

export async function listRestaurants(): Promise<Restaurant[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("restaurants").select(RESTAURANT_COLUMNS);
  if (error) kitchenReadFailure("restaurants", error);
  const restaurants = parseRestaurants(data);
  if (!restaurants) {
    logKitchenError("restaurants", "unexpected restaurants");
    throw new Error(KITCHEN_READ_ERROR);
  }
  return restaurants;
}

export async function getRestaurant(id: string): Promise<Restaurant | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("restaurants").select(RESTAURANT_COLUMNS).eq("id", id).maybeSingle();
  if (error) kitchenReadFailure("restaurant", error);
  if (data === null) return null;
  const restaurant = parseRestaurant(data);
  if (!restaurant) {
    logKitchenError("restaurant", "unexpected restaurant");
    throw new Error(KITCHEN_READ_ERROR);
  }
  return restaurant;
}

export async function listGrocerySuggestions(): Promise<GrocerySuggestion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_list_items")
    .select("name, upc")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(400);
  if (error) kitchenReadFailure("grocery history", error);
  return grocerySuggestionsFromRows(groceryHistoryFromRows(data));
}

export async function getWeekStartsOn(): Promise<WeekStartsOn> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("kitchen_preferences").select("week_starts_on").maybeSingle();
  if (error) kitchenReadFailure("week start", error);
  if (data === null) return "monday";
  if (typeof data !== "object" || Array.isArray(data) || !("week_starts_on" in data)) {
    logKitchenError("week start", "unexpected preference row");
    throw new Error(KITCHEN_READ_ERROR);
  }
  return parseWeekStartsOn(data.week_starts_on);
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
  if (error) kitchenReadFailure("upcoming meals", error);
  return mealRows(data);
}

function mealRows(data: unknown): MealEntry[] {
  const entries = parseMealEntries(data);
  if (!entries) {
    logKitchenError("meals", "unexpected meal rows");
    throw new Error(KITCHEN_READ_ERROR);
  }
  return entries;
}
