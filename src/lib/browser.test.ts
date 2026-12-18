import { afterEach, describe, expect, test, vi } from "vitest";
import { createBrowserSupabase } from "@/lib/browser";

const createBrowserClient = vi.hoisted(() => vi.fn(() => ({ kind: "browser" })));

vi.mock("@supabase/ssr", () => ({
  createBrowserClient,
}));

const original = { ...process.env };

afterEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = original.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = original.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  createBrowserClient.mockClear();
});

describe("createBrowserSupabase", () => {
  test("builds a persisted browser client from the public env", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable";
    expect(createBrowserSupabase()).toEqual({ kind: "browser" });
    expect(createBrowserClient).toHaveBeenCalledWith("https://example.supabase.co", "publishable", {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: true,
      },
    });
  });
});
