import { GROCERY_NAME_MAX, cleanGroceryUpc } from "@/domain/grocery";

export const OPEN_FOOD_FACTS_USER_AGENT =
  "LarsonFamilyRecipes/0.1 (+https://recipes.romans8.net; grocery barcode lookup)";

const PRODUCT_FIELDS = "product_name,product_name_en,generic_name,generic_name_en,brands,quantity";
const NAME_FIELDS = ["product_name", "product_name_en", "generic_name", "generic_name_en"] as const;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

export const openFoodFactsMessage = {
  signIn: "Sign in required.",
  invalid: "That barcode is not a product code.",
  notFound: "No product found for that barcode. You can type the item instead.",
  failed: "Could not look up that barcode. You can type the item instead.",
  rateLimit: "Product lookup is busy. You can type the item instead.",
} as const;

export type OpenFoodFactsProduct = {
  brand: string | null;
  name: string;
  quantity: string | null;
};

export type OpenFoodFactsDecision = {
  status: 200 | 400 | 401 | 404 | 429 | 502;
  body: { name: string; barcode: string } | { error: string };
};

type Upstream = { status: number; body: unknown };

export function normalizeProductBarcode(value: string): string | null {
  return cleanGroceryUpc(value);
}

export function openFoodFactsProductUrl(barcode: string): string {
  const params = new URLSearchParams({ fields: PRODUCT_FIELDS });
  return `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?${params.toString()}`;
}

export function parseOpenFoodFactsProduct(body: unknown): OpenFoodFactsProduct | null {
  if (!isRecord(body) || body.status !== 1 || !isRecord(body.product)) return null;
  const name = firstText(body.product, NAME_FIELDS);
  const brand = firstBrand(firstText(body.product, ["brands"]));
  const quantityText = firstText(body.product, ["quantity"]);
  if (name === "" && brand === null) return null;
  return { brand, name, quantity: quantityText === "" ? null : quantityText };
}

export function formatScannedProductName(
  brand: string | null,
  productName: string,
  quantity?: string | null,
): string | null {
  const name = squash(productName);
  const brandName = squash(brand ?? "");
  const combined =
    brandName !== "" && !startsWithBrand(name, brandName) ? joinBrand(brandName, name) : name || brandName;
  if (combined === "") return null;
  const sized = appendQuantity(combined, quantity);
  if (sized.length <= GROCERY_NAME_MAX) return sized;
  const clipped = sized.slice(0, GROCERY_NAME_MAX).trim();
  return clipped === "" ? null : clipped;
}

export function groceryNameFromOpenFoodFacts(body: unknown): string | null {
  const product = parseOpenFoodFactsProduct(body);
  if (!product) return null;
  return formatScannedProductName(product.brand, product.name, product.quantity);
}

export function decideOpenFoodFactsLookup(input: {
  signedIn: boolean;
  barcode: string;
  upstream: Upstream | null;
}): OpenFoodFactsDecision {
  if (!input.signedIn) return { status: 401, body: { error: openFoodFactsMessage.signIn } };
  const barcode = normalizeProductBarcode(input.barcode);
  if (!barcode) return { status: 400, body: { error: openFoodFactsMessage.invalid } };
  if (!input.upstream) return { status: 502, body: { error: openFoodFactsMessage.failed } };
  if (input.upstream.status === 429) return { status: 429, body: { error: openFoodFactsMessage.rateLimit } };
  if (input.upstream.status === 404) return { status: 404, body: { error: openFoodFactsMessage.notFound } };
  if (input.upstream.status !== 200 || !isRecord(input.upstream.body)) {
    return { status: 502, body: { error: openFoodFactsMessage.failed } };
  }
  const name = groceryNameFromOpenFoodFacts(input.upstream.body);
  if (name) return { status: 200, body: { name, barcode } };
  const status = input.upstream.body.status;
  if (status === 0 || status === 1) return { status: 404, body: { error: openFoodFactsMessage.notFound } };
  return { status: 502, body: { error: openFoodFactsMessage.failed } };
}

export function readScannedProductName(value: unknown): string | null {
  if (!isRecord(value) || typeof value.name !== "string") return null;
  const name = value.name.trim();
  if (name === "" || name.length > GROCERY_NAME_MAX) return null;
  return name;
}

export function readScannedProductError(value: unknown): string | null {
  if (!isRecord(value) || typeof value.error !== "string") return null;
  const text = value.error.trim();
  return text === "" ? null : text;
}

export function scannedProductFromResponse(
  status: number,
  body: unknown,
  opaque: boolean,
): { ok: true; name: string; barcode: string } | { ok: false; message: string } {
  if (opaque || status === 0 || status === 401) return { ok: false, message: openFoodFactsMessage.signIn };
  if (status === 200) {
    const name = readScannedProductName(body);
    const barcode = readScannedBarcode(body);
    if (!name || !barcode) return { ok: false, message: openFoodFactsMessage.failed };
    return { ok: true, name, barcode };
  }
  const message = readScannedProductError(body);
  if (message) return { ok: false, message };
  if (status === 404) return { ok: false, message: openFoodFactsMessage.notFound };
  if (status === 429) return { ok: false, message: openFoodFactsMessage.rateLimit };
  return { ok: false, message: openFoodFactsMessage.failed };
}

function readScannedBarcode(value: unknown): string | null {
  if (!isRecord(value) || typeof value.barcode !== "string") return null;
  return normalizeProductBarcode(value.barcode);
}

function appendQuantity(name: string, quantity: string | null | undefined): string {
  const size = squash(quantity ?? "");
  if (size === "" || nameHasQuantity(name, size)) return name;
  return `${name} (${size})`;
}

function nameHasQuantity(name: string, quantity: string): boolean {
  const tokens = squash(quantity).toLocaleLowerCase().split(" ").filter((token) => token !== "");
  if (tokens.length === 0) return false;
  const body = tokens.map(escapeRegex).join("\\s*");
  return new RegExp(`(?:^|[^0-9a-z])${body}(?=$|[^0-9a-z])`, "i").test(squash(name).toLocaleLowerCase());
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function joinBrand(brand: string, name: string): string {
  return name === "" ? brand : `${brand} ${name}`;
}

function startsWithBrand(name: string, brand: string): boolean {
  if (brand === "" || name === "") return false;
  const nameFold = name.toLocaleLowerCase();
  const brandFold = brand.toLocaleLowerCase();
  if (!nameFold.startsWith(brandFold)) return false;
  return isBrandBoundary(nameFold.charAt(brandFold.length));
}

function isBrandBoundary(char: string): boolean {
  if (char === "") return true;
  if (/[0-9a-z'&]/i.test(char)) return false;
  return char.toLocaleLowerCase() === char.toLocaleUpperCase();
}

function firstBrand(value: string): string | null {
  for (const part of value.split(",")) {
    const brand = squash(part);
    if (brand !== "") return brand;
  }
  return null;
}

function firstText(record: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const text = cleanLabel(record[key]);
    if (text !== "") return text;
  }
  return "";
}

function cleanLabel(value: unknown): string {
  if (typeof value !== "string") return "";
  return squash(decodeEntities(value).replace(/[™®©℠]/g, ""));
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
    const token = body.toLowerCase();
    if (token.startsWith("#x")) return codePoint(Number.parseInt(token.slice(2), 16)) ?? entity;
    if (token.startsWith("#")) return codePoint(Number.parseInt(token.slice(1), 10)) ?? entity;
    return NAMED_ENTITIES[token] ?? entity;
  });
}

function codePoint(code: number): string | null {
  if (!Number.isInteger(code) || code < 1 || code > 0x10ffff) return null;
  return String.fromCodePoint(code);
}

function squash(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
