/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import KitchenLoading from "@/app/(kitchen)/loading";

afterEach(() => {
  cleanup();
});

describe("kitchen loading", () => {
  test("shows a warm skeleton while a kitchen page loads", () => {
    const { container } = render(<KitchenLoading />);
    expect(screen.getByText("Loading the kitchen.")).toBeTruthy();
    expect(container.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(3);
    expect(container.innerHTML).toContain("bg-card");
    expect(container.innerHTML).toContain("bg-ink/10");
  });
});
