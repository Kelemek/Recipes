import { describe, expect, test } from "vitest";
import { GROCERY_NAME_MAX } from "@/domain/grocery";
import {
  USDA_QUERY_MAX,
  cleanUsdaHits,
  decideUsdaSearch,
  parseUsdaFoodList,
  usdaGroceryLine,
  usdaSearchError,
  usdaSearchMessage,
  usdaSearchUrl,
  type UsdaFood,
} from "@/domain/usda";

function hit(partial: {
  description: string;
  brandName?: string;
  brandOwner?: string;
  packageWeight?: string;
}): Record<string, string> {
  return {
    description: partial.description,
    ...(partial.brandName ? { brandName: partial.brandName } : {}),
    ...(partial.brandOwner ? { brandOwner: partial.brandOwner } : {}),
    ...(partial.packageWeight ? { packageWeight: partial.packageWeight } : {}),
  };
}

describe("cleanUsdaHits", () => {
  test("decodes entities, title-cases shouting names, and keeps known brands and units", () => {
    const items = cleanUsdaHits({
      foods: [
        hit({
          description: "GOOD &amp; GATHER SALSA&#8482;",
          brandName: "GOOD &AMP; GATHER",
          packageWeight: "16 OZ",
        }),
        hit({ description: "GREAT VALUE WHOLE MILK", brandName: "GREAT VALUE", packageWeight: "1 GAL" }),
        hit({ description: "KRAFT, MACARONI &amp; CHEESE", brandName: "KRAFT", packageWeight: "8 OZ" }),
        hit({ description: "M&M PEANUTS", brandName: "M&M", packageWeight: "12 CT" }),
        hit({ description: "BEEF 1 LB", packageWeight: "1 LB" }),
        hit({ description: "EGGS 12 CT", packageWeight: "12 CT" }),
        hit({ description: "OZARK CHEESE", brandName: "OZARK" }),
      ],
    });

    expect(items).toEqual([
      { name: "Salsa", brand: "Good & Gather", packageSize: "16 oz" },
      { name: "Whole Milk", brand: "Great Value", packageSize: "1 gal" },
      { name: "Macaroni & Cheese", brand: "Kraft", packageSize: "8 oz" },
      { name: "Peanuts", brand: "M&M", packageSize: "12 ct" },
      { name: "Beef 1 lb", brand: null, packageSize: "1 lb" },
      { name: "Eggs 12 ct", brand: null, packageSize: "12 ct" },
      { name: "Cheese", brand: "Ozark", packageSize: null },
    ]);
  });

  test("preserves mixed-case names and still lowers a package unit", () => {
    expect(
      cleanUsdaHits({
        foods: [
          hit({ description: "Organic Valley Whole Milk", brandName: "Organic Valley" }),
          hit({ description: "Cheese, cheddar" }),
          hit({ description: "Organic Valley 8 OZ", packageWeight: "8 OZ" }),
        ],
      }),
    ).toEqual([
      { name: "Whole Milk", brand: "Organic Valley", packageSize: null },
      { name: "Cheese, cheddar", brand: null, packageSize: null },
      { name: "Organic Valley 8 oz", brand: null, packageSize: "8 oz" },
    ]);
  });

  test("drops company-only owners, blank names, and duplicate products", () => {
    const items = cleanUsdaHits({
      foods: [
        hit({ description: "CHEESE, CHEDDAR", brandName: "KRAFT", packageWeight: "8 OZ" }),
        hit({ description: "CHEDDAR CHEESE", brandName: "Kraft", packageWeight: "8 oz/227 g" }),
        hit({ description: "KRAFT, MACARONI & CHEESE DINNER", brandName: "KRAFT" }),
        hit({
          description: "KRAFT MACARONI & CHEESE DINNER, 8.5 OZ",
          brandName: "KRAFT",
          packageWeight: "8.5 oz",
        }),
        hit({ description: "CHEDDAR", brandName: "GREAT VALUE", packageWeight: "8 OZ" }),
        hit({ description: "CHEDDAR", brandName: "KRAFT", packageWeight: "16 OZ" }),
        hit({ description: "SOUP", brandOwner: "Kraft Heinz Foods Company" }),
        hit({ description: "   " }),
        { description: 4 },
        null,
      ],
    });

    expect(items.map((item) => usdaGroceryLine(item))).toEqual([
      "Kraft Cheese, Cheddar, 8 oz",
      "Kraft Macaroni & Cheese Dinner, 8.5 oz",
      "Great Value Cheddar, 8 oz",
      "Kraft Cheddar, 16 oz",
      "Soup",
    ]);
  });

  test("keeps a double-encoded entity and a gram-ounce package readable", () => {
    const items = cleanUsdaHits({
      foods: [hit({ description: "CHEDDAR &amp;#8482;", brandName: "MONTAMORE", packageWeight: "198 G/7 OZ" })],
    });
    expect(items).toEqual([{ name: "Cheddar", brand: "Montamore", packageSize: "198 g/7 oz" }]);
  });
});

describe("usdaGroceryLine", () => {
  test("adds a missing brand and size, and skips ones already in the name", () => {
    const food: UsdaFood = { name: "Macaroni & Cheese", brand: "Kraft", packageSize: "8.5 oz" };
    expect(usdaGroceryLine(food)).toBe("Kraft Macaroni & Cheese, 8.5 oz");
    expect(usdaGroceryLine({ ...food, name: "Kraft Macaroni & Cheese, 8.5 oz" })).toBe(
      "Kraft Macaroni & Cheese, 8.5 oz",
    );
    expect(usdaGroceryLine({ name: "18 oz Cheddar", brand: null, packageSize: "8 oz" })).toBe("18 oz Cheddar, 8 oz");
  });

  test("stops at the grocery name limit", () => {
    const line = usdaGroceryLine({ name: "a".repeat(GROCERY_NAME_MAX + 20), brand: null, packageSize: null });
    expect(line.length).toBeLessThanOrEqual(GROCERY_NAME_MAX);
  });
});

describe("decideUsdaSearch", () => {
  const foods = { foods: [hit({ description: "MILK", brandName: "KRAFT" })] };

  test("requires a signed-in caller and a short query before it trusts upstream data", () => {
    expect(decideUsdaSearch({ signedIn: false, query: "milk", upstream: { status: 200, body: foods } })).toEqual({
      status: 401,
      body: { error: usdaSearchMessage.signIn },
    });
    expect(decideUsdaSearch({ signedIn: true, query: "   ", upstream: null })).toEqual({
      status: 400,
      body: { error: usdaSearchMessage.blank },
    });
    expect(decideUsdaSearch({ signedIn: true, query: "a".repeat(USDA_QUERY_MAX + 1), upstream: null })).toEqual({
      status: 400,
      body: { error: usdaSearchMessage.long },
    });
  });

  test("maps rate limits, outages, and a cleaned hit list", () => {
    expect(decideUsdaSearch({ signedIn: true, query: "milk", upstream: null })).toEqual({
      status: 502,
      body: { error: usdaSearchMessage.failed },
    });
    expect(
      decideUsdaSearch({
        signedIn: true,
        query: "milk",
        upstream: { status: 403, body: { error: { code: "OVER_RATE_LIMIT", message: "Over rate limit." } } },
      }).status,
    ).toBe(429);
    expect(decideUsdaSearch({ signedIn: true, query: "milk", upstream: { status: 500, body: {} } }).status).toBe(502);
    expect(
      decideUsdaSearch({
        signedIn: true,
        query: "milk",
        upstream: { status: 500, body: { error: { message: "Please hydrate the cache" } } },
      }).status,
    ).toBe(502);
    expect(decideUsdaSearch({ signedIn: true, query: "milk", upstream: { status: 200, body: {} } }).status).toBe(502);
    const ok = decideUsdaSearch({ signedIn: true, query: " milk ", upstream: { status: 200, body: foods } });
    expect(ok).toEqual({ status: 200, body: { items: [{ name: "Milk", brand: "Kraft", packageSize: null }] } });
  });
});

describe("usda search wire format", () => {
  test("builds a FoodData Central search that requires every word", () => {
    const url = new URL(usdaSearchUrl("mac & cheese", "test-key"));
    expect(`${url.origin}${url.pathname}`).toBe("https://api.nal.usda.gov/fdc/v1/foods/search");
    expect(url.searchParams.get("query")).toBe("mac & cheese");
    expect(url.searchParams.get("requireAllWords")).toBe("true");
    expect(url.searchParams.get("api_key")).toBe("test-key");
    expect(url.searchParams.getAll("dataType")).toEqual(["Branded", "Foundation", "SR Legacy"]);
  });

  test("reads a result list and an error string", () => {
    const food: UsdaFood = { name: "Milk", brand: null, packageSize: "1 gal" };
    expect(parseUsdaFoodList({ items: [food, { name: " ", brand: null, packageSize: null }] })).toBeNull();
    expect(parseUsdaFoodList({ items: [food] })).toEqual([food]);
    expect(usdaSearchError({ error: " Sign in required. " })).toBe("Sign in required.");
    expect(usdaSearchError({ error: "" })).toBeNull();
    expect(usdaSearchError({ items: [] })).toBeNull();
  });
});
