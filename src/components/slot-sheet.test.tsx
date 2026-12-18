/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SlotSheet } from "@/components/slot-sheet";

const searchRecipes = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));

vi.mock("@/server/actions", () => ({
  searchRecipes: (...args: unknown[]) => searchRecipes(...args),
  editEntry: vi.fn(),
  moveEntry: vi.fn(),
  placeNote: vi.fn(),
  placeRecipe: vi.fn(),
  removeEntry: vi.fn(),
}));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  cleanup();
  searchRecipes.mockReset();
});

const filters = {
  query: "",
  course: null,
  cuisine: null,
  mainIngredient: null,
  hideMushrooms: true,
};

describe("SlotSheet search", () => {
  test("ignores a stale recipe search after the query changes", async () => {
    const user = userEvent.setup();
    let finishFirst: ((cards: { id: string; title: string; course: null; photoPath: null; totalMinutes: null; hasMushrooms: false }[]) => void) | undefined;
    searchRecipes.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = resolve;
        }),
    );
    searchRecipes.mockResolvedValueOnce([
      { id: "b", title: "Soup", course: null, photoPath: null, totalMinutes: null, hasMushrooms: false },
    ]);
    render(
      <SlotSheet
        slot={{ planDate: "2026-12-18", mealType: "dinner" }}
        entries={[]}
        filters={filters}
        onClose={() => undefined}
      />,
    );
    const input = screen.getByLabelText("Find a recipe");
    await user.type(input, "chi");
    await waitFor(() => expect(searchRecipes).toHaveBeenCalled());
    await user.clear(input);
    await user.type(input, "soup");
    await waitFor(() => expect(screen.getByRole("button", { name: "Add Soup" })).toBeTruthy());
    finishFirst?.([
      { id: "a", title: "Chicken", course: null, photoPath: null, totalMinutes: null, hasMushrooms: false },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Add Chicken" })).toBeNull();
      expect(screen.getByRole("button", { name: "Add Soup" })).toBeTruthy();
    });
  });
});
