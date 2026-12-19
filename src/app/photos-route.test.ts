import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/photos/[...path]/route";
import { RECIPE_PHOTO_CACHE_CONTROL } from "@/domain/photos";

const fetchMock = vi.fn();

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "ci-publishable-key";
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("recipe photo route", () => {
  test("serves a stored photo with a long public cache", async () => {
    fetchMock.mockResolvedValue(
      new Response("webp-bytes", { status: 200, headers: { "content-type": "image/webp" } }),
    );
    const response = await GET(new Request("http://recipes.local/photos/soup.webp"), {
      params: Promise.resolve({ path: ["soup.webp"] }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toBe(RECIPE_PHOTO_CACHE_CONTROL);
    expect(await response.text()).toBe("webp-bytes");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/storage/v1/object/public/recipe-photos/soup.webp",
      { redirect: "manual" },
    );
  });

  test("does not cache a missing photo or a bad path", async () => {
    fetchMock.mockResolvedValue(new Response("missing", { status: 404 }));
    const missing = await GET(new Request("http://recipes.local/photos/gone.webp"), {
      params: Promise.resolve({ path: ["gone.webp"] }),
    });
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");

    const bad = await GET(new Request("http://recipes.local/photos/../secret"), {
      params: Promise.resolve({ path: ["..", "secret"] }),
    });
    expect(bad.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
