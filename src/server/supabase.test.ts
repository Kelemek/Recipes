import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createClient } from "@/server/supabase";

const cookies = vi.hoisted(() => ({
  getAll: vi.fn(() => [{ name: "sb-ref-auth-token", value: "token" }]),
  set: vi.fn(),
}));
const headers = vi.hoisted(() => ({
  get: vi.fn(() => "https"),
}));
const createServerClient = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  cookies: async () => cookies,
  headers: async () => headers,
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient,
}));

const original = { ...process.env };

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable";
  cookies.getAll.mockClear();
  cookies.set.mockReset();
  headers.get.mockReturnValue("https");
  createServerClient.mockReset();
  createServerClient.mockImplementation((_url: string, _key: string, options: {
    cookies: {
      getAll: () => unknown;
      setAll: (cookies: { name: string; value: string; options: object }[], headers: object) => void;
    };
  }) => {
    options.cookies.getAll();
    options.cookies.setAll([{ name: "sb-ref-auth-token", value: "fresh", options: { path: "/" } }], {});
    return { kind: "server" };
  });
});

afterEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = original.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = original.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
});

describe("createClient", () => {
  test("reads request cookies and writes a renewed session cookie", async () => {
    expect(await createClient()).toEqual({ kind: "server" });
    expect(cookies.getAll).toHaveBeenCalled();
    expect(cookies.set).toHaveBeenCalledWith("sb-ref-auth-token", "fresh", { path: "/" });
    expect(createServerClient.mock.calls[0]?.[2]).toMatchObject({
      cookieOptions: { secure: true, httpOnly: true },
    });
  });

  test("ignores a cookie write from a Server Component", async () => {
    cookies.set.mockImplementation(() => {
      throw new Error("Cookies can only be modified in a Server Action");
    });
    await expect(createClient()).resolves.toEqual({ kind: "server" });
  });
});
