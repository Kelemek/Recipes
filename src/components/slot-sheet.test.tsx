/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SlotSheet } from "@/components/slot-sheet";
import { editEntry, moveEntry, placeNote, placeRecipe, removeEntry } from "@/server/actions";

const searchRecipes = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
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

  test("adds a found recipe, saves a note, and edits a meal", async () => {
    const user = userEvent.setup();
    searchRecipes.mockResolvedValue([
      { id: "b", title: "Soup", course: null, photoPath: null, totalMinutes: null, hasMushrooms: false },
    ]);
    vi.mocked(placeRecipe).mockResolvedValue({
      ok: true,
      change: {
        kind: "insert",
        planDate: "2026-12-18",
        mealType: "dinner",
        recipeId: "b",
        title: "",
        notes: "",
        sortOrder: 0,
      },
    });
    vi.mocked(placeNote).mockResolvedValue({
      ok: true,
      change: {
        kind: "insert",
        planDate: "2026-12-18",
        mealType: "dinner",
        recipeId: null,
        title: "Salad",
        notes: "",
        sortOrder: 1,
      },
    });
    vi.mocked(editEntry).mockResolvedValue({
      ok: true,
      change: { kind: "edit", id: "meal-1", title: "Chili", notes: "hot" },
    });
    vi.mocked(moveEntry).mockResolvedValue({
      ok: true,
      change: { kind: "move", id: "meal-1", planDate: "2026-12-19", mealType: "lunch", sortOrder: 0 },
    });
    vi.mocked(removeEntry).mockResolvedValue({ ok: true, change: { kind: "remove", id: "meal-1" } });
    render(
      <SlotSheet
        slot={{ planDate: "2026-12-18", mealType: "dinner" }}
        entries={[
          {
            id: "meal-1",
            planDate: "2026-12-18",
            mealType: "dinner",
            recipeId: "b",
            title: "Soup",
            notes: "",
            sortOrder: 0,
          },
        ]}
        filters={filters}
        onClose={() => undefined}
      />,
    );
    await user.type(screen.getByLabelText("Find a recipe"), "soup");
    await user.click(await screen.findByRole("button", { name: "Add Soup" }));
    expect(placeRecipe).toHaveBeenCalled();
    await user.type(screen.getByLabelText("Title", { selector: "#note-title" }), "Salad");
    await user.click(screen.getByRole("button", { name: "Save note" }));
    expect(placeNote).toHaveBeenCalled();
    await user.clear(screen.getByLabelText("Title", { selector: "#title-meal-1" }));
    await user.type(screen.getByLabelText("Title", { selector: "#title-meal-1" }), "Chili");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(editEntry).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Move" }));
    expect(moveEntry).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(removeEntry).toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Open recipe" }).getAttribute("href")).toBe("/recipes/b");
  });

  test("stacks a recipe photo above the wrapping search result name", async () => {
    const user = userEvent.setup();
    const title = "Slow cooker chicken tortilla soup";
    searchRecipes.mockResolvedValue([
      {
        id: "b",
        title,
        course: null,
        photoPath: "/photos/soup.webp",
        totalMinutes: null,
        hasMushrooms: false,
      },
      { id: "c", title: "Chili", course: null, photoPath: null, totalMinutes: null, hasMushrooms: false },
    ]);
    render(
      <SlotSheet
        slot={{ planDate: "2026-12-18", mealType: "dinner" }}
        entries={[]}
        filters={filters}
        onClose={() => undefined}
      />,
    );
    await user.type(screen.getByLabelText("Find a recipe"), "s");
    const soup = await screen.findByRole("button", { name: `Add ${title}` });
    const chili = screen.getByRole("button", { name: "Add Chili" });
    const photo = soup.querySelector("img");
    const name = soup.querySelector("span.min-w-0");
    expect(soup.className).toContain("min-h-11");
    expect(soup.className).toContain("grid");
    expect(soup.className).toContain("w-full");
    expect(soup.className).toContain("overflow-hidden");
    expect(photo?.getAttribute("src")).toBe("/photos/soup.webp");
    expect(photo?.parentElement?.className).toContain("w-full");
    expect(chili.querySelector(".h-28")?.className).toContain("w-full");
    expect(name?.textContent).toBe(title);
    expect(name?.className).toContain("whitespace-normal");
    expect(name?.className).toContain("break-words");
    expect(name?.className).not.toContain("line-clamp");
    expect(photo && name ? photo.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING : 0).toBeTruthy();
    const words = name?.querySelectorAll("span") ?? [];
    expect(words.length).toBe(title.split(/\s+/).length);
    for (const word of words) {
      expect(word.className).toContain("max-w-full");
      expect(word.className).toContain("truncate");
    }
    expect(chili.textContent).toContain("Chili");
    expect(chili.textContent).toContain("C");
    expect(chili.querySelector("img")).toBeNull();
  });

  test("shows a search failure", async () => {
    const user = userEvent.setup();
    searchRecipes.mockRejectedValue(new Error("down"));
    render(
      <SlotSheet
        slot={{ planDate: "2026-12-18", mealType: "lunch" }}
        entries={[]}
        filters={filters}
        onClose={() => undefined}
      />,
    );
    await user.type(screen.getByLabelText("Find a recipe"), "soup");
    expect(await screen.findByText("Search failed.")).toBeTruthy();
  });

  test("shows searching copy and ignores a second save while the first is in flight", async () => {
    const user = userEvent.setup();
    let finishSearch: ((cards: { id: string; title: string; course: null; photoPath: null; totalMinutes: null; hasMushrooms: false }[]) => void) | undefined;
    searchRecipes.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSearch = resolve;
        }),
    );
    let finishSave: ((value: { ok: true; change: { kind: "insert"; planDate: string; mealType: "dinner"; recipeId: null; title: string; notes: string; sortOrder: number } }) => void) | undefined;
    vi.mocked(placeNote).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishSave = resolve;
        }),
    );
    render(
      <SlotSheet
        slot={{ planDate: "2026-12-18", mealType: "dinner" }}
        entries={[]}
        filters={filters}
        onClose={() => undefined}
      />,
    );
    await user.type(screen.getByLabelText("Find a recipe"), "soup");
    expect(await screen.findByText("Searching recipes.")).toBeTruthy();
    await waitFor(() => expect(searchRecipes).toHaveBeenCalled());
    finishSearch?.([]);
    await waitFor(() => expect(screen.getByText("No recipes matched.")).toBeTruthy());
    await user.type(screen.getByLabelText("Title", { selector: "#note-title" }), "Salad");
    const save = screen.getByRole("button", { name: "Save note" });
    save.click();
    save.click();
    expect(await screen.findByRole("button", { name: "Saving" })).toHaveProperty("disabled", true);
    expect(placeNote).toHaveBeenCalledTimes(1);
    finishSave?.({
      ok: true,
      change: {
        kind: "insert",
        planDate: "2026-12-18",
        mealType: "dinner",
        recipeId: null,
        title: "Salad",
        notes: "",
        sortOrder: 0,
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save note" })).toHaveProperty("disabled", false));
  });

  test("blurs the focused field before closing the sheet", () => {
    render(
      <SlotSheet
        slot={{ planDate: "2026-12-18", mealType: "dinner" }}
        entries={[]}
        filters={filters}
        onClose={() => undefined}
      />,
    );
    const input = screen.getByLabelText("Find a recipe");
    input.focus();
    const order: string[] = [];
    const blur = input.blur.bind(input);
    input.blur = () => {
      order.push("blur");
      blur();
    };
    const dialog = document.getElementById("slot-sheet");
    expect(dialog).toBeInstanceOf(HTMLDialogElement);
    if (!(dialog instanceof HTMLDialogElement)) return;
    const close = dialog.close.bind(dialog);
    dialog.close = () => {
      order.push("close");
      close();
    };
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(order[0]).toBe("blur");
    expect(order).toContain("close");
  });
});
