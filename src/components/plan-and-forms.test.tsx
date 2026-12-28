/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AddToPlanForm } from "@/components/add-to-plan-form";
import { LoginForm } from "@/components/login-form";
import { PlanBoard } from "@/components/plan-board";
import { RecipePagination } from "@/components/recipe-pagination";
import { RemoveMealButton } from "@/components/remove-meal-button";
import { RestaurantDetail } from "@/components/restaurant-detail";
import { readStoredPageSize, writeStoredPageSize } from "@/components/page-size-storage";
import { PAGE_SIZE_STORAGE_KEY } from "@/domain/pagination";

const RECIPE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11";
const MEAL_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d12";
const PLACE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d13";

const router = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));

const actions = vi.hoisted(() => ({
  addRecipeToPlan: vi.fn(),
  removeEntry: vi.fn(),
  moveEntry: vi.fn(),
  placeRecipe: vi.fn(),
  saveRestaurant: vi.fn(),
  deleteRestaurant: vi.fn(),
  markRestaurantOrdered: vi.fn(),
  verifyLoginCode: vi.fn(),
  searchRecipes: vi.fn(async () => []),
  editEntry: vi.fn(),
  placeNote: vi.fn(),
}));

const signInWithOtp = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

vi.mock("@/server/actions", () => actions);

vi.mock("@/lib/browser", () => ({
  createBrowserSupabase: () => ({ auth: { signInWithOtp } }),
}));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  router.refresh.mockReset();
  router.push.mockReset();
  signInWithOtp.mockReset();
  for (const fn of Object.values(actions)) fn.mockReset();
  actions.searchRecipes.mockResolvedValue([]);
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

const filters = {
  query: "",
  course: null,
  cuisine: null,
  mainIngredient: null,
  hideMushrooms: true,
};

describe("plan board and meal form", () => {
  test("opens a dinner slot and shows the empty tray copy", async () => {
    const user = userEvent.setup();
    render(
      <PlanBoard
        anchor="2026-12-18"
        view="week"
        weeks={[["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]]}
        entries={[
          {
            id: MEAL_ID,
            planDate: "2026-12-18",
            mealType: "dinner",
            recipeId: RECIPE_ID,
            title: "Soup",
            notes: "",
            sortOrder: 0,
          },
        ]}
        tray={[]}
        searched={false}
        filters={filters}
      />,
    );
    expect(screen.getByText("Search or choose filters, then drag a recipe onto lunch or dinner.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Soup" }).getAttribute("href")).toBe(`/recipes/${RECIPE_ID}`);
    await user.click(screen.getByRole("button", { name: "Open Friday, December 18 Dinner" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  test("keeps a long meal title inside the day column", () => {
    const title = "Slow cooker chicken tortilla soup with extra toppings";
    render(
      <PlanBoard
        anchor="2026-12-20"
        view="week"
        weeks={[["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]]}
        entries={[
          {
            id: MEAL_ID,
            planDate: "2026-12-20",
            mealType: "dinner",
            recipeId: RECIPE_ID,
            title,
            notes: "",
            sortOrder: 0,
          },
        ]}
        tray={[]}
        searched={false}
        filters={filters}
      />,
    );
    const day = screen.getByRole("heading", { name: "Sunday, December 20" }).closest("section");
    const slot = screen.getByRole("button", { name: "Open Sunday, December 20 Dinner" }).parentElement?.parentElement;
    const item = screen.getByRole("link", { name: title }).closest("li");
    const card = screen.getByRole("link", { name: title }).closest("div.grid");
    const handleRow = screen.getByRole("button", { name: `Drag ${title}` }).parentElement;
    expect(day?.className).toContain("min-w-0");
    expect(day?.className).toContain("max-w-full");
    expect(day?.className).toContain("overflow-hidden");
    expect(slot?.className).toContain("min-w-0");
    expect(slot?.className).toContain("max-w-full");
    expect(slot?.className).toContain("overflow-hidden");
    expect(item?.className).toContain("min-w-0");
    expect(item?.className).toContain("max-w-full");
    expect(item?.className).toContain("overflow-hidden");
    expect(item?.parentElement?.className).toContain("min-w-0");
    expect(item?.parentElement?.className).toContain("max-w-full");
    expect(item?.parentElement?.className).toContain("overflow-hidden");
    const drag = screen.getByRole("button", { name: `Drag ${title}` });
    const titleLink = screen.getByRole("link", { name: title });
    const remove = screen.getByRole("button", { name: `Remove ${title} from the plan` });
    expect(card?.className).toContain("min-w-0");
    expect(card?.className).toContain("max-w-full");
    expect(card?.className).toContain("overflow-hidden");
    expect(drag.parentElement).toBe(card);
    expect(titleLink.parentElement).toBe(card);
    expect(remove.parentElement?.parentElement).toBe(card);
    expect(drag.compareDocumentPosition(titleLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(titleLink.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(drag.className).toContain("w-full");
    expect(drag.className).toContain("max-w-full");
    expect(titleLink.className).not.toContain("truncate");
    expect(titleLink.className).not.toContain("line-clamp");
    expect(titleLink.className).toContain("break-words");
    expect(titleLink.className).toContain("whitespace-normal");
    expect(titleLink.className).toContain("min-w-0");
    expect(titleLink.className).toContain("max-w-full");
    expect(titleLink.textContent).toBe(title);
    const words = titleLink.querySelectorAll("span");
    expect(words.length).toBe(title.split(/\s+/).length);
    for (const word of words) {
      expect(word.className).toContain("inline-block");
      expect(word.className).toContain("max-w-full");
      expect(word.className).toContain("truncate");
    }
    expect(handleRow).toBe(card);
  });

  test("shows a searched empty tray and the full-search cap", async () => {
    const tray = Array.from({ length: 48 }, (_, index) => ({
      id: `7b0e6b4a-6d2e-4d1a-9c1a-${String(index).padStart(12, "0")}`,
      title: `Recipe ${index}`,
      course: null,
      photoPath: null,
      totalMinutes: null,
      hasMushrooms: false,
    }));
    const { rerender } = render(
      <PlanBoard
        anchor="2026-12-18"
        view="month"
        weeks={[["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]]}
        entries={[]}
        tray={[]}
        searched
        filters={filters}
      />,
    );
    expect(screen.getByText("No recipes matched.")).toBeTruthy();
    expect(screen.getByText("Mon")).toBeTruthy();
    rerender(
      <PlanBoard
        anchor="2026-12-18"
        view="month"
        weeks={[["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"]]}
        entries={[]}
        tray={[]}
        searched
        filters={filters}
      />,
    );
    const sundayHeaders = screen.getByText("Sun").parentElement;
    expect(sundayHeaders?.textContent?.startsWith("Sun")).toBe(true);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open Friday, December 18 Dinner" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    rerender(
      <PlanBoard
        anchor="2026-12-18"
        view="week"
        weeks={[["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]]}
        entries={[
          {
            id: MEAL_ID,
            planDate: "2026-12-18",
            mealType: "lunch",
            recipeId: null,
            title: "Leftovers",
            notes: "",
            sortOrder: 0,
          },
        ]}
        tray={tray}
        searched
        filters={filters}
      />,
    );
    expect(screen.getByText(/Showing 48 recipes/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Leftovers" })).toBeTruthy();
  });

  test("adds a recipe to the plan and reports a failure", async () => {
    const user = userEvent.setup();
    actions.addRecipeToPlan.mockResolvedValueOnce({ ok: true, change: { kind: "insert" } });
    render(<AddToPlanForm recipeId={RECIPE_ID} />);
    await user.click(screen.getByRole("button", { name: "Add to the plan" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Added to the plan.");
    expect(router.refresh).not.toHaveBeenCalled();
    cleanup();
    actions.addRecipeToPlan.mockResolvedValueOnce({ ok: false, reason: "missing" });
    render(<AddToPlanForm recipeId={RECIPE_ID} />);
    await user.click(screen.getByRole("button", { name: "Add to the plan" }));
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "That recipe or meal is no longer available.",
    );
  });

  test("removes a meal and shows the failure copy", async () => {
    const user = userEvent.setup();
    actions.removeEntry.mockResolvedValueOnce({ ok: true, change: { kind: "remove", id: MEAL_ID } });
    render(<RemoveMealButton id={MEAL_ID} title="Soup" />);
    await user.click(screen.getByRole("button", { name: "Remove Soup from the plan" }));
    await waitFor(() => expect(actions.removeEntry).toHaveBeenCalledWith({ id: MEAL_ID }));
    expect(router.refresh).not.toHaveBeenCalled();
    cleanup();
    actions.removeEntry.mockResolvedValueOnce({ ok: false, reason: "missing" });
    render(<RemoveMealButton id={MEAL_ID} title="Soup" />);
    await user.click(screen.getByRole("button", { name: "Remove Soup from the plan" }));
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "That recipe or meal is no longer available.",
    );
    cleanup();
    actions.removeEntry.mockRejectedValueOnce(new Error("Could not remove that meal."));
    render(<RemoveMealButton id={MEAL_ID} title="Soup" />);
    await user.click(screen.getByRole("button", { name: "Remove Soup from the plan" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Could not remove that meal.");
  });
});

describe("pagination, storage, restaurant detail, login", () => {
  test("pages the recipe list and stores a new page size", async () => {
    const user = userEvent.setup();
    render(
      <RecipePagination
        id="page-size"
        label="Recipe pages"
        filters={filters}
        list={{
          page: 2,
          size: 24,
          total: 80,
          from: 25,
          to: 48,
          pages: 4,
          hasPrevious: true,
          hasNext: true,
        }}
        sizeInUrl
      />,
    );
    expect(screen.getByRole("link", { name: "Previous" }).getAttribute("href")).toBe("/?size=24");
    expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toContain("page=3");
    await user.selectOptions(screen.getByLabelText("Per page"), "48");
    expect(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY)).toBe("48");
    expect(router.push).toHaveBeenCalled();
    writeStoredPageSize(12);
    expect(readStoredPageSize()).toBe(12);
  });

  test("disables previous on the first page", () => {
    render(
      <RecipePagination
        id="page-size"
        label="Recipe pages"
        filters={filters}
        list={{
          page: 1,
          size: 24,
          total: 10,
          from: 1,
          to: 10,
          pages: 1,
          hasPrevious: false,
          hasNext: false,
        }}
        sizeInUrl={false}
      />,
    );
    expect(screen.queryByRole("link", { name: "Previous" })).toBeNull();
    expect(screen.getByText("Previous").getAttribute("aria-disabled")).toBe("true");
  });

  test("confirms an order and can cancel a restaurant edit", async () => {
    const user = userEvent.setup();
    actions.markRestaurantOrdered.mockResolvedValue({ ok: true, id: PLACE_ID });
    render(
      <RestaurantDetail
        restaurant={{
          id: PLACE_ID,
          name: "Noodle House",
          notes: "Cash only",
          cuisine: "Thai",
          menuUrl: "https://example.com/menu",
          timesOrdered: 2,
          orders: [
            { id: "o1", memberName: "Dad", orderText: "Pad thai", sortOrder: 0 },
            { id: "o2", memberName: "Mom", orderText: "", sortOrder: 1 },
          ],
        }}
        cuisines={["Thai"]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Noodle House" })).toBeTruthy();
    expect(screen.getByText("Pad thai")).toBeTruthy();
    expect(screen.getByText("No order saved yet for Mom.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ordered" }));
    expect(screen.getByRole("dialog", { name: "Mark Noodle House as ordered?" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ordered" }));
    await user.click(screen.getAllByRole("button", { name: "Ordered" })[1]!);
    await waitFor(() => expect(actions.markRestaurantOrdered).toHaveBeenCalledWith(PLACE_ID));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("heading", { name: "Edit Noodle House" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "Noodle House" })).toBeTruthy();
  });

  test("sends a login code and verifies a six-digit token", async () => {
    const user = userEvent.setup();
    signInWithOtp.mockResolvedValue({ error: null });
    actions.verifyLoginCode.mockResolvedValue({ ok: true });
    render(<LoginForm next="/plan" />);
    await user.type(screen.getByLabelText("Email"), "Cook@Example.com");
    await user.click(screen.getByRole("button", { name: "Email me a code" }));
    expect(await screen.findByRole("heading", { name: "Enter the code" })).toBeTruthy();
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "cook@example.com",
      options: { shouldCreateUser: false },
    });
    await user.type(screen.getByLabelText("Verification code"), "123456");
    await waitFor(() => expect(actions.verifyLoginCode).toHaveBeenCalledWith("cook@example.com", "123456"));
    expect(router.push).toHaveBeenCalledWith("/plan");
  });

  test("shows the invite error and lets the cook pick another email", async () => {
    const user = userEvent.setup();
    signInWithOtp.mockResolvedValueOnce({ error: { message: "Signups not allowed for otp" } });
    render(<LoginForm next="/" />);
    await user.type(screen.getByLabelText("Email"), "stranger@example.com");
    await user.click(screen.getByRole("button", { name: "Email me a code" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "That email is not on the invite list.");
    signInWithOtp.mockResolvedValueOnce({ error: null });
    await user.click(screen.getByRole("button", { name: "Email me a code" }));
    await user.click(await screen.findByRole("button", { name: "Use a different email" }));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeTruthy();
  });
});
