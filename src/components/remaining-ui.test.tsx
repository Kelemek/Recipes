/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PhotoViewer } from "@/components/photo-viewer";
import { PlanBoard } from "@/components/plan-board";
import { RestaurantDetail } from "@/components/restaurant-detail";
import { RestaurantForm, newRestaurantDraft } from "@/components/restaurant-form";
import { RestaurantList } from "@/components/restaurant-list";
import { SearchForm } from "@/components/search-form";
import { deleteRestaurant, markRestaurantOrdered, saveRestaurant } from "@/server/actions";

const PLACE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d13";
const RECIPE_ID = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11";

const router = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

vi.mock("@/server/actions", () => ({
  saveRestaurant: vi.fn(),
  deleteRestaurant: vi.fn(),
  markRestaurantOrdered: vi.fn(),
  moveEntry: vi.fn(),
  placeRecipe: vi.fn(),
  removeEntry: vi.fn(async () => ({ ok: true, change: { kind: "remove", id: "meal-1" } })),
  searchRecipes: vi.fn(async () => []),
  editEntry: vi.fn(),
  placeNote: vi.fn(),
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
  HTMLElement.prototype.setPointerCapture = function setPointerCapture() {};
  HTMLElement.prototype.releasePointerCapture = function releasePointerCapture() {};
  HTMLElement.prototype.hasPointerCapture = function hasPointerCapture() {
    return false;
  };
  router.refresh.mockReset();
  router.push.mockReset();
  router.replace.mockReset();
  vi.mocked(saveRestaurant).mockReset();
  vi.mocked(deleteRestaurant).mockReset();
  vi.mocked(markRestaurantOrdered).mockReset();
});

afterEach(() => {
  cleanup();
});

const restaurant = {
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
};

describe("restaurant flows", () => {
  test("saves an edit, deletes after confirm, and reports a missing order", async () => {
    const user = userEvent.setup();
    vi.mocked(saveRestaurant).mockResolvedValue({ ok: true, id: PLACE_ID });
    vi.mocked(deleteRestaurant).mockResolvedValue({ ok: true, id: PLACE_ID });
    vi.mocked(markRestaurantOrdered).mockResolvedValue({ ok: false, reason: "missing" });
    render(<RestaurantDetail restaurant={restaurant} cuisines={["Thai"]} />);
    await user.click(screen.getByRole("button", { name: "Add order" }));
    await user.clear(screen.getByLabelText("Restaurant name"));
    await user.type(screen.getByLabelText("Restaurant name"), "Noodle Bar");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveRestaurant).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Delete restaurant" }));
    await user.click(screen.getByRole("button", { name: "Keep" }));
    await user.click(screen.getByRole("button", { name: "Delete restaurant" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/restaurants"));
    cleanup();
    render(<RestaurantDetail restaurant={restaurant} cuisines={["Thai"]} />);
    await user.click(screen.getByRole("button", { name: "Ordered" }));
    await user.click(screen.getAllByRole("button", { name: "Ordered" })[1]!);
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "That restaurant is no longer here.");
    expect(router.push).toHaveBeenCalledWith("/restaurants");
  });

  test("filters the list and saves a new place", async () => {
    const user = userEvent.setup();
    vi.mocked(saveRestaurant).mockResolvedValue({ ok: true, id: PLACE_ID });
    window.history.replaceState({}, "", "/restaurants");
    render(
      <RestaurantList
        restaurants={[
          restaurant,
          {
            ...restaurant,
            id: "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d14",
            name: "Burger Hut",
            cuisine: "American",
            menuUrl: null,
            orders: [],
          },
        ]}
      />,
    );
    expect(screen.getByText("2 of 2 places")).toBeTruthy();
    await user.type(screen.getByLabelText("Search"), "noodle");
    expect(screen.getByText("1 of 2 places")).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(String(router.replace.mock.calls.at(-1)?.[0])).toContain("q=noodle");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(screen.getByLabelText("Cuisine"), "Thai");
    expect(screen.getByText("1 of 2 places")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add place" }));
    await user.type(screen.getByLabelText("Restaurant name"), "Taco Shop");
    await user.click(screen.getByRole("button", { name: "Save restaurant" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/restaurants/${PLACE_ID}`));
  });

  test("lets the cook add and remove a person on the create form", async () => {
    const user = userEvent.setup();
    let draft = newRestaurantDraft();
    const onChange = vi.fn((next) => {
      draft = next;
      rerenderForm();
    });
    const { rerender } = render(
      <RestaurantForm
        mode="create"
        heading="Add restaurant"
        draft={draft}
        cuisines={["Thai"]}
        pending={false}
        onChange={onChange}
        onCancel={() => undefined}
        onSubmit={() => undefined}
      />,
    );
    function rerenderForm() {
      rerender(
        <RestaurantForm
          mode="create"
          heading="Add restaurant"
          draft={draft}
          cuisines={["Thai"]}
          pending={false}
          onChange={onChange}
          onCancel={() => undefined}
          onSubmit={() => undefined}
        />,
      );
    }
    await user.click(screen.getByRole("button", { name: "Add person" }));
    expect(draft.orders.length).toBe(5);
    await user.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    expect(draft.orders.length).toBe(4);
  });
});

describe("search, plan tray, and photo gestures", () => {
  test("opens filters and writes a course into the URL", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/");
    render(
      <SearchForm
        filters={{ query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }}
        action="/"
        idPrefix="recipes"
        choices={{ cuisines: ["Thai"], mainIngredients: ["Tofu"] }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(screen.getByLabelText("Course"), "Soup");
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(String(router.replace.mock.calls.at(-1)?.[0])).toContain("c=Soup");
  });

  test("renders a tray recipe and a note meal", async () => {
    const user = userEvent.setup();
    render(
      <PlanBoard
        anchor="2026-12-18"
        view="week"
        weeks={[["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]]}
        entries={[
          {
            id: "meal-1",
            planDate: "2026-12-18",
            mealType: "lunch",
            recipeId: null,
            title: "Leftovers",
            notes: "",
            sortOrder: 0,
          },
        ]}
        tray={[
          {
            id: RECIPE_ID,
            title: "Soup",
            course: "Soup",
            photoPath: "/photos/soup.webp",
            totalMinutes: 20,
            hasMushrooms: false,
          },
        ]}
        searched
        filters={{ query: "soup", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }}
      />,
    );
    expect(screen.getByRole("link", { name: "Soup" }).getAttribute("href")).toBe(`/recipes/${RECIPE_ID}`);
    await user.click(screen.getByRole("button", { name: "Leftovers" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  test("zooms with the wheel and pans after zooming in", async () => {
    const user = userEvent.setup();
    render(<PhotoViewer src="/photos/soup.webp" title="Soup" onClose={() => undefined} />);
    const dialog = screen.getByRole("dialog", { name: "Photo of Soup" });
    const stage = dialog.querySelector(".touch-none") as HTMLDivElement;
    const image = dialog.querySelector("img") as HTMLImageElement;
    Object.defineProperty(stage, "clientWidth", { configurable: true, value: 400 });
    Object.defineProperty(stage, "clientHeight", { configurable: true, value: 300 });
    stage.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON() {} }) as DOMRect;
    Object.defineProperty(image, "naturalWidth", { configurable: true, value: 800 });
    Object.defineProperty(image, "naturalHeight", { configurable: true, value: 600 });
    fireEvent.load(image);
    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(image.style.transform).toMatch(/scale\(1\.[1-9]/);
    fireEvent.wheel(stage, { deltaY: -40, clientX: 20, clientY: 20 });
    expect(image.style.transform).toMatch(/scale\(/);
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 40, clientY: 24 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 40, clientY: 24 });
    expect(image.style.transform).toMatch(/translate\((?!0px, 0px)/);
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 12, clientY: 12 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 12, clientY: 12 });
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 12, clientY: 12 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 12, clientY: 12 });
    expect(image.style.transform).toContain("scale(1)");
  });
});
