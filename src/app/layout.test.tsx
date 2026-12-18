/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import RootLayout from "@/app/layout";

const hasSession = vi.hoisted(() => vi.fn(async () => true));

vi.mock("@/server/session", () => ({ hasSession }));
vi.mock("next/font/google", () => ({
  Fraunces: () => ({ variable: "font-fraunces" }),
  Source_Sans_3: () => ({ variable: "font-source" }),
}));
vi.mock("@/app/globals.css", () => ({}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  hasSession.mockReset();
  hasSession.mockResolvedValue(true);
});

describe("RootLayout", () => {
  test("shows the header only for a signed-in cook", async () => {
    render(await RootLayout({ children: <p>Kitchen</p> }));
    expect(screen.getByText("Kitchen")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Larson recipes" })).toBeTruthy();
    cleanup();
    hasSession.mockResolvedValue(false);
    render(await RootLayout({ children: <p>Sign in</p> }));
    expect(screen.getByText("Sign in")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Larson recipes" })).toBeNull();
  });
});
