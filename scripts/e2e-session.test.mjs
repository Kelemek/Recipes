import { describe, expect, test } from "vitest";
import { e2eLoginAllowed, readE2eCredentials } from "./e2e-session.mjs";

describe("e2e session helper", () => {
  test("reads credentials from env and refuses production password login", () => {
    expect(e2eLoginAllowed({ NODE_ENV: "test" })).toBe(true);
    expect(e2eLoginAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(() => readE2eCredentials({})).toThrow(/E2E login needs/);
    expect(
      readE2eCredentials({
        E2E_TEST_EMAIL: "cook@example.com",
        E2E_TEST_PASSWORD: "secret",
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable",
      }),
    ).toEqual({
      email: "cook@example.com",
      password: "secret",
      url: "https://example.supabase.co",
      key: "publishable",
    });
  });
});
