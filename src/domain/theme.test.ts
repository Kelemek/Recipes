import { describe, expect, test } from "vitest";
import { parseTheme, themeCookie, THEME_COOKIE } from "@/domain/theme";

describe("theme", () => {
  test("keeps paper and night and treats anything else as paper", () => {
    expect(parseTheme("paper")).toBe("paper");
    expect(parseTheme("night")).toBe("night");
    expect(parseTheme("dark")).toBe("paper");
    expect(parseTheme(null)).toBe("paper");
    expect(parseTheme(undefined)).toBe("paper");
  });

  test("stores the choice in a readable cookie", () => {
    expect(themeCookie("night")).toBe(`${THEME_COOKIE}=night; Path=/; Max-Age=${400 * 24 * 60 * 60}; SameSite=Lax`);
    expect(themeCookie("paper")).toContain("larson-theme=paper");
  });
});
