/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FilterToggle } from "@/components/filter-toggle";
import { Header } from "@/components/header";
import { MealPlanLink } from "@/components/meal-plan-link";
import { MobileNav } from "@/components/mobile-nav";
import { PlanBootstrap } from "@/components/plan-nav";
import { RecipePhoto } from "@/components/recipe-photo";
import { RecipeSummary } from "@/components/recipe-summary";
import { ThemeSetting } from "@/components/theme-setting";
import { ThemeSync } from "@/components/theme-sync";
import { UpcomingMeals } from "@/components/upcoming-meals";
import { WeekStartSetting } from "@/components/week-start-setting";
import { applyThemeChoice } from "@/components/theme-storage";
import { setWeekStartsOn } from "@/server/actions";

const replace = vi.fn();
const refresh = vi.fn();
let pathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace, refresh, push: vi.fn() }),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt, onError }: { src: string; alt: string; onError?: () => void }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} onError={onError} />
  ),
}));

vi.mock("@/server/actions", () => ({
  removeEntry: vi.fn(async () => ({ ok: true, change: { kind: "remove", id: "meal-1" } })),
  setWeekStartsOn: vi.fn(async (value: string) => ({ ok: true, weekStartsOn: value })),
}));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  pathname = "/";
  replace.mockReset();
  refresh.mockReset();
  window.localStorage.clear();
});

describe("kitchen chrome", () => {
  test("marks the current section in the header and phone tabs", () => {
    pathname = "/grocery";
    render(<Header />);
    expect(screen.getAllByRole("link", { name: "Grocery list" }).some((link) => link.getAttribute("aria-current") === "page")).toBe(
      true,
    );
    expect(screen.getByRole("link", { name: "Larson recipes" }).getAttribute("href")).toBe("/");
    cleanup();
    pathname = "/plan";
    render(<MobileNav />);
    expect(screen.getByRole("link", { name: "Meal plan" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Meal plan" }).getAttribute("href")).toMatch(/^\/plan/);
  });

  test("points the meal plan link at this week", () => {
    render(<MealPlanLink className="nav" current />);
    const link = screen.getByRole("link", { name: "Meal plan" });
    expect(link.getAttribute("aria-current")).toBe("page");
    expect(link.getAttribute("href")).toMatch(/\/plan\?anchor=\d{4}-\d{2}-\d{2}&view=week/);
  });

  test("shows the filter count and reports a click", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<FilterToggle open={false} count={0} controls="filters" onClick={onClick} />);
    expect(screen.getByRole("button", { name: "Filters" }).getAttribute("aria-expanded")).toBe("false");
    rerender(<FilterToggle open count={2} controls="filters" onClick={onClick} />);
    await user.click(screen.getByRole("button", { name: "Filters (2)" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  test("bootstraps the meal plan onto today's week", () => {
    window.history.replaceState({}, "", "/plan?q=soup");
    render(<PlanBootstrap />);
    expect(screen.getByText("Loading the meal plan.")).toBeTruthy();
    expect(replace).toHaveBeenCalledWith(expect.stringMatching(/^\/plan\?q=soup&anchor=\d{4}-\d{2}-\d{2}&view=week$/));
  });
});

describe("recipe photo and summary", () => {
  test("shows a letter when there is no photo and opens the viewer when zoomable", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<RecipePhoto title="Soup" photoPath={null} />);
    expect(screen.getByText("S")).toBeTruthy();
    rerender(<RecipePhoto title="Soup" photoPath="/photos/soup.webp" zoomable />);
    const photo = screen.getByRole("button", { name: "View full photo of Soup" }).querySelector("img");
    expect(photo?.getAttribute("width")).toBe("1200");
    expect(photo?.getAttribute("height")).toBe("900");
    expect(photo?.className).toContain("aspect-[4/3]");
    await user.click(screen.getByRole("button", { name: "View full photo of Soup" }));
    expect(screen.getByRole("dialog", { name: "Photo of Soup" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Photo of Soup" })).toBeNull();
  });

  test("falls back to a letter after the photo fails and shows mushroom copy on a card", () => {
    render(<RecipePhoto title="  " photoPath="https://cdn.example/x.webp" />);
    expect(screen.getByText("?")).toBeTruthy();
    cleanup();
    render(
      <RecipeSummary
        card={{
          id: "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11",
          title: "Soup",
          course: "Soup",
          photoPath: null,
          totalMinutes: 25,
          hasMushrooms: true,
        }}
      />,
    );
    expect(screen.getByRole("link", { name: "Soup" }).getAttribute("href")).toBe(
      "/recipes/7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11",
    );
    expect(screen.getByText("Soup, 25 min")).toBeTruthy();
    expect(screen.getByText("Contains mushrooms")).toBeTruthy();
  });
});

describe("theme and upcoming meals", () => {
  test("lets the cook pick paper and paints the theme color", async () => {
    const user = userEvent.setup();
    render(
      <>
        <ThemeSync />
        <ThemeSetting />
      </>,
    );
    await user.click(screen.getByRole("radio", { name: "Paper" }));
    expect(document.documentElement.dataset.theme).toBe("paper");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#f6f1e7");
    applyThemeChoice("night");
    await waitFor(() => {
      expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#1e1a15");
    });
  });

  test("lets the cook save Sunday as the week start", async () => {
    const user = userEvent.setup();
    vi.mocked(setWeekStartsOn).mockResolvedValue({ ok: true, weekStartsOn: "sunday" });
    render(<WeekStartSetting value="monday" />);
    expect(screen.getByRole("radio", { name: "Monday" })).toHaveProperty("checked", true);
    await user.click(screen.getByRole("radio", { name: "Sunday" }));
    expect(setWeekStartsOn).toHaveBeenCalledWith("sunday");
    expect(screen.getByRole("radio", { name: "Sunday" })).toHaveProperty("checked", true);
    vi.mocked(setWeekStartsOn).mockResolvedValue({ ok: false, reason: "invalid" });
    await user.click(screen.getByRole("radio", { name: "Monday" }));
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "Could not save that week start.",
    );
    expect(screen.getByRole("radio", { name: "Sunday" })).toHaveProperty("checked", true);
  });

  test("hides meals before today and shows notes on upcoming ones", () => {
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    render(
      <UpcomingMeals
        entries={[
          {
            id: "old",
            planDate: "2020-01-01",
            mealType: "lunch",
            recipeId: null,
            title: "Old",
            notes: "",
            sortOrder: 0,
          },
          {
            id: "meal-1",
            planDate: iso,
            mealType: "dinner",
            recipeId: null,
            title: "Soup",
            notes: "hot",
            sortOrder: 0,
          },
        ]}
      />,
    );
    expect(screen.queryByText(/Old/)).toBeNull();
    expect(screen.getByText(/Dinner \(hot\)/)).toBeTruthy();
    cleanup();
    render(<UpcomingMeals entries={[]} />);
    expect(screen.getByText("Nothing planned yet.")).toBeTruthy();
  });
});
