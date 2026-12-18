import { GROCERY_NAME_MAX } from "@/domain/grocery";

export const USDA_QUERY_MAX = 100;
const RESULT_LIMIT = 12;
const KNOWN_BRANDS = ["Great Value", "Good & Gather", "Kraft"] as const;
const UNITS = new Set(["oz", "lb", "lbs", "ct", "fl", "gal", "g", "kg", "ml", "pt", "qt"]);
const UNIT_PATTERN = "fl\\s*oz|lbs|gal|kg|ml|oz|lb|ct|pt|qt|g";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  copy: "©",
  gt: ">",
  hellip: "…",
  lt: "<",
  mdash: "—",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  reg: "®",
  trade: "™",
};

export const usdaSearchMessage = {
  signIn: "Sign in required.",
  blank: "Enter a food to search.",
  long: "Keep the search under 100 characters.",
  rateLimit: "USDA is rate limited. Try again shortly.",
  failed: "USDA search failed.",
} as const;

export type UsdaFood = {
  name: string;
  brand: string | null;
  packageSize: string | null;
};

export type UsdaSearchDecision = {
  status: 200 | 400 | 401 | 429 | 502;
  body: { items: UsdaFood[] } | { error: string };
};

type Upstream = { status: number; body: unknown };

export function usdaSearchUrl(query: string, apiKey: string): string {
  const params = new URLSearchParams({
    query,
    requireAllWords: "true",
    pageSize: "25",
    api_key: apiKey,
  });
  params.append("dataType", "Branded");
  params.append("dataType", "Foundation");
  params.append("dataType", "SR Legacy");
  return `https://api.nal.usda.gov/fdc/v1/foods/search?${params.toString()}`;
}

export function cleanUsdaHits(body: unknown): UsdaFood[] {
  const foods = isRecord(body) && Array.isArray(body.foods) ? body.foods : [];
  const kept: { food: UsdaFood; tokens: string[] }[] = [];
  for (const hit of foods) {
    const food = cleanHit(hit);
    if (!food) continue;
    const tokens = signature(food);
    const match = kept.find((item) => sameProduct(item.tokens, tokens));
    if (!match) {
      if (kept.length >= RESULT_LIMIT) continue;
      kept.push({ food, tokens });
      continue;
    }
    if (food.packageSize !== null && match.food.packageSize === null) {
      match.food = food;
      match.tokens = tokens;
    }
  }
  return kept.map((item) => item.food);
}

export function usdaGroceryLine(food: UsdaFood): string {
  const name = food.name.trim();
  const brand = food.brand?.trim() ?? "";
  const size = food.packageSize?.trim() ?? "";
  const withBrand = brand !== "" && !includesPhrase(name, brand) ? `${brand} ${name}` : name;
  const line = size !== "" && !includesPhrase(withBrand, size) ? `${withBrand}, ${size}` : withBrand;
  if (line.length <= GROCERY_NAME_MAX) return line;
  return line.slice(0, GROCERY_NAME_MAX).trim();
}

export function parseUsdaFoodList(value: unknown): UsdaFood[] | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const items: UsdaFood[] = [];
  for (const item of value.items) {
    const food = parseUsdaFood(item);
    if (!food) return null;
    items.push(food);
  }
  return items;
}

export function usdaSearchError(value: unknown): string | null {
  if (!isRecord(value) || typeof value.error !== "string") return null;
  const text = value.error.trim();
  return text === "" ? null : text;
}

export function decideUsdaSearch(input: {
  signedIn: boolean;
  query: string;
  upstream: Upstream | null;
}): UsdaSearchDecision {
  if (!input.signedIn) return { status: 401, body: { error: usdaSearchMessage.signIn } };
  const query = input.query.trim();
  if (query === "") return { status: 400, body: { error: usdaSearchMessage.blank } };
  if (query.length > USDA_QUERY_MAX) return { status: 400, body: { error: usdaSearchMessage.long } };
  if (!input.upstream) return { status: 502, body: { error: usdaSearchMessage.failed } };
  if (isRateLimited(input.upstream.status, input.upstream.body)) {
    return { status: 429, body: { error: usdaSearchMessage.rateLimit } };
  }
  if (
    input.upstream.status === 200 &&
    isRecord(input.upstream.body) &&
    Array.isArray(input.upstream.body.foods)
  ) {
    return { status: 200, body: { items: cleanUsdaHits(input.upstream.body) } };
  }
  return { status: 502, body: { error: usdaSearchMessage.failed } };
}

function parseUsdaFood(value: unknown): UsdaFood | null {
  if (!isRecord(value) || typeof value.name !== "string" || value.name.trim() === "") return null;
  if (!(value.brand === null || typeof value.brand === "string")) return null;
  if (!(value.packageSize === null || typeof value.packageSize === "string")) return null;
  const brand = typeof value.brand === "string" ? value.brand.trim() : "";
  const packageSize = typeof value.packageSize === "string" ? value.packageSize.trim() : "";
  return {
    name: value.name.trim(),
    brand: brand === "" ? null : brand,
    packageSize: packageSize === "" ? null : packageSize,
  };
}

function cleanHit(value: unknown): UsdaFood | null {
  if (!isRecord(value)) return null;
  const brand = cleanBrand(value.brandName, value.brandOwner);
  const name = withoutLeadingBrand(clip(presentLabel(stringField(value.description)), 120), brand);
  if (name === "") return null;
  return {
    name,
    brand,
    packageSize: cleanPackage(value.packageWeight),
  };
}

function cleanBrand(brandName: unknown, brandOwner: unknown): string | null {
  const named = presentField(brandName, 60);
  if (named) return named;
  const owner = presentField(brandOwner, 60);
  if (!owner || isCompany(owner)) return null;
  return owner;
}

function cleanPackage(value: unknown): string | null {
  const label = presentField(value, 40);
  if (!label || !/\d/.test(label)) return null;
  return label;
}

function presentField(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const label = clip(presentLabel(value), max);
  return label === "" ? null : label;
}

function presentLabel(value: string): string {
  const decoded = squash(stripMarks(decodeHtmlEntities(value)));
  if (decoded === "") return "";
  return squash(fixUnits(restoreBrands(titleCaseShouting(decoded))));
}

function decodeHtmlEntities(value: string): string {
  let current = value;
  for (let pass = 0; pass < 2; pass += 1) {
    const next = current.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
      const token = body.toLowerCase();
      if (token.startsWith("#x")) return codePoint(Number.parseInt(token.slice(2), 16)) ?? entity;
      if (token.startsWith("#")) return codePoint(Number.parseInt(token.slice(1), 10)) ?? entity;
      return NAMED_ENTITIES[token] ?? entity;
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

function codePoint(code: number): string | null {
  if (!Number.isInteger(code) || code < 1 || code > 0x10ffff) return null;
  return String.fromCodePoint(code);
}

function stripMarks(value: string): string {
  return value.replace(/[™®©℠]/g, "");
}

function titleCaseShouting(value: string): string {
  const letters = value.replace(/[^A-Za-z]/g, "");
  if (letters.length < 2 || letters !== letters.toUpperCase()) return value;
  return value
    .toLocaleLowerCase()
    .replace(/(^|[^a-z0-9'])([a-z])/g, (_match, lead: string, letter: string) => `${lead}${letter.toLocaleUpperCase()}`);
}

function restoreBrands(value: string): string {
  let next = value;
  for (const brand of KNOWN_BRANDS) {
    next = next.replace(new RegExp(`\\b${escapeRegExp(brand)}\\b`, "gi"), brand);
  }
  return next;
}

function fixUnits(value: string): string {
  return value.replace(
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})\\b`, "gi"),
    (_match, amount: string, unit: string) => `${amount} ${unit.toLocaleLowerCase().replace(/\s+/g, " ")}`,
  );
}

function withoutLeadingBrand(name: string, brand: string | null): string {
  if (!brand) return name;
  const stripped = name.replace(new RegExp(`^${escapeRegExp(brand)}(?:\\s*,\\s*|\\s+)`, "i"), "").trim();
  return stripped === "" ? name : stripped;
}

function includesPhrase(haystack: string, needle: string): boolean {
  const phrase = escapeRegExp(needle.trim());
  if (phrase === "") return false;
  return new RegExp(`(?:^|[^a-z0-9])${phrase}(?=$|[^a-z0-9])`, "i").test(haystack);
}

function signature(food: UsdaFood): string[] {
  return [...new Set(foldTokens(`${food.name} ${food.brand ?? ""} ${food.packageSize ?? ""}`))].sort();
}

function sameProduct(left: readonly string[], right: readonly string[]): boolean {
  const [small, big] = left.length <= right.length ? [left, right] : [right, left];
  const smallSet = new Set(small);
  if (!small.every((token) => big.includes(token))) return false;
  return extraIsPackageSize(big.filter((token) => !smallSet.has(token)));
}

function extraIsPackageSize(extra: readonly string[]): boolean {
  if (extra.length === 0) return true;
  let unit = false;
  for (const token of extra) {
    if (UNITS.has(token)) {
      unit = true;
      continue;
    }
    if (/^\d+(?:\.\d+)?$/.test(token)) continue;
    return false;
  }
  return unit;
}

function foldTokens(value: string): string[] {
  const spaced = value
    .toLocaleLowerCase()
    .replace(/&/g, " and ")
    .replace(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})\\b`, "gi"), "$1 $2");
  return spaced
    .split(/[^a-z0-9.]+/)
    .map((token) => token.replace(/^\.+|\.+$/g, ""))
    .filter((token) => token !== "" && token !== "and");
}

function isCompany(value: string): boolean {
  return /\b(inc|llc|corp|corporation|company|co|ltd)\b/i.test(value);
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function clip(value: string, max: number): string {
  const text = squash(value);
  if (text.length <= max) return text;
  const sliced = text.slice(0, max);
  const space = sliced.lastIndexOf(" ");
  return (space > 40 ? sliced.slice(0, space) : sliced).trim();
}

function squash(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRateLimited(status: number, body: unknown): boolean {
  if (status === 429) return true;
  if (!isRecord(body)) return false;
  const error = body.error;
  if (typeof error === "string") return isRateLimitText(error);
  if (!isRecord(error)) return false;
  const code = typeof error.code === "string" ? error.code : "";
  const message = typeof error.message === "string" ? error.message : "";
  return isRateLimitText(code) || isRateLimitText(message);
}

function isRateLimitText(value: string): boolean {
  return /rate.?limit/i.test(value);
}
