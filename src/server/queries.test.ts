import { beforeEach, describe, expect, test, vi } from "vitest";
import { KITCHEN_READ_ERROR } from "@/server/kitchen-error";
import {
  getMeal,
  getOpenGroceryList,
  getRecipe,
  getRestaurant,
  getWeekStartsOn,
  listGroceryItems,
  listGrocerySuggestions,
  listMeals,
  listRecipeFilterOptions,
  listRestaurantCuisines,
  listRestaurants,
  listSlot,
  listUpcomingMeals,
  searchRecipeCards,
  searchRecipePage,
} from "@/server/queries";

const RECIPE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11";
const MEAL_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d12";
const LIST_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d13";
const PLACE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d14";

type QueryResult = {
  data?: unknown;
  error?: { message: string } | null;
  count?: number | null;
};

const state = vi.hoisted(() => ({
  queue: [] as QueryResult[],
  rpc: vi.fn(),
  calls: [] as { method: string; args: unknown[] }[],
}));

function nextResult(): QueryResult {
  return state.queue.shift() ?? { data: [], error: null, count: 0 };
}

function query() {
  const result = nextResult();
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "gte", "lte", "order", "limit", "range", "ilike", "regexIMatch", "textSearch", "not", "or"]) {
    builder[method] = vi.fn((...args: unknown[]) => {
      state.calls.push({ method, args });
      return builder;
    });
  }
  builder.maybeSingle = vi.fn(async () => result);
  builder.then = (resolve: (value: QueryResult) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return builder;
}

vi.mock("@/server/supabase", () => ({
  createClient: async () => ({
    from: () => query(),
    rpc: state.rpc,
  }),
}));

const card = {
  id: RECIPE_ID,
  title: "Soup",
  course: "Soup",
  photo_path: null,
  total_time: 20,
  has_mushrooms: false,
};

const meal = {
  id: MEAL_ID,
  plan_date: "2026-12-18",
  meal_type: "dinner",
  recipe_id: RECIPE_ID,
  title: "Soup",
  notes: "",
  sort_order: 0,
};

const restaurant = {
  id: PLACE_ID,
  name: "Noodle House",
  notes: null,
  cuisine: "Thai",
  menu_url: null,
  times_ordered: 1,
  restaurant_orders: [],
};

beforeEach(() => {
  state.queue = [];
  state.calls = [];
  state.rpc.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("recipe reads", () => {
  test("returns a browse page and clamps a page past the end", async () => {
    state.queue = [
      { data: [card], error: null, count: 1 },
      { data: [card], error: null, count: 1 },
    ];
    const page = await searchRecipePage(
      { query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true },
      { page: 9, size: 24 },
    );
    expect(page.page).toBe(1);
    expect(page.cards).toEqual([
      { id: RECIPE_ID, title: "Soup", course: "Soup", photoPath: null, totalMinutes: 20, hasMushrooms: false },
    ]);
  });

  test("falls back to ingredients when title and full-text search miss", async () => {
    state.queue = [
      { data: null, error: null, count: 0 },
      { data: null, error: null, count: 0 },
      { data: null, error: null, count: 0 },
      { data: [card], error: null, count: 1 },
    ];
    const page = await searchRecipePage(
      { query: "broth", course: "Soup", cuisine: "Thai", mainIngredient: "Chicken", hideMushrooms: false },
      { page: 1, size: 24 },
    );
    expect(page.total).toBe(1);
    expect(page.cards[0]?.title).toBe("Soup");
  });

  test("matches scrambled title tokens without a phrase pattern", async () => {
    state.queue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: [], error: null },
      { data: [card], error: null },
    ];
    await searchRecipeCards({
      query: "cheese mac",
      course: null,
      cuisine: null,
      mainIngredient: null,
      hideMushrooms: true,
    });
    const titleRegexes = state.calls
      .filter((call) => call.method === "regexIMatch" && call.args[0] === "title")
      .map((call) => call.args[1]);
    expect(titleRegexes).toEqual([
      "c['\u2018\u2019]?h['\u2018\u2019]?e['\u2018\u2019]?e['\u2018\u2019]?s['\u2018\u2019]?e",
      "m['\u2018\u2019]?a['\u2018\u2019]?c",
    ]);
    expect(state.calls.some((call) => call.method === "ilike" && call.args[1] === "%cheese mac%")).toBe(false);

    state.calls = [];
    state.queue = [
      { data: null, error: null, count: 1 },
      { data: null, error: null, count: 0 },
      { data: null, error: null, count: 0 },
      { data: [card], error: null, count: null },
    ];
    await searchRecipePage(
      { query: "cheese mac", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true },
      { page: 1, size: 24 },
    );
    expect(state.calls.some((call) => call.method === "regexIMatch" && call.args[0] === "title")).toBe(true);
    expect(
      state.calls.some(
        (call) =>
          call.method === "or" &&
          typeof call.args[0] === "string" &&
          call.args[0].includes("title.not.imatch.") &&
          call.args[0].includes("c['\u2018\u2019]?h") &&
          call.args[0].includes("m['\u2018\u2019]?a"),
      ),
    ).toBe(true);
  });

  test("loads a text page from title and web hits", async () => {
    state.queue = [
      { data: null, error: null, count: 1 },
      { data: null, error: null, count: 0 },
      { data: null, error: null, count: 0 },
      { data: [card], error: null, count: null },
    ];
    const page = await searchRecipePage(
      { query: "soup", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true },
      { page: 1, size: 24 },
    );
    expect(page.cards).toHaveLength(1);
  });

  test("merges card search legs and uses ingredients when every leg is empty", async () => {
    state.queue = [
      { data: [card], error: null },
      { data: [], error: null },
      { data: [], error: null },
    ];
    expect(
      await searchRecipeCards({
        query: "soup",
        course: null,
        cuisine: null,
        mainIngredient: null,
        hideMushrooms: true,
      }),
    ).toHaveLength(1);

    state.queue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: [], error: null },
      { data: [card], error: null },
    ];
    expect(
      (
        await searchRecipeCards({
          query: "broth",
          course: null,
          cuisine: null,
          mainIngredient: null,
          hideMushrooms: true,
        })
      )[0]?.id,
    ).toBe(RECIPE_ID);

    state.queue = [{ data: [card], error: null }];
    expect(
      await searchRecipeCards({
        query: "",
        course: null,
        cuisine: null,
        mainIngredient: null,
        hideMushrooms: true,
      }),
    ).toHaveLength(1);
  });

  test("returns a recipe, hides a bad id, and throws the kitchen read copy", async () => {
    expect(await getRecipe("nope")).toBeNull();
    state.queue = [{ data: { ...card, ingredients: "onion", directions: "simmer", tags: [] }, error: null }];
    expect((await getRecipe(RECIPE_ID))?.title).toBe("Soup");
    state.queue = [{ data: null, error: { message: "db" } }];
    await expect(getRecipe(RECIPE_ID)).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: { id: "bad" }, error: null, count: 1 }];
    await expect(
      searchRecipePage(
        { query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true },
        { page: 1, size: 24 },
      ),
    ).rejects.toThrow(KITCHEN_READ_ERROR);
  });

  test("reads filter options and rejects a bad payload", async () => {
    state.rpc.mockResolvedValueOnce({ data: { cuisines: ["Thai"], mainIngredients: ["Tofu"] }, error: null });
    expect(await listRecipeFilterOptions()).toEqual({ cuisines: ["Thai"], mainIngredients: ["Tofu"] });
    state.rpc.mockResolvedValueOnce({ data: null, error: { message: "db" } });
    await expect(listRecipeFilterOptions()).rejects.toThrow(KITCHEN_READ_ERROR);
    state.rpc.mockResolvedValueOnce({ data: { cuisines: "nope" }, error: null });
    await expect(listRecipeFilterOptions()).rejects.toThrow(KITCHEN_READ_ERROR);
  });
});

describe("meal, grocery, and restaurant reads", () => {
  test("reads the signed-in week start and defaults a missing row to Monday", async () => {
    state.queue = [{ data: null, error: null }];
    expect(await getWeekStartsOn()).toBe("monday");
    state.queue = [{ data: { week_starts_on: "sunday" }, error: null }];
    expect(await getWeekStartsOn()).toBe("sunday");
    state.queue = [{ data: { week_starts_on: "friday" }, error: null }];
    expect(await getWeekStartsOn()).toBe("monday");
    state.queue = [{ data: null, error: { message: "db" } }];
    await expect(getWeekStartsOn()).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: ["bad"], error: null }];
    await expect(getWeekStartsOn()).rejects.toThrow(KITCHEN_READ_ERROR);
  });

  test("lists meals and returns null for a bad meal id", async () => {
    state.queue = [{ data: [meal], error: null }];
    expect(await listMeals("2026-12-14", "2026-12-20")).toHaveLength(1);
    state.queue = [{ data: [meal], error: null }];
    expect(await listSlot("2026-12-18", "dinner")).toHaveLength(1);
    expect(await getMeal("nope")).toBeNull();
    state.queue = [{ data: meal, error: null }];
    expect((await getMeal(MEAL_ID))?.title).toBe("Soup");
    expect(await listUpcomingMeals("nope", "2026-12-18")).toEqual([]);
    state.queue = [{ data: [meal], error: null }];
    expect(await listUpcomingMeals(RECIPE_ID, "2026-12-18")).toHaveLength(1);
    state.queue = [{ data: [{ id: "bad" }], error: null }];
    await expect(listMeals("2026-12-14", "2026-12-20")).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: null, error: { message: "db" } }];
    await expect(listSlot("2026-12-18", "dinner")).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: null, error: { message: "db" } }];
    await expect(getMeal(MEAL_ID)).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: null, error: { message: "db" } }];
    await expect(listUpcomingMeals(RECIPE_ID, "2026-12-18")).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: [card], error: null, count: null }];
    await expect(
      searchRecipePage(
        { query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true },
        { page: 1, size: 24 },
      ),
    ).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: null, error: { message: "db" } }];
    await expect(
      searchRecipeCards({
        query: "",
        course: null,
        cuisine: null,
        mainIngredient: null,
        hideMushrooms: true,
      }),
    ).rejects.toThrow(KITCHEN_READ_ERROR);
  });

  test("reads the open grocery list, items, and history", async () => {
    state.queue = [{ data: null, error: null }];
    expect(await getOpenGroceryList()).toBeNull();
    state.queue = [{ data: { id: LIST_ID, status: "open" }, error: null }];
    expect(await getOpenGroceryList()).toEqual({ id: LIST_ID, status: "open" });
    state.queue = [{ data: { id: "bad" }, error: null }];
    await expect(getOpenGroceryList()).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [
      {
        data: [
          {
            id: MEAL_ID,
            list_id: LIST_ID,
            name: "Milk",
            held: false,
            requested_by: null,
            requested_label: null,
            upc: null,
          },
        ],
        error: null,
      },
    ];
    expect(await listGroceryItems(LIST_ID)).toHaveLength(1);
    state.queue = [{ data: "nope", error: null }];
    await expect(listGroceryItems(LIST_ID)).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: [{ name: "Milk", upc: "012345678905" }], error: null }];
    expect(await listGrocerySuggestions()).toEqual([{ name: "Milk", upc: "012345678905" }]);
    state.queue = [{ data: null, error: { message: "db" } }];
    await expect(listGrocerySuggestions()).rejects.toThrow(KITCHEN_READ_ERROR);
  });

  test("reads restaurants and cuisines", async () => {
    state.queue = [{ data: [{ cuisine: "Thai" }, { cuisine: " Thai " }], error: null }];
    expect(await listRestaurantCuisines()).toEqual(["Thai"]);
    state.queue = [{ data: [restaurant], error: null }];
    expect((await listRestaurants())[0]?.name).toBe("Noodle House");
    expect(await getRestaurant("nope")).toBeNull();
    state.queue = [{ data: null, error: null }];
    expect(await getRestaurant(PLACE_ID)).toBeNull();
    state.queue = [{ data: restaurant, error: null }];
    expect((await getRestaurant(PLACE_ID))?.cuisine).toBe("Thai");
    state.queue = [{ data: { id: "bad" }, error: null }];
    await expect(getRestaurant(PLACE_ID)).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: "nope", error: null }];
    await expect(listRestaurants()).rejects.toThrow(KITCHEN_READ_ERROR);
    state.queue = [{ data: null, error: { message: "db" } }];
    await expect(listRestaurantCuisines()).rejects.toThrow(KITCHEN_READ_ERROR);
  });
});
