import { describe, expect, test } from "vitest";
import {
  LEGACY_THEME_COOKIE,
  parseThemeChoice,
  resolveTheme,
  THEME_STORAGE_KEY,
  themeBootScript,
} from "@/domain/theme";

describe("theme", () => {
  test("keeps paper and night and treats anything else as system", () => {
    expect(parseThemeChoice("paper")).toBe("paper");
    expect(parseThemeChoice("night")).toBe("night");
    expect(parseThemeChoice("system")).toBe("system");
    expect(parseThemeChoice("dark")).toBe("system");
    expect(parseThemeChoice(null)).toBe("system");
    expect(parseThemeChoice(undefined)).toBe("system");
  });

  test("follows the system appearance unless paper or night was chosen", () => {
    expect(resolveTheme("system", true)).toBe("night");
    expect(resolveTheme("system", false)).toBe("paper");
    expect(resolveTheme("paper", true)).toBe("paper");
    expect(resolveTheme("night", false)).toBe("night");
  });

  test("boot script reads local storage and drops the old cookie", () => {
    const script = themeBootScript();
    expect(script).toContain(JSON.stringify(THEME_STORAGE_KEY));
    expect(script).toContain("prefers-color-scheme: dark");
    expect(script).toContain(`${LEGACY_THEME_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`);
    expect(script.startsWith("(function(){")).toBe(true);
    expect(script.endsWith("})();")).toBe(true);
  });
});
