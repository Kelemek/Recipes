/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import AppError from "@/app/error";
import KitchenError from "@/app/(kitchen)/error";
import manifest from "@/app/manifest";
import KitchenLayout from "@/app/(kitchen)/layout";
import LoginPage from "@/app/login/page";
import RecipesPage from "@/app/(kitchen)/page";
import GroceryPage from "@/app/(kitchen)/grocery/page";
import PlanPage from "@/app/(kitchen)/plan/page";
import RecipePage from "@/app/(kitchen)/recipes/[id]/page";
import RestaurantsPage from "@/app/(kitchen)/restaurants/page";
import RestaurantPage from "@/app/(kitchen)/restaurants/[id]/page";
import SettingsPage from "@/app/(kitchen)/settings/page";
import { KITCHEN_READ_ERROR } from "@/server/kitchen-error";

const RECIPE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11";
const PLACE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d13";

const session = vi.hoisted(() => ({
  hasSession: vi.fn(async () => true),
}));

const queries = vi.hoisted(() => ({
  searchRecipePage: vi.fn(),
  listRecipeFilterOptions: vi.fn(),
  getOpenGroceryList: vi.fn(),
  listGroceryItems: vi.fn(),
  listGrocerySuggestions: vi.fn(),
  listMeals: vi.fn(),
  searchRecipeCards: vi.fn(),
  getRecipe: vi.fn(),
  listUpcomingMeals: vi.fn(),
  listRestaurants: vi.fn(),
  getRestaurant: vi.fn(),
  listRestaurantCuisines: vi.fn(),
  getWeekStartsOn: vi.fn(async (): Promise<"monday" | "sunday"> => "monday"),
}));

const redirect = vi.hoisted(() =>
  vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
);
const router = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));
const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("notFound");
  }),
);

vi.mock("@/server/session", () => session);
vi.mock("@/server/queries", () => queries);
vi.mock("next/navigation", () => ({
  redirect,
  notFound,
  useRouter: () => router,
  usePathname: () => "/",
}));
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));
vi.mock("@/server/actions", () => ({
  signOut: vi.fn(),
  addRecipeToPlan: vi.fn(),
  removeEntry: vi.fn(),
  searchRecipes: vi.fn(async () => []),
  placeRecipe: vi.fn(),
  placeNote: vi.fn(),
  moveEntry: vi.fn(),
  editEntry: vi.fn(),
  addGroceryItem: vi.fn(),
  deleteGroceryItem: vi.fn(),
  holdGroceryItem: vi.fn(),
  orderGroceryList: vi.fn(),
  renameGroceryItem: vi.fn(),
  unholdGroceryItem: vi.fn(),
  saveRestaurant: vi.fn(),
  deleteRestaurant: vi.fn(),
  markRestaurantOrdered: vi.fn(),
  setWeekStartsOn: vi.fn(),
}));

afterEach(() => {
  cleanup();
  session.hasSession.mockReset();
  session.hasSession.mockResolvedValue(true);
  redirect.mockClear();
  notFound.mockClear();
});

describe("error boundaries and manifest", () => {
  test("lets the cook retry a failed page", async () => {
    const user = userEvent.setup();
    const reset = vi.fn();
    render(<AppError error={new Error("boom")} reset={reset} />);
    expect(screen.getByRole("heading", { name: "Could not load this page" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
    cleanup();
    render(<KitchenError error={new Error("boom")} reset={reset} />);
    expect(screen.getByText("Try again. If it keeps failing, sign out and sign back in.")).toBeTruthy();
  });

  test("names the installed app", () => {
    expect(manifest()).toMatchObject({ name: "Larson recipes", start_url: "/", display: "standalone" });
  });
});

describe("kitchen pages", () => {
  test("sends a signed-out cook to login from the kitchen layout", async () => {
    session.hasSession.mockResolvedValue(false);
    await expect(KitchenLayout({ children: <p>secret</p> })).rejects.toThrow("redirect:/login");
    session.hasSession.mockResolvedValue(true);
    render(await KitchenLayout({ children: <p>kitchen</p> }));
    expect(screen.getByText("kitchen")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ask Basil" })).toBeTruthy();
  });

  test("sends a signed-in cook away from login", async () => {
    session.hasSession.mockResolvedValue(true);
    await expect(LoginPage({ searchParams: Promise.resolve({ next: "/plan" }) })).rejects.toThrow("redirect:/plan");
    session.hasSession.mockResolvedValue(false);
    render(await LoginPage({ searchParams: Promise.resolve({ next: ["//evil"] }) }));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Ask Basil" })).toBeNull();
  });

  test("shows recipes, an empty course, and a read error", async () => {
    queries.listRecipeFilterOptions.mockResolvedValue({ cuisines: [], mainIngredients: [] });
    queries.searchRecipePage.mockResolvedValue({
      page: 1,
      size: 24,
      total: 1,
      from: 1,
      to: 1,
      pages: 1,
      hasPrevious: false,
      hasNext: false,
      cards: [
        {
          id: RECIPE_ID,
          title: "Soup",
          course: "Soup",
          photoPath: null,
          totalMinutes: 20,
          hasMushrooms: false,
        },
      ],
    });
    render(await RecipesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { name: "Recipes" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Soup" })).toBeTruthy();
    cleanup();
    queries.searchRecipePage.mockResolvedValue({
      page: 1,
      size: 24,
      total: 0,
      from: 0,
      to: 0,
      pages: 1,
      hasPrevious: false,
      hasNext: false,
      cards: [],
    });
    render(await RecipesPage({ searchParams: Promise.resolve({ c: "Soup" }) }));
    expect(screen.getByText("Nothing is in this course. Mushrooms are hidden. Open Filters to include them.")).toBeTruthy();
    cleanup();
    queries.searchRecipePage.mockRejectedValue(new Error("db"));
    queries.listRecipeFilterOptions.mockRejectedValue(new Error("db"));
    render(await RecipesPage({ searchParams: Promise.resolve({ q: "soup", m: "show" }) }));
    expect(screen.getByText(KITCHEN_READ_ERROR)).toBeTruthy();
    expect(screen.getByText("Cuisine and ingredient choices could not be loaded.")).toBeTruthy();
    cleanup();
    queries.searchRecipePage.mockResolvedValue({
      page: 1,
      size: 24,
      total: 0,
      from: 0,
      to: 0,
      pages: 1,
      hasPrevious: false,
      hasNext: false,
      cards: [],
    });
    queries.listRecipeFilterOptions.mockResolvedValue({ cuisines: [], mainIngredients: [] });
    render(await RecipesPage({ searchParams: Promise.resolve({ q: "soup", m: "show" }) }));
    expect(screen.getByText("No recipes matched.")).toBeTruthy();
  });

  test("loads grocery, plan, recipe, restaurants, and settings", async () => {
    queries.getOpenGroceryList.mockResolvedValue({ id: "list-1", status: "open" });
    queries.listGroceryItems.mockResolvedValue([]);
    queries.listGrocerySuggestions.mockResolvedValue([]);
    render(await GroceryPage());
    expect(screen.getByRole("heading", { name: "Grocery list" })).toBeTruthy();
    cleanup();

    render(await PlanPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText("Loading the meal plan.")).toBeTruthy();
    cleanup();
    queries.listMeals.mockResolvedValue([]);
    queries.searchRecipeCards.mockResolvedValue([]);
    queries.listRecipeFilterOptions.mockResolvedValue({ cuisines: [], mainIngredients: [] });
    render(await PlanPage({ searchParams: Promise.resolve({ anchor: "2026-12-18", view: "week" }) }));
    expect(screen.getByRole("heading", { name: "Meal plan" })).toBeTruthy();
    expect(screen.getByText("December 14, 2026 to December 20, 2026")).toBeTruthy();
    cleanup();
    queries.getWeekStartsOn.mockResolvedValueOnce("sunday");
    render(await PlanPage({ searchParams: Promise.resolve({ anchor: "2026-12-18", view: "week" }) }));
    expect(screen.getByText("December 13, 2026 to December 19, 2026")).toBeTruthy();
    cleanup();
    queries.getWeekStartsOn.mockResolvedValue("monday");
    queries.searchRecipeCards.mockRejectedValue(new Error("db"));
    queries.listRecipeFilterOptions.mockRejectedValue(new Error("db"));
    render(await PlanPage({ searchParams: Promise.resolve({ anchor: ["2026-12-18"], view: "month", q: "soup" }) }));
    expect(screen.getByText("December 2026")).toBeTruthy();
    expect(screen.getByText(KITCHEN_READ_ERROR)).toBeTruthy();
    expect(screen.getByText("Cuisine and ingredient choices could not be loaded.")).toBeTruthy();
    cleanup();

    await expect(RecipePage({ params: Promise.resolve({ id: "nope" }) })).rejects.toThrow("notFound");
    queries.getRecipe.mockResolvedValue(null);
    await expect(RecipePage({ params: Promise.resolve({ id: RECIPE_ID }) })).rejects.toThrow("notFound");
    queries.getRecipe.mockResolvedValue({
      id: RECIPE_ID,
      title: "Soup",
      course: "Soup",
      photoPath: null,
      totalMinutes: 20,
      hasMushrooms: true,
      cuisine: "Thai",
      mainIngredient: "Chicken",
      description: "Hot",
      source: "Family",
      sourceUrl: "https://example.com/soup",
      urlHost: "example.com",
      prepMinutes: 5,
      cookMinutes: 15,
      servings: 4,
      yieldText: "4 bowls",
      ingredients: ["onion"],
      directions: ["simmer"],
      tags: ["weeknight"],
      rating: 4,
      nutrition: {
        calories: "120",
        fat: null,
        protein: null,
        carbohydrate: null,
        fiber: null,
        sugar: null,
        sodium: null,
        cholesterol: null,
      },
    });
    queries.listUpcomingMeals.mockResolvedValue([]);
    render(await RecipePage({ params: Promise.resolve({ id: RECIPE_ID }) }));
    expect(screen.getByRole("heading", { name: "Soup" })).toBeTruthy();
    expect(screen.getByText("Contains mushrooms.")).toBeTruthy();
    expect(screen.getByText("onion")).toBeTruthy();
    expect(screen.getByText("Calories")).toBeTruthy();
    cleanup();

    queries.listRestaurants.mockResolvedValue([]);
    render(await RestaurantsPage({ searchParams: Promise.resolve({ q: ["noodle"], u: " Thai ", t: "nope" }) }));
    expect(screen.getByRole("heading", { name: /restaurant/i })).toBeTruthy();
    cleanup();
    await expect(RestaurantPage({ params: Promise.resolve({ id: "nope" }) })).rejects.toThrow("notFound");
    queries.getRestaurant.mockResolvedValue({
      id: PLACE_ID,
      name: "Noodle House",
      notes: null,
      cuisine: "Thai",
      menuUrl: null,
      timesOrdered: 0,
      orders: [],
    });
    queries.listRestaurantCuisines.mockResolvedValue(["Thai"]);
    render(await RestaurantPage({ params: Promise.resolve({ id: PLACE_ID }) }));
    expect(screen.getByRole("heading", { name: "Noodle House" })).toBeTruthy();
    cleanup();

    render(await SettingsPage());
    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Monday" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });
});
