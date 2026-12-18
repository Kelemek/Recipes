import { describe, expect, test } from "vitest";
import { GROCERY_NAME_MAX } from "@/domain/grocery";
import {
  OPEN_FOOD_FACTS_USER_AGENT,
  decideOpenFoodFactsLookup,
  formatScannedProductName,
  groceryNameFromOpenFoodFacts,
  normalizeProductBarcode,
  openFoodFactsMessage,
  openFoodFactsProductUrl,
  parseOpenFoodFactsProduct,
  scannedProductFromResponse,
} from "@/domain/open-food-facts";

const upstream = (body: unknown) => ({ status: 200, body });

describe("normalizeProductBarcode", () => {
  test("keeps UPC and EAN digits, including a leading zero", () => {
    expect(normalizeProductBarcode(" 0012000161152 ")).toBe("0012000161152");
    expect(normalizeProductBarcode("0123-4567-8905")).toBe("012345678905");
    expect(normalizeProductBarcode("12345678")).toBe("12345678");
    expect(normalizeProductBarcode("123456")).toBe("123456");
    expect(normalizeProductBarcode("12345678901234")).toBe("12345678901234");
  });

  test("rejects letters and the wrong number of digits", () => {
    expect(normalizeProductBarcode("")).toBeNull();
    expect(normalizeProductBarcode("milk")).toBeNull();
    expect(normalizeProductBarcode("12345")).toBeNull();
    expect(normalizeProductBarcode("123456789")).toBeNull();
    expect(normalizeProductBarcode("12345678901")).toBeNull();
    expect(normalizeProductBarcode("123456789012345")).toBeNull();
    expect(normalizeProductBarcode("012345678905x")).toBeNull();
  });
});

describe("formatScannedProductName", () => {
  test("joins the brand and product name", () => {
    expect(formatScannedProductName("Kraft", "Macaroni & Cheese")).toBe("Kraft Macaroni & Cheese");
    expect(formatScannedProductName(null, "Bananas")).toBe("Bananas");
    expect(formatScannedProductName("Cheerios", "")).toBe("Cheerios");
  });

  test("does not repeat a brand the name already starts with", () => {
    expect(formatScannedProductName("Cheerios", "Cheerios Honey Nut")).toBe("Cheerios Honey Nut");
    expect(formatScannedProductName("Great Value", "great value whole milk")).toBe("great value whole milk");
    expect(formatScannedProductName("Kraft", "Kraft, Macaroni")).toBe("Kraft, Macaroni");
    expect(formatScannedProductName("Oat", "Oatmeal")).toBe("Oat Oatmeal");
  });

  test("clips a long line to the grocery name limit", () => {
    const line = formatScannedProductName(null, "a".repeat(GROCERY_NAME_MAX + 20));
    expect(line?.length).toBe(GROCERY_NAME_MAX);
    expect(formatScannedProductName("  ", "   ")).toBeNull();
  });

  test("adds a package quantity when the size is not already in the name", () => {
    expect(formatScannedProductName("Kraft", "Macaroni & Cheese", "206 g")).toBe(
      "Kraft Macaroni & Cheese (206 g)",
    );
    expect(formatScannedProductName(null, "Bananas", "1 bunch")).toBe("Bananas (1 bunch)");
    expect(formatScannedProductName("Kraft", "Macaroni & Cheese", null)).toBe("Kraft Macaroni & Cheese");
    expect(formatScannedProductName("Kraft", "Macaroni & Cheese", "   ")).toBe("Kraft Macaroni & Cheese");
  });

  test("does not repeat a size the name already contains", () => {
    expect(formatScannedProductName(null, "Whole Milk 1 gal", "1 gal")).toBe("Whole Milk 1 gal");
    expect(formatScannedProductName("Great Value", "Whole Milk 1gal", "1 GAL")).toBe("Great Value Whole Milk 1gal");
    expect(formatScannedProductName(null, "Sparkling Water 12oz", "12 oz")).toBe("Sparkling Water 12oz");
    expect(formatScannedProductName(null, "Sparkling Water 12 oz", "2 oz")).toBe("Sparkling Water 12 oz (2 oz)");
  });

  test("clips a line that would pass the limit once the quantity is added", () => {
    const suffix = " (500 g)";
    const fitting = "a".repeat(GROCERY_NAME_MAX - suffix.length);
    expect(formatScannedProductName(null, fitting, "500 g")).toBe(`${fitting}${suffix}`);
    const overflow = formatScannedProductName(null, "a".repeat(GROCERY_NAME_MAX), "500 g");
    expect(overflow).toBe("a".repeat(GROCERY_NAME_MAX));
  });
});

describe("parseOpenFoodFactsProduct", () => {
  test("reads the product name and the first brand", () => {
    expect(
      parseOpenFoodFactsProduct({
        status: 1,
        product: {
          brands: " Ben &amp; Jerry&#39;s , Unilever ",
          product_name: "Ben &amp; Jerry&#39;s  Ice   Cream™",
          generic_name: "Ice cream",
        },
      }),
    ).toEqual({
      brand: "Ben & Jerry's",
      name: "Ben & Jerry's Ice Cream",
      quantity: null,
    });
  });

  test("uses a later name field and treats a miss as no product", () => {
    expect(
      parseOpenFoodFactsProduct({
        status: 1,
        product: { product_name: "  ", product_name_en: "", generic_name: "Orange juice" },
      }),
    ).toEqual({ brand: null, name: "Orange juice", quantity: null });
    expect(parseOpenFoodFactsProduct({ status: 0, product: { product_name: "Missing" } })).toBeNull();
    expect(parseOpenFoodFactsProduct({ status: 1, product: {} })).toBeNull();
    expect(parseOpenFoodFactsProduct(null)).toBeNull();
  });

  test("formats a found product without duplicating the brand", () => {
    expect(
      groceryNameFromOpenFoodFacts({
        status: 1,
        product: { brands: "Cheerios", product_name: "Cheerios Honey Nut" },
      }),
    ).toBe("Cheerios Honey Nut");
    expect(
      groceryNameFromOpenFoodFacts({
        status: 1,
        product: { brands: "Kraft", product_name: "Macaroni & Cheese", quantity: "206 g" },
      }),
    ).toBe("Kraft Macaroni & Cheese (206 g)");
  });
});

describe("decideOpenFoodFactsLookup", () => {
  test("rejects a signed-out caller and a bad barcode before any upstream body", () => {
    expect(decideOpenFoodFactsLookup({ signedIn: false, barcode: "0012000161152", upstream: null })).toEqual({
      status: 401,
      body: { error: openFoodFactsMessage.signIn },
    });
    expect(decideOpenFoodFactsLookup({ signedIn: true, barcode: "nope", upstream: null })).toEqual({
      status: 400,
      body: { error: openFoodFactsMessage.invalid },
    });
  });

  test("returns the grocery name, a miss, a busy lookup, or a failure", () => {
    expect(
      decideOpenFoodFactsLookup({
        signedIn: true,
        barcode: "0012000161152",
        upstream: upstream({ status: 1, product: { brands: "Kraft", product_name: "Macaroni & Cheese" } }),
      }),
    ).toEqual({ status: 200, body: { name: "Kraft Macaroni & Cheese", barcode: "0012000161152" } });
    expect(
      decideOpenFoodFactsLookup({
        signedIn: true,
        barcode: "0123-4567-8905",
        upstream: upstream({
          status: 1,
          product: { brands: "Kraft", product_name: "Macaroni & Cheese", quantity: "206 g" },
        }),
      }),
    ).toEqual({
      status: 200,
      body: { name: "Kraft Macaroni & Cheese (206 g)", barcode: "012345678905" },
    });
    expect(
      decideOpenFoodFactsLookup({
        signedIn: true,
        barcode: "0012000161152",
        upstream: upstream({ status: 0 }),
      }),
    ).toEqual({ status: 404, body: { error: openFoodFactsMessage.notFound } });
    expect(
      decideOpenFoodFactsLookup({
        signedIn: true,
        barcode: "0012000161152",
        upstream: { status: 404, body: null },
      }),
    ).toEqual({ status: 404, body: { error: openFoodFactsMessage.notFound } });
    expect(
      decideOpenFoodFactsLookup({
        signedIn: true,
        barcode: "0012000161152",
        upstream: { status: 429, body: {} },
      }),
    ).toEqual({ status: 429, body: { error: openFoodFactsMessage.rateLimit } });
    expect(decideOpenFoodFactsLookup({ signedIn: true, barcode: "0012000161152", upstream: null })).toEqual({
      status: 502,
      body: { error: openFoodFactsMessage.failed },
    });
    expect(
      decideOpenFoodFactsLookup({
        signedIn: true,
        barcode: "0012000161152",
        upstream: { status: 500, body: { status: 1 } },
      }),
    ).toEqual({ status: 502, body: { error: openFoodFactsMessage.failed } });
  });
});

describe("open food facts wire format", () => {
  test("builds a product URL and a descriptive user agent", () => {
    const url = new URL(openFoodFactsProductUrl("0012000161152"));
    expect(`${url.origin}${url.pathname}`).toBe("https://world.openfoodfacts.org/api/v2/product/0012000161152.json");
    expect(url.searchParams.get("fields")).toContain("product_name");
    expect(url.searchParams.get("fields")).toContain("brands");
    expect(url.searchParams.get("fields")).toContain("quantity");
    expect(OPEN_FOOD_FACTS_USER_AGENT).toContain("LarsonFamilyRecipes");
    expect(OPEN_FOOD_FACTS_USER_AGENT).toContain("https://recipes.romans8.net");
  });
});

describe("scannedProductFromResponse", () => {
  test("reads a name and turns failures into a short message", () => {
    expect(
      scannedProductFromResponse(200, { name: "Kraft Macaroni & Cheese", barcode: "0123-4567-8905" }, false),
    ).toEqual({
      ok: true,
      name: "Kraft Macaroni & Cheese",
      barcode: "012345678905",
    });
    expect(scannedProductFromResponse(200, { name: "Kraft Macaroni & Cheese" }, false)).toEqual({
      ok: false,
      message: openFoodFactsMessage.failed,
    });
    expect(scannedProductFromResponse(200, { name: "Milk", barcode: "123456789" }, false)).toEqual({
      ok: false,
      message: openFoodFactsMessage.failed,
    });
    expect(scannedProductFromResponse(401, { error: openFoodFactsMessage.signIn }, false)).toEqual({
      ok: false,
      message: openFoodFactsMessage.signIn,
    });
    expect(scannedProductFromResponse(0, null, true)).toEqual({
      ok: false,
      message: openFoodFactsMessage.signIn,
    });
    expect(scannedProductFromResponse(404, { error: openFoodFactsMessage.notFound }, false).ok).toBe(false);
    expect(scannedProductFromResponse(200, {}, false)).toEqual({
      ok: false,
      message: openFoodFactsMessage.failed,
    });
  });
});
