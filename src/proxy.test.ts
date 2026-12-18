import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const createServerClient = vi.hoisted(() => vi.fn());

vi.mock("@supabase/ssr", () => ({
  createServerClient,
}));

const original = { ...process.env };

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable";
  createServerClient.mockReset();
});

afterEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = original.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = original.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
});

function mockAuth(input: {
  signedIn: boolean;
  cookiesToSet?: { name: string; value: string; options: { sameSite?: boolean | "lax" | "strict" | "none" | string } }[];
}) {
  createServerClient.mockImplementation(
    (
      _url: string,
      _key: string,
      options: {
        cookies: {
          getAll: () => { name: string; value: string }[];
          setAll: (
            cookies: { name: string; value: string; options: { sameSite?: boolean | "lax" | "strict" | "none" | string } }[],
            headers: Record<string, string>,
          ) => void;
        };
      },
    ) => {
      options.cookies.getAll();
      if (input.cookiesToSet) {
        options.cookies.setAll(input.cookiesToSet, { "cache-control": "private" });
        options.cookies.setAll(input.cookiesToSet, { "cache-control": "private" });
      }
      return {
        auth: {
          getClaims: async () =>
            input.signedIn
              ? { data: { claims: { sub: "user-1" } }, error: null }
              : { data: null, error: { message: "no session" } },
        },
      };
    },
  );
}

describe("proxy", () => {
  test("sends a signed-out cook to login and keeps the next path", async () => {
    mockAuth({ signedIn: false });
    const response = await proxy(new NextRequest("https://recipes.example/plan?view=week"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://recipes.example/login?next=%2Fplan%3Fview%3Dweek");
  });

  test("lets a signed-out cook open login and renews a signed-in session cookie", async () => {
    mockAuth({ signedIn: false });
    const login = await proxy(new NextRequest("https://recipes.example/login"));
    expect(login.status).toBe(200);

    mockAuth({
      signedIn: true,
      cookiesToSet: [{ name: "sb-ref-auth-token", value: "fresh", options: { sameSite: "lax", path: "/" } as never }],
    });
    const request = new NextRequest("https://recipes.example/plan");
    request.cookies.set("sb-ref-auth-token", "stale");
    request.cookies.set("sb-ref-auth-token.1", "chunk");
    const signedIn = await proxy(request);
    expect(signedIn.status).toBe(200);
    expect(signedIn.cookies.get("sb-ref-auth-token")?.value).toBe("fresh");
    expect(signedIn.headers.get("cache-control")).toBe("private");
  });
});
