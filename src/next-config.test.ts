import { afterEach, describe, expect, test } from "vitest";
import nextConfig from "../next.config";

const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

afterEach(() => {
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
});

describe("photo rewrite fallback", () => {
  test("keeps the storage rewrite behind the photo route", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    const rules = await nextConfig.rewrites?.();
    expect(rules).toEqual({
      beforeFiles: [],
      afterFiles: [],
      fallback: [
        {
          source: "/photos/:path*",
          destination: "https://example.supabase.co/storage/v1/object/public/recipe-photos/:path*",
        },
      ],
    });
  });
});
