/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RecipeIngredients } from "@/components/recipe-ingredients";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/recipes/soup",
  useRouter: () => ({ replace, refresh: vi.fn(), push: vi.fn() }),
}));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  replace.mockReset();
  window.history.replaceState({}, "", "/recipes/soup");
});

afterEach(() => {
  cleanup();
});

const ingredients = ["1/2 cup flour", "For the sauce:", "Salt to taste"];

describe("RecipeIngredients", () => {
  test("shows a servings pill and keeps the original list at 1x", () => {
    render(<RecipeIngredients ingredients={ingredients} servings={4} initialSearch="" />);
    expect(screen.getByRole("heading", { name: "Ingredients" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Serving 4" })).toBeTruthy();
    expect(screen.getByText("1/2 cup flour")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });

  test("shows Scale 1x when servings are missing or one", () => {
    render(<RecipeIngredients ingredients={ingredients} servings={1} initialSearch="" />);
    expect(screen.getByRole("button", { name: "Scale 1x" })).toBeTruthy();
    cleanup();
    render(<RecipeIngredients ingredients={ingredients} servings={null} initialSearch="" />);
    expect(screen.getByRole("button", { name: "Scale 1x" })).toBeTruthy();
  });

  test("applies a servings scale, highlights the quantity, writes the URL, and resets", async () => {
    const user = userEvent.setup();
    render(<RecipeIngredients ingredients={ingredients} servings={4} initialSearch="" />);
    await user.click(screen.getByRole("button", { name: "Serving 4" }));
    expect(screen.getByRole("heading", { name: "⇅ Scale Recipe" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "2x" }));
    await user.click(screen.getByRole("button", { name: "✓ Apply" }));
    expect(screen.getByRole("button", { name: "Serving 8" })).toBeTruthy();
    expect(
      screen.getByText((_, element) => element?.textContent === "scaled from 4 → 8"),
    ).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText("cup flour")).toBeTruthy();
    expect(screen.getByText("For the sauce:")).toBeTruthy();
    expect(screen.getByText("Salt to taste")).toBeTruthy();
    expect(replace).toHaveBeenCalledWith("/recipes/soup?servings=8", { scroll: false });
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("button", { name: "Serving 4" })).toBeTruthy();
    expect(screen.getByText("1/2 cup flour")).toBeTruthy();
    expect(replace).toHaveBeenCalledWith("/recipes/soup", { scroll: false });
  });

  test("applies a multiplier from the URL and from the panel", async () => {
    const user = userEvent.setup();
    render(<RecipeIngredients ingredients={["1/2 cup flour"]} servings={1} initialSearch="?scale=0.5" />);
    expect(screen.getByRole("button", { name: "0.5x" })).toBeTruthy();
    expect(screen.getByText((_, element) => element?.textContent === "scaled to 0.5x")).toBeTruthy();
    expect(screen.getByText("1/4")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "0.5x" }));
    await user.click(screen.getByRole("button", { name: "Increase" }));
    await user.click(screen.getByRole("button", { name: "✓ Apply" }));
    expect(replace).toHaveBeenCalledWith("/recipes/soup?scale=0.75", { scroll: false });
  });

  test("closes without applying and applies with Enter", async () => {
    const user = userEvent.setup();
    render(<RecipeIngredients ingredients={ingredients} servings={4} initialSearch="" />);
    await user.click(screen.getByRole("button", { name: "Serving 4" }));
    await user.click(screen.getByRole("button", { name: "2x" }));
    await user.click(screen.getByRole("button", { name: "✕ Close" }));
    expect(screen.getByRole("button", { name: "Serving 4" })).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Serving 4" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Serving 4" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Serving 4" }));
    await user.click(screen.getByRole("button", { name: "Increase" }));
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Serving 5" })).toBeTruthy();
  });

  test("highlights a preset only on an exact factor match", async () => {
    const user = userEvent.setup();
    render(<RecipeIngredients ingredients={ingredients} servings={4} initialSearch="" />);
    await user.click(screen.getByRole("button", { name: "Serving 4" }));
    expect(screen.getByRole("button", { name: "1x" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "2x" }).getAttribute("aria-pressed")).toBe("false");
    await user.click(screen.getByRole("button", { name: "Increase" }));
    expect(screen.getByRole("button", { name: "1x" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "2x" }).getAttribute("aria-pressed")).toBe("false");
  });

  test("steps down, types a value, and applies the half preset", async () => {
    const user = userEvent.setup();
    render(<RecipeIngredients ingredients={ingredients} servings={4} initialSearch="" />);
    await user.click(screen.getByRole("button", { name: "Serving 4" }));
    await user.click(screen.getByRole("button", { name: "Decrease" }));
    expect(screen.getByLabelText("Servings")).toHaveProperty("value", "3");
    await user.clear(screen.getByLabelText("Servings"));
    await user.type(screen.getByLabelText("Servings"), "6");
    await user.click(screen.getByRole("button", { name: "0.5x" }));
    expect(screen.getByLabelText("Servings")).toHaveProperty("value", "2");
    await user.click(screen.getByRole("button", { name: "✓ Apply" }));
    expect(screen.getByRole("button", { name: "Serving 2" })).toBeTruthy();
  });

  test("syncs applied scale from the URL on popstate", async () => {
    render(<RecipeIngredients ingredients={ingredients} servings={4} initialSearch="" />);
    window.history.replaceState({}, "", "/recipes/soup?servings=8");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Serving 8" })).toBeTruthy());
  });

  test("blurs the servings field before closing the scale dialog", async () => {
    const user = userEvent.setup();
    render(<RecipeIngredients ingredients={ingredients} servings={4} initialSearch="" />);
    await user.click(screen.getByRole("button", { name: "Serving 4" }));
    const input = screen.getByLabelText("Servings");
    input.focus();
    const order: string[] = [];
    const blur = input.blur.bind(input);
    input.blur = () => {
      order.push("blur");
      blur();
    };
    const dialog = input.closest("dialog");
    expect(dialog).toBeInstanceOf(HTMLDialogElement);
    if (!(dialog instanceof HTMLDialogElement)) return;
    const close = dialog.close.bind(dialog);
    dialog.close = () => {
      order.push("close");
      close();
    };
    fireEvent.keyDown(input, { key: "Escape" });
    expect(order[0]).toBe("blur");
    expect(order).toContain("close");
    expect(dialog.open).toBe(false);
  });
});
