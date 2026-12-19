/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { SearchForm } from "@/components/search-form";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

afterEach(() => {
  cleanup();
  replace.mockReset();
});

const blank = {
  query: "",
  course: null,
  cuisine: null,
  mainIngredient: null,
  hideMushrooms: true,
};

describe("SearchForm URL sync", () => {
  test("clears the draft when the URL filters go home", async () => {
    const { rerender } = render(
      <SearchForm
        filters={{ ...blank, query: "chicken" }}
        action="/"
        idPrefix="recipes"
        choices={{ cuisines: [], mainIngredients: [] }}
      />,
    );
    const input = screen.getByLabelText("Search recipes");
    expect(input).toHaveProperty("value", "chicken");
    expect(screen.queryByRole("button", { name: "Search by voice" })).toBeNull();
    rerender(
      <SearchForm
        filters={blank}
        action="/"
        idPrefix="recipes"
        choices={{ cuisines: [], mainIngredients: [] }}
      />,
    );
    expect(screen.getByLabelText("Search recipes")).toHaveProperty("value", "");
  });

  test("keeps a newer draft when an older search response arrives", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SearchForm
        filters={blank}
        action="/"
        idPrefix="recipes"
        choices={{ cuisines: [], mainIngredients: [] }}
      />,
    );
    const input = screen.getByLabelText("Search recipes");
    await user.type(input, "soup");
    expect(screen.getByLabelText("Search recipes")).toHaveProperty("value", "soup");
    rerender(
      <SearchForm
        filters={{ ...blank, query: "so" }}
        action="/"
        idPrefix="recipes"
        choices={{ cuisines: [], mainIngredients: [] }}
      />,
    );
    expect(screen.getByLabelText("Search recipes")).toHaveProperty("value", "soup");
  });
});
