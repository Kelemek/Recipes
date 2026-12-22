import { describe, expect, test } from "vitest";
import {
  appliedScaleFromSearch,
  clampMultiplier,
  clampServings,
  defaultAppliedScale,
  formatCulinary,
  isUnscaled,
  parseScaleParam,
  parseServingsParam,
  presetServings,
  recipeScaleHref,
  recipeSearchFromParams,
  roundCulinary,
  scaleBannerText,
  scaleFactor,
  scaleIngredientLine,
  scaleIngredientLines,
  scaleModeForServings,
  scalePillLabel,
} from "@/domain/recipe-scale";

describe("scale mode and URL", () => {
  test("uses servings mode only when the recipe serves two or more", () => {
    expect(scaleModeForServings(4)).toBe("servings");
    expect(scaleModeForServings(2)).toBe("servings");
    expect(scaleModeForServings(1)).toBe("multiplier");
    expect(scaleModeForServings(null)).toBe("multiplier");
    expect(defaultAppliedScale(4)).toEqual({ mode: "servings", servings: 4 });
    expect(defaultAppliedScale(1)).toEqual({ mode: "multiplier", factor: 1 });
    expect(defaultAppliedScale(null)).toEqual({ mode: "multiplier", factor: 1 });
  });

  test("reads servings or scale from the query and ignores the other mode", () => {
    expect(appliedScaleFromSearch(4, "?servings=8")).toEqual({ mode: "servings", servings: 8 });
    expect(appliedScaleFromSearch(4, "scale=2")).toEqual({ mode: "servings", servings: 4 });
    expect(appliedScaleFromSearch(1, "?scale=0.5")).toEqual({ mode: "multiplier", factor: 0.5 });
    expect(appliedScaleFromSearch(null, "?servings=8")).toEqual({ mode: "multiplier", factor: 1 });
    expect(appliedScaleFromSearch(4, "?servings=0")).toEqual({ mode: "servings", servings: 4 });
    expect(appliedScaleFromSearch(1, "?scale=0.1")).toEqual({ mode: "multiplier", factor: 1 });
  });

  test("writes the matching param and drops it at 1x", () => {
    expect(recipeScaleHref("/recipes/a", "", 4, { mode: "servings", servings: 8 })).toBe(
      "/recipes/a?servings=8",
    );
    expect(recipeScaleHref("/recipes/a", "?servings=8", 4, { mode: "servings", servings: 4 })).toBe(
      "/recipes/a",
    );
    expect(recipeScaleHref("/recipes/a", "", 1, { mode: "multiplier", factor: 0.5 })).toBe(
      "/recipes/a?scale=0.5",
    );
    expect(recipeScaleHref("/recipes/a", "?scale=2&q=soup", null, { mode: "multiplier", factor: 1 })).toBe(
      "/recipes/a?q=soup",
    );
    expect(recipeSearchFromParams(undefined)).toBe("");
    expect(recipeSearchFromParams({ servings: "8", q: ["soup"] })).toBe("?servings=8&q=soup");
  });

  test("parses only valid servings and scale values", () => {
    expect(parseServingsParam("6")).toBe(6);
    expect(parseServingsParam("6.5")).toBeNull();
    expect(parseServingsParam("")).toBeNull();
    expect(parseScaleParam("0.25")).toBe(0.25);
    expect(parseScaleParam("nope")).toBeNull();
    expect(clampServings(0)).toBe(1);
    expect(clampServings(2.6)).toBe(3);
    expect(clampMultiplier(0.1)).toBe(0.25);
    expect(clampMultiplier(1.3)).toBe(1.25);
    expect(presetServings(4, 0.5)).toBe(2);
    expect(presetServings(3, 0.5)).toBe(2);
  });
});

describe("pill and banner copy", () => {
  test("labels servings and multiplier pills and banners", () => {
    expect(scalePillLabel(4, { mode: "servings", servings: 4 })).toBe("Serving 4");
    expect(scalePillLabel(4, { mode: "servings", servings: 8 })).toBe("Serving 8");
    expect(scalePillLabel(1, { mode: "multiplier", factor: 1 })).toBe("Scale 1x");
    expect(scalePillLabel(null, { mode: "multiplier", factor: 0.5 })).toBe("0.5x");
    expect(scaleBannerText(4, { mode: "servings", servings: 4 })).toBeNull();
    expect(scaleBannerText(4, { mode: "servings", servings: 8 })).toBe("scaled from 4 → 8");
    expect(scaleBannerText(1, { mode: "multiplier", factor: 2 })).toBe("scaled to 2x");
    expect(isUnscaled(4, { mode: "servings", servings: 4 })).toBe(true);
    expect(scaleFactor(4, { mode: "servings", servings: 8 })).toBe(2);
    expect(scaleFactor(null, { mode: "multiplier", factor: 0.5 })).toBe(0.5);
  });
});

describe("culinary rounding", () => {
  test("rounds 1/2 at 29/24 to 5/8", () => {
    expect(roundCulinary(0.5 * (29 / 24))).toBe(5 / 8);
    expect(formatCulinary(5 / 8)).toBe("5/8");
    expect(scaleIngredientLine("1/2 cup flour", 29 / 24)).toEqual({
      text: "5/8 cup flour",
      quantity: "5/8",
      rest: " cup flour",
      scaled: true,
    });
  });

  test("formats mixed numbers on the eighth grid", () => {
    expect(formatCulinary(1.5)).toBe("1 1/2");
    expect(formatCulinary(2)).toBe("2");
    expect(formatCulinary(0.25)).toBe("1/4");
  });
});

describe("scaleIngredientLine", () => {
  test("leaves the original line at 1x", () => {
    expect(scaleIngredientLine("1/2 cup flour", 1)).toEqual({
      text: "1/2 cup flour",
      quantity: null,
      rest: "1/2 cup flour",
      scaled: false,
    });
  });

  test("scales whole, decimal, ASCII fraction, mixed, and unicode quantities", () => {
    expect(scaleIngredientLine("2 cups flour", 2).text).toBe("4 cups flour");
    expect(scaleIngredientLine("1.5 cups milk", 2).text).toBe("3 cups milk");
    expect(scaleIngredientLine("1/2 teaspoon salt", 2).text).toBe("1 teaspoon salt");
    expect(scaleIngredientLine("1 1/2 cups milk", 2).text).toBe("3 cups milk");
    expect(scaleIngredientLine("1 ½ cups milk", 2).text).toBe("3 cups milk");
    expect(scaleIngredientLine("2¼ cups flour", 2).text).toBe("4 1/2 cups flour");
    expect(scaleIngredientLine("½ cup sugar", 2).text).toBe("1 cup sugar");
    expect(scaleIngredientLine("¾ cup sugar", 2).text).toBe("1 1/2 cup sugar");
    expect(scaleIngredientLine("7-1/2 cups flour", 2).text).toBe("15 cups flour");
  });

  test("scales both bounds of a range and keeps the separator", () => {
    expect(scaleIngredientLine("2-3 cloves garlic", 2).text).toBe("4-6 cloves garlic");
    expect(scaleIngredientLine("1 to 2 tablespoons oil", 2).text).toBe("2 to 4 tablespoons oil");
    expect(scaleIngredientLine("1/2–1 teaspoon cayenne", 2).text).toBe("1–2 teaspoon cayenne");
    expect(scaleIngredientLine("8–10 apples", 0.5).text).toBe("4–5 apples");
  });

  test("scales only the leading quantity and leaves parentheticals", () => {
    expect(scaleIngredientLine("2 (14 oz) cans tomatoes", 2).text).toBe("4 (14 oz) cans tomatoes");
    expect(scaleIngredientLine("1/2 cup (1 stick) butter", 2).text).toBe("1 cup (1 stick) butter");
    expect(scaleIngredientLine("1 package (3 ounces) cream cheese", 2).quantity).toBe("2");
  });

  test("skips section headers and lines with no leading quantity", () => {
    expect(scaleIngredientLine("For the sauce:", 2).scaled).toBe(false);
    expect(scaleIngredientLine("Apple Cider Vinaigrette Ingredients*:", 2).text).toBe(
      "Apple Cider Vinaigrette Ingredients*:",
    );
    expect(scaleIngredientLine("Salt to taste", 2).scaled).toBe(false);
    expect(scaleIngredientLine("tortillas", 2).text).toBe("tortillas");
    expect(scaleIngredientLine("2", 2).text).toBe("4");
    expect(scaleIngredientLine("1/2 cup flour", Number.NaN).scaled).toBe(false);
    expect(roundCulinary(-1)).toBe(0);
    expect(formatCulinary(0)).toBe("0");
    expect(scaleIngredientLines(["1 cup milk", "Salt to taste"], 2).map((line) => line.text)).toEqual([
      "2 cup milk",
      "Salt to taste",
    ]);
  });
});
